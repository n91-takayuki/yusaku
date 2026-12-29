// 3D の試合のルール。舞台の上を前後左右に自由に動ける。
// 技の時間や威力は 2D と同じ表（kinds.ts）を使い、位置と向きだけを立体で計算する。
// 座標：x と z が床、y は 2D と同じで上がマイナス。向き yaw は (sin, cos) が前
import { KINDS, move, type KindName } from './kinds'
import type { Move, MoveName } from './moves'
import { BLAZE, CUTIN, ULT, fighter, FULL_CHARGE, idle, KEYS, launchSpeed, POWER, RULES, set, type Fighter, type Input, type Platform, type Shot, type ShotKind, type World } from './sim'
import type { StageName } from './stages'

export const ARENA = 830 // 床の広さの半分
export const BLAST3 = { side: 2000, top: -1900, bottom: 700 }
/** 広い床に合わせた、2D からの倍率：走る速さ / 突進 / 飛び道具の速さ / 飛ばす力 */
export const SCALE = { walk: 1.34, dash: 1.38, shot: 1.35, launch: 2.12 }

export interface Fighter3 extends Fighter {
  z: number
  vz: number
  yaw: number
  chain?: number // 続けて当てている数
  chainLeft?: number // 連撃がとぎれるまで
  chase?: number // 追撃ダッシュを出せる残り
  tired?: number // 高いダメージで飛ばされ、床へ戻りにくい残り
}
export interface Shot3 extends Shot {
  z: number
  vz: number
  yaw: number
  ring?: number // 広がる衝撃波の半径
  from?: MoveName // どの技から出たか
}
export interface World3 extends Omit<World, 'fighters' | 'shots'> {
  fighters: [Fighter3, Fighter3]
  shots: Shot3[]
  tops: Top[]
}
/** 高い足場。下からは通り抜けて乗れる */
export interface Top {
  x: number
  z: number
  y: number
  half: number
}
/** cam はカメラの向き。スティックの上が、その奥になる。way は自動操作が決めた技の向き */
export interface Input3 extends Input {
  cam: number
  way?: Way
}
export type Way = 'none' | 'front' | 'back' | 'side'
export const idle3 = (cam = 0): Input3 => ({ ...idle(), cam })

/** 3D だけの威力の調整。自由に動ける分、離れて戦うキャラは当てにくい */
const TUNE: Record<KindName, number> = { guren: 0.86, gougan: 0.87, shigure: 1.19, hayate: 0.79, yugen: 1.45 }

/** 端での横の飛びの上乗せと、120%以上への奥義の飛ばす力 */
const GAIN3 = { hit: 1.33, hurt: 0.14 } // 奥義ゲージのたまり方
const EDGE = 0.2
const ULTRA = 1.8

/** 矢の通りにくさ */
const SOAK: Partial<Record<KindName, number>> = { gougan: 0.72, yugen: 0.84, guren: 0.9 }

/** 撃破を狙える「わざ」。ダメージのたまった相手ほど、飛ばす力がこの倍率に近づく */
export const FINISH: Record<KindName, Partial<Record<MoveName, number>>> = {
  guren: { riposte: 1.5, rush: 1.45, burst: 1.5, rise: 1.25 },
  gougan: { throw: 1.45, burst: 1.4, rise: 1.45 },
  shigure: { steam: 1.9, burst: 1.7, rush: 1.7 },
  hayate: { rush: 1.5, burst: 1.5, steam: 1.6 },
  yugen: { burst: 1.45, steam: 1.7 },
}
/** 通常技の、とどめの力。多すぎる決まり手をここで抑える */
const PLAIN: Partial<Record<MoveName, number>> = { side: 0.82, airUp: 0.84 }
/** 床の端への近さ。0 が中央、1 が端 */
export const edgeOf = (f: { x: number; z: number }) => Math.max(0, Math.min(1, (Math.max(Math.abs(f.x), Math.abs(f.z)) / ARENA - 0.45) / 0.5))
/** 撃破を狙える相手か。端に近いほど、低いダメージから狙える */
export const ripe = (f: Fighter3) => f.state !== 'gone' && f.damage >= 105 - edgeOf(f) * 25
/** 弱・中・強の境目（飛ぶ速さ） */
export const TIERS = [15, 31] as const
export const CHASE = { window: 46, speed: 38, length: 24 }

/** 舞台ごとの足場。床から跳べる高さと、足場を伝って登る高さを混ぜる */
const TOPS: Record<StageName, Top[]> = {
  // 城：左右対称の、二段の見張り台
  dusk: [
    { x: 470, z: 0, y: -120, half: 120 }, { x: -470, z: 0, y: -120, half: 120 },
    { x: 560, z: 330, y: -235, half: 88 }, { x: -560, z: -330, y: -235, half: 88 },
    { x: 0, z: 520, y: -150, half: 105 }, { x: 0, z: -520, y: -150, half: 105 },
  ],
  // 湖：らせんに登っていく、飛び石
  lake: [
    { x: 420, z: 260, y: -95, half: 100 }, { x: 110, z: 520, y: -170, half: 90 }, { x: -260, z: 440, y: -245, half: 85 },
    { x: -420, z: -260, y: -95, half: 100 }, { x: -110, z: -520, y: -170, half: 90 }, { x: 260, z: -440, y: -245, half: 85 },
    { x: 0, z: 0, y: -320, half: 100 },
  ],
  // 雪：高さのばらばらな、広い段々
  snow: [
    { x: -500, z: 440, y: -110, half: 130 }, { x: -300, z: 540, y: -215, half: 85 },
    { x: 520, z: 80, y: -160, half: 115 }, { x: 440, z: -280, y: -270, half: 90 },
    { x: -60, z: -520, y: -130, half: 115 }, { x: -430, z: -330, y: -200, half: 95 },
  ],
}

