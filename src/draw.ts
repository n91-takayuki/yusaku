import type { Fighter, GameEvent, World } from './sim'
import { BLAST } from './sim'
import { KINDS, move, type KindName } from './kinds'

const INK = '#2b1a33'
const TAU = Math.PI * 2
export interface Skin {
  body: string
  dark: string
  light: string
}
/** 1つ目が本来の色、2つ目は同じキャラ同士のときの CPU の色 */
const SKINS: Record<KindName, [Skin, Skin]> = {
  guren: [{ body: '#e2502f', dark: '#b33420', light: '#ff8a5c' }, { body: '#2f8f8a', dark: '#1f6664', light: '#6cc9bd' }],
  gougan: [{ body: '#9a9db0', dark: '#6a6d85', light: '#d2d5e2' }, { body: '#b98a5e', dark: '#85593a', light: '#e6bf92' }],
  shigure: [{ body: '#6a4fc4', dark: '#46318f', light: '#a893f0' }, { body: '#d4517f', dark: '#97305a', light: '#f59bb9' }],
}
export const skinOf = (kinds: [KindName, KindName], who: number) => SKINS[kinds[who]][who === 1 && kinds[0] === kinds[1] ? 1 : 0]
const TAGS = ['きみ', 'CPU']
type Ctx = CanvasRenderingContext2D

interface Puff {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  max: number
  color: string
  kind: 'puff' | 'spark' | 'star' | 'beam'
}

