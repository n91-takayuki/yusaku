// 試合のルール。画面には何も描かないので、テストで動かせる
import { KINDS, move, type KindName } from './kinds'
import type { Move, MoveName } from './moves'

export const RULES = { stocks: 3, seconds: 180, suddenDamage: 150 }
export const BLAST = { left: -900, right: 900, top: -760, bottom: 480 }
export const FLOOR = 440 // 屋根の幅の半分

const BODY = { half: 30, height: 86 }
const FULL_CHARGE = 60

export interface Input {
  x: number
  y: number
  jump: boolean
  attack: boolean
  special: boolean
  shield: boolean
}
export const idle = (): Input => ({ x: 0, y: 0, jump: false, attack: false, special: false, shield: false })

export type State = 'free' | 'charge' | 'attack' | 'hurt' | 'shield' | 'dodge' | 'dizzy' | 'helpless' | 'gone'

export interface Fighter {
  kind: KindName
  x: number
  y: number
  vx: number
  vy: number
  face: 1 | -1
  ground: Platform | null
  jumps: number
  damage: number
  stocks: number
  state: State
  t: number // 今の状態になってからの時間
  length: number // hurt / dodge / dizzy の長さ
  move: MoveName
  power: number
  hit: boolean // この技はもう当たった
  shield: number
  safe: number // 無敵の残り
  airSpecial: boolean // 空中で横わざを使った
  airDodge: boolean
  cool: number // 次の湯気を出せるまで
  drop: number // 板をすり抜けている残り
  prev: Input
  buffer: { jump: number; attack: number; special: number }
}

export interface Platform {
  x: number
  y: number
  half: number
  vx: number
  thin: boolean
}

export interface Shot {
  x: number
  y: number
  vx: number
  vy: number
  gravity: number
  life: number
  owner: number
}

export type GameEvent =
  | { type: 'hit'; x: number; y: number; damage: number; speed: number; who: number }
  | { type: 'block' | 'land' | 'jump' | 'shot' | 'break'; x: number; y: number; who: number }
  | { type: 'swing'; move: MoveName; who: number }
  | { type: 'ko'; x: number; y: number; who: number }
  | { type: 'go' | 'sudden' | 'over' }

export interface World {
  phase: 'ready' | 'play' | 'over'
  wait: number
  time: number // 残り時間（1/60 秒）
  sudden: boolean
  clock: number
  freeze: number // 当たった瞬間の止まる時間
  fighters: [Fighter, Fighter]
  plats: Platform[]
  shots: Shot[]
  events: GameEvent[]
  winner: 0 | 1 | null
}

function fighter(kind: KindName, x: number, face: 1 | -1): Fighter {
  return {
    kind, x, y: 0, vx: 0, vy: 0, face, ground: null, jumps: KINDS[kind].airJumps, damage: 0, stocks: RULES.stocks,
    state: 'free', t: 0, length: 0, move: 'jab', power: 1, hit: false, shield: 50, safe: 0,
    airSpecial: false, airDodge: false, cool: 0, drop: 0, prev: idle(),
    buffer: { jump: 0, attack: 0, special: 0 },
  }
}

export function createWorld(kinds: [KindName, KindName] = ['guren', 'guren']): World {
  const roof: Platform = { x: 0, y: 0, half: FLOOR, vx: 0, thin: false }
  const world: World = {
    phase: 'ready', wait: 150, time: RULES.seconds * 60, sudden: false, clock: 0, freeze: 0,
    fighters: [fighter(kinds[0], -240, 1), fighter(kinds[1], 240, -1)],
    plats: [roof, { x: 0, y: -185, half: 115, vx: 0, thin: true }],
    shots: [], events: [], winner: null,
  }
  for (const f of world.fighters) f.ground = roof
  return world
}

function set(f: Fighter, state: State, length = 0) {
  f.state = state
  f.t = 0
  f.length = length
}

/** 試合のテンポ。大きいほど、少ないダメージで場外へ飛ぶ */
const TEMPO = 1.9

/** 吹きとぶ速さ。ダメージがたまっているほど速い */
export const launchSpeed = (kb: number, grow: number, damage: number, power = 1) =>
  (kb + (grow * TEMPO * damage) / 100) * power

function attack(w: World, who: number, name: MoveName) {
  const f = w.fighters[who]
  f.move = name
  f.power = 1
  f.hit = false
  if (move(f.kind, name).charge) set(f, 'charge')
  else {
    set(f, 'attack')
    w.events.push({ type: 'swing', move: name, who })
  }
}