const GROUND: Platform = { x: 0, y: 0, half: ARENA, vx: 0, thin: false }
const LEDGE: Platform = { ...GROUND, thin: true }

const make = (kind: KindName, x: number, z: number, yaw: number): Fighter3 => ({ ...fighter(kind, x, 1), z, vz: 0, yaw })
const start = (who: number): [number, number, number] => (who ? [0, 340, Math.PI] : [0, -340, 0])

export function createWorld3(kinds: [KindName, KindName] = ['guren', 'guren'], stage: StageName = 'dusk'): World3 {
  const w: World3 = {
    stage, phase: 'ready', wait: 150, time: RULES.seconds * 60, sudden: false, clock: 0, cutin: null, freeze: 0,
    fighters: [make(kinds[0], ...start(0)), make(kinds[1], ...start(1))],
    plats: [GROUND], tops: TOPS[stage].map((t) => ({ ...t })), shots: [], events: [], winner: null,
  }
  for (const f of w.fighters) f.ground = GROUND
  return w
}

export const onRoof = (p: { x: number; z: number }, margin = 0) => Math.abs(p.x) < ARENA + margin && Math.abs(p.z) < ARENA + margin
const angleTo = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z)
export const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(b.x - a.x, b.z - a.z)
const turn = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k

/** スティックを、床の上の向きに直す */
export function walkOf(i: Input3): [number, number] {
  const size = Math.hypot(i.x, i.y)
  if (size < 0.2) return [0, 0]
  const k = size > 1 ? 1 / size : 1
  const [s, c] = [Math.sin(i.cam), Math.cos(i.cam)]
  return [(-i.y * s - i.x * c) * k, (-i.y * c + i.x * s) * k]
}

function begin(w: World3, who: number, name: MoveName) {
  const f = w.fighters[who]
  Object.assign(f, { move: name, power: 1, hit: false })
  if (move(f.kind, name).charge) set(f, 'charge')
  else {
    set(f, 'attack')
    w.events.push({ type: 'swing', move: name, who })
  }
}

/** スティックが、相手に対してどちらへ倒れているか */
function wayOf(f: Fighter3, foe: Fighter3, i: Input3): Way {
  if (i.way) return i.way
  const [x, z] = walkOf(i)
  if (Math.hypot(x, z) < 0.45) return 'none'
  const a = angleTo(f, foe)
  const front = x * Math.sin(a) + z * Math.cos(a)
  return front > 0.5 ? 'front' : front < -0.45 ? 'back' : 'side'
}

function act(w: World3, who: number, input: Input3): boolean {
  const f = w.fighters[who]
  const foe = w.fighters[1 - who]
  // 近くに相手がいれば、そちらを向いて技を出す
  const face = () => {
    if (foe.state !== 'gone' && gap(f, foe) < 1500) f.yaw = angleTo(f, foe)
  }
  if (f.buffer.ult > 0 && f.gauge >= 100) {
    f.buffer.ult = 0
    f.gauge = 0
    f.safe = 26
    f.vx = f.vy = f.vz = 0
    face()
    begin(w, who, 'ult')
    w.cutin = { who, t: 0 }
    w.events.push({ type: 'ult', who })
    return true
  }
  const way = wayOf(f, foe, input)
  if (f.buffer.special > 0) {
    f.buffer.special = 0
    const lost = !f.ground && !onRoof(f)
    if (lost || (!f.ground && way === 'back')) begin(w, who, 'rise')
    else if (way === 'front') {
      if (!f.ground && f.airSpecial) return false
      f.airSpecial = true
      face()
      begin(w, who, 'rush')
    } else {
      face()
      begin(w, who, way === 'none' ? 'steam' : 'burst')
    }
    return true
  }
  if (f.buffer.attack > 0) {
    f.buffer.attack = 0
    face()
    if (f.ground) begin(w, who, way === 'front' ? 'side' : way === 'back' ? 'down' : way === 'side' ? 'up' : 'jab')
    else begin(w, who, way === 'back' ? 'airDown' : foe.y < f.y - 70 ? 'airUp' : 'air')
    return true
  }
  return false
}

function evade(w: World3, who: number, x: number, z: number) {
  const f = w.fighters[who]
  const foe = w.fighters[1 - who]
  if ((f.chase ?? 0) > 0 && foe.state === 'hurt' && gap(f, foe) > 90) {
    f.buffer.dodge = f.chase = 0
    f.dodgeCool = 40
    f.safe = Math.max(f.safe, 6)
    set(f, 'dodge', CHASE.length)
    w.events.push({ type: 'chase', x: f.x, y: f.y, z: f.z, who })
    return
  }
  f.buffer.dodge = 0
  const speed = f.ground ? 18 : 14
  f.vx = x * speed
  f.vz = z * speed
  if (!f.ground) {
    f.airDodge = true
    f.vy = -2
  }
  f.safe = 21
  f.dodgeCool = 40
  set(f, 'dodge', 25)
  w.events.push({ type: 'dodge', x: f.x, y: f.y, z: f.z, who })
}

