// 武者の絵。道具のかたちを兜に、武器を手に持たせる。素材ファイルは使わない
import type { KindName } from './kinds'
import type { MoveName } from './moves'

type Ctx = CanvasRenderingContext2D
export const INK = '#17101f'
const TAU = Math.PI * 2
const rad = (deg: number) => (deg * Math.PI) / 180

export interface Skin {
  main: string // よろい
  dark: string
  light: string
  cloth: string // はかま、布
  gold: string // 金具
  glow: string // 目と武器の光
}
/** 1つ目が本来の色、2つ目は同じキャラ同士のときの CPU の色 */
const SKINS: Record<KindName, [Skin, Skin]> = {
  guren: [
    { main: '#c4252b', dark: '#6e1220', light: '#ff6b4a', cloth: '#2a2233', gold: '#f2b63c', glow: '#ffb52e' },
    { main: '#1f7f86', dark: '#0f4450', light: '#54cfc7', cloth: '#2a2233', gold: '#d9dde6', glow: '#7dffd8' },
  ],
  gougan: [
    { main: '#6f7488', dark: '#3b3f52', light: '#b3b9cb', cloth: '#4a3427', gold: '#c98a45', glow: '#ffd23f' },
    { main: '#8a6844', dark: '#4b3522', light: '#d0a878', cloth: '#26303f', gold: '#aeb7c8', glow: '#8dff6a' },
  ],
  shigure: [
    { main: '#4b3aa8', dark: '#251a63', light: '#8f7df2', cloth: '#dfe6f5', gold: '#b9c8e8', glow: '#5fe0ff' },
    { main: '#a82f6b', dark: '#5b1238', light: '#f07fb0', cloth: '#f5e2ea', gold: '#f0c98a', glow: '#ff9fe0' },
  ],
}
export const skinOf = (kinds: [KindName, KindName], who: number) =>
  SKINS[kinds[who]][who === 1 && kinds[0] === kinds[1] ? 1 : 0]

export interface Pose {
  time?: number // 布や炎をゆらす
  run?: number // 走りの位相。0 なら立ち
  air?: boolean
  rise?: boolean // 上へ動いている
  crouch?: number
  hurt?: boolean
  tilt?: number
  weapon?: number // 武器の角度。0 が前、-90 が上（度）
  reach?: number // 手を前へ出す量
  power?: number // 武器の光の強さ（0〜1）
}

interface Swing {
  ready: number
  from: number
  to: number
  reach: number
}
const REST: Record<KindName, number> = { guren: -38, gougan: 34, shigure: 8 }
const SWINGS: Record<MoveName, Swing> = {
  jab: { ready: -70, from: -55, to: 18, reach: 16 },
  side: { ready: -165, from: -140, to: 32, reach: 18 },
  up: { ready: 50, from: 25, to: -175, reach: 6 },
  down: { ready: -20, from: 8, to: 172, reach: 8 },
  air: { ready: -110, from: -90, to: 270, reach: 8 },
  airUp: { ready: 20, from: -5, to: -178, reach: 6 },
  airDown: { ready: -100, from: 90, to: 90, reach: 4 },
  steam: { ready: -120, from: -35, to: 5, reach: 14 },
  rush: { ready: -170, from: 0, to: 0, reach: 20 },
  rise: { ready: 60, from: -88, to: -88, reach: 4 },
  burst: { ready: -150, from: -120, to: 600, reach: 10 },
  ult: { ready: -170, from: -160, to: 40, reach: 22 },
  throw: { ready: -165, from: -150, to: 48, reach: 18 },
  riposte: { ready: -160, from: -150, to: 34, reach: 22 },
}
const aim = (deg: number, reach = 12): Swing => ({ ready: deg - 8, from: deg, to: deg, reach })
// 時雨は弓なので、振らずにねらう
const BOW: Partial<Record<MoveName, Swing>> = {
  side: aim(0), up: aim(-86), air: aim(25), airUp: aim(-86), airDown: aim(84), steam: aim(-12), rush: aim(-6), rise: aim(-86), burst: aim(58), ult: aim(-80),
}
const SLAM: Swing = { ready: -170, from: -150, to: 52, reach: 14 }
const swingOf = (kind: KindName, name: MoveName): Swing => {
  if (kind === 'shigure') return BOW[name] ?? SWINGS[name]
  if (kind === 'guren' && name === 'steam') return aim(-82, 14) // 陽炎の構え
  if (kind === 'gougan') {
    if (name === 'burst' || name === 'ult' || name === 'steam') return SLAM
    if (name === 'rush') return aim(155, 24) // 槌を引いて、手でつかむ
    if (name === 'rise') return { ready: -150, from: -150, to: 70, reach: 8 }
  }
  return SWINGS[name]
}