function act(w: World, who: number, input: Input): boolean {
  const f = w.fighters[who]
  const side = Math.abs(input.x) > 0.45 && Math.abs(input.x) >= Math.abs(input.y)
  const up = !side && input.y < -0.45
  const down = !side && input.y > 0.45
  if (f.buffer.special > 0) {
    f.buffer.special = 0
    if (side) {
      if (!f.ground && f.airSpecial) return false
      f.airSpecial = true
      f.face = input.x > 0 ? 1 : -1
      attack(w, who, 'rush')
    } else if (up) {
      if (Math.abs(input.x) > 0.2) f.face = input.x > 0 ? 1 : -1
      attack(w, who, 'rise')
    } else if (down) attack(w, who, 'burst')
    else {
      if (f.cool > 0) return false
      attack(w, who, 'steam')
    }
    return true
  }
  if (f.buffer.attack > 0) {
    f.buffer.attack = 0
    if (f.ground) {
      if (side) f.face = input.x > 0 ? 1 : -1
      attack(w, who, side ? 'side' : up ? 'up' : down ? 'down' : 'jab')
    } else attack(w, who, up ? 'airUp' : down ? 'airDown' : 'air')
    return true
  }
  return false
}

function control(w: World, who: number, input: Input) {
  const f = w.fighters[who]
  const k = KINDS[f.kind]
  for (const key of ['jump', 'attack', 'special'] as const) {
    if (input[key] && !f.prev[key]) f.buffer[key] = 7
    else if (f.buffer[key] > 0) f.buffer[key]--
  }
  const shieldPressed = input.shield && !f.prev.shield
  const walk = Math.abs(input.x) > 0.2 ? input.x : 0
  let want: number | null = 0
  let grip = f.ground ? 0.22 : 0.09

  switch (f.state) {
    case 'free':
    case 'helpless': {
      want = walk * (f.ground ? k.run : k.air)
      if (f.state === 'helpless') {
        if (f.ground) set(f, 'free')
        break
      }
      if (f.ground && walk) f.face = walk > 0 ? 1 : -1
      if (act(w, who, input)) break
      if (f.buffer.jump > 0 && (f.ground || f.jumps > 0)) {
        if (!f.ground) f.jumps--
        f.buffer.jump = 0
        f.ground = null
        f.vy = -k.jump
        w.events.push({ type: 'jump', x: f.x, y: f.y, who })
      } else if (input.shield && f.ground && f.shield > 5) {
        set(f, 'shield')
      } else if (shieldPressed && !f.ground && !f.airDodge) {
        f.airDodge = true
        f.safe = 20
        set(f, 'dodge', 26)
      }
      break
    }
    case 'shield':
      f.shield -= 0.12
      if (f.shield <= 0) breakShield(w, who)
      else if (Math.abs(input.x) > 0.6 && Math.abs(f.prev.x) <= 0.6) {
        f.vx = Math.sign(input.x) * 12
        f.safe = 20
        set(f, 'dodge', 28)
      } else if (f.buffer.jump > 0) set(f, 'free')
      else if (!input.shield && f.t > 6) set(f, 'free')
      break
    case 'dodge':
      if (f.ground) grip = 0.05
      if (f.t >= f.length) set(f, 'free')
      break
    case 'charge': {
      const over = f.t >= FULL_CHARGE
      if (f.t >= 3 && (!input.attack || over)) {
        // すぐ離せばふつうの強さ。最大までためると 1.5 倍
        f.power = 1 + 0.5 * Math.max(0, Math.min(1, (f.t - 8) / (FULL_CHARGE - 8)))
        set(f, 'attack')
        w.events.push({ type: 'swing', move: f.move, who })
      }
      break
    }
    case 'attack': {
      const m = move(f.kind, f.move)
      const live = f.t >= m.start && f.t < m.start + m.active
      if (!f.ground) want = walk * k.air
      if (f.move === 'rush') {
        want = null
        if (f.t < m.start) f.vx *= 0.8
        else if (live) f.vx = f.face * m.dash!
        else f.vx *= 0.85
        if (live || f.t < m.start) f.vy = Math.min(f.vy, 0.6)
      } else if (f.move === 'rise') {
        want = walk * 6
        if (f.t < m.start) f.vy = Math.min(f.vy, 1)
        if (f.t === m.start) {
          f.ground = null
          f.vy = -m.lift!
        }
      } else if (f.move === 'steam' && f.t === m.start) {
        f.cool = k.shot.cool
        w.shots.push({ x: f.x + f.face * 52, y: f.y - 58, vx: f.face * k.shot.vx, vy: k.shot.vy, gravity: k.shot.gravity, life: k.shot.life, owner: who })
        w.events.push({ type: 'shot', x: f.x, y: f.y, who })
      }
      if (f.t >= m.start + m.active + m.end) set(f, f.move === 'rise' && !f.ground ? 'helpless' : 'free')
      break
    }
    case 'hurt':
      want = null
      f.vx = f.vx * 0.983 + walk * 0.08
      if (f.t >= f.length) set(f, 'free')
      break
    case 'dizzy':
      if (f.t >= f.length) set(f, 'free')
      break
  }
  if (want !== null) f.vx += (want - f.vx) * grip

  const hurt = f.state === 'hurt'
  if (!f.ground) {
    f.vy += hurt ? 0.45 : k.gravity
    const fast = f.state === 'free' && input.y > 0.75 && f.vy > 0
    const limit = fast ? k.fall * 1.5 : k.fall
    if (fast) f.vy += 1.2
    if (!hurt && f.vy > limit) f.vy = limit
  }
  // 板の上で下を入れ続けると、下へ降りる
  if (f.ground?.thin && f.state === 'free' && input.y > 0.75 && Math.abs(input.x) < 0.5) {
    if (f.drop < 0) f.drop++
    else {
      f.drop = 14
      f.ground = null
      f.vy = 3
    }
  } else if (f.ground) f.drop = -9
  else if (f.drop > 0) f.drop--

  if (f.state !== 'shield') f.shield = Math.min(50, f.shield + 0.08)
  if (f.safe > 0) f.safe--
  if (f.cool > 0) f.cool--
  f.t++
  f.prev = { ...input }
}

