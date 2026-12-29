// 試合のルール。画面には何も描かないので、テストで動かせる
import { KINDS, move, type KindName } from './kinds'
import { moveBoards, STAGES, type StageName } from './stages'
import type { Move, MoveName } from './moves'

export const RULES = { stocks: 3, seconds: 180, suddenDamage: 150 }
export const BLAST = { left: -900, right: 900, top: -760, bottom: 480 }
export const FLOOR = 440 // 屋根の幅の半分

export const FULL_CHARGE = 60
export const CUTIN = 120 // 奥義の前の演出の長さ
// 先行入力。奥義は、攻撃を受けている間に押しても出るように長めに受け付ける
export const KEYS = ['jump', 'attack', 'special', 'dodge', 'ult'] as const

export interface Input {
  x: number
  y: number
  jump: boolean
  attack: boolean
  special: boolean
  shield: boolean
  dodge: boolean
  ult: boolean
}
export const idle = (): Input => ({ x: 0, y: 0, jump: false, attack: false, special: false, shield: false, dodge: false, ult: false })

export type State = 'free' | 'charge' | 'attack' | 'hurt' | 'shield' | 'dodge' | 'dizzy' | 'held' | 'helpless' | 'gone'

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
  dodgeCool: number // 次に回避できるまで
  blaze: number // 焔纏いの残り
  gauge: number // 奥義ゲージ。100 で使える
  buffer: Record<(typeof KEYS)[number], number>
}

export interface Platform {
  x: number
  y: number
  half: number
  vx: number
  thin: boolean
}

export type ShotKind = 'arrow' | 'rain' | 'spear' | 'trap' | 'clone' | 'fire' | 'wall' | 'wave' | 'hammer' | 'tessen' | 'tornado' | 'gale' | 'wisp' | 'ghost' | 'maw'
/** 飛び道具と設置物 */
export interface Shot {
  kind: ShotKind
  x: number
  y: number
  vx: number
  vy: number
  gravity: number
  w: number // 当たりの幅と高さの半分
  h: number
  age: number // マイナスの間は、まだ出ていない
  life: number
  owner: number
  move: Move
  power: number
  every?: number // この間隔で何度も当たる
  spent?: boolean // もう当たった（見た目だけ残る）
}

export type GameEvent =
  | { type: 'hit'; x: number; y: number; z?: number; damage: number; speed: number; who: number; by?: MoveName; tier?: 0 | 1 | 2; chain?: number; fatal?: boolean }
  | { type: 'ult'; who: number }
  | { type: 'spawn'; kind: ShotKind; x: number; y: number; z?: number; who: number }
  | { type: 'counter' | 'armor' | 'grab' | 'slam' | 'finish' | 'block' | 'dodge' | 'land' | 'jump' | 'break' | 'chase'; x: number; y: number; z?: number; who: number }
  | { type: 'swing'; move: MoveName; who: number }
  | { type: 'ko'; x: number; y: number; z?: number; who: number }
  | { type: 'go' | 'sudden' | 'over' }

export const STAGE_NAMES = Object.keys(STAGES) as StageName[]

export interface World {
  stage: StageName
  phase: 'ready' | 'play' | 'over'
  wait: number
  time: number // 残り時間（1/60 秒）
  sudden: boolean
  clock: number
  cutin: { who: number; t: number } | null // 奥義の演出中
  freeze: number // 当たった瞬間の止まる時間
  fighters: [Fighter, Fighter]
  plats: Platform[]
  shots: Shot[]
  events: GameEvent[]
  winner: 0 | 1 | null
}

export function fighter(kind: KindName, x: number, face: 1 | -1): Fighter {
  return {
    kind, x, y: 0, vx: 0, vy: 0, face, ground: null, jumps: KINDS[kind].airJumps, damage: 0, stocks: RULES.stocks,
    state: 'free', t: 0, length: 0, move: 'jab', power: 1, hit: false, shield: 50, safe: 0,
    airSpecial: false, airDodge: false, cool: 0, drop: 0, prev: idle(),
    dodgeCool: 0, blaze: 0, gauge: 0, buffer: { jump: 0, attack: 0, special: 0, dodge: 0, ult: 0 },
  }
}