const ease = (k: number) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3
/** 技の時間から、武器の角度と手の位置を決める。trail は振り始めの角度（軌跡用） */
export function swing(kind: KindName, name: MoveName, t: number, start: number, active: number, end: number) {
  const s = swingOf(kind, name)
  const rest = REST[kind]
  if (kind === 'guren' && name === 'jab' && t >= start && t < start + active) {
    // 三連斬り：上下に斬り返す
    const n = Math.floor((t - start) / 4)
    const k = ease(((t - start) % 4) / 3)
    const [a, b] = n % 2 ? [40, -75] : [-75, 35]
    return { weapon: a + (b - a) * k, reach: 16 + n * 3, trail: a }
  }
  if (t < start) {
    const k = ease(t / start)
    return { weapon: rest + (s.ready - rest) * k, reach: -4 * k, trail: null }
  }
  if (t < start + active) {
    const k = ease((t - start + 1) / Math.min(active, name === 'burst' ? 99 : 9))
    const weapon = s.from + (s.to - s.from) * k
    const back = s.from + (s.to - s.from) * Math.max(0, k - 0.55)
    return { weapon, reach: s.reach, trail: Math.abs(weapon - back) > 6 ? back : null }
  }
  const k = ease((t - start - active) / end)
  const to = ((s.to + 180) % 360) - 180
  return { weapon: to + (rest - to) * k, reach: s.reach * (1 - k), trail: null }
}

function shape(c: Ctx, fill: string, path: () => void, width = 3.5) {
  c.beginPath()
  path()
  c.fillStyle = fill
  c.fill()
  if (width) {
    c.lineWidth = width
    c.strokeStyle = INK
    c.stroke()
  }
}
const poly = (c: Ctx, points: number[][]) => {
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
}

function limb(c: Ctx, x1: number, y1: number, x2: number, y2: number, bend: number, width: number, color: string) {
  const mx = (x1 + x2) / 2 + bend
  const my = (y1 + y2) / 2
  for (const [w, col] of [[width + 6, INK], [width, color]] as const) {
    c.beginPath()
    c.moveTo(x1, y1)
    c.lineTo(mx, my)
    c.lineTo(x2, y2)
    c.lineWidth = w
    c.strokeStyle = col
    c.stroke()
  }
}

/** 風になびく布。先へ行くほど大きくゆれる */
function ribbon(c: Ctx, x: number, y: number, length: number, width: number, color: string, time: number, lift: number) {
  const top: number[][] = []
  const low: number[][] = []
  for (let i = 0; i <= 6; i++) {
    const k = i / 6
    const px = x - length * k
    const py = y + lift * k * length * 0.5 + Math.sin(time / 6 - k * 5) * 9 * k
    const w = width * (1 - k * 0.55)
    top.push([px, py - w / 2])
    low.unshift([px + (i === 6 ? 9 : 0), py + w / 2])
  }
  shape(c, color, () => poly(c, [...top, ...low]))
}

