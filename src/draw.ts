import type { Fighter, GameEvent, Shot, World } from './sim'
import { BLAST, CUTIN } from './sim'
import { drawWarrior, INK, skinOf, swing, WEAPONS, type Pose } from './warriors'
import { KINDS, move, type KindName } from './kinds'

const TAU = Math.PI * 2
const i2 = (n: number) => n % 2 === 0
const TAGS = ['きみ', 'CPU']
const MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'
type Ctx = CanvasRenderingContext2D

interface Call {
  x: number
  y: number
  text: string
  color: string
  life: number
}

interface Puff {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  max: number
  color: string
  kind: 'puff' | 'spark' | 'star' | 'beam' | 'flame' | 'ring'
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

export class View {
  private c: Ctx
  private w = 1
  private h = 1
  private cam = { x: 0, y: -150, zoom: 0.8 }
  private puffs: Puff[] = []
  private calls: Call[] = []
  private shake = 0
  private white = 0 // 画面全体の光
  private calm = matchMedia('(prefers-reduced-motion: reduce)') // 強い光とゆれを弱める設定
  private mark = { text: '', life: 0, color: '#fff' } // とどめの一文字
  private dark = 0 // 奥義の間の暗さ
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
    this.calls = []
    this.shake = this.white = this.dark = this.mark.life = 0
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
  react(events: GameEvent[], w: World) {
    for (const e of events) {
      if (e.type === 'counter') {
        this.calls.push({ x: e.x, y: e.y - 110, text: '返し斬り', color: '#ffb52e', life: 50 })
        this.puffs.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: 130, life: 16, max: 16, color: '#fff', kind: 'ring' })
        this.white = 0.35
      } else if (e.type === 'armor') this.burst(e.x, e.y, 5, 6, '#ffd23f', 'spark', 6)
      else if (e.type === 'grab') this.puffs.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: 90, life: 12, max: 12, color: '#ffd23f', kind: 'ring' })
      else if (e.type === 'slam') {
        this.shake = 34
        this.white = Math.max(this.white, 0.3)
        for (let i = 0; i < 26; i++) {
          const dx = (Math.random() - 0.5) * 320
          this.puffs.push({ x: e.x + dx, y: e.y, vx: dx / 16, vy: -6 - Math.random() * 15, r: 9 + Math.random() * 14, life: 40, max: 40, color: i % 3 ? '#8d93a8' : '#ffd23f', kind: i % 3 ? 'puff' : 'spark' })
        }
      } else if (e.type === 'finish') {
        const by = 1 - e.who
        this.mark = { text: { guren: '焦', gougan: '砕', shigure: '閃' }[this.kinds[by]], life: 36, color: skinOf(this.kinds, by).glow }
        this.white = 0.95
        this.shake = 44
        for (const r of [120, 220, 340]) this.puffs.push({ x: e.x, y: e.y, vx: 0, vy: 0, r, life: 26, max: 26, color: '#fff', kind: 'ring' })
        this.burst(e.x, e.y, 46, 24, skinOf(this.kinds, by).glow, 'spark', 17)
      } else if (e.type === 'spawn' && e.kind === 'spear') this.white = 0.25
      else if (e.type === 'ult') {
        this.white = 1
        this.shake = 40
      }
      if (e.type === 'swing' && e.move in KINDS.guren.specials && e.move !== 'ult') {
        // わざの前ぶれ：名前と、力をためる輪
        const f = w.fighters[e.who]
        const { glow } = skinOf(this.kinds, e.who)
        this.calls = this.calls.filter((c) => c.life < 30)
        this.calls.push({ x: f.x, y: f.y - 160, text: KINDS[f.kind].specials[e.move as 'rush'], color: glow, life: 46 })
        this.puffs.push({ x: f.x, y: f.y - 48, vx: 0, vy: 0, r: 78, life: 14, max: 14, color: glow, kind: 'ring' })
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU
          this.puffs.push({ x: f.x + Math.cos(a) * 82, y: f.y - 48 + Math.sin(a) * 82, vx: -Math.cos(a) * 7, vy: -Math.sin(a) * 7, r: 6, life: 13, max: 13, color: glow, kind: 'spark' })
        }
      }
      if (e.type === 'dodge') this.burst(e.x, e.y - 20, 6, 3, '#e6f4ff', 'puff', 8)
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
    this.gloom(w)
    c.save()
    if (this.calm.matches) this.shake = Math.min(this.shake, 4)
    if (this.shake > 0.5) {
      c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake)
      this.shake *= 0.86
    }
    c.translate(this.w / 2, this.h / 2)
    c.scale(this.cam.zoom, this.cam.zoom)
    c.translate(-this.cam.x, -this.cam.y)
    this.roof(w)
    this.board(w)
    for (const s of w.shots) if (s.kind === 'wall' || s.kind === 'trap' || s.kind === 'clone') this.shot(s)
    w.fighters.forEach((f, i) => this.fighter(w, f, i, !title))
    for (const s of w.shots) if (s.kind !== 'wall' && s.kind !== 'trap' && s.kind !== 'clone') this.shot(s)
    w.fighters.forEach((f) => f.kind === 'guren' && f.state === 'attack' && f.move === 'ult' && !w.cutin && this.dragon(f))
    this.particles(still)
    this.callouts(still)
    c.restore()
    this.screenEffects(w, still)
    if (w.cutin) this.cutin(w)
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

  private shot(s: Shot) {
    if (s.age < 0) return
    const { c } = this
    const skin = skinOf(this.kinds, s.owner)
    const puff = (vx: number, vy: number, r: number, color: string, kind: Puff['kind'], dx = 0, dy = 0) =>
      this.puffs.push({ x: s.x + dx, y: s.y + dy, vx, vy, r, life: 18, max: 18, color, kind })
    const spread = () => Math.random() - 0.5
    c.save()
    c.translate(s.x, s.y)
    if (s.kind === 'arrow' || s.kind === 'rain') {
      const big = s.kind === 'rain' ? 1.5 : 0.85 + (s.power - 1) * 1.6
      c.rotate(Math.atan2(s.vy, s.vx))
      c.scale(big, big)
      c.globalAlpha = 0.45
      shape(c, skin.glow, () => {
        c.moveTo(30, 0)
        c.lineTo(-30, -9)
        c.lineTo(-78, 0)
        c.lineTo(-30, 9)
        c.closePath()
      }, 0)
      c.globalAlpha = 1
      shape(c, '#f2fbff', () => {
        for (const [x, y] of [[-30, -2.5], [16, -2.5], [16, -9], [36, 0], [16, 9], [16, 2.5], [-30, 2.5]]) c.lineTo(x, y)
        c.closePath()
      }, 2.5)
    } else if (s.kind === 'spear') {
      // 五月雨千閃のとどめ。天から落ちる大きな水の矢
      const fade = s.spent ? Math.max(0, 1 - s.age / s.life) : 1
      c.globalAlpha = fade
      for (const [w, col] of [[105, skin.main], [70, skin.glow], [32, '#fff']] as const) shape(c, col, () => c.rect(-w * fade, -1300, w * 2 * fade, 1360), 0)
      shape(c, '#fff', () => {
        for (const [x, y] of [[0, 90], [100, -70], [32, -44], [-32, -44], [-100, -70]]) c.lineTo(x, y)
        c.closePath()
      }, 6)
      for (let i = 0; i < 3; i++) puff(spread() * 18, -5 - Math.random() * 9, 15, i % 2 ? '#fff' : skin.glow, 'spark', spread() * 160, 50)
    } else if (s.kind === 'hammer') {
      const near = Math.min(1, Math.max(0, s.age / 26))
      if (!s.spent) {
        // 落ちる場所の影
        c.save()
        c.translate(0, -s.y)
        c.globalAlpha = 0.25 + near * 0.4
        shape(c, '#ff3b2e', () => oval(c, 0, 2, s.w * (0.4 + near * 0.6), 15), 0)
        c.restore()
      }
      c.globalAlpha = s.spent ? Math.max(0, Math.min(1, (s.life - s.age) / 20)) : 1
      if (s.spent) c.translate(Math.random() * 4, 0)
      c.rotate(Math.PI / 2)
      c.translate(-360, 0)
      c.scale(5.2, 5.2)
      WEAPONS.gougan(c, skin, 1, this.frame)
    } else if (s.kind === 'wall') {
      const up = Math.min(1, s.age / 7)
      const down = Math.min(1, (s.life - s.age) / 10)
      c.translate(0, s.h)
      c.scale(1, up * down)
      shape(c, skin.dark, () => {
        for (const [x, y] of [[-34, 0], [-28, -70], [-12, -100], [8, -122], [26, -88], [34, 0]]) c.lineTo(x, y)
        c.closePath()
      })
      shape(c, skin.main, () => {
        for (const [x, y] of [[-20, 0], [-14, -68], [6, -108], [12, -50], [6, 0]]) c.lineTo(x, y)
        c.closePath()
      }, 3)
    } else if (s.kind === 'wave') {
      shape(c, skin.main, () => {
        const d = Math.sign(s.vx)
        const k = 1 + Math.sin(s.age) * 0.15
        for (const [x, y] of [[-34, 28], [-14, -16 * k], [2, 2], [18, -44 * k], [36, 28]]) c.lineTo(x * d, y)
        c.closePath()
      })
      puff(-s.vx * 0.3, -5, 11, '#b9a48c', 'puff', spread() * 30, 20)
    } else if (s.kind === 'fire') {
      if (s.age % 4 === 0) puff(spread(), -2, 17, s.age % 8 ? '#ff5a1f' : '#ffc23d', 'flame', spread() * 20, 4)
    } else if (s.kind === 'trap') {
      const k = Math.min(1, s.age / 18) * Math.min(1, (s.life - s.age) / 20)
      c.translate(0, 8)
      c.scale(k, k * 0.3)
      c.lineCap = 'round'
      for (const [r, w, col] of [[74, 12, skin.main], [52, 11, skin.glow], [28, 10, '#fff']] as const) {
        c.lineWidth = w
        c.strokeStyle = col
        c.beginPath()
        c.arc(0, 0, r, this.frame / 7 + r, this.frame / 7 + r + 4.6)
        c.stroke()
      }
    } else if (s.kind === 'clone') {
      c.globalAlpha = 0.5 * Math.min(1, (s.life - s.age) / 15)
      c.translate(0, 45)
      c.scale(s.move.dash && s.owner === 0 ? 1 : -1, 1)
      const g = skin.glow
      drawWarrior(c, 'shigure', { main: g, dark: skin.main, light: '#fff', cloth: g, gold: '#fff', glow: '#fff' }, { time: this.frame })
    }
    c.restore()
  }

  /** 業火天焦：焔の竜 */
  private dragon(f: Fighter) {
    const m = move(f.kind, 'ult')
    const p = (f.t - m.start) / m.active
    if (p < 0 || p > 1.25) return
    const { c } = this
    const at = (u: number) => [30 + u * 640, -105 - Math.sin(u * 8.5) * 82 - u * 30]
    c.save()
    c.translate(f.x, f.y)
    c.scale(f.face, 1)
    c.globalAlpha = Math.min(1, (1.25 - p) * 5)
    const lead = p * 1.35
    const bones: number[][] = []
    for (let i = 30; i >= 0; i--) {
      const u = lead - i * 0.024
      if (u > 0) bones.push([...at(u), 13 + (30 - i) * 1.35, i])
    }
    for (const [grow, color] of [[15, '#d92c12'], [4, '#ff7a1f'], [-9, '#ffd23f']] as const)
      for (const [x, y, r, i] of bones) {
        c.fillStyle = color
        c.beginPath()
        c.arc(x, y, Math.max(2, r + grow + Math.sin(this.frame / 2 + i) * 3), 0, TAU)
        // 背びれの炎
        if (grow > 10 && i % 3 === 0) {
          c.moveTo(x - 20, y - r)
          c.lineTo(x - 34, y - r - 46 - Math.sin(this.frame / 2 + i) * 8)
          c.lineTo(x + 16, y - r)
        }
        c.fill()
      }
    if (bones.length) {
      const [x, y] = bones[bones.length - 1]
      const [bx, by] = at(lead - 0.03)
      c.translate(x, y)
      c.rotate(Math.atan2(y - by, x - bx) * 0.7)
      const poly = (color: string, pts: number[][], width = 5) => shape(c, color, () => {
        for (const [px, py] of pts) c.lineTo(px, py)
        c.closePath()
      }, width)
      const jaw = 12 + Math.sin(this.frame / 3) * 9
      for (const d of [0, 20]) poly('#ffd23f', [[-34 + d, -38], [-112 + d, -96], [-14 + d, -52]])
      poly('#b81f10', [[-30, 10], [40, 24 + jaw], [104, 30 + jaw], [48, 50 + jaw], [-22, 44]])
      poly('#ff5a1f', [[-52, -44], [6, -62], [58, -34], [122, -26], [128, -4], [66, 10], [-20, 18], [-58, 6]])
      for (const px of [52, 78, 104]) poly('#fff', [[px, 4], [px + 16, 0], [px + 9, 24]], 2.5)
      poly('#fff6b0', [[8, -34], [44, -25], [22, -16]], 4)
      for (const d of [-1, 1]) {
        c.beginPath()
        c.moveTo(116, -14)
        c.quadraticCurveTo(70, -60 * d, -40, -50 * d + Math.sin(this.frame / 4) * 16)
        c.lineWidth = 6
        c.strokeStyle = '#ffd23f'
        c.stroke()
      }
    }
    c.restore()
  }

  /** 奥義が続く間は空を暗くし、技ごとの色に染める */
  private gloom(w: World) {
    const who = w.fighters.findIndex((f, i) => (f.state === 'attack' && f.move === 'ult') || w.shots.some((s) => s.owner === i && (s.kind === 'hammer' || s.kind === 'spear' || s.kind === 'rain')))
    this.dark += ((who >= 0 ? 1 : 0) - this.dark) * 0.16
    if (this.dark < 0.02) return
    const { c, w: width, h } = this
    c.save()
    c.globalAlpha = this.dark * 0.86
    c.fillStyle = '#0a0512'
    c.fillRect(0, 0, width, h)
    if (who >= 0) {
      const f = w.fighters[who]
      const skin = skinOf(this.kinds, who)
      const cx = (f.kind === 'guren' ? f.x + f.face * 250 : w.fighters[1 - who].x) - this.cam.x
      c.translate(width / 2 + cx * this.cam.zoom, h * 0.4)
      // 中心から広がる光のすじ
      c.fillStyle = skin.main
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU + this.frame / 90
        c.globalAlpha = this.dark * (0.25 + 0.2 * Math.sin(this.frame / 5 + i * 2))
        c.beginPath()
        c.moveTo(0, 0)
        c.arc(0, 0, width, a, a + 0.15)
        c.fill()
      }
      if (f.kind === 'shigure') {
        // 雨矢を呼ぶ水の輪
        c.globalAlpha = this.dark
        c.scale(1, 0.24)
        c.translate(0, -h * 1.1)
        c.strokeStyle = skin.glow
        for (const r of [0.13, 0.2, 0.25]) {
          c.lineWidth = 9
          c.setLineDash([r * width * 0.7, 16])
          c.lineDashOffset = this.frame * (r > 0.15 ? 5 : -5)
          c.beginPath()
          c.arc(0, 0, r * width, 0, TAU)
          c.stroke()
        }
      }
    }
    c.restore()
  }

  /** 光、とどめの一文字、映画のような黒帯 */
  private screenEffects(w: World, still: boolean) {
    const { c, w: width, h } = this
    c.save()
    if (this.dark > 0.05 && !w.cutin) {
      c.fillStyle = '#000'
      const bar = h * 0.055 * this.dark
      c.fillRect(0, h - bar, width, bar)
    }
    if (this.mark.life > 0) {
      const k = this.mark.life / 36
      const size = Math.min(width, h) * (0.72 + k * 0.25)
      c.globalAlpha = Math.min(1, k * 2.2) * 0.92
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.lineJoin = 'round'
      c.font = `800 ${size}px ${MINCHO}`
      c.lineWidth = size * 0.07
      c.strokeStyle = INK
      c.strokeText(this.mark.text, width / 2, h * 0.46)
      c.fillStyle = this.mark.color
      c.fillText(this.mark.text, width / 2, h * 0.46)
      if (!still) this.mark.life--
    }
    if (this.white > 0.02) {
      c.globalAlpha = this.white * (this.calm.matches ? 0.2 : 0.8)
      c.fillStyle = '#fff'
      c.fillRect(0, 0, width, h)
      this.white *= 0.8
    }
    c.restore()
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
    if (live && f.move === 'rise' && this.frame % 2 === 0) this.puffs.push({ x: f.x, y: f.y, vx: 0, vy: 2, r: 19, life: 20, max: 20, color: f.kind === 'gougan' ? '#c9b8a6' : f.kind === 'shigure' ? '#8feaff' : '#ff8a2a', kind: 'puff' })

    const { glow } = skin
    const pose: Pose = { time: this.frame + i * 40, run: running ? f.x / 15 : 0, air: !f.ground, rise: f.vy < 0, hurt: f.state === 'hurt' || f.state === 'dizzy' || f.state === 'held' }
    let trail: number | null = null
    if (attacking) {
      const s = swing(f.kind, f.move, f.t, m.start, m.active, m.end)
      pose.weapon = s.weapon
      pose.reach = s.reach
      pose.crouch = f.ground ? (live ? 7 : 4) : 0
      pose.power = f.move === 'ult' ? 1 : live || f.t < m.start ? 0.6 : 0
      trail = s.trail
      if (f.move === 'rush') pose.tilt = live ? (f.kind === 'shigure' ? -0.25 : 0.3) : 0
      if (f.move === 'riposte' && live) pose.tilt = 0.25
      if (f.move === 'throw' && f.t < m.start) pose.crouch = 0
      if (f.kind === 'guren' && f.move === 'burst' && live) pose.tilt = (f.t - m.start) * 0.62
      if (live && f.move === 'air' && f.kind === 'gougan') pose.tilt = 0.2
    } else if (f.state === 'charge') {
      const k = Math.min(1, f.t / 60)
      pose.weapon = f.kind === 'shigure' ? (f.move === 'up' ? -86 : f.move === 'down' ? -20 : 0) : f.move === 'up' ? 50 : f.move === 'down' ? -20 : -165
      pose.crouch = 8
      pose.power = 0.3 + k * 0.7
      if (f.t > 8) {
        pose.tilt = Math.sin(this.frame * 1.9) * 0.015 * (1 + k * 2)
        if (this.frame % 3 === 0) this.puffs.push({ x: f.x + (Math.random() - 0.5) * 60, y: f.y, vx: 0, vy: -4 - k * 4, r: 5 + k * 4, life: 18, max: 18, color: glow, kind: 'spark' })
      }
    }
    if (f.state === 'hurt') pose.tilt = -0.3 - (speed > 11 ? this.frame * 0.35 : 0)
    if (f.state === 'dizzy') pose.tilt = Math.sin(this.frame / 9) * 0.16
    if (f.state === 'shield') Object.assign(pose, { weapon: -80, crouch: 8, reach: 6 })
    if (f.state === 'dodge') {
      pose.tilt = f.ground && Math.abs(f.vx) > 3 ? (f.t / 25) * TAU * Math.sign(f.vx * f.face) : 0.25
      pose.crouch = 9
    }
    if (f.state === 'helpless') Object.assign(pose, { tilt: Math.sin(this.frame / 10) * 0.2, weapon: 100 })

    // 残像：回避、突進、奥義
    if (f.state === 'dodge' || (live && (f.move === 'rush' || f.move === 'riposte')))
      for (const k of [3, 2, 1]) {
        c.save()
        c.globalAlpha = 0.13 * (4 - k)
        c.translate(f.x - f.vx * k * 2.6, f.y - (f.ground ? 0 : f.vy * k * 2.6))
        c.scale(f.face, 1)
        drawWarrior(c, f.kind, { main: glow, dark: glow, light: glow, cloth: glow, gold: glow, glow }, pose)
        c.restore()
      }

    c.save()
    c.translate(f.x, f.y)
    if (f.safe > 0 && f.state !== 'dodge' && !attacking && this.frame % 6 < 3) c.globalAlpha = 0.45
    if (f.state === 'dodge') c.globalAlpha = 0.7
    // 奥義が使えるときは、足もとから気が立ちのぼる
    if (f.gauge >= 100 && this.frame % 4 === 0) this.puffs.push({ x: f.x + (Math.random() - 0.5) * 70, y: f.y - 5, vx: 0, vy: -4, r: 7, life: 24, max: 24, color: glow, kind: 'spark' })
    c.scale(f.face, 1)
    if (live) this.effect(f, m.box, glow)
    if (trail !== null && pose.weapon !== undefined) this.slash(f, trail, pose.weapon, glow)
    const flash = this.flash[i] > 0
    if (flash) this.flash[i]--
    drawWarrior(c, f.kind, flash ? { main: '#fff', dark: '#ffe1c4', light: '#fff', cloth: '#fff', gold: '#fff', glow: '#ff4a36' } : skin, pose)
    c.restore()

    if (f.state === 'shield') {
      c.globalAlpha = 0.5
      shape(c, '#bfeaff', () => c.arc(f.x, f.y - 52, 42 + f.shield * 0.5, 0, TAU), 4)
      c.globalAlpha = 1
    }
    if (f.state === 'dizzy') {
      for (let k = 0; k < 3; k++) {
        const a = this.frame / 10 + (k * TAU) / 3
        this.star(f.x + Math.cos(a) * 36, f.y - 122 + Math.sin(a) * 9, 9, '#ffe27a')
      }
    }
    if (!tag) return
    // だれが自分か分かる札
    const label = `${TAGS[i]} ${k.name}`
    c.font = `800 20px ${MINCHO}`
    c.textAlign = 'center'
    const y = f.y - 138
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

  /** 武器の先が通ったあとの軌跡 */
  private slash(f: Fighter, from: number, to: number, glow: string) {
    const { c } = this
    const far = f.kind === 'shigure' ? 74 : f.kind === 'gougan' ? 100 : 112
    const [a, b] = [from, to].map((d) => (d * Math.PI) / 180)
    const back = b < a
    c.save()
    c.translate(24, -52)
    for (const [r, color, alpha] of [[far, glow, 0.75], [far - 9, '#fff', 0.85]] as const) {
      c.globalAlpha = alpha
      c.fillStyle = color
      c.beginPath()
      c.arc(0, 0, r, a, b, back)
      // 振り始めほど細い、三日月の形
      c.ellipse(0, 0, r * 0.66, r * 0.66, 0, b, a, !back)
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      c.fill()
    }
    c.restore()
  }

  /** 技ごとの追加の演出。向きに合わせて反転した座標で描く */
  private effect(f: Fighter, [, , width]: readonly number[], glow: string) {
    const { c } = this
    const at = (dx: number) => f.x + dx * f.face
    const puff = (dx: number, dy: number, vx: number, vy: number, r: number, color: string, kind: Puff['kind'], life = 20) =>
      this.puffs.push({ x: at(dx), y: f.y + dy, vx: vx * f.face, vy, r, life, max: life, color, kind })
    const element = f.kind === 'guren' ? '#ff7a1f' : f.kind === 'gougan' ? '#b9a48c' : glow
    const random = () => Math.random() - 0.5
    if (f.move === 'ult') {
      if (f.kind === 'guren') for (let i = 0; i < 5; i++) puff(Math.random() * 600, -Math.random() * 20, random() * 3, -8 - Math.random() * 10, 30, i % 2 ? '#ff5a1f' : '#ffc23d', 'flame', 28)
      else if (f.kind === 'gougan') puff(random() * 160, 0, 0, -6 - Math.random() * 8, 11, i2(this.frame) ? '#8d93a8' : '#ffd23f', 'spark', 26)
      else puff(random() * 90, -40, random() * 2, -14, 9, glow, 'spark', 22)
      return
    }
    if (f.move === 'steam' && f.kind === 'guren') {
      // 陽炎：ゆらめく構え
      c.save()
      c.strokeStyle = glow
      c.lineCap = 'round'
      for (const r of [54, 68]) {
        c.globalAlpha = 0.7
        c.lineWidth = 5
        c.beginPath()
        c.arc(12, -52, r + Math.sin(this.frame / 2) * 3, -1.3, 1.3)
        c.stroke()
      }
      c.restore()
      puff(random() * 60, -10, 0, -3, 13, element, 'flame')
    } else if (f.move === 'burst' && f.kind === 'guren') {
      // 焔車：自分ごと回る炎の輪
      c.save()
      c.lineCap = 'round'
      for (const [r, col, wide] of [[92, '#ff5a1f', 20], [84, '#ffd23f', 9]] as const) {
        c.strokeStyle = col
        c.lineWidth = wide
        c.beginPath()
        c.arc(0, -54, r, this.frame * 0.62, this.frame * 0.62 + 4.7)
        c.stroke()
      }
      c.restore()
      puff(random() * 180, -20 - Math.random() * 80, random() * 6, -4, 16, element, 'flame')
    } else if (f.move === 'rise') puff(random() * 50, -10, 0, 3, 16, element, f.kind === 'guren' ? 'flame' : 'spark')
    else if (f.move === 'riposte' || (f.move === 'rush' && f.kind === 'guren')) puff(-30, -20 - Math.random() * 60, -3, random(), 16, element, 'flame')
    else if (f.move === 'side' && f.power > 1.2 && width) puff(60 + Math.random() * 50, -30 - Math.random() * 50, 3, random() * 3, 12, element, 'spark')
  }

  private callouts(still: boolean) {
    const { c } = this
    c.textAlign = 'center'
    c.lineJoin = 'round'
    this.calls = this.calls.filter((k) => {
      c.globalAlpha = Math.min(1, k.life / 12)
      c.font = `800 ${34 + Math.max(0, k.life - 40) * 4}px ${MINCHO}`
      c.lineWidth = 9
      c.strokeStyle = INK
      c.strokeText(k.text, k.x, k.y)
      c.fillStyle = k.color
      c.fillText(k.text, k.x, k.y)
      if (!still) {
        k.life--
        k.y -= 0.5
      }
      return k.life > 0
    })
    c.globalAlpha = 1
  }

  /** 奥義の前の演出。①画面いっぱいの「奥義」 ②キャラと技の名 ③せりふの字幕 */
  private cutin(w: World) {
    const { c, w: width, h } = this
    const { who, t } = w.cutin!
    const f = w.fighters[who]
    const skin = skinOf(this.kinds, who)
    const k = KINDS[f.kind]
    c.save()
    c.textAlign = 'center'
    c.lineJoin = 'round'
    c.fillStyle = '#0a0512'
    c.globalAlpha = 0.9
    c.fillRect(0, 0, width, h)
    c.globalAlpha = 1
    const text = (str: string, x: number, y: number, size: number, color: string, edge = 0.16) => {
      c.font = `800 ${size}px ${MINCHO}`
      c.lineWidth = size * edge
      c.strokeStyle = INK
      c.strokeText(str, x, y)
      c.fillStyle = color
      c.fillText(str, x, y)
    }
    // 中心から飛び出す線
    c.save()
    c.translate(width / 2, h / 2)
    for (let i = 0; i < 40; i++) {
      const a = i * 2.399 + Math.floor(t / 2) * 0.7
      const from = Math.min(width, h) * (t < 34 ? 0.3 : 0.46)
      c.fillStyle = i % 3 ? skin.main : skin.glow
      c.beginPath()
      c.moveTo(Math.cos(a) * from, Math.sin(a) * from)
      c.arc(0, 0, width, a, a + 0.035)
      c.fill()
    }
    c.restore()

    if (t < 34) {
      // 使った瞬間。打ちつけるように現れ、そのあと少しずつ迫る
      const size = Math.min(width * 0.46, h * 0.72)
      const slam = 1 + Math.max(0, 1 - t / 6) * 1.6 + t * 0.003
      const jolt = Math.max(0, 14 - t) * 1.8
      c.translate(width / 2 + (Math.random() - 0.5) * jolt, h / 2 + (Math.random() - 0.5) * jolt)
      c.rotate(-0.05)
      c.scale(slam, slam)
      text('奥義', 0, size * 0.36, size, t % 6 < 2 && t < 14 ? '#fff' : skin.glow, 0.1)
    } else {
      const u = t - 34
      const enter = 1 - (1 - Math.min(1, u / 10)) ** 3
      const leave = Math.max(0, (t - CUTIN + 8) / 8)
      const dir = who ? -1 : 1
      const size = Math.min(h * 0.56, width * 0.5)
      const open = (size / 2) * enter * (1 - leave)
      c.save()
      c.translate(width / 2, h * 0.45)
      c.rotate(-0.07 * dir)
      c.beginPath()
      c.rect(-width, -open, width * 2, open * 2)
      c.fillStyle = skin.dark
      c.fill()
      c.save()
      c.clip()
      for (let i = 0; i < 34; i++) {
        const y = (((i * 0.618) % 1) - 0.5) * size
        const x = ((i * 397 + u * (56 + (i % 5) * 18)) % (width * 1.6)) - width * 0.8
        c.fillStyle = i % 3 ? skin.main : skin.light
        c.globalAlpha = 0.7
        c.fillRect(-x * dir, y, 320, 3 + (i % 4) * 4)
      }
      c.globalAlpha = 1
      c.translate(dir * (-width * (0.27 + (1 - enter) * 0.7) + u * 0.6), size * 0.6)
      c.scale((size / 100) * dir, size / 100)
      drawWarrior(c, f.kind, skin, { time: t * 1.5, crouch: 6, weapon: f.kind === 'shigure' ? -14 : f.kind === 'gougan' ? -118 : -62, power: 1, reach: f.kind === 'shigure' ? 8 : 0 })
      c.restore()
      c.fillStyle = skin.gold
      c.fillRect(-width, -open - 7, width * 2, 9)
      c.fillRect(-width, open - 2, width * 2, 9)
      if (!leave) {
        // 技の名を、一文字ずつ打ちつける
        const name = [...k.specials.ult]
        const letter = Math.min(size * 0.4, (width * 0.58) / name.length)
        name.forEach((ch, i) => {
          const v = u - 8 - i * 4
          if (v < 0) return
          const pop = 1 + Math.max(0, 1 - v / 6) * 1.8
          c.save()
          c.translate(dir * width * 0.18 + (i - (name.length - 1) / 2) * letter, 0)
          c.scale(pop, pop)
          text(ch, 0, letter * 0.4, letter, v < 5 ? skin.glow : '#fff')
          c.restore()
        })
        if (u > 26) text(k.ultYomi, dir * width * 0.18, -letter * 0.68, letter * 0.27, skin.glow, 0.3)
      }
      c.restore()
      // 字幕
      if (u > 14) {
        const px = Math.min(44, width * 0.036)
        const y = h * 0.9
        const shown = k.ultLine.slice(0, Math.ceil((u - 14) / 1.6))
        c.globalAlpha = 0.82
        c.fillStyle = '#000'
        c.fillRect(0, y - px * 1.35, width, px * 2.1)
        c.globalAlpha = 1
        text(`「${shown}」`, width / 2, y, px, '#fff', 0.12)
      }
    }
    c.restore()
    if (t === CUTIN - 1) this.white = 1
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
      } else if (p.kind === 'flame') {
        c.beginPath()
        c.moveTo(p.x, p.y - p.r * 2.1 * k)
        c.quadraticCurveTo(p.x + p.r * k * 1.3, p.y, p.x, p.y + p.r * 0.7 * k)
        c.quadraticCurveTo(p.x - p.r * k * 1.3, p.y, p.x, p.y - p.r * 2.1 * k)
        c.fill()
      } else if (p.kind === 'ring') {
        c.lineWidth = 7 * k
        c.beginPath()
        c.arc(p.x, p.y, p.r * k, 0, TAU)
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
    shape(c, skinOf(this.kinds, i).main, () => c.arc(cx, cy, 24, 0, TAU), 4)
    c.save()
    c.translate(cx, cy + 20)
    c.scale(0.4, 0.4)
    drawWarrior(c, f.kind, skinOf(this.kinds, i), { hurt: true, air: true })
    c.restore()
  }
}