export function createWorld(kinds: [KindName, KindName] = ['guren', 'guren'], stage: StageName = 'dusk'): World {
  const roof: Platform = { x: 0, y: 0, half: FLOOR, vx: 0, thin: false }
  const world: World = {
    stage, phase: 'ready', wait: 150, time: RULES.seconds * 60, sudden: false, clock: 0, cutin: null, freeze: 0,
    fighters: [fighter(kinds[0], -240, 1), fighter(kinds[1], 240, -1)],
    plats: [roof, ...STAGES[stage].boards.map((b) => ({ x: b.at(0)[0], y: b.at(0)[1], half: b.half, vx: 0, thin: true }))],
    shots: [], events: [], winner: null,
  }
  for (const f of world.fighters) f.ground = roof
  return world
}

export function set(f: Fighter, state: State, length = 0) {
  f.state = state
  f.t = 0
  f.length = length
}

/** 技のダメージの倍率 */
export const POWER = 1.55
/** 奥義ゲージのたまり方。当てたとき / 当てられたとき（ダメージ1あたり） */
export const GAIN = { hit: 0.72, hurt: 0.14 }
/** 奥義だけの威力と飛ばす力の倍率。当たっても、それだけでは決まらない強さにする */
export const ULT = { damage: 0.72, launch: 0.62 }
/** 焔纏いの間の強さ */
export const BLAZE = 1.4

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
  if (f.buffer.ult > 0 && f.gauge >= 100) {
    f.buffer.ult = 0
    f.gauge = 0
    f.safe = 26
    f.vx = f.vy = 0
    // 奥義は、いつも相手のほうへ出る
    f.face = w.fighters[1 - who].x < f.x ? -1 : 1
    attack(w, who, 'ult')
    w.cutin = { who, t: 0 }
    w.events.push({ type: 'ult', who })
    return true
  }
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

/** 回避。地上は向きへ転がり（向きなしならその場）、空中は向きへすべる */
function evade(w: World, who: number, input: Input) {
  const f = w.fighters[who]
  f.buffer.dodge = 0
  const dir = Math.abs(input.x) > 0.35 ? Math.sign(input.x) : 0
  if (f.ground) f.vx = dir * 13
  else {
    f.airDodge = true
    f.vx = input.x * 10
    f.vy = Math.max(-7, input.y * 8) - 1
  }
  f.safe = 20
  f.dodgeCool = 46
  set(f, 'dodge', f.ground ? 25 : 26)
  w.events.push({ type: 'dodge', x: f.x, y: f.y, who })
}