function release(w: World3, who: number, m: Move) {
  const f = w.fighters[who]
  const foe = w.fighters[1 - who]
  const [sx, sz] = [Math.sin(f.yaw), Math.cos(f.yaw)]
  const put = (kind: ShotKind, ahead: number, y: number, more: Partial<Shot3>) => {
    const s: Shot3 = { kind, x: f.x + sx * ahead, z: f.z + sz * ahead, y, vx: 0, vy: 0, vz: 0, yaw: f.yaw, gravity: 0, w: 20, h: 20, age: 0, life: 60, owner: who, move: m, power: f.power, from: f.move, ...more }
    w.shots.push(s)
    if (s.age === 0) w.events.push({ type: 'spawn', kind, x: s.x, y: s.y, z: s.z, who })
  }
  const y = f.y - 54
  const far = Math.max(60, gap(f, foe))
  const link = (angle: number): Move => ({ ...m, kb: 2.4, grow: 0, angle })
  const inside = (v: number, edge = ARENA - 130) => Math.max(-edge, Math.min(edge, v))
  const speed = 22 * SCALE.shot + (f.power - 1) * 26
  /** 相手の高さに合わせて、まっすぐ射る */
  const arrow = (spread: number, v: number, life: number) => {
    const a = f.yaw + spread
    put('arrow', 44, y, { yaw: a, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: Math.max(-v * 0.7, Math.min(v * 0.7, ((foe.y - 50 - y) / far) * v)), life, w: 24, h: 24, move: { ...m, kb: m.kb * 1.25, grow: m.grow * 1.5 } })
  }
  switch (m.spawn) {
    case 'arrow':
      return arrow(0, speed, 62)
    case 'arrowUp':
      return [-0.12, 0.12].forEach((a) => arrow(a, 21, 52))
    case 'arrowLow':
    case 'arrowDown':
      f.vy = Math.min(f.vy, -4)
      return arrow(0, 21, 52)
    case 'fan':
      return [-0.34, -0.17, 0, 0.17, 0.34].forEach((a) => arrow(a, 20, 52))
    case 'clone':
      f.safe = Math.max(f.safe, 12)
      return put('clone', 0, f.y - 45, { w: 55, h: 60, life: 110 })
    case 'trap':
      w.shots = w.shots.filter((s) => s.owner !== who || s.kind !== 'trap')
      return put('trap', 130, f.ground ? f.y - 12 : -12, { w: 62, h: 40, life: 420 })
    case 'wall':
      w.shots = w.shots.filter((s) => s.owner !== who || s.kind !== 'wall')
      return put('wall', 95, f.y - 58, { w: 70, h: 62, life: 170 })
    case 'waves':
      return put('wave', 0, f.y - 20, { ring: 60, w: 34, h: 40, life: 52 })
    case 'hammer':
      return put('hammer', 0, -1100, { x: inside(foe.x, 600), z: inside(foe.z, 600), w: 290, h: 90, age: -12, life: 100 })
    case 'storm': {
      const [x, z] = [inside(foe.x), inside(foe.z)]
      for (let i = 0; i < 56; i++) {
        const a = i * 2.399
        const d = Math.sqrt(i / 56) * 300
        put('rain', 0, -800, { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, vy: 28, w: 26, h: 34, age: -Math.round(i * 1.1) - 4, life: 32, move: link(80) })
      }
      return put('spear', 0, -700, { x, z, vy: 30, w: 210, h: 90, age: -66, life: 40, move: { ...m, damage: 15 } })
    }
    case 'tessen':
      return put('tessen', 44, y, { vx: sx * 24, vz: sz * 24, w: 34, h: 30, life: 84 })
    case 'tornado':
      return put('tornado', 70, f.y - 62, { vx: sx * 7.6, vz: sz * 7.6, w: 62, h: 70, life: 96, every: 9 })
    case 'gale':
      return put('gale', 0, -170, { x: inside(foe.x), z: inside(foe.z), w: 230, h: 320, age: -6, life: 92, every: 8 })
    case 'wisp': {
      const old = w.shots.filter((s) => s.owner === who && s.kind === 'wisp')
      if (old.length > 2) w.shots.splice(w.shots.indexOf(old[0]), 1)
      return put('wisp', 30, y - 20, { vx: sx * 3, vz: sz * 3, vy: -2, w: 26, h: 26, life: 300 })
    }
    case 'ember':
      for (const s of w.shots) if (s.owner === who && s.kind === 'wisp') Object.assign(s, { w: 120, h: 120, vx: 0, vy: 0, vz: 0, life: s.age + 10, move: { ...m, damage: 7 } })
      return
    case 'parade': {
      // 灯籠が四方から相手へ集まる
      const [x, z] = [inside(foe.x), inside(foe.z)]
      for (let i = 0; i < 30; i++) {
        const a = i * 2.399
        put('ghost', 0, -50 - (i % 4) * 45, { x: x + Math.cos(a) * 620, z: z + Math.sin(a) * 620, vx: -Math.cos(a) * 13, vz: -Math.sin(a) * 13, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), w: 36, h: 34, age: -Math.round(i * 2) - 2, life: 92, move: link(82) })
      }
      return put('maw', 0, -150, { x, z, w: 230, h: 230, age: -76, life: 44, move: { ...m, damage: 15 } })
    }
  }
}