function travel(w: World, who: number) {
  const f = w.fighters[who]
  const before = f.y
  if (f.ground) f.x += f.ground.vx
  f.x += f.vx
  if (f.ground) {
    if (Math.abs(f.x - f.ground.x) > f.ground.half + 10) f.ground = null
    else f.y = f.ground.y
    return
  }
  f.y += f.vy
  if (f.vy < 0) return
  for (const p of w.plats) {
    if (p.thin && f.drop > 0) continue
    if (Math.abs(f.x - p.x) > p.half + 10 || before > p.y + 1 || f.y < p.y) continue
    f.y = p.y
    if (f.state === 'hurt' && f.vy > 9) {
      f.vy *= -0.6 // 強くたたきつけられたら、はね返る
      w.events.push({ type: 'land', x: f.x, y: f.y, who })
      return
    }
    f.vy = 0
    f.ground = p
    f.jumps = KINDS[f.kind].airJumps
    f.airSpecial = false
    f.airDodge = false
    f.drop = -9
    if (f.state === 'helpless' || (f.state === 'attack' && f.move.startsWith('air')) || (f.state === 'attack' && f.move === 'rise'))
      set(f, 'free')
    w.events.push({ type: 'land', x: f.x, y: f.y, who })
    return
  }
}

function breakShield(w: World, who: number) {
  const f = w.fighters[who]
  f.shield = 25
  set(f, 'dizzy', 130)
  w.events.push({ type: 'break', x: f.x, y: f.y - 45, who })
}

function strike(w: World, who: number, m: Move, power: number, dir: number, x: number, y: number) {
  const f = w.fighters[who]
  const damage = m.damage * power
  if (f.state === 'shield') {
    f.shield -= damage * 1.4
    f.vx = dir * (3 + damage * 0.4)
    w.freeze = 4
    w.events.push({ type: 'block', x, y, who })
    if (f.shield <= 0) breakShield(w, who)
    return
  }
  f.damage = Math.min(999, f.damage + damage)
  const speed = (launchSpeed(m.kb, m.grow, f.damage, power) * 2) / (1 + KINDS[f.kind].weight)
  let angle = (m.angle * Math.PI) / 180
  if (angle < 0 && f.ground) angle = -angle // 床の上で下に打たれたら、上へはねる
  f.vx = Math.cos(angle) * speed * dir
  f.vy = -Math.sin(angle) * speed
  if (f.vy < 0) f.ground = null
  f.face = dir > 0 ? -1 : 1
  set(f, 'hurt', Math.round(8 + speed * 1.7))
  w.freeze = Math.min(14, Math.round(3 + speed * 0.4))
  w.events.push({ type: 'hit', x, y, damage, speed, who })
}

const overlap = (f: Fighter, x: number, y: number, width: number, height: number) =>
  x < f.x + BODY.half && x + width > f.x - BODY.half && y < f.y && y + height > f.y - BODY.height

const hittable = (f: Fighter) => f.state !== 'gone' && f.safe <= 0