function release(w: World, who: number, m: Move) {
  const f = w.fighters[who]
  const foe = w.fighters[1 - who]
  const put = (kind: ShotKind, dx: number, y: number, more: Partial<Shot>) => {
    const s: Shot = { kind, x: f.x + dx * f.face, y, vx: 0, vy: 0, gravity: 0, w: 14, h: 10, age: 0, life: 60, owner: who, move: m, power: f.power, ...more }
    w.shots.push(s)
    if (s.age === 0) w.events.push({ type: 'spawn', kind, x: s.x, y: s.y, who })
  }
  const y = f.y - 54
  // ためた矢ほど、速く、遠くへ、強く飛ぶ
  const speed = 13 + (f.power - 1) * 18
  switch (m.spawn) {
    case 'arrow':
      put('arrow', 44, y, { vx: speed * f.face, w: 24, life: 56 })
      break
    case 'arrowUp':
      put('arrow', 8, y - 40, { vx: 1.2 * f.face, vy: -speed, w: 12, h: 24, life: 34 })
      break
    case 'arrowLow':
      put('arrow', 36, y + 8, { vx: 12 * f.face, vy: 5.5, w: 20, h: 14, life: 40 })
      break
    case 'arrowDown':
      put('arrow', 6, f.y - 10, { vx: 1.5 * f.face, vy: 14, w: 12, h: 22, life: 40 })
      f.vy = Math.min(f.vy, -4) // 撃った反動で少し浮く
      break
    case 'fan':
      for (const a of [-5, -1.6, 1.4]) put('arrow', 40, y, { vx: 12.5 * f.face, vy: a, gravity: 0.1, w: 20, life: 44 })
      break
    case 'clone':
      f.safe = Math.max(f.safe, 12)
      put('clone', 0, f.y - 45, { w: 34, h: 46, life: 95 })
      break
    case 'trap':
      w.shots = w.shots.filter((s) => s.owner !== who || s.kind !== 'trap')
      put('trap', 95, f.ground ? f.y - 12 : 0, { w: 40, h: 26, life: 330 })
      break
    case 'wall':
      w.shots = w.shots.filter((s) => s.owner !== who || s.kind !== 'wall')
      put('wall', 82, f.ground ? f.y - 58 : f.y - 45, { w: 26, h: 58, life: 130 })
      break
    case 'waves':
      for (const d of [-1, 1]) put('wave', 40 * d, f.y - 28, { vx: 8 * d * f.face, w: 26, h: 30, life: 44 })
      break
    case 'hammer':
      put('hammer', 0, -1100, { x: Math.max(-300, Math.min(300, foe.x)), vy: 0, w: 250, h: 90, age: -12, life: 100 })
      break
    case 'storm': {
      const at = Math.max(-330, Math.min(330, foe.x))
      for (let i = 0; i < 52; i++) {
        const dx = (((i * 0.618) % 1) - 0.5) * 560
        put('rain', 0, -640, { x: at + dx, vx: 1.5, vy: 24, w: 13, h: 34, age: -Math.round(i * 1.15) - 4, life: 34, move: { ...m, kb: 2.4, grow: 0, angle: 80 } })
      }
      put('spear', 0, -700, { x: at, vy: 30, w: 150, h: 90, age: -66, life: 40, move: { ...m, damage: 15 } })
      break
    }
    case 'tessen':
      put('tessen', 44, y, { vx: 15 * f.face, w: 24, h: 20, life: 74 })
      break
    case 'tornado':
      put('tornado', 60, f.ground ? f.y - 62 : f.y - 45, { vx: 4.2 * f.face, w: 38, h: 62, life: 74, every: 9 })
      break
    case 'gale':
      put('gale', 0, -170, { x: Math.max(-320, Math.min(320, foe.x)), w: 175, h: 260, age: -6, life: 90, every: 8 })
      break
    case 'wisp': {
      // 鬼火は2つまで
      const old = w.shots.filter((s) => s.owner === who && s.kind === 'wisp')
      if (old.length > 1) w.shots.splice(w.shots.indexOf(old[0]), 1)
      put('wisp', 30, y - 20, { vx: 3 * f.face, vy: -2, w: 17, h: 17, life: 260 })
      break
    }
    case 'ember':
      // 蛍火陣：飛んでいる鬼火も、その場ではじける
      for (const s of w.shots) if (s.owner === who && s.kind === 'wisp') Object.assign(s, { w: 74, h: 74, vx: 0, vy: 0, life: s.age + 10, move: { ...m, damage: 7 } })
      break
    case 'parade': {
      const dir = f.face
      for (let i = 0; i < 26; i++) {
        const row = [-40, -110, -190, -75, -150][i % 5]
        put('ghost', 0, row, { x: -dir * (760 + (i % 3) * 30), vx: dir * (17 + (i % 4) * 2), w: 26, h: 30, age: -Math.round(i * 2.2) - 2, life: 96, move: { ...m, kb: 2.4, grow: 0, angle: 82 } })
      }
      put('maw', 0, -130, { x: Math.max(-330, Math.min(330, foe.x)), w: 200, h: 210, age: -72, life: 44, move: { ...m, damage: 15 } })
    }
  }
}