function control(w: World3, who: number, input: Input3) {
  const f = w.fighters[who]
  const foe = w.fighters[1 - who]
  const k = KINDS[f.kind]
  // 剛巌は、広い床でも間合いを詰められるように少し速くする
  const quick = (f.blaze > 0 ? 1.25 : 1) * SCALE.walk * (f.kind === 'gougan' ? 1.2 : 1)
  if (f.blaze > 0) f.blaze--
  for (const key of KEYS) {
    if (input[key] && !f.prev[key]) f.buffer[key] = key === 'ult' ? 36 : 7
    else if (f.buffer[key] > 0) f.buffer[key]--
  }
  const [mx, mz] = walkOf(input)
  const moving = Math.hypot(mx, mz) > 0.1
  let want: number | null = 0 // 進みたい速さ。null なら慣性のまま
  let grip = f.ground ? 0.2 : 0.08
  const [sx, sz] = [Math.sin(f.yaw), Math.cos(f.yaw)]

  switch (f.state) {
    case 'free':
    case 'helpless':
      want = (f.ground ? k.run : k.air * ((f.tired ?? 0) > 0 ? 0.62 : 1)) * quick
      if (f.state === 'helpless') {
        if (f.ground) set(f, 'free')
        break
      }
      if (moving) f.yaw = turn(f.yaw, Math.atan2(mx, mz), f.ground ? 0.26 : 0.12)
      if (act(w, who, input)) break
      if (f.buffer.dodge > 0 && ((f.chase ?? 0) > 0 || (f.dodgeCool <= 0 && (f.ground || !f.airDodge)))) evade(w, who, moving ? mx : -sx * 0.8, moving ? mz : -sz * 0.8)
      else if (f.buffer.jump > 0 && (f.ground || f.jumps > 0)) {
        if (!f.ground) f.jumps--
        f.buffer.jump = 0
        f.ground = null
        f.vy = -k.jump
        w.events.push({ type: 'jump', x: f.x, y: f.y, z: f.z, who })
      } else if (input.shield && f.ground && f.shield > 5) {
        f.yaw = angleTo(f, foe)
        set(f, 'shield')
      }
      break
    case 'shield':
      f.shield -= 0.12
      if (f.shield <= 0) crack(w, who)
      else if (f.dodgeCool <= 0 && f.buffer.dodge > 0) evade(w, who, moving ? mx : -sx * 0.8, moving ? mz : -sz * 0.8)
      else if (f.buffer.jump > 0 || (!input.shield && f.t > 6)) set(f, 'free')
      break
    case 'dodge':
      grip = 0.05
      if (f.length === CHASE.length) {
        // 追撃ダッシュ：飛んでいく相手に、空中まで追いつく
        const [ax, ay, az] = [foe.x - f.x, foe.y - f.y, foe.z - f.z]
        const far = Math.hypot(ax, ay, az)
        const inside = Math.max(Math.abs(f.x), Math.abs(f.z)) < ARENA + 60
        if (far < 105 || !inside || foe.state === 'gone') {
          f.vx = f.vx * 0.3 + foe.vx * 0.5
          f.vz = f.vz * 0.3 + foe.vz * 0.5
          f.vy = Math.max(-9, Math.min(1, foe.vy * 0.6))
          if (!inside) f.vx = f.vz = 0
          f.jumps = Math.max(1, f.jumps)
          f.airSpecial = false
          set(f, 'free')
          break
        }
        want = null
        f.yaw = angleTo(f, foe)
        f.vx = (ax / far) * CHASE.speed
        f.vz = (az / far) * CHASE.speed
        f.vy = (ay / far) * CHASE.speed
        if (ay < -10) f.ground = null
      }
      if (f.t >= f.length) set(f, 'free')
      break
    case 'charge': {
      if (foe.state !== 'gone' && gap(f, foe) < 1500) f.yaw = turn(f.yaw, angleTo(f, foe), 0.15)
      if (f.t >= 3 && (!input.attack || f.t >= FULL_CHARGE)) {
        f.power = 1 + 0.5 * Math.max(0, Math.min(1, (f.t - 8) / (FULL_CHARGE - 8)))
        set(f, 'attack')
        w.events.push({ type: 'swing', move: f.move, who })
      }
      break
    }
    case 'attack': {
      const m = move(f.kind, f.move)
      const live = f.t >= m.start && f.t < m.start + m.active
      if (!f.ground) want = k.air * SCALE.walk
      if (f.move === 'ult') {
        want = 0
        f.vy = Math.min(f.vy, 0.4)
      } else if (m.dash) {
        want = null
        const v = f.t < m.start ? 0 : live ? m.dash * SCALE.dash : null
        if (v === null) {
          f.vx *= 0.85
          f.vz *= 0.85
        } else {
          f.vx = sx * v
          f.vz = sz * v
        }
        if (live || f.t < m.start) f.vy = Math.min(f.vy, 0.6)
      } else if (f.move === 'rise') {
        want = 9.5
        if (f.t < m.start) f.vy = Math.min(f.vy, 1)
        if (f.t === m.start) {
          f.ground = null
          f.vy = -m.lift! * ((f.tired ?? 0) > 0 ? 0.86 : 1)
        }
      } else if (f.ground && live && ['jab', 'side'].includes(f.move) && gap(f, foe) > 80 && !m.spawn) {
        // 踏み込んで斬る
        want = null
        f.vx = sx * 8.5
        f.vz = sz * 8.5
      }
      if (m.spawn && f.t === m.start) release(w, who, m)
      if (m.buff && f.t === m.start) f.blaze = m.buff
      if (m.vanish && f.t < m.start + m.active) f.safe = Math.max(f.safe, 2)
      if (m.behind && f.t === m.start - 3) {
        const d = gap(f, foe)
        const there = d < 820 && Math.abs(foe.y - f.y) < 260 && foe.state !== 'gone'
        const a = angleTo(f, foe)
        const ahead = there ? d + 78 : 340
        const from = there ? a : f.yaw
        f.x += Math.sin(from) * ahead
        f.z += Math.cos(from) * ahead
        if (onRoof(foe) || f.ground) {
          f.x = Math.max(-ARENA + 14, Math.min(ARENA - 14, f.x))
          f.z = Math.max(-ARENA + 14, Math.min(ARENA - 14, f.z))
        }
        if (there) {
          f.y = Math.min(foe.y, f.ground ? foe.y : 0)
          if (f.y < -4) f.ground = null
          f.yaw = angleTo(f, foe)
        }
        f.vx = f.vy = f.vz = 0
        f.safe = Math.max(f.safe, 6)
        w.events.push({ type: 'dodge', x: f.x, y: f.y, z: f.z, who })
      }
      if (f.move === 'rush' && f.kind === 'guren' && live && f.ground && f.t % 4 === 0)
        w.shots.push({ kind: 'fire', x: f.x - sx * 30, z: f.z - sz * 30, y: f.y - 14, vx: 0, vy: 0, vz: 0, yaw: 0, gravity: 0, w: 26, h: 20, age: 0, life: 90, owner: who, move: { ...m, damage: 1.5, kb: 2.5, grow: 0.5, angle: 80 }, power: 1, from: 'rush' })
      if (f.move === 'throw') {
        want = 0
        if (foe.state === 'held') {
          const up = Math.min(1, f.t / 12)
          foe.x = f.x + sx * 40 * (1 - up)
          foe.z = f.z + sz * 40 * (1 - up)
          foe.y = f.y - 112 * up
          foe.vx = foe.vy = foe.vz = 0
          if (f.t >= m.start) {
            set(foe, 'free')
            strike(w, 1 - who, m, 1, sx, sz, 'throw')
          }
        }
      }
      if (m.dive && f.t >= m.start + m.active && !f.ground && onRoof(f) && f.y < 0 && f.t < 200) {
        want = null
        f.vx *= 0.6
        f.vz *= 0.6
        f.vy = m.dive
        if (f.t === m.start + m.active) f.hit = false
        break
      }
      // 当てたあとは、すきを消して追撃ダッシュへつなげる
      if (f.hit && (f.chase ?? 0) > 0 && f.buffer.dodge > 0 && f.move !== 'ult' && foe.state === 'hurt') {
        evade(w, who, 0, 0)
        break
      }
      if (f.t >= m.start + m.active + m.end) set(f, f.move === 'rise' && !f.ground && !m.drift ? 'helpless' : 'free')
      break
    }
    case 'hurt':
      want = null
      f.vx = f.vx * 0.983 + mx * 0.08
      f.vz = f.vz * 0.983 + mz * 0.08
      if (f.t >= f.length) set(f, 'free')
      break
    case 'held': {
      want = null
      if (foe.state !== 'attack' || foe.move !== 'throw') set(f, 'free')
      break
    }
    case 'dizzy':
      if (f.t >= f.length) set(f, 'free')
  }
  if (want !== null) {
    f.vx += (mx * want - f.vx) * grip
    f.vz += (mz * want - f.vz) * grip
  }
  const hurt = f.state === 'hurt'
  if (!f.ground && f.state !== 'held') {
    f.vy += hurt ? 0.45 : k.gravity
    if (!hurt && !(f.state === 'attack' && f.vy > 18) && f.vy > k.fall) f.vy = k.fall
  }
  if (f.state !== 'shield') f.shield = Math.min(50, f.shield + 0.08)
  for (const key of ['safe', 'cool', 'dodgeCool'] as const) if (f[key] > 0) f[key]--
  if ((f.chainLeft ?? 0) > 0 && --f.chainLeft! === 0) f.chain = 0
  if ((f.chase ?? 0) > 0) f.chase!--
  if ((f.tired ?? 0) > 0) f.tired!--
  f.t++
  f.prev = { ...input }
}