export const WEAPONS: Record<KindName, (c: Ctx, s: Skin, power: number, time: number) => void> = {
  // 炎の大太刀
  guren(c, s, power, time) {
    if (power > 0) {
      c.globalAlpha = 0.35 + power * 0.5
      shape(c, '#ff7a1f', () => {
        c.moveTo(10, 6)
        for (let x = 20; x <= 104; x += 12) c.lineTo(x, -14 - power * 9 * (1 + Math.sin(time * 0.9 + x)))
        c.lineTo(112, 2)
        c.lineTo(20, 12)
      }, 0)
      c.globalAlpha = 1
    }
    shape(c, '#f3f0ea', () => {
      c.moveTo(8, -5)
      c.quadraticCurveTo(60, -13, 100, 4)
      c.quadraticCurveTo(58, 3, 8, 6)
      c.closePath()
    }, 3)
    c.beginPath()
    c.moveTo(12, 3)
    c.quadraticCurveTo(58, -2, 92, 3)
    c.lineWidth = 3
    c.strokeStyle = s.glow
    c.stroke()
    shape(c, s.gold, () => c.roundRect(3, -10, 7, 21, 2), 3)
    shape(c, s.dark, () => c.roundRect(-22, -4, 26, 9, 3), 3)
  },
  // 石うすの大槌
  gougan(c, s, power) {
    shape(c, '#7a4a2b', () => c.roundRect(-26, -5, 88, 10, 4), 3)
    shape(c, s.gold, () => c.roundRect(-30, -7, 9, 14, 3), 3)
    shape(c, s.dark, () => c.roundRect(48, -31, 44, 62, 7), 4)
    shape(c, s.light, () => c.roundRect(46, -31, 48, 15, 5), 3.5)
    shape(c, s.light, () => c.roundRect(46, 16, 48, 15, 5), 3.5)
    c.lineWidth = 3.5
    c.strokeStyle = power > 0 ? s.glow : s.main
    for (const y of [-8, 0, 8]) {
      c.beginPath()
      c.moveTo(56, y)
      c.lineTo(85, y)
      c.stroke()
    }
  },
  // 水の大弓。ためるほど弦が引かれ、矢が光る
  shigure(c, s, power, time) {
    const pull = -12 - power * 18
    c.lineWidth = 2.5
    c.strokeStyle = '#eef6ff'
    c.beginPath()
    c.moveTo(-8, -54)
    c.lineTo(pull, 0)
    c.lineTo(-8, 54)
    c.stroke()
    for (const [w, col] of [[12, INK], [6, s.main]] as const) {
      c.beginPath()
      c.moveTo(-9, -55)
      c.quadraticCurveTo(4, -48, 7, -28)
      c.quadraticCurveTo(13, -10, 7, 0)
      c.quadraticCurveTo(13, 10, 7, 28)
      c.quadraticCurveTo(4, 48, -9, 55)
      c.lineWidth = w
      c.strokeStyle = col
      c.stroke()
    }
    for (const y of [-32, 32]) shape(c, s.gold, () => c.roundRect(1, y - 5, 11, 10, 2), 2.5)
    if (power > 0) {
      c.globalAlpha = 0.25 + power * 0.45
      shape(c, s.glow, () => c.ellipse(30, 0, 34, 9 + power * 5 + Math.sin(time) * 2, 0, 0, TAU), 0)
      c.globalAlpha = 1
      shape(c, '#f2fbff', () => poly(c, [[pull, -2.5], [40, -2.5], [40, -9], [58, 0], [40, 9], [40, 2.5], [pull, 2.5]]), 2.5)
    }
  },
}

function eyes(c: Ctx, x: number, y: number, s: Skin, hurt: boolean) {
  c.lineWidth = 3.5
  c.strokeStyle = s.glow
  c.fillStyle = s.glow
  if (hurt) {
    for (const d of [-5, 7]) {
      c.beginPath()
      c.moveTo(x + d - 3, y - 3)
      c.lineTo(x + d + 3, y + 3)
      c.moveTo(x + d + 3, y - 3)
      c.lineTo(x + d - 3, y + 3)
      c.stroke()
    }
    return
  }
  // つり上がった、光る目
  c.beginPath()
  poly(c, [[x - 10, y - 4], [x - 1, y + 1], [x - 2, y + 4], [x - 9, y + 1]])
  poly(c, [[x + 13, y - 5], [x + 4, y + 1], [x + 5, y + 4], [x + 13, y + 1]])
  c.fill()
}