function control(w: World, who: number, input: Input) {
  const f = w.fighters[who]
  const k = KINDS[f.kind]
  const quick = f.blaze > 0 ? 1.25 : 1
  if (f.blaze > 0) f.blaze--
  for (const key of KEYS) {
    if (input[key] && !f.prev[key]) f.buffer[key] = key === 'ult' ? 36 : 7
    else if (f.buffer[key] > 0) f.buffer[key]--
  }
  const shieldPressed = input.shield && !f.prev.shield
  const walk = Math.abs(input.x) > 0.2 ? input.x : 0
  let want: number | null = 0
  let grip = f.ground ? 0.22 : 0.09

  switch (f.state) {
    case 'free':
    case 'helpless': {
      want = walk * (f.ground ? k.run : k.air) * quick
      if (f.state === 'helpless') {
        if (f.ground) set(f, 'free')
        break
      }
      if (f.ground && walk) f.face = walk > 0 ? 1 : -1
      if (act(w, who, input)) break
      if (f.buffer.dodge > 0 && f.dodgeCool <= 0 && (f.ground || !f.airDodge)) {
        evade(w, who, input)
        break
      }
      if (f.buffer.jump > 0 && (f.ground || f.jumps > 0)) {
        if (!f.ground) f.jumps--
        f.buffer.jump = 0
        f.ground = null
        f.vy = -k.jump
        w.events.push({ type: 'jump', x: f.x, y: f.y, who })
      } else if (input.shield && f.ground && f.shield > 5) {
        set(f, 'shield')
      } else if (shieldPressed && !f.ground && !f.airDodge) {
        evade(w, who, input)
      }
      break
    }
    case 'shield':
      f.shield -= 0.12
      if (f.shield <= 0) breakShield(w, who)
      else if (f.dodgeCool <= 0 && (f.buffer.dodge > 0 || (Math.abs(input.x) > 0.6 && Math.abs(f.prev.x) <= 0.6))) evade(w, who, input)
      else if (f.buffer.jump > 0) set(f, 'free')
      else if (!input.shield && f.t > 6) set(f, 'free')
      break
    case 'dodge':
      grip = 0.05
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
      if (f.move === 'ult' && !m.dash) {
        want = 0
        f.vy = Math.min(f.vy, 0.4)
      } else if (m.dash) {
        want = null
        if (f.t < m.start) f.vx *= 0.8
        else if (live) f.vx = f.face * m.dash
        else f.vx *= 0.85
        if (live || f.t < m.start) f.vy = Math.min(f.vy, 0.6)
      } else if (f.move === 'rise') {
        want = walk * 6
        if (f.t < m.start) f.vy = Math.min(f.vy, 1)
        if (f.t === m.start) {
          f.ground = null
          f.vy = -m.lift!
        }
      }
      if (m.spawn && f.t === m.start) release(w, who, m)
      if (m.buff && f.t === m.start) f.blaze = m.buff
      if (m.vanish && f.t < m.start + m.active) f.safe = Math.max(f.safe, 2)
      if (m.behind && f.t === m.start - 3) {
        const foe = w.fighters[1 - who]
        // 遠すぎるときは、前へ進むだけ
        const there = Math.abs(foe.x - f.x) < 420 && Math.abs(foe.y - f.y) < 240 && foe.state !== 'gone'
        const to = there ? foe.x + (Math.sign(foe.x - f.x) || 1) * 62 : f.x + f.face * 240
        f.x = f.ground || Math.abs(f.x) < FLOOR ? Math.max(-FLOOR + 14, Math.min(FLOOR - 14, to)) : to
        if (there) {
          f.y = Math.min(foe.y, f.ground ? foe.y : 0)
          if (f.y < -4) f.ground = null
          f.face = foe.x < f.x ? -1 : 1
        }
        f.vx = f.vy = 0
        f.safe = Math.max(f.safe, 6)
        w.events.push({ type: 'dodge', x: f.x, y: f.y, who })
      }
      if (f.move === 'rush' && f.kind === 'guren' && live && f.ground && f.t % 4 === 0)
        w.shots.push({ kind: 'fire', x: f.x - f.face * 30, y: f.y - 14, vx: 0, vy: 0, gravity: 0, w: 15, h: 18, age: 0, life: 70, owner: who, move: { ...m, damage: 1.5, kb: 2.5, grow: 0.5, angle: 80 }, power: 1 })
      // 投げ：かついでから、たたきつける
      if (f.move === 'throw') {
        want = 0
        const foe = w.fighters[1 - who]
        if (foe.state === 'held') {
          const up = Math.min(1, f.t / 12)
          foe.x = f.x + f.face * 34 * (1 - up)
          foe.y = f.y - 92 * up
          foe.vx = foe.vy = 0
          if (f.t >= m.start) {
            set(foe, 'free')
            strike(w, 1 - who, m, 1, f.face, foe.x, foe.y - 30)
          }
        }
      }
      // 急降下：足場のない所では落ちない
      if (m.dive && f.t >= m.start + m.active && !f.ground && Math.abs(f.x) < FLOOR && f.y < 0 && f.t < 200) {
        f.vx *= 0.6
        want = null
        f.vy = m.dive
        f.hit = f.t === m.start + m.active ? false : f.hit
        break
      }
      if (f.t >= m.start + m.active + m.end) set(f, f.move === 'rise' && !f.ground && !m.drift ? 'helpless' : 'free')
      break
    }
    case 'hurt':
      want = null
      f.vx = f.vx * 0.983 + walk * 0.08
      if (f.t >= f.length) set(f, 'free')
      break
    case 'held': {
      // つかんだ側が攻撃を受けたら、抜け出せる
      want = null
      const holder = w.fighters[1 - who]
      if (holder.state !== 'attack' || holder.move !== 'throw') set(f, 'free')
      break
    }
    case 'dizzy':
      if (f.t >= f.length) set(f, 'free')
      break
  }
  if (want !== null) f.vx += (want - f.vx) * grip

  const hurt = f.state === 'hurt'
  const diving = f.state === 'attack' && f.move === 'rise' && f.vy > 18
  if (!f.ground && f.state !== 'held') {
    f.vy += hurt ? 0.45 : k.gravity
    const fast = f.state === 'free' && input.y > 0.75 && f.vy > 0
    const limit = fast ? k.fall * 1.5 : k.fall
    if (fast) f.vy += 1.2
    if (!hurt && !diving && f.vy > limit) f.vy = limit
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
  if (f.dodgeCool > 0) f.dodgeCool--
  f.t++
  f.prev = { ...input }
}