function land(w: World3, who: number, y: number, on: Platform) {
  const f = w.fighters[who]
  f.y = y
  if (f.state === 'hurt' && f.vy > 9) {
    f.vy *= -0.6
    w.events.push({ type: 'land', x: f.x, y, z: f.z, who })
    return
  }
  if (f.state === 'attack' && f.move === 'rise' && f.vy > 18) {
    w.freeze = 5
    w.events.push({ type: 'slam', x: f.x, y, z: f.z, who })
    f.t = 900
  }
  Object.assign(f, { vy: 0, ground: on, jumps: KINDS[f.kind].airJumps, airSpecial: false, airDodge: false })
  if (f.state === 'helpless' || (f.state === 'attack' && (f.move.startsWith('air') || f.move === 'rise'))) set(f, 'free')
  w.events.push({ type: 'land', x: f.x, y, z: f.z, who })
}

function travel(w: World3, who: number) {
  const f = w.fighters[who]
  if (f.state === 'held') return
  const before = f.y
  const from = onRoof(f, 10)
  f.x += f.vx
  f.z += f.vz
  // 自分の技で、床の外へ飛び出さないようにする
  if (f.state === 'attack' && f.ground && from) {
    f.x = Math.max(-ARENA, Math.min(ARENA, f.x))
    f.z = Math.max(-ARENA, Math.min(ARENA, f.z))
  }
  const over = (t: Top) => Math.abs(f.x - t.x) < t.half + 12 && Math.abs(f.z - t.z) < t.half + 12
  if (f.ground) {
    const still = f.ground.thin ? w.tops.some((t) => t.y === f.y && over(t)) : onRoof(f, 10)
    if (!still) f.ground = null
    return
  }
  f.y += f.vy
  if (f.vy < 0) return
  for (const t of w.tops) if (over(t) && before <= t.y + 1 && f.y >= t.y) return land(w, who, t.y, LEDGE)
  if (onRoof(f, 10) && before <= 1 && f.y >= 0) land(w, who, 0, GROUND)
}

function crack(w: World3, who: number) {
  const f = w.fighters[who]
  f.shield = 25
  set(f, 'dizzy', 130)
  w.events.push({ type: 'break', x: f.x, y: f.y - 45, z: f.z, who })
}