const HEADS: Record<KindName, (c: Ctx, s: Skin, hurt: boolean, time: number) => void> = {
  // やかんの兜。注ぎ口が角、持ち手が前立てになる
  guren(c, s, hurt) {
    shape(c, INK, () => c.roundRect(-15, -8, 33, 21, 7), 3)
    eyes(c, 4, 1, s, hurt)
    shape(c, s.dark, () => poly(c, [[-13, 7], [4, 11], [18, 6], [13, 18], [-7, 18]]))
    c.beginPath()
    c.ellipse(-1, -23, 25, 25, -0.12, Math.PI * 1.04, Math.PI * 1.96)
    c.lineWidth = 11
    c.strokeStyle = INK
    c.stroke()
    c.lineWidth = 5
    c.strokeStyle = s.gold
    c.stroke()
    shape(c, s.main, () => {
      c.moveTo(12, -8)
      c.quadraticCurveTo(33, -10, 35, -36)
      c.lineTo(43, -40)
      c.quadraticCurveTo(46, -4, 16, -1)
      c.closePath()
    })
    shape(c, s.main, () => {
      c.moveTo(-23, -5)
      c.quadraticCurveTo(-22, -29, 1, -29)
      c.quadraticCurveTo(23, -28, 24, -6)
      c.closePath()
    })
    shape(c, s.light, () => poly(c, [[-13, -20], [-3, -25], [-5, -12], [-15, -11]]), 0)
    shape(c, s.gold, () => c.roundRect(-27, -9, 54, 7, 3), 3)
    shape(c, s.dark, () => poly(c, [[-24, -4], [-14, -4], [-18, 14], [-31, 11]]))
    shape(c, s.gold, () => c.arc(0, -32, 5, 0, TAU), 3)
  },
  // 石うすを重ねた兜
  gougan(c, s, hurt) {
    shape(c, INK, () => c.roundRect(-17, -8, 37, 22, 6), 3)
    eyes(c, 5, 1, s, hurt)
    shape(c, s.main, () => poly(c, [[-17, 6], [20, 6], [17, 21], [-12, 21]]))
    c.lineWidth = 3
    c.strokeStyle = INK
    for (const x of [-4, 4, 12]) {
      c.beginPath()
      c.moveTo(x, 10)
      c.lineTo(x, 17)
      c.stroke()
    }
    shape(c, s.gold, () => c.roundRect(-27, -46, 9, 24, 3))
    shape(c, s.dark, () => c.roundRect(-31, -17, 64, 12, 4))
    shape(c, s.main, () => c.roundRect(-25, -33, 52, 17, 5))
    shape(c, s.light, () => c.ellipse(1, -33, 26, 6, 0, 0, TAU))
    c.lineWidth = 3
    c.strokeStyle = s.dark
    for (const x of [-15, -5, 5, 15]) {
      c.beginPath()
      c.moveTo(x, -25)
      c.lineTo(x + 3, -19)
      c.stroke()
    }
  },
  // から傘の笠。長い髪がなびく
  shigure(c, s, hurt, time) {
    ribbon(c, -8, 2, 46, 13, '#e8edf8', time + 9, 0.7)
    shape(c, INK, () => c.roundRect(-13, -8, 29, 24, 9), 3)
    eyes(c, 4, 4, s, hurt)
    shape(c, s.cloth, () => poly(c, [[-13, 10], [17, 9], [13, 19], [-6, 20]]), 3)
    shape(c, s.main, () => {
      c.moveTo(1, -42)
      c.quadraticCurveTo(14, -16, 40, -3)
      c.quadraticCurveTo(30, -8, 20, -2)
      c.quadraticCurveTo(10, -7, 0, -1)
      c.quadraticCurveTo(-10, -7, -20, -1)
      c.quadraticCurveTo(-29, -7, -38, -1)
      c.quadraticCurveTo(-13, -16, 1, -42)
    })
    c.save()
    c.clip()
    c.lineWidth = 7
    c.strokeStyle = '#eef2fb'
    c.beginPath()
    c.moveTo(-40, -17)
    c.quadraticCurveTo(0, -12, 42, -19)
    c.stroke()
    c.lineWidth = 2.5
    c.strokeStyle = s.dark
    for (const x of [-20, 0, 20]) {
      c.beginPath()
      c.moveTo(1, -42)
      c.quadraticCurveTo(x * 0.4, -18, x, 0)
      c.stroke()
    }
    c.restore()
    shape(c, s.gold, () => c.roundRect(-2, -51, 6, 13, 2), 3)
  },
}

const BUILD: Record<KindName, { shoulder: number; waist: number; limb: number; height: number }> = {
  guren: { shoulder: 19, waist: 12, limb: 9, height: 0 },
  gougan: { shoulder: 27, waist: 20, limb: 14, height: -4 },
  shigure: { shoulder: 14, waist: 9, limb: 7, height: 3 },
}