function collide(w: World) {
  // 同時に当たったら相打ちになるように、先に全部調べてから反映する
  const hits: (() => void)[] = []
  w.fighters.forEach((f, who) => {
    if (f.state !== 'attack' || f.hit) return
    const m = move(f.kind, f.move)
    if (m.shot || f.t < m.start || f.t >= m.start + m.active) return
    const other = w.fighters[1 - who]
    const [bx, by, bw, bh] = m.box
    const x = f.face > 0 ? f.x + bx : f.x - bx - bw
    if (!hittable(other) || !overlap(other, x, f.y + by, bw, bh)) return
    f.hit = true
    const dir = m.both ? Math.sign(other.x - f.x) || f.face : f.face
    const { power } = f
    hits.push(() => strike(w, 1 - who, m, power, dir, (f.x + other.x) / 2 + dir * 14, other.y - 48))
  })
  w.shots = w.shots.filter((s) => {
    s.x += s.vx
    s.y += s.vy
    s.vx *= 0.985
    s.vy += s.gravity
    s.life--
    const other = w.fighters[1 - s.owner]
    if (hittable(other) && overlap(other, s.x - 20, s.y - 20, 40, 40)) {
      hits.push(() => strike(w, 1 - s.owner, move(w.fighters[s.owner].kind, 'steam'), 1, Math.sign(s.vx), s.x, s.y))
      return false
    }
    // 重い石は、屋根に落ちたら消える
    if (s.gravity && s.y > -12 && Math.abs(s.x) < FLOOR) return false
    return s.life > 0
  })
  for (const apply of hits) apply()
}

function finish(w: World, winner: 0 | 1) {
  w.phase = 'over'
  w.winner = winner
  w.events.push({ type: 'over' })
}

function startSudden(w: World) {
  w.sudden = true
  w.phase = 'ready'
  w.wait = 120
  w.shots = []
  w.fighters.forEach((f, i) => {
    const fresh = fighter(f.kind, i ? 240 : -240, i ? -1 : 1)
    fresh.stocks = 1
    fresh.damage = RULES.suddenDamage
    fresh.ground = w.plats[0]
    Object.assign(f, fresh)
  })
  w.events.push({ type: 'sudden' })
}

function judge(w: World) {
  const [a, b] = w.fighters
  const out = w.fighters.map(
    (f) => f.state !== 'gone' && (f.x < BLAST.left || f.x > BLAST.right || f.y > BLAST.bottom || (f.y < BLAST.top && f.state === 'hurt')),
  )
  w.fighters.forEach((f, who) => {
    if (!out[who]) return
    f.stocks--
    w.events.push({ type: 'ko', x: f.x, y: f.y, who })
    set(f, 'gone')
    f.vx = f.vy = 0
  })
  if (a.stocks <= 0 && b.stocks <= 0) return startSudden(w)
  if (a.stocks <= 0) return finish(w, 1)
  if (b.stocks <= 0) return finish(w, 0)

  w.fighters.forEach((f, who) => {
    if (f.state !== 'gone' || ++f.t < 70) return
    const { stocks } = f
    Object.assign(f, fighter(f.kind, who ? 150 : -150, who ? -1 : 1), { stocks, y: -420, safe: 130, prev: f.prev })
  })

  if (w.sudden) return
  w.time--
  if (w.time > 0) return
  // 時間切れ：残りストック、同じならダメージの少なさ（表示と同じ整数で比べる）
  const da = Math.floor(a.damage)
  const db = Math.floor(b.damage)
  if (a.stocks !== b.stocks) finish(w, a.stocks > b.stocks ? 0 : 1)
  else if (da !== db) finish(w, da < db ? 0 : 1)
  else startSudden(w)
}

/** 1/60 秒すすめる */
export function step(w: World, inputs: [Input, Input]) {
  w.events = []
  if (w.phase === 'over') return
  if (w.phase === 'ready') {
    // 開始前に押したボタンが、開始と同時に出ないようにする
    w.fighters.forEach((f, i) => (f.prev = { ...inputs[i] }))
    if (--w.wait <= 0) {
      w.phase = 'play'
      w.events.push({ type: 'go' })
    }
    return
  }
  if (w.freeze > 0) {
    w.freeze--
    // 止まっている間に押したボタンも受け付ける
    w.fighters.forEach((f, i) => {
      for (const key of ['jump', 'attack', 'special'] as const) if (inputs[i][key] && !f.prev[key]) f.buffer[key] = 7
      f.prev = { ...inputs[i] }
    })
    return
  }
  w.clock++
  const board = w.plats[1]
  const x = Math.sin(w.clock / 150) * 210
  board.vx = x - board.x
  board.x = x
  for (const who of [0, 1]) {
    if (w.fighters[who].state === 'gone') continue
    control(w, who, inputs[who])
    travel(w, who)
  }
  collide(w)
  judge(w)
}