/** (dx, dz) は飛ばす向き */
function strike(w: World3, who: number, m: Move, power: number, dx: number, dz: number, by: MoveName) {
  const f = w.fighters[who]
  const from = w.fighters[1 - who]
  const damage = m.damage * power * TUNE[from.kind]
  const at = { x: f.x, y: f.y - 50, z: f.z }
  const size = Math.hypot(dx, dz) || 1
  dx /= size
  dz /= size
  const ultra = !!m.free
  if (f.state === 'attack') {
    const own = move(f.kind, f.move)
    const live = f.t < own.start + own.active
    if (own.counter && live && f.t >= own.start && !m.grab && !m.free) {
      f.yaw = angleTo(f, from)
      begin(w, who, 'riposte')
      f.safe = 16
      w.freeze = 14
      w.events.push({ type: 'counter', ...at, who })
      return
    }
    if (own.armor && live && damage < 9) {
      f.damage = Math.min(999, f.damage + damage * POWER)
      w.freeze = 3
      w.events.push({ type: 'armor', ...at, who })
      return
    }
  }
  if (f.state === 'shield') {
    f.shield -= damage * 1.4
    f.vx = dx * (3 + damage * 0.4)
    f.vz = dz * (3 + damage * 0.4)
    w.freeze = 4
    w.events.push({ type: 'block', ...at, who })
    if (f.shield <= 0) crack(w, who)
    return
  }
  const dealt = damage * POWER * (m.free ? ULT.damage : 1) * (from.blaze > 0 ? BLAZE : 1)
  f.damage = Math.min(999, f.damage + dealt)
  // 開始45秒までは、奥義ゲージが満タンにならない
  const full = w.sudden || w.time < (RULES.seconds - 45) * 60 ? 100 : 99
  if (!m.free) from.gauge = Math.max(from.gauge, Math.min(full, from.gauge + damage * GAIN3.hit))
  f.gauge = Math.max(f.gauge, Math.min(full, f.gauge + damage * GAIN3.hurt))
  // 疾風は手数が多いので、3D では飛ばす力を少し抑える
  // 端に追いつめて外へ飛ばすほど、強く飛ぶ
  const outward = Math.abs(f.x) > Math.abs(f.z) ? dx * Math.sign(f.x) : dz * Math.sign(f.z)
  const corner = 1 + edgeOf(f) * Math.max(0, outward) * EDGE
  const late = Math.max(0, Math.min(1, (f.damage - 70) / 55))
  const kill = m.grow > 0 && !ultra ? 1 + ((FINISH[from.kind][by] ?? PLAIN[by] ?? 1) - 1) * late : 1
  // 奥義は、120%をこえた相手には決め手になる
  const last = ultra && m.grow > 0 ? ULT.launch + (ULTRA - ULT.launch) * Math.max(0, Math.min(1, (f.damage - 96) / 24)) : 1
  const speed = kill * ((launchSpeed(m.kb, m.grow, f.damage, power) * 2) / (1 + KINDS[f.kind].weight)) * (from.kind === 'hayate' ? 0.84 : 1) * (m.grow > 0 ? SCALE.launch : 1) * last
  let angle = (m.angle * Math.PI) / 180
  if (angle < 0 && f.ground) angle = -angle
  // 広い床では、上より横へ飛ばすほうを強くする
  const flat = Math.cos(angle) * speed * (m.grow > 0 ? 1.22 * corner : 1)
  f.vx = dx * flat
  f.vz = dz * flat
  f.vy = -Math.sin(angle) * speed
  if (f.vy < 0) f.ground = null
  f.yaw = Math.atan2(-dx, -dz)
  set(f, 'hurt', Math.round(8 + speed * 1.7))
  const tier = speed < TIERS[0] ? 0 : speed < TIERS[1] ? 1 : 2
  const fatal = tier > 0 && flies(f)
  // 弱は軽く、強は一瞬止めてから、一気に飛ばす
  w.freeze = fatal ? 30 : [2, 7, 16][tier]
  if (f.damage >= 90 && tier > 0) f.tired = 110
  from.chain = (from.chainLeft ?? 0) > 0 ? (from.chain ?? 0) + 1 : 1
  from.chainLeft = 70
  f.chain = f.chainLeft = 0
  if (tier > 0 && !ultra) from.chase = CHASE.window + w.freeze
  w.events.push({ type: 'hit', ...at, damage: dealt, speed, who, by, tier, chain: from.chain, fatal })
  if (m.free && speed > 9) {
    w.freeze = 24
    w.events.push({ type: 'finish', ...at, who })
  }
}

/** このまま飛ぶと、撃破になるか */
function flies(f: Fighter3) {
  let { x, y, z, vx, vy, vz } = f
  for (let t = 0; t < f.length; t++) {
    vx *= 0.983
    vz *= 0.983
    vy += 0.45
    x += vx
    y += vy
    z += vz
    if (Math.hypot(x, z) > BLAST3.side || y < BLAST3.top) return true
    if (vy > 0 && y >= 0 && onRoof({ x, z }, 10)) return false
  }
  return false
}

const hittable = (f: Fighter3) => f.state !== 'gone' && f.state !== 'held' && f.safe <= 0

/** 技の当たり。2D の箱を、前後の長さ・横幅・高さに読みかえる */
function reaches(f: Fighter3, m: Move, foe: Fighter3) {
  const [bx, by, bw, bh] = m.box
  if (!bw) return false
  const { body } = KINDS[foe.kind]
  if (foe.y - body.height > f.y + by + bh || foe.y < f.y + by) return false
  const [dx, dz] = [foe.x - f.x, foe.z - f.z]
  const d = Math.hypot(dx, dz)
  if (m.both) return d < Math.max(-bx, bx + bw) + body.half
  const ahead = dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw)
  const aside = Math.abs(dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw))
  return ahead > bx - body.half && ahead < bx + bw + body.half && aside < (m.free ? 210 : 46) + body.half
}