function shape(c: Ctx, fill: string, path: () => void, width = 5) {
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
const oval = (c: Ctx, x: number, y: number, rx: number, ry: number, turn = 0) => c.ellipse(x, y, rx, ry, turn, 0, TAU)

interface Pose {
  step?: number
  air?: boolean
  blink?: boolean
  hurt?: boolean
  tilt?: number
  punch?: [number, number]
  squash?: number
  lid?: number // やかんのふた、石うすの上石が浮く高さ
  open?: number // 傘の開き具合（0〜1）
}

/** 道具おばけ。足もとが原点、右向き */
export function drawTool(c: Ctx, kind: KindName, skin: Skin, pose: Pose) {
  const { step = 0, air = false, punch, squash = 0 } = pose
  c.save()
  c.lineJoin = c.lineCap = 'round'
  // 足
  for (const s of [-1, 1]) {
    const swing = air ? s * 5 : Math.sin(step) * 13 * s
    const lift = air ? -9 - s * 4 : -Math.max(0, Math.cos(step) * s) * 7 * (step ? 1 : 0)
    c.beginPath()
    c.moveTo(s * 12, -26)
    c.lineTo(s * 12 + swing, -7 + lift)
    c.lineWidth = 9
    c.strokeStyle = INK
    c.stroke()
    shape(c, '#ffd56b', () => oval(c, s * 12 + swing + 4, -6 + lift, 13, 7), 4)
  }
  c.translate(0, -48)
  c.rotate(pose.tilt ?? 0)
  c.scale(1 + squash, 1 - squash)
  // うしろの手
  const hand = (x: number, y: number) => {
    shape(c, '#fff3dc', () => oval(c, x, y, 10, 10), 4)
  }
  if (!punch) hand(-34, 8 + Math.sin(step) * 5)
  BODIES[kind](c, skin, pose)
  // 顔
  c.lineWidth = 4
  c.strokeStyle = c.fillStyle = INK
  for (const x of [2, 20]) {
    c.beginPath()
    if (pose.hurt) {
      c.moveTo(x - 5, -8)
      c.lineTo(x + 5, 1)
      c.moveTo(x + 5, -8)
      c.lineTo(x - 5, 1)
      c.stroke()
    } else if (pose.blink) {
      c.moveTo(x - 5, -3)
      c.lineTo(x + 5, -3)
      c.stroke()
    } else {
      oval(c, x, -4, 4.5, 7)
      c.fill()
      c.fillStyle = '#fff'
      c.beginPath()
      oval(c, x + 1.5, -7, 1.7, 2.2)
      c.fill()
      c.fillStyle = INK
    }
  }
  c.beginPath()
  if (pose.hurt || punch) oval(c, 12, 12, 5, 6)
  else c.arc(12, 7, 6, 0.2, Math.PI - 0.2)
  pose.hurt || punch ? c.fill() : c.stroke()
  // 前の手
  if (punch) {
    c.beginPath()
    c.moveTo(18, 14)
    c.lineTo(punch[0], punch[1])
    c.lineWidth = 9
    c.stroke()
    shape(c, '#fff3dc', () => oval(c, punch[0], punch[1], 16, 15), 5)
  } else hand(27, 17 - Math.sin(step) * 5)
  c.restore()
}

function kettle(c: Ctx, skin: Skin, { lid = 0 }: Pose) {
  // 持ち手
  c.beginPath()
  c.arc(0, -20, 27, Math.PI * 1.08, Math.PI * 1.92)
  c.lineWidth = 15
  c.strokeStyle = INK
  c.stroke()
  c.lineWidth = 6
  c.strokeStyle = '#ffd56b'
  c.stroke()
  // 注ぎ口
  shape(c, skin.dark, () => {
    c.moveTo(24, 10)
    c.quadraticCurveTo(44, 6, 45, -20)
    c.lineTo(57, -22)
    c.quadraticCurveTo(58, 16, 26, 24)
    c.closePath()
  })
  // 胴
  shape(c, skin.body, () => {
    c.moveTo(-22, -24)
    c.lineTo(22, -24)
    c.quadraticCurveTo(43, -2, 35, 18)
    c.quadraticCurveTo(28, 27, 0, 27)
    c.quadraticCurveTo(-28, 27, -35, 18)
    c.quadraticCurveTo(-43, -2, -22, -24)
  })
  c.save()
  c.globalAlpha = 0.75
  shape(c, skin.light, () => oval(c, -21, -7, 5, 11, 0.45), 0)
  c.restore()
  // ふた
  shape(c, skin.dark, () => {
    c.moveTo(-25, -23 - lid)
    c.quadraticCurveTo(0, -39 - lid, 25, -23 - lid)
    c.closePath()
  })
  shape(c, '#ffd56b', () => oval(c, 0, -35 - lid, 6, 6), 4)
}

function mill(c: Ctx, skin: Skin, pose: Pose) {
  const lid = Math.min(6, (pose.lid ?? 0) / 2) // 顔がずれないように少しだけ浮かせる
  // 下石
  shape(c, skin.dark, () => c.roundRect(-43, 6, 86, 22, 7))
  // 取っ手
  shape(c, '#a8663e', () => c.roundRect(-37, -58 - lid, 12, 30, 5))
  // 上石
  c.translate(0, -lid)
  shape(c, skin.body, () => c.roundRect(-38, -32, 76, 40, 9))
  shape(c, skin.light, () => oval(c, 0, -32, 38, 9))
  shape(c, INK, () => oval(c, 5, -33, 9, 3), 0)
  c.lineWidth = 4
  c.strokeStyle = skin.dark
  for (const x of [-27, -17]) {
    c.beginPath()
    c.moveTo(x, -13)
    c.lineTo(x - 2, 1)
    c.stroke()
  }
  c.translate(0, lid)
  c.strokeStyle = skin.body
  for (const x of [-28, -10, 8, 26]) {
    c.beginPath()
    c.moveTo(x, 14)
    c.lineTo(x + 5, 22)
    c.stroke()
  }
}

function umbrella(c: Ctx, skin: Skin, { open = 0 }: Pose) {
  const w = 34 + open * 32
  const low = 24 - open * 20
  // 柄
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(0, 30)
  c.lineWidth = 13
  c.strokeStyle = INK
  c.stroke()
  c.lineWidth = 5
  c.strokeStyle = '#d99a5b'
  c.stroke()
  // 傘
  const edge = () => {
    for (let i = 0; i < 4; i++) c.quadraticCurveTo(w - (i + 0.5) * (w / 2), low - 9, w - (i + 1) * (w / 2), low)
  }
  shape(c, skin.body, () => {
    c.moveTo(0, -56)
    c.quadraticCurveTo(w * 0.62, -36, w, low)
    edge()
    c.quadraticCurveTo(-w * 0.62, -36, 0, -56)
  })
  // 白い帯
  c.save()
  c.clip()
  shape(c, '#fff3dc', () => c.roundRect(-70, -36 + open * 8, 140, 11, 0), 0)
  c.lineWidth = 3
  c.strokeStyle = skin.dark
  for (const x of [-w * 0.55, w * 0.55]) {
    c.beginPath()
    c.moveTo(0, -56)
    c.quadraticCurveTo(x * 0.8, -26, x, low)
    c.stroke()
  }
  c.restore()
  // 石突き
  shape(c, '#ffd56b', () => c.roundRect(-5, -68, 10, 15, 4), 4)
}

const BODIES: Record<KindName, (c: Ctx, skin: Skin, pose: Pose) => void> = { guren: kettle, gougan: mill, shigure: umbrella }

/** 技のときの手の先（胴の中心から） */
const REACH: Record<string, [number, number]> = {
  jab: [66, -4], side: [90, -4], up: [6, -92], down: [66, 34], air: [50, 6], airUp: [4, -88], airDown: [6, 56], steam: [30, -12], rush: [56, 0], rise: [16, -62], burst: [46, 10],
}

export class View {
  private c: Ctx
  private w = 1
  private h = 1
  private cam = { x: 0, y: -150, zoom: 0.8 }
  private puffs: Puff[] = []
  private shake = 0
  private flash = [0, 0]
  private frame = 0
  private kinds: [KindName, KindName] = ['guren', 'guren']
  private stars = Array.from({ length: 34 }, (_, i) => ({ x: (i * 0.6180339) % 1, y: ((i * i * 0.137) % 1) * 0.4, r: 1 + (i % 3) * 0.6 }))

  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }

  private resize() {
    const ratio = Math.min(devicePixelRatio, 2)
    this.w = this.canvas.clientWidth || 1
    this.h = this.canvas.clientHeight || 1
    this.canvas.width = Math.round(this.w * ratio)
    this.canvas.height = Math.round(this.h * ratio)
    this.c.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  reset() {
    this.puffs = []
    this.shake = 0
  }

  private burst(x: number, y: number, count: number, speed: number, color: string, kind: Puff['kind'], r = 9) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + Math.random() * 0.5
      const v = speed * (0.5 + Math.random() * 0.6)
      const max = 16 + Math.random() * 16
      this.puffs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: r * (0.6 + Math.random() * 0.7), life: max, max, color, kind })
    }
  }

  /** ルール側で起きたことを、演出にする */
  react(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === 'hit') {
        this.burst(e.x, e.y, 6 + Math.round(e.speed / 2), 5 + e.speed * 0.4, '#ffe27a', 'spark', 7)
        this.puffs.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: 26 + e.speed * 2.2, life: 11, max: 11, color: '#fff7e0', kind: 'star' })
        this.shake = Math.min(16, e.speed * 0.7)
        this.flash[e.who] = 6
      } else if (e.type === 'block') this.burst(e.x, e.y, 6, 5, '#bfeaff', 'spark', 6)
      else if (e.type === 'break') this.burst(e.x, e.y, 18, 10, '#bfeaff', 'spark', 10)
      else if (e.type === 'land' || e.type === 'jump') this.burst(e.x, e.y, 5, 2.5, '#ffe9cf', 'puff', 8)
      else if (e.type === 'ko') {
        const x = Math.max(BLAST.left, Math.min(BLAST.right, e.x))
        const y = Math.max(BLAST.top, Math.min(BLAST.bottom, e.y))
        const side = x === e.x ? 0 : -Math.sign(e.x)
        this.puffs.push({ x, y, vx: side, vy: side ? 0 : e.y > 0 ? -1 : 1, r: 95, life: 42, max: 42, color: skinOf(this.kinds, e.who).light, kind: 'beam' })
        this.burst(x, y, 24, 17, '#fff7e0', 'spark', 13)
        this.shake = 24
      }
    }
  }

  draw(w: World, still = false, title = false) {
    const { c } = this
    if (!still) this.frame++
    this.kinds = [w.fighters[0].kind, w.fighters[1].kind]
    this.follow(w, title)
    this.sky()
    c.save()
    if (this.shake > 0.5) {
      c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake)
      this.shake *= 0.86
    }
    c.translate(this.w / 2, this.h / 2)
    c.scale(this.cam.zoom, this.cam.zoom)
    c.translate(-this.cam.x, -this.cam.y)
    this.roof(w)
    this.board(w)
    for (const s of w.shots) this.shot(this.kinds[s.owner], s.x, s.y)
    w.fighters.forEach((f, i) => this.fighter(w, f, i, !title))
    this.particles(still)
    c.restore()
    if (!title) w.fighters.forEach((f, i) => this.arrow(f, i))
  }

  private follow(w: World, title: boolean) {
    if (title) {
      // ロゴと重ならないように、屋根を画面の下のほうに置く
      const zoom = Math.min(this.w / 1100, this.h / 900)
      this.cam = { x: 0, y: -(this.h * 0.32) / zoom, zoom }
      return
    }
    const seen = w.fighters.filter((f) => f.state !== 'gone')
    const xs = [...seen.map((f) => Math.max(-760, Math.min(760, f.x))), 0]
    const ys = [...seen.map((f) => Math.max(-560, Math.min(230, f.y - 45))), -60]
    const [l, r, t, b] = [Math.min(...xs) - 230, Math.max(...xs) + 230, Math.min(...ys) - 170, Math.max(...ys) + 210]
    const zoom = Math.min(this.w / Math.max(r - l, 900), this.h / Math.max(b - t, 560))
    // 縦向きでは、下の操作ボタンに隠れないように上へ寄せる
    const lift = this.h > this.w ? (this.h * 0.08) / zoom : 0
    this.cam.x += ((l + r) / 2 - this.cam.x) * 0.07
    this.cam.y += ((t + b) / 2 + lift - this.cam.y) * 0.07
    this.cam.zoom += (zoom - this.cam.zoom) * 0.07
  }

  private sky() {
    const { c, w, h } = this
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#4b3a78')
    g.addColorStop(0.45, '#c9587a')
    g.addColorStop(0.75, '#ff9d5c')
    g.addColorStop(1, '#ffd27a')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffeccb'
    for (const s of this.stars) {
      c.globalAlpha = 0.35 + 0.3 * Math.sin(this.frame / 40 + s.x * 30)
      c.beginPath()
      c.arc(s.x * w, s.y * h, s.r, 0, TAU)
      c.fill()
    }
    c.globalAlpha = 1
    const px = this.cam.x
    const u = Math.max(w, h) / 1000
    c.fillStyle = '#ffe9b0'
    c.beginPath()
    c.arc(w * 0.68 - px * 0.03, h * 0.6, 120 * u, 0, TAU)
    c.fill()
    // 雲の帯
    for (let i = 0; i < 7; i++) {
      const span = w + 500 * u
      const x = ((((i * 0.37 * span + this.frame * (0.12 + i * 0.03) - px * 0.06) % span) + span) % span) - 250 * u
      const y = h * (0.2 + 0.085 * i)
      c.fillStyle = i % 2 ? 'rgba(255,214,170,.42)' : 'rgba(122,62,112,.32)'
      c.beginPath()
      c.roundRect(x, y, 250 * u, 17 * u, 9 * u)
      c.roundRect(x + 55 * u, y - 13 * u, 130 * u, 17 * u, 9 * u)
      c.fill()
    }
    // 遠くの町の屋根
    for (const [depth, color, base] of [[0.08, '#a34a6b', 0.84], [0.16, '#6b3560', 0.92]] as const) {
      c.fillStyle = color
      const size = 150 * u
      for (let i = -2; i * size < w + size * 2; i++) {
        const x = i * size - ((px * depth) % size)
        const y = h * base
        c.beginPath()
        c.moveTo(x, y)
        c.quadraticCurveTo(x + size * 0.3, y - 8 * u, x + size * 0.5, y - 58 * u)
        c.quadraticCurveTo(x + size * 0.7, y - 8 * u, x + size, y)
        c.lineTo(x + size, h)
        c.lineTo(x, h)
        c.fill()
      }
    }
  }

  private roof(w: World) {
    const { c } = this
    const { half } = w.plats[0]
    c.lineJoin = 'round'
    // 下の木組み
    shape(c, '#6a3b35', () => {
      c.moveTo(-half + 60, 66)
      c.lineTo(half - 60, 66)
      c.lineTo(half - 150, 150)
      c.quadraticCurveTo(0, 270, -half + 150, 150)
      c.closePath()
    })
    c.strokeStyle = '#8f5545'
    c.lineWidth = 9
    for (let x = -240; x <= 240; x += 80) {
      c.beginPath()
      c.moveTo(x, 76)
      c.lineTo(x * 0.82, 148)
      c.stroke()
    }
    // 瓦
    shape(c, '#39527a', () => {
      c.moveTo(-half - 34, -14)
      c.quadraticCurveTo(-half - 4, 2, -half + 30, 0)
      c.lineTo(half - 30, 0)
      c.quadraticCurveTo(half + 4, 2, half + 34, -14)
      c.quadraticCurveTo(half + 26, 62, half - 34, 70)
      c.lineTo(-half + 34, 70)
      c.quadraticCurveTo(-half - 26, 62, -half - 34, -14)
    }, 6)
    c.strokeStyle = '#263a5e'
    c.lineWidth = 4
    for (let x = -half + 40; x < half; x += 40) {
      c.beginPath()
      c.moveTo(x, 12)
      c.lineTo(x, 46)
      c.stroke()
    }
    for (let x = -half + 20; x <= half - 20; x += 40) shape(c, '#5f7fae', () => c.arc(x, 58, 15, 0, TAU), 4)
    shape(c, '#86a4cc', () => c.roundRect(-half + 8, -2, half * 2 - 16, 13, 6), 4)
  }

  private board(w: World) {
    const { c } = this
    const p = w.plats[1]
    const sway = Math.sin(this.frame / 30) * 3
    for (const s of [-1, 1]) {
      const x = p.x + s * (p.half - 14)
      c.strokeStyle = INK
      c.lineWidth = 4
      c.beginPath()
      c.moveTo(x, p.y + 8)
      c.lineTo(x + sway, p.y + 30)
      c.stroke()
      shape(c, '#ffb648', () => oval(c, x + sway, p.y + 52, 19, 23), 5)
      c.strokeStyle = '#e07a2c'
      c.lineWidth = 3
      for (const y of [-9, 1, 11]) {
        c.beginPath()
        c.moveTo(x + sway - 14, p.y + 52 + y)
        c.lineTo(x + sway + 14, p.y + 52 + y)
        c.stroke()
      }
    }
    shape(c, '#c98a55', () => c.roundRect(p.x - p.half, p.y - 1, p.half * 2, 17, 7), 5)
  }

  private shot(kind: KindName, x: number, y: number) {
    const { c } = this
    if (kind === 'gougan') {
      c.save()
      c.translate(x, y)
      c.rotate(this.frame / 7)
      shape(c, '#9a9db0', () => {
        for (const [px, py] of [[-20, -6], [-8, -19], [13, -16], [21, 3], [9, 19], [-13, 16]]) c.lineTo(px, py)
        c.closePath()
      }, 4)
      c.restore()
      return
    }
    if (kind === 'shigure') {
      for (const [dx, dy] of [[0, -11], [14, 2], [-6, 13]]) shape(c, '#9fe0ff', () => oval(c, x + dx, y + dy, 15, 6), 3)
      return
    }
    const s = Math.sin(this.frame / 3) * 2
    shape(c, '#fff9ee', () => {
      c.arc(x - 9, y + 5, 14 + s, 0, TAU)
      c.moveTo(x + 24, y + 4)
      c.arc(x + 10, y + 4, 14 - s, 0, TAU)
      c.moveTo(x + 14, y - 8)
      c.arc(x, y - 8, 14, 0, TAU)
    }, 0)
    c.strokeStyle = '#d98a63'
    c.lineWidth = 3
    c.beginPath()
    c.arc(x + 1, y, 6 + s, 0.4, 4.6)
    c.stroke()
  }

  private fighter(w: World, f: Fighter, i: number, tag: boolean) {
    if (f.state === 'gone') return
    const { c } = this
    const skin = skinOf(this.kinds, i)
    const k = KINDS[f.kind]
    const m = move(f.kind, f.move)
    const attacking = f.state === 'attack'
    const live = attacking && f.t >= m.start && f.t < m.start + m.active
    const speed = Math.hypot(f.vx, f.vy)
    const running = f.ground && f.state === 'free' && Math.abs(f.vx) > 0.8

    if (f.state === 'hurt' && speed > 11 && this.frame % 2 === 0) this.puffs.push({ x: f.x, y: f.y - 45, vx: 0, vy: 0, r: 20, life: 24, max: 24, color: '#fff3dc', kind: 'puff' })
    if (live && f.move === 'rise' && this.frame % 2 === 0) this.puffs.push({ x: f.x, y: f.y, vx: 0, vy: 2, r: 19, life: 20, max: 20, color: f.kind === 'gougan' ? '#c9b8a6' : f.kind === 'shigure' ? '#9fe0ff' : '#fff9ee', kind: 'puff' })

    c.save()
    c.translate(f.x, f.y)
    if (f.safe > 0 && this.frame % 6 < 3) c.globalAlpha = 0.45
    let tilt = 0
    let punch: [number, number] | undefined
    if (running) tilt = 0.09
    if (f.state === 'hurt') tilt = -0.35 - (speed > 11 ? this.frame * 0.35 : 0)
    if (f.state === 'dizzy') tilt = Math.sin(this.frame / 9) * 0.16
    if (f.state === 'charge') {
      tilt = -0.18
      if (f.t > 8) c.translate(Math.sin(this.frame * 1.9) * 2.5, 0)
    }
    if (attacking && live) {
      punch = REACH[f.move]
      tilt = f.move === 'rush' ? 0.5 : f.move === 'air' ? this.frame * 0.6 : 0.1
    }
    if (f.state === 'dodge') tilt = f.ground ? this.frame * 0.4 : 0.3
    if (f.state === 'helpless') tilt = Math.PI + Math.sin(this.frame / 8) * 0.2
    if (f.state === 'helpless' && f.kind === 'shigure') tilt = Math.sin(this.frame / 12) * 0.15
    if (live && f.kind === 'gougan' && f.move === 'rush') tilt = this.frame * 0.45
    c.scale(f.face, 1)
    if (live) this.swoosh(f.move, m.box)
    const flash = this.flash[i] > 0
    if (flash) this.flash[i]--
    // 傘は、落ちるときや大技で開く
    const wide = live && (f.move === 'rise' || f.move === 'burst')
    const open = f.kind !== 'shigure' ? 0 : wide || f.state === 'helpless' ? 1 : f.state === 'shield' ? 0.8 : !f.ground && f.vy > 1 && f.state === 'free' ? 0.6 : 0
    drawTool(c, f.kind, flash ? { ...skin, body: '#fff', dark: '#ffe1c4' } : skin, {
      step: running ? f.x / 17 : 0,
      air: !f.ground,
      blink: this.frame % 190 < 7,
      hurt: f.state === 'hurt' || f.state === 'dizzy',
      tilt,
      punch,
      squash: f.state === 'charge' ? 0.1 : f.state === 'shield' ? 0.06 : 0,
      lid: f.state === 'charge' && f.t > 8 ? 4 + Math.abs(Math.sin(this.frame)) * 7 : live && f.move === 'burst' ? 20 : 0,
      open,
    })
    c.restore()

    if (f.state === 'shield') {
      c.globalAlpha = 0.5
      shape(c, '#bfeaff', () => c.arc(f.x, f.y - 46, 36 + f.shield * 0.5, 0, TAU), 4)
      c.globalAlpha = 1
    }
    if (f.state === 'dizzy') {
      for (let k = 0; k < 3; k++) {
        const a = this.frame / 10 + (k * TAU) / 3
        this.star(f.x + Math.cos(a) * 36, f.y - 104 + Math.sin(a) * 9, 9, '#ffe27a')
      }
    }
    if (!tag) return
    // だれが自分か分かる札
    const label = `${TAGS[i]} ${k.name}`
    c.font = '800 19px "Hiragino Maru Gothic ProN", system-ui, sans-serif'
    c.textAlign = 'center'
    const y = f.y - 118
    c.lineWidth = 6
    c.strokeStyle = INK
    c.strokeText(label, f.x, y)
    c.fillStyle = '#fff'
    c.fillText(label, f.x, y)
    if (w.phase === 'ready' && i === 0) shape(c, '#ffe27a', () => {
      const d = y - 32 + Math.sin(this.frame / 7) * 5
      c.moveTo(f.x - 13, d - 14)
      c.lineTo(f.x + 13, d - 14)
      c.lineTo(f.x, d + 4)
      c.closePath()
    }, 4)
  }

  private swoosh(name: Fighter['move'], [, , width, height]: readonly number[]) {
    const { c } = this
    c.save()
    c.globalAlpha = 0.85
    c.strokeStyle = '#fff3dc'
    c.lineCap = 'round'
    c.lineWidth = 15
    c.beginPath()
    if (name === 'side') c.arc(8, -50, width - 14, -0.8, 0.4)
    else if (name === 'jab') c.arc(4, -50, 66, -0.4, 0.3)
    else if (name === 'up' || name === 'airUp') c.arc(0, -74, 74, -2.6, -0.55)
    else if (name === 'down') c.ellipse(0, -14, width / 2, 17, 0, 0, TAU)
    else if (name === 'air') c.arc(0, -46, 62, this.frame, this.frame + 4.2)
    else if (name === 'airDown') c.arc(0, -20, 50, 0.4, 2.7)
    else if (name === 'burst') {
      c.lineWidth = 22
      if (height < 80) c.ellipse(0, -12, width / 2, 24, 0, 0, TAU)
      else c.arc(0, -56, 84, this.frame * 0.3, this.frame * 0.3 + 5.4)
    } else if (name === 'rush')
      for (const y of [-74, -48, -22]) {
        c.moveTo(-54, y)
        c.lineTo(-104, y)
      }
    c.stroke()
    c.restore()
  }

  private star(x: number, y: number, r: number, color: string, points = 5, turn = 0) {
    shape(this.c, color, () => {
      for (let i = 0; i < points * 2; i++) {
        const a = turn + (i * Math.PI) / points - Math.PI / 2
        const d = i % 2 ? r * 0.48 : r
        this.c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
      }
      this.c.closePath()
    }, 3)
  }

  private particles(still: boolean) {
    const { c } = this
    this.puffs = this.puffs.filter((p) => {
      const k = p.life / p.max
      c.globalAlpha = Math.min(1, k * 1.6)
      c.fillStyle = c.strokeStyle = p.color
      if (p.kind === 'puff') {
        c.beginPath()
        c.arc(p.x, p.y, p.r * (1.3 - k * 0.5), 0, TAU)
        c.fill()
      } else if (p.kind === 'spark') {
        c.lineCap = 'round'
        c.lineWidth = p.r * k
        c.beginPath()
        c.moveTo(p.x, p.y)
        c.lineTo(p.x - p.vx * 2.4, p.y - p.vy * 2.4)
        c.stroke()
      } else if (p.kind === 'star') this.star(p.x, p.y, p.r * (1.25 - k * 0.4), p.color, 9, p.x)
      else {
        // 場外へ飛ばされた方向から、光の柱を出す
        const [dx, dy] = [p.vx, p.vy]
        const wide = p.r * k
        c.beginPath()
        c.moveTo(p.x - dy * wide - dx * 300, p.y - dx * wide - dy * 300)
        c.lineTo(p.x + dy * wide - dx * 300, p.y + dx * wide - dy * 300)
        c.lineTo(p.x + dx * 620, p.y + dy * 620)
        c.fill()
      }
      if (!still) {
        if (p.kind !== 'beam') {
          p.x += p.vx
          p.y += p.vy
          p.vx *= 0.93
          p.vy *= 0.93
        }
        p.life--
      }
      return p.life > 0
    })
    c.globalAlpha = 1
  }

  /** 画面の外に出ている間は、いる方向をふちに出す */
  private arrow(f: Fighter, i: number) {
    if (f.state === 'gone') return
    const { c, cam } = this
    const x = (f.x - cam.x) * cam.zoom + this.w / 2
    const y = (f.y - 45 - cam.y) * cam.zoom + this.h / 2
    if (x > -10 && x < this.w + 10 && y > -10 && y < this.h + 10) return
    const cx = Math.max(38, Math.min(this.w - 38, x))
    const cy = Math.max(110, Math.min(this.h - 38, y))
    shape(c, skinOf(this.kinds, i).body, () => c.arc(cx, cy, 24, 0, TAU), 4)
    c.save()
    c.translate(cx, cy + 20)
    c.scale(0.4, 0.4)
    drawTool(c, f.kind, skinOf(this.kinds, i), { hurt: true, air: true })
    c.restore()
  }
}