/** 武者を描く。足もとが原点、右向き */
export function drawWarrior(c: Ctx, kind: KindName, s: Skin, pose: Pose = {}) {
  const { time = 0, run = 0, air = false, crouch = 0, hurt = false } = pose
  const b = BUILD[kind]
  const breath = run || air ? 0 : Math.sin(time / 18) * 1.2
  const hip = -38 - b.height + crouch + (run ? Math.abs(Math.sin(run)) * -3 : 0)
  const neck = hip - 32 + breath
  const lean = run ? 7 : crouch ? 5 : hurt ? -6 : 2
  c.save()
  c.lineJoin = c.lineCap = 'round'
  if (pose.tilt) {
    c.translate(0, -48)
    c.rotate(pose.tilt)
    c.translate(0, 48)
  }

  const leg = (side: 1 | -1) => {
    let x = side * (13 + b.waist * 0.2 + crouch * 0.6)
    let y = -4
    if (air) {
      x = side * 12 - (pose.rise ? 6 : 0)
      y = side > 0 ? -16 : -2
    } else if (run) {
      x = Math.sin(run) * 24 * side
      y = -4 - Math.max(0, Math.cos(run) * side) * 15
    }
    const color = side > 0 ? s.cloth : s.dark
    limb(c, side * b.waist * 0.45, hip, x, y - 6, 6, b.limb + 3, color)
    // すね当てと足
    limb(c, x - 1, y - 13, x, y - 4, 0, b.limb, s.main)
    shape(c, s.dark, () => c.roundRect(x - 7, y - 4, 19, 8, 3), 3)
  }

  const hx = 17 + lean + (pose.reach ?? 0)
  const hy = neck + 17 + crouch * 0.3
  const angle = rad(pose.weapon ?? REST[kind])
  const back = kind === 'gougan' ? 20 : kind === 'shigure' ? 13 + (pose.power ?? 0) * 17 : 15 // 両手持ちの、うしろの手までの長さ
  const bx = hx - Math.cos(angle) * back
  const by = hy - Math.sin(angle) * back

  // なびく布（首のうしろ）
  const wind = run || air ? 0.05 : 0.75
  if (kind === 'guren') {
    ribbon(c, lean - 6, neck + 3, 54, 13, s.light, time, wind)
    ribbon(c, lean - 6, neck + 6, 42, 10, s.gold, time + 20, wind + 0.35)
  } else if (kind === 'shigure') {
    ribbon(c, -4, hip - 4, 48, 12, s.light, time + 12, wind + 0.2)
  } else {
    shape(c, s.cloth, () => {
      c.moveTo(lean - 10, neck + 4)
      c.lineTo(-34 + Math.sin(time / 9) * 3, -12)
      c.lineTo(-22, -8 + Math.sin(time / 7) * 2)
      c.lineTo(-12, -14)
      c.lineTo(8, neck + 6)
    })
  }

  leg(-1)
  limb(c, lean - b.shoulder * 0.6, neck + 6, bx, by, -5, b.limb, s.dark)
  leg(1)

  // 腰の草ずり
  for (const x of [-1, 0, 1]) shape(c, x ? s.dark : s.main, () => poly(c, [
    [x * b.waist * 0.75 - 7, hip - 5], [x * b.waist * 0.75 + 7, hip - 5], [x * (b.waist + 4) + 8, hip + 13], [x * (b.waist + 4) - 8, hip + 13],
  ]), 3)
  // 胴
  shape(c, s.main, () => poly(c, [
    [lean - b.shoulder * 0.8, neck], [lean + b.shoulder * 0.85, neck], [lean * 0.6 + b.waist + 4, (neck + hip) / 2 + 3], [b.waist, hip], [-b.waist, hip],
  ]))
  shape(c, s.light, () => poly(c, [
    [lean + 2, neck + 4], [lean + b.shoulder * 0.6, neck + 4], [lean + b.waist * 0.6, neck + 15], [lean + 4, neck + 13],
  ]), 0)
  shape(c, s.gold, () => c.roundRect(-b.waist - 1, hip - 7, b.waist * 2 + 2, 7, 2), 3)

  // 頭
  c.save()
  c.translate(lean + 3, neck - 15)
  if (kind === 'gougan') c.translate(0, 3)
  c.rotate(hurt ? -0.25 : run ? 0.08 : 0)
  HEADS[kind](c, s, hurt, time)
  c.restore()

  // 武器と前の手
  c.save()
  c.translate(hx, hy)
  c.rotate(angle)
  WEAPONS[kind](c, s, pose.power ?? 0, time)
  c.restore()
  limb(c, lean + b.shoulder * 0.55, neck + 6, hx, hy, 4, b.limb, s.main)
  for (const [x, y] of [[bx, by], [hx, hy]]) shape(c, INK, () => c.arc(x, y, b.limb * 0.55 + 2, 0, TAU), 2)
  // 肩当て
  c.save()
  c.translate(lean + b.shoulder * 0.55, neck + 5)
  c.rotate(-0.25)
  const w = b.shoulder * 0.62
  shape(c, s.main, () => c.roundRect(-w, -8, w * 2, 19, 5))
  shape(c, s.gold, () => c.roundRect(-w, 5, w * 2, 6, 2), 3)
  c.restore()
  c.restore()
}