function collide(w: World3) {
  const hits: (() => void)[] = []
  w.fighters.forEach((f, who) => {
    if (f.state !== 'attack' || f.hit) return
    const m = move(f.kind, f.move)
    const diving = !!m.dive && f.vy > 18
    if (m.counter || f.t < m.start || (f.t >= m.start + m.active && !diving)) return
    const foe = w.fighters[1 - who]
    if (!hittable(foe) || !reaches(f, m, foe)) return
    const [ox, oz] = [foe.x - f.x, foe.z - f.z]
    const [dx, dz] = m.both ? [ox, oz] : [Math.sin(f.yaw), Math.cos(f.yaw)]
    // 引き寄せる技（影縫い）は、向きの角度が 90 度を超えるので自然に手前へ飛ぶ
    if (m.grab) {
      f.hit = true
      hits.push(() => {
        set(foe, 'held')
        foe.ground = null
        begin(w, who, 'throw')
        w.events.push({ type: 'grab', x: foe.x, y: foe.y - 45, z: foe.z, who })
      })
      return
    }
    const { power } = f
    if (m.multi) {
      const k = f.t - m.start
      if (k % m.multi) return
      if (k + m.multi < m.active) {
        const by = f.move
        hits.push(() => strike(w, 1 - who, { ...m, kb: 2.6, grow: 0, angle: 78 }, power, dx, dz, by))
        return
      }
    }
    f.hit = true
    const by = f.move
    hits.push(() => strike(w, 1 - who, m, power, dx, dz, by))
  })

  const walls = w.shots.filter((s) => s.kind === 'wall' && s.age > 4)
  w.shots = w.shots.filter((s) => {
    if (++s.age < 0) return true
    if (s.age === 0) w.events.push({ type: 'spawn', kind: s.kind, x: s.x, y: s.y, z: s.z, who: s.owner })
    const target = 1 - s.owner
    const foe = w.fighters[target]
    const mine = w.fighters[s.owner]
    s.x += s.vx
    s.y += s.vy
    s.z += s.vz
    const [dx, dz] = [foe.x - s.x, foe.z - s.z]
    const d = Math.hypot(dx, dz)
    const present = foe.state !== 'gone'

    if (s.kind === 'tessen') {
      if (s.age < 22) {
        s.vx *= 0.94
        s.vz *= 0.94
      } else {
        if (s.age === 22) s.spent = false
        const [hx, hy, hz] = [mine.x - s.x, mine.y - 54 - s.y, mine.z - s.z]
        const far = Math.hypot(hx, hy, hz) || 1
        const v = Math.min(27, (s.age - 22) * 1.3)
        Object.assign(s, { vx: (hx / far) * v, vy: (hy / far) * v, vz: (hz / far) * v })
        if (far < 34 || mine.state === 'gone') return false
      }
    } else if (s.kind === 'wisp' && s.w < 60) {
      const dy = foe.y - 48 - s.y
      const far = Math.hypot(dx, dy, dz) || 1
      if (present && s.age > 14) {
        s.vx += (dx / far) * 0.3
        s.vy += (dy / far) * 0.3
        s.vz += (dz / far) * 0.3
      }
      const v = Math.hypot(s.vx, s.vy, s.vz)
      if (v > 7.2) for (const key of ['vx', 'vy', 'vz'] as const) s[key] *= 7.2 / v
    } else if ((s.kind === 'gale' || s.kind === 'tornado' || (s.kind === 'trap' && s.age > 18)) && present && foe.safe <= 0 && d < s.w + 110 && Math.abs(foe.y - s.y) < s.h + 80) {
      const pull = Math.min(d, s.kind === 'gale' ? 6 : 2.2) / (d || 1)
      foe.x -= dx * pull
      foe.z -= dz * pull
    }

    if (s.kind === 'hammer' && !s.spent) {
      if (s.age > 26) s.vy = 62
      if (s.y < -90) return true
      Object.assign(s, { y: -90, vy: 0, spent: true })
      w.freeze = 10
      w.events.push({ type: 'slam', x: s.x, y: 0, z: s.z, who: s.owner })
      if (hittable(foe)) {
        if (d < s.w && foe.y > -260) hits.push(() => strike(w, target, s.move, 1, dx, dz, 'ult'))
        else if (foe.ground && !foe.ground.thin) hits.push(() => strike(w, target, { ...s.move, damage: 13, kb: 7, grow: 5 }, 1, dx, dz, 'ult'))
      }
      return true
    }
    if (s.spent && s.kind !== 'tessen') return s.age < s.life
    if (s.ring !== undefined) {
      // 床を伝わって広がる輪。跳べばよけられる
      s.ring += 12
      if (hittable(foe) && foe.y > s.y - 26 && foe.y < s.y + 60 && Math.abs(d - s.ring) < s.w + 14) {
        hits.push(() => strike(w, target, s.move, s.power, dx, dz, s.from ?? 'burst'))
        s.spent = true
      }
      return s.age < s.life
    }
    if (['arrow', 'tessen', 'wisp', 'tornado'].includes(s.kind) && walls.some((p) => p.owner !== s.owner && gap(p, s) < p.w + s.w * 0.6 && Math.abs(p.y - s.y) < p.h + s.h)) {
      w.events.push({ type: 'block', x: s.x, y: s.y, z: s.z, who: target })
      return false
    }
    // 紅蓮の火走りは、矢を焼き払いながら近づける
    // 剛巌は、つかみに行く間は矢をはじき返す
    if (s.kind === 'arrow' && foe.kind === 'gougan' && foe.state === 'attack' && foe.move === 'rush' && d < 120) return false
    if (s.kind === 'arrow' && foe.kind === 'guren' && foe.state === 'attack' && foe.move === 'rush' && d < 110) return false
    if (s.kind === 'arrow' && w.shots.some((p) => p.owner !== s.owner && p.kind === 'tornado' && p.age > 0 && gap(p, s) < p.w + 40)) return false
    const ready = s.kind === 'trap' ? s.age > 18 : s.kind === 'wall' ? s.age < 9 : s.kind === 'clone' ? s.age > 9 : s.kind === 'maw' ? s.age > 12 : s.every ? s.age % s.every === 1 : !s.spent
    const { body } = KINDS[foe.kind]
    if (ready && hittable(foe) && d < s.w + body.half && s.y - s.h < foe.y && s.y + s.h > foe.y - body.height) {
      const fast = s.kind === 'arrow'
      const [kx, kz] = fast ? [s.vx, s.vz] : [dx, dz]
      if (s.every) {
        const last = s.age + s.every >= s.life - (s.kind === 'tornado' ? s.life * 0.45 : 0)
        const m = last ? { ...s.move, damage: s.move.damage * (s.kind === 'gale' ? 4 : 2.2) } : { ...s.move, kb: 2.6, grow: 0, angle: 84 }
        hits.push(() => strike(w, target, m, s.power, kx, kz, s.from ?? 'burst'))
        return !(last && s.kind === 'tornado')
      }
      // 矢は、岩の体の剛巌と、煙の体の幽玄には通りにくい
      const soak = fast ? (SOAK[foe.kind] ?? 1) : 1
      hits.push(() => strike(w, target, soak === 1 ? s.move : { ...s.move, damage: s.move.damage * soak, kb: s.move.kb * soak, grow: s.move.grow * soak }, s.power, kx, kz, s.from ?? 'burst'))
      if (!['wall', 'spear', 'tessen', 'maw'].includes(s.kind)) return false
      s.spent = true
      return true
    }
    if ((s.kind === 'arrow' || s.kind === 'rain') && s.vy > 0 && s.y > 0 && onRoof(s)) return false
    if (s.kind === 'spear' && s.y > -60) Object.assign(s, { y: -60, vy: 0 })
    return s.age < s.life
  })
  for (const apply of hits) apply()

  // 体どうしが重ならないように、少し押し合う
  const [a, b] = w.fighters
  if (a.state !== 'gone' && b.state !== 'gone' && a.state !== 'held' && b.state !== 'held' && Math.abs(a.y - b.y) < 70) {
    const d = gap(a, b)
    const least = KINDS[a.kind].body.half + KINDS[b.kind].body.half - 8
    if (d < least) {
      const push = (least - d) * 0.25
      const [nx, nz] = d ? [(b.x - a.x) / d, (b.z - a.z) / d] : [0, 1]
      a.x -= nx * push
      a.z -= nz * push
      b.x += nx * push
      b.z += nz * push
    }
  }
}