function travel(w: World, who: number) {
  const f = w.fighters[who]
  if (f.state === 'held') return
  const before = f.y
  if (f.ground) f.x += f.ground.vx
  f.x += f.vx
  // 奥義の突進で、自分から屋根の外へ落ちないようにする
  if (f.state === 'attack' && f.move === 'ult' && Math.abs(f.x - f.vx) <= FLOOR) f.x = Math.max(-FLOOR, Math.min(FLOOR, f.x))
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
    if (f.state === 'attack' && f.move === 'rise' && f.vy > 18) {
      // 隕石落の着地
      w.freeze = 5
      w.events.push({ type: 'slam', x: f.x, y: f.y, who })
      f.t = 900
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
  if (f.state === 'attack') {
    const own = move(f.kind, f.move)
    const live = f.t < own.start + own.active
    if (own.counter && live && f.t >= own.start && !m.grab && !m.free) {
      // 陽炎：受け流して、相手のほうへ斬り返す
      f.face = w.fighters[1 - who].x < f.x ? -1 : 1
      attack(w, who, 'riposte')
      f.safe = 16
      w.freeze = 14
      w.events.push({ type: 'counter', x: f.x, y: f.y - 50, who })
      return
    }
    if (own.armor && live && damage < 9) {
      f.damage = Math.min(999, f.damage + damage * POWER)
      w.freeze = 3
      w.events.push({ type: 'armor', x, y, who })
      return
    }
  }
  if (f.state === 'shield') {
    f.shield -= damage * 1.4
    f.vx = dir * (3 + damage * 0.4)
    w.freeze = 4
    w.events.push({ type: 'block', x, y, who })
    if (f.shield <= 0) breakShield(w, who)
    return
  }
  const dealt = damage * POWER * (m.free ? ULT.damage : 1) * (w.fighters[1 - who].blaze > 0 ? BLAZE : 1)
  f.damage = Math.min(999, f.damage + dealt)
  // 当てても、当てられてもたまる。奥義自体ではたまらない
  const from = w.fighters[1 - who]
  if (!m.free) from.gauge = Math.min(100, from.gauge + damage * GAIN.hit)
  f.gauge = Math.min(100, f.gauge + damage * GAIN.hurt)
  const speed = ((launchSpeed(m.kb, m.grow, f.damage, power) * 2) / (1 + KINDS[f.kind].weight)) * (m.free && m.grow > 0 ? ULT.launch : 1)
  let angle = (m.angle * Math.PI) / 180
  if (angle < 0 && f.ground) angle = -angle // 床の上で下に打たれたら、上へはねる
  f.vx = Math.cos(angle) * speed * dir
  f.vy = -Math.sin(angle) * speed
  if (f.vy < 0) f.ground = null
  f.face = dir > 0 ? -1 : 1
  set(f, 'hurt', Math.round(8 + speed * 1.7))
  w.freeze = Math.min(14, Math.round(3 + speed * 0.4))
  w.events.push({ type: 'hit', x, y, damage: dealt, speed, who })
  // 奥義のとどめは、長く止めて見せる
  if (m.free && speed > 9) {
    w.freeze = 24
    w.events.push({ type: 'finish', x, y, who })
  }
}

function overlap(f: Fighter, x: number, y: number, width: number, height: number) {
  const { body } = KINDS[f.kind]
  return x < f.x + body.half && x + width > f.x - body.half && y < f.y && y + height > f.y - body.height
}

const hittable = (f: Fighter) => f.state !== 'gone' && f.safe <= 0

function collide(w: World) {
  // 同時に当たったら相打ちになるように、先に全部調べてから反映する
  const hits: (() => void)[] = []
  w.fighters.forEach((f, who) => {
    if (f.state !== 'attack' || f.hit) return
    const m = move(f.kind, f.move)
    const diving = !!m.dive && f.vy > 18
    if (m.counter || f.t < m.start || (f.t >= m.start + m.active && !diving)) return
    const other = w.fighters[1 - who]
    const [bx, by, bw, bh] = m.box
    const x = f.face > 0 ? f.x + bx : f.x - bx - bw
    if (!bw || !hittable(other) || !overlap(other, x, f.y + by, bw, bh)) return
    const dir = m.both ? Math.sign(other.x - f.x) || f.face : f.face
    const { power } = f
    if (m.grab) {
      f.hit = true
      if (other.state === 'held' || other.state === 'attack' && other.move === 'throw') return
      hits.push(() => {
        set(other, 'held')
        other.ground = null
        attack(w, who, 'throw')
        w.events.push({ type: 'grab', x: other.x, y: other.y - 45, who })
      })
      return
    }
    if (m.multi) {
      const k = f.t - m.start
      if (k % m.multi) return
      // 途中の当たりは引き寄せ、最後だけ飛ばす
      if (k + m.multi < m.active) {
        const link: Move = { ...m, kb: 2.6, grow: 0, angle: 78 }
        hits.push(() => strike(w, 1 - who, link, power, dir, other.x, other.y - 48))
        return
      }
    }
    f.hit = true
    hits.push(() => strike(w, 1 - who, m, power, dir, (f.x + other.x) / 2 + dir * 14, other.y - 48))
  })

  const walls = w.shots.filter((s) => s.kind === 'wall' && s.age > 4)
  w.shots = w.shots.filter((s) => {
    if (++s.age < 0) return true
    if (s.age === 0) w.events.push({ type: 'spawn', kind: s.kind, x: s.x, y: s.y, who: s.owner })
    const target = 1 - s.owner
    const other = w.fighters[target]
    s.x += s.vx
    s.y += s.vy
    s.vy += s.gravity
    const mine = w.fighters[s.owner]
    if (s.kind === 'tessen') {
      // 途中で折り返し、持ち主の手もとへ戻る
      if (s.age < 20) s.vx *= 0.93
      else {
        if (s.age === 20) s.spent = false
        const [hx, hy] = [mine.x - s.x, mine.y - 54 - s.y]
        const d = Math.hypot(hx, hy) || 1
        const v = Math.min(17, (s.age - 20) * 0.9)
        s.vx = (hx / d) * v
        s.vy = (hy / d) * v
        if (d < 30 || mine.state === 'gone') return false
      }
    } else if (s.kind === 'wisp' && s.w < 40) {
      const d = Math.hypot(other.x - s.x, other.y - 48 - s.y) || 1
      if (other.state !== 'gone' && s.age > 14) {
        s.vx += ((other.x - s.x) / d) * 0.17
        s.vy += ((other.y - 48 - s.y) / d) * 0.17
      }
      const v = Math.hypot(s.vx, s.vy)
      if (v > 4.6) {
        s.vx *= 4.6 / v
        s.vy *= 4.6 / v
      }
    } else if ((s.kind === 'gale' || s.kind === 'tornado') && other.state !== 'gone' && other.safe <= 0 && Math.abs(other.x - s.x) < s.w + 90 && Math.abs(other.y - s.y) < s.h + 60) {
      other.x += Math.sign(s.x - other.x) * Math.min(s.kind === 'gale' ? 5 : 2, Math.abs(s.x - other.x))
    }
    if (s.kind === 'hammer' && !s.spent) {
      // 影が出てから、空の大槌が落ちる
      if (s.age > 26) s.vy = 62
      if (s.y >= -90) {
        s.y = -90
        s.vy = 0
        s.spent = true
        w.freeze = 10
        w.events.push({ type: 'slam', x: s.x, y: 0, who: s.owner })
        // 真下は大ダメージ、屋根の上にいれば衝撃が届く
        if (hittable(other)) {
          const under = Math.abs(other.x - s.x) < s.w + 30 && other.y > -230
          if (under) hits.push(() => strike(w, target, s.move, 1, Math.sign(other.x - s.x) || 1, other.x, other.y - 40))
          else if (other.ground && !other.ground.thin) hits.push(() => strike(w, target, { ...s.move, damage: 13, kb: 7, grow: 5 }, 1, Math.sign(other.x - s.x), other.x, other.y - 30))
        }
      }
      return true
    }
    if (s.spent && s.kind !== 'tessen') return s.age < s.life
    if (s.kind === 'trap' && s.age > 18 && other.state !== 'gone' && Math.abs(other.x - s.x) < 150 && Math.abs(other.y - s.y) < 90)
      other.x += Math.sign(s.x - other.x) * Math.min(1.9, Math.abs(s.x - other.x)) // 渦に引き込む
    if (s.kind === 'wave' && Math.abs(s.x) > FLOOR && s.y > -60) return false
    if (s.kind === 'arrow' && w.shots.some((p) => p.owner !== s.owner && (p.kind === 'tessen' || p.kind === 'tornado') && p.age > 0 && Math.abs(p.x - s.x) < p.w + s.w + 14 && Math.abs(p.y - s.y) < p.h + s.h + 14)) return false // 風が矢を払う
    if (s.kind === 'arrow' && other.kind === 'hayate' && other.state === 'attack' && other.move === 'rush' && Math.abs(other.x - s.x) < 80 && Math.abs(other.y - 48 - s.y) < 70) return false
    // 岩壁は、相手の飛び道具を止める
    if ((s.kind === 'arrow' || s.kind === 'wave' || s.kind === 'tessen' || s.kind === 'wisp' || s.kind === 'tornado') && walls.some((p) => p.owner !== s.owner && Math.abs(p.x - s.x) < p.w + s.w && Math.abs(p.y - s.y) < p.h + s.h)) {
      w.events.push({ type: 'block', x: s.x, y: s.y, who: target })
      return false
    }
    const ready = s.kind === 'trap' ? s.age > 18 : s.kind === 'wall' ? s.age < 9 : s.kind === 'clone' ? s.age > 9 : s.kind === 'maw' ? s.age > 12 : s.every ? s.age % s.every === 1 : !s.spent
    if (ready && hittable(other) && other.state !== 'held' && overlap(other, s.x - s.w, s.y - s.h, s.w * 2, s.h * 2)) {
      const away = Math.sign(other.x - s.x) || 1
      const dir = s.kind === 'arrow' && Math.abs(s.vx) > 3 ? Math.sign(s.vx) : s.kind === 'wave' ? Math.sign(s.vx) : away
      if (s.every) {
        // 巻き込んでいる間は小さく何度も当て、最後に飛ばす
        const last = s.age + s.every >= s.life - (s.kind === 'tornado' ? s.life * 0.45 : 0)
        const m = last ? { ...s.move, damage: s.move.damage * (s.kind === 'gale' ? 4 : 2.2) } : { ...s.move, kb: 2.6, grow: 0, angle: 84 }
        hits.push(() => strike(w, target, m, s.power, dir, other.x, other.y - 48))
        if (last && s.kind === 'tornado') return false
        return true
      }
      hits.push(() => strike(w, target, s.move, s.power, dir, other.x, other.y - 48))
      if (s.kind === 'tessen' || s.kind === 'maw') {
        s.spent = true
        return true
      }
      if (s.kind !== 'wall' && s.kind !== 'spear') return false
      s.spent = true
    }
    if (s.kind === 'tornado' && Math.abs(s.x) > FLOOR && s.y > -70) return false
    // 矢は、屋根に刺さって消える
    if ((s.kind === 'arrow' || s.kind === 'rain') && s.vy > 0 && s.y > 0 && Math.abs(s.x) < FLOOR) return false
    if (s.kind === 'spear' && s.y > -60 && Math.abs(s.x) < FLOOR) {
      s.y = -60
      s.vy = 0
    }
    return s.age < s.life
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
    w.freeze = 16
  })
  if (a.stocks <= 0 && b.stocks <= 0) return startSudden(w)
  if (a.stocks <= 0) return finish(w, 1)
  if (b.stocks <= 0) return finish(w, 0)

  w.fighters.forEach((f, who) => {
    if (f.state !== 'gone' || ++f.t < 70) return
    const { stocks, gauge } = f
    Object.assign(f, fighter(f.kind, who ? 150 : -150, who ? -1 : 1), { stocks, gauge, y: -420, safe: 130, prev: f.prev })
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
  if (w.cutin || w.freeze > 0) {
    if (w.cutin) {
      if (++w.cutin.t >= CUTIN) w.cutin = null
    } else w.freeze--
    // 止まっている間に押したボタンも受け付ける
    w.fighters.forEach((f, i) => {
      for (const key of KEYS) if (inputs[i][key] && !f.prev[key]) f.buffer[key] = key === 'ult' ? 36 : 7
      f.prev = { ...inputs[i] }
    })
    return
  }
  w.clock++
  moveBoards(w.stage, w.plats, w.clock)
  for (const who of [0, 1]) {
    if (w.fighters[who].state === 'gone') continue
    control(w, who, inputs[who])
    travel(w, who)
  }
  collide(w)
  judge(w)
}