function finish(w: World3, winner: 0 | 1) {
  w.phase = 'over'
  w.winner = winner
  w.events.push({ type: 'over' })
}
function sudden(w: World3) {
  Object.assign(w, { sudden: true, phase: 'ready', wait: 120, shots: [] })
  w.fighters.forEach((f, i) => Object.assign(f, make(f.kind, ...start(i)), { stocks: 1, damage: RULES.suddenDamage, ground: GROUND }))
  w.events.push({ type: 'sudden' })
}

function judge(w: World3) {
  const [a, b] = w.fighters
  const out = w.fighters.map((f) => f.state !== 'gone' && (Math.hypot(f.x, f.z) > BLAST3.side || f.y > BLAST3.bottom || (f.y < BLAST3.top && f.state === 'hurt')))
  w.fighters.forEach((f, who) => {
    if (!out[who]) return
    f.stocks--
    w.events.push({ type: 'ko', x: f.x, y: f.y, z: f.z, who })
    set(f, 'gone')
    f.vx = f.vy = f.vz = 0
    w.freeze = 16
  })
  if (a.stocks <= 0 && b.stocks <= 0) return sudden(w)
  if (a.stocks <= 0) return finish(w, 1)
  if (b.stocks <= 0) return finish(w, 0)
  w.fighters.forEach((f, who) => {
    if (f.state !== 'gone' || ++f.t < 70) return
    const { stocks, gauge, prev } = f
    Object.assign(f, make(f.kind, who ? 90 : -90, 0, who ? Math.PI : 0), { stocks, gauge, prev, y: -460, safe: 130 })
  })
  if (w.sudden || --w.time > 0) return
  const [da, db] = [Math.floor(a.damage), Math.floor(b.damage)]
  if (a.stocks !== b.stocks) finish(w, a.stocks > b.stocks ? 0 : 1)
  else if (da !== db) finish(w, da < db ? 0 : 1)
  else sudden(w)
}

/** 1/60 秒すすめる */
export function step3(w: World3, inputs: [Input3, Input3]) {
  w.events = []
  if (w.phase === 'over') return
  if (w.phase === 'ready') {
    w.fighters.forEach((f, i) => (f.prev = { ...inputs[i] }))
    if (--w.wait <= 0) {
      w.phase = 'play'
      w.events.push({ type: 'go' })
    }
    return
  }
  if (w.cutin || w.freeze > 0) {
    if (!w.cutin) w.freeze--
    else if (++w.cutin.t >= CUTIN) w.cutin = null
    w.fighters.forEach((f, i) => {
      for (const key of KEYS) if (inputs[i][key] && !f.prev[key]) f.buffer[key] = key === 'ult' ? 36 : 7
      f.prev = { ...inputs[i] }
    })
    return
  }
  w.clock++
  for (const who of [0, 1]) {
    if (w.fighters[who].state === 'gone') continue
    control(w, who, inputs[who])
    travel(w, who)
  }
  collide(w)
  judge(w)
}
