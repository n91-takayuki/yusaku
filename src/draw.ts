import type { Fighter, GameEvent, Platform, Shot, World } from './sim'
import { BLAST, CUTIN } from './sim'
import { drawWarrior, INK, skinOf, WEAPONS, type Pose } from './warriors'
import { KINDS, move, type KindName } from './kinds'
import { SCENERY } from './scenery'
import type { StageName } from './stages'
import { poseOf } from './poses'
import { SHOW } from './show'
import { edgeOf, ripe, type World3 } from './sim3'
import type { Body, World3D } from './world3d'

const TAU = Math.PI * 2
export const percent = (damage: number) => `${Math.floor(damage)}%`
const MARKS: Record<KindName, string> = { guren: '焦', gougan: '砕', shigure: '閃', hayate: '嵐', yugen: '幻' }
const i2 = (n: number) => n % 2 === 0
const TAGS = ['きみ', 'CPU']
const MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'
type Ctx = CanvasRenderingContext2D

/** とび出すダメージの数字 */
interface Pop {
  x: number
  y: number
  z: number
  dx: number
  text: string
  size: number
  life: number
  color: string
}

interface Call {
  x: number
  y: number
  z?: number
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

/** 砕けた画面のかけら。中心ほど細かい */
interface Shard { x: number; y: number; at: [number, number][]; far: number; spin: number; flip: number; tone: number }
function shatter(w: number, h: number): Shard[] {
  const [ox, oy] = [w / 2, h * 0.48]
  const spokes = 15
  const rings = [0, 0.1, 0.24, 0.46, 0.8, 1.5]
  const reach = Math.hypot(w, h) * 0.5
  const point = (r: number, i: number): [number, number] => {
    const n = ((i % spokes) + spokes) % spokes
    const j = Math.sin(n * 7.3 + r * 3.1) * 0.5
    const a = ((n + j * 0.7) / spokes) * TAU
    const d = rings[r] * reach * (1 + Math.sin(n * 3.7 + r * 5.3) * 0.22)
    return [ox + Math.cos(a) * d, oy + Math.sin(a) * d]
  }
  const all: Shard[] = []
  for (let r = 0; r < rings.length - 1; r++)
    for (let i = 0; i < spokes; i++) {
      const quad = [point(r, i), point(r + 1, i), point(r + 1, i + 1), point(r, i + 1)]
      const x = quad.reduce((a, p) => a + p[0], 0) / 4
      const y = quad.reduce((a, p) => a + p[1], 0) / 4
      all.push({ x, y, at: quad.map((p) => [p[0] - x, p[1] - y]), far: r / rings.length, spin: Math.sin(i * 9 + r) * 0.05, flip: 0.03 + Math.abs(Math.sin(i * 5 + r)) * 0.07, tone: 60 + ((i * 53 + r * 31) % 150) })
    }
  return all
}

export class View {
  private c: Ctx
  private w = 1
  private h = 1
  private cam = { x: 0, y: -150, zoom: 0.8 }
  private puffs: Puff[] = []
  private calls: Call[] = []
  private pops: Pop[] = []
  private shake = 0
  private white = 0 // 画面全体の光
  private calm = matchMedia('(prefers-reduced-motion: reduce)') // 強い光とゆれを弱める設定
  private mark = { text: '', life: 0, color: '#fff' } // とどめの一文字
  private dark = 0 // 奥義の間の暗さ
  private flash = [0, 0]
  private frame = 0
  private stage: StageName = 'dusk'
  private invert = 0 // 奥義のとどめで、色を反転させる
  private shards: Shard[] = []
  private frozen?: HTMLCanvasElement
  private last3?: World3
  private combo = { n: 0, who: 0, life: 0, pop: 0 } // 連撃の数
  private burstOut = { t: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, color: '#fff' } // 撃破の演出
  /** 入れると、キャラと舞台は 3D 側が描き、ここは演出だけを上に重ねる */
  solid: World3D | null = null
  private bodies: (Body | null)[] = [null, null]
  private winner: { who: number; t: number } | null = null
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
    this.pops = []
    this.shake = this.white = this.dark = this.mark.life = 0
    this.invert = this.burstOut.t = 0
    this.winner = null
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
        this.calls.push({ x: e.x, y: e.y - 110, z: e.z ?? 0, text: '返し斬り', color: '#ffb52e', life: 50 })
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
        this.mark = { text: MARKS[this.kinds[by]], life: 36, color: skinOf(this.kinds, by).glow }
        this.white = 0.95
        this.invert = 9
        this.shake = 60
        // 屋根いっぱいに噴き上がる
        const color = skinOf(this.kinds, by).glow
        for (let i = 0; i < 60; i++) {
          const dx = (Math.random() - 0.5) * 1000
          this.puffs.push({ x: e.x + dx, y: 0, vx: dx / 90, vy: -10 - Math.random() * 26, r: 12 + Math.random() * 16, life: 46, max: 46, color: i % 3 ? color : '#fff', kind: this.kinds[by] === 'guren' ? 'flame' : 'spark' })
        }
        for (const r of [180, 340, 560]) this.puffs.push({ x: e.x, y: e.y, vx: 0, vy: 0, r, life: 26, max: 26, color: '#fff', kind: 'ring' })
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
        this.calls.push({ x: f.x, y: f.y - 160, z: 'z' in f ? (f.z as number) : 0, text: KINDS[f.kind].specials[e.move as 'rush'], color: glow, life: 46 })
        this.puffs.push({ x: f.x, y: f.y - 48, vx: 0, vy: 0, r: 78, life: 14, max: 14, color: glow, kind: 'ring' })
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU
          this.puffs.push({ x: f.x + Math.cos(a) * 82, y: f.y - 48 + Math.sin(a) * 82, vx: -Math.cos(a) * 7, vy: -Math.sin(a) * 7, r: 6, life: 13, max: 13, color: glow, kind: 'spark' })
        }
      }
      if (e.type === 'dodge') this.burst(e.x, e.y - 20, 6, 3, '#e6f4ff', 'puff', 8)
      if (e.type === 'hit') {
        const { glow } = skinOf(this.kinds, 1 - e.who)
        this.pops.push({ x: e.x, y: e.y - 40, z: e.z ?? 0, dx: (Math.random() - 0.5) * 3, text: String(Math.max(1, Math.round(e.damage))), size: 26 + Math.min(44, e.damage * 2) + Math.min(26, ((e.chain ?? 1) - 1) * 4), life: 52, color: e.damage > 11 ? '#ffe14a' : glow })
        if ((e.chain ?? 0) > 1) this.combo = { n: e.chain!, who: 1 - e.who, life: 74, pop: 10 }
        const strong = Math.min(1, e.speed / 24)
        // 強く当たるほど、光の筋と輪が増える
        this.burst(e.x, e.y, 10 + Math.round(strong * 30), 9 + strong * 16, glow, 'spark', 9 + strong * 8)
        for (let i = 0; i < 1 + Math.round(strong * 2); i++) this.puffs.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: 90 + i * 80 + strong * 120, life: 18 + i * 5, max: 18 + i * 5, color: i % 2 ? '#fff' : glow, kind: 'ring' })
        if (strong > 0.45) {
          this.white = Math.max(this.white, 0.22)
          for (let i = 0; i < 14; i++) this.puffs.push({ x: e.x + (Math.random() - 0.5) * 150, y: 0, vx: (Math.random() - 0.5) * 5, vy: -9 - Math.random() * 16, r: 12, life: 30, max: 30, color: i % 2 ? '#fff' : glow, kind: this.kinds[1 - e.who] === 'guren' ? 'flame' : 'spark' })
        }
        this.burst(e.x, e.y, 6 + Math.round(e.speed / 2), 5 + e.speed * 0.4, '#ffe27a', 'spark', 7)
        this.puffs.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: 26 + e.speed * 2.2, life: 11, max: 11, color: '#fff7e0', kind: 'star' })
        this.shake = Math.min(30, e.speed * 1.1)
        this.flash[e.who] = 6
      } else if (e.type === 'block') this.burst(e.x, e.y, 6, 5, '#bfeaff', 'spark', 6)
      else if (e.type === 'break') this.burst(e.x, e.y, 18, 10, '#bfeaff', 'spark', 10)
      else if (e.type === 'land' || e.type === 'jump') this.burst(e.x, e.y, 5, 2.5, '#ffe9cf', 'puff', 8)
      else if (e.type === 'ko') {
        const x = Math.max(BLAST.left, Math.min(BLAST.right, e.x))
        const y = Math.max(BLAST.top, Math.min(BLAST.bottom, e.y))
        const side = x === e.x ? 0 : -Math.sign(e.x)
        const [dx, dy] = [side, side ? 0 : e.y > 0 ? -1 : 1]
        const lost = skinOf(this.kinds, e.who)
        for (const [r, color, life] of [[230, lost.main, 58], [150, lost.glow, 50], [70, '#ffffff', 42]] as const)
          this.puffs.push({ x, y, vx: dx, vy: dy, r, life, max: life, color, kind: 'beam' })
        for (const r of [160, 300, 480]) this.puffs.push({ x, y, vx: 0, vy: 0, r, life: 34, max: 34, color: '#fff', kind: 'ring' })
        this.burst(x, y, 50, 30, '#fff7e0', 'spark', 20)
        this.burst(x, y, 34, 20, lost.glow, 'star', 16)
        this.burstOut = { t: 62, x: this.solid ? e.x : x, y: this.solid ? e.y : y, z: e.z ?? 0, dx, dy, color: skinOf(this.kinds, 1 - e.who).glow }
        this.shake = 50
        this.white = 1
      }
    }
  }

  /** 3D のとき。舞台は world3d.ts が描き、文字と画面全体の光をここで重ねる */
  draw3(w: World3, still = false, title = false) {
    const { c, solid } = this
    if (!solid) return
    if (!still) this.frame++
    this.kinds = [w.fighters[0].kind, w.fighters[1].kind]
    this.stage = w.stage
    this.last3 = w
    this.puffs = []
    if (this.winner) return this.victory(w as unknown as World)
    const busy = w.fighters.some((f) => f.state === 'attack' && f.move === 'ult') || w.shots.some((s) => ['hammer', 'spear', 'rain', 'gale', 'ghost', 'maw'].includes(s.kind))
    this.dark += ((busy ? 1 : 0) - this.dark) * 0.16
    w.fighters.forEach((f, i) => {
      if (f.state === 'gone') {
        this.bodies[i] = null
        return
      }
      const speed = Math.hypot(f.vx, f.vz)
      const m = move(f.kind, f.move)
      const gone = f.state === 'attack' && !!m.vanish && f.t >= m.start && f.t < m.start + m.active
      const { pose } = poseOf(f, this.frame, i, speed, this.frame / 3.4)
      const flash = this.flash[i] > 0
      if (flash && !still) this.flash[i]--
      this.bodies[i] = { pose, flash, hide: gone || (f.safe > 0 && f.state !== 'dodge' && f.state !== 'attack' && this.frame % 6 < 3) }
    })
    const cut = w.cutin && w.cutin.t >= 30 ? { ...w.cutin, kind: 'cutin' as const } : undefined
    if (cut) this.bodies[cut.who] = { pose: this.readyPose(w.fighters[cut.who].kind, cut.t), flash: false, hide: false }
    solid.render(w, this.bodies, this.frame, this.dark, still, title ? { who: 0, t: 0, kind: 'title' } : cut)

    c.clearRect(0, 0, this.w, this.h)
    if (!title && !w.cutin) this.marks(w)
    if (!title && !w.cutin) this.tension(w, still)
    this.numbers(still, (x, y, z) => solid.spot(x, y, z))
    this.names(still, (x, y, z) => solid.spot(x, y, z))
    if (!title) this.screenEffects(w as unknown as World, still)
    if (w.cutin) this.cutin(w as unknown as World)
  }

  /** 連撃の数と、撃破のねらいどきの知らせ */
  private tension(w: World3, still: boolean) {
    const { c, combo } = this
    c.save()
    c.textAlign = 'center'
    c.textBaseline = 'alphabetic'
    c.lineJoin = 'round'
    if (combo.life > 0) {
      c.save()
      // 続くほど、大きく、熱い色になる
      const heat = Math.min(1, (combo.n - 2) / 8)
      const size = Math.min(this.w * 0.12, 40 + combo.n * 6) * (1 + combo.pop * 0.07)
      const x = combo.who ? this.w * 0.82 : this.w * 0.18
      c.globalAlpha = Math.min(1, combo.life / 16)
      c.translate(x + (Math.random() - 0.5) * combo.pop * heat, this.h * 0.36)
      c.rotate(-0.08)
      c.font = `800 ${size}px ${MINCHO}`
      c.lineWidth = size * 0.16
      c.strokeStyle = INK
      c.strokeText(`${combo.n}`, 0, 0)
      c.fillStyle = `color-mix(in oklab, #ff3b1f ${heat * 100}%, #ffe14a)`
      c.fillText(`${combo.n}`, 0, 0)
      c.font = `800 ${size * 0.42}px ${MINCHO}`
      const label = combo.n > 9 ? '大連撃' : '連撃'
      c.strokeText(label, 0, size * 0.52)
      c.fillStyle = '#fff'
      c.fillText(label, 0, size * 0.52)
      c.restore()
      if (!still) {
        combo.life--
        if (combo.pop > 0) combo.pop--
      }
    }
    w.fighters.forEach((f, i) => {
      if (!ripe(f)) return
      const at = this.solid!.spot(f.x, f.y - KINDS[f.kind].body.height * (i ? 2.25 : 1.75), f.z)
      if (!at.front) return
      const cornered = edgeOf(f) > 0.55
      c.globalAlpha = 0.72 + Math.sin(this.frame / 5) * 0.28
      c.font = `800 ${cornered ? 26 : 20}px ${MINCHO}`
      c.lineWidth = 7
      c.strokeStyle = INK
      const label = cornered ? (i ? '追い込み' : '追い込まれ') : i ? '撃破のねらいどき' : '危険'
      // 上のボタンと時計には重ねない
      const y = Math.max(128, at.y)
      c.strokeText(label, at.x, y)
      c.fillStyle = '#ff4a36'
      c.fillText(label, at.x, y)
    })
    c.restore()
  }

  /** 相手の名札と、注目の印。見えないときは、いる方向を示す */
  private marks(w: World3) {
    const { c } = this
    const foe = w.fighters[1]
    if (foe.state === 'gone') return
    const skin = skinOf(this.kinds, 1)
    const at = this.solid!.spot(foe.x, foe.y - 52, foe.z)
    const out = !at.front || at.x < 20 || at.x > this.w - 20 || at.y < 20 || at.y > this.h - 20
    c.textAlign = 'center'
    c.lineJoin = 'round'
    if (out) {
      const a = Math.atan2(at.y - this.h / 2, (at.x - this.w / 2) * (at.front ? 1 : -1))
      const x = this.w / 2 + Math.cos(a) * this.w * 0.42
      const y = this.h / 2 + (at.front ? Math.sin(a) : Math.abs(Math.sin(a))) * this.h * 0.32
      c.save()
      c.translate(x, y)
      c.rotate(a)
      shape(c, skin.glow, () => {
        c.moveTo(26, 0)
        c.lineTo(-14, -20)
        c.lineTo(-6, 0)
        c.lineTo(-14, 20)
        c.closePath()
      }, 5)
      c.restore()
      return
    }
    const top = this.solid!.spot(foe.x, foe.y - KINDS[foe.kind].body.height * 1.5, foe.z)
    top.y = Math.max(156, top.y)
    c.font = `800 ${Math.max(16, Math.min(26, 24 * top.scale))}px ${MINCHO}`
    c.lineWidth = 6
    c.strokeStyle = INK
    const label = `CPU ${KINDS[foe.kind].name}`
    c.strokeText(label, top.x, top.y)
    c.fillStyle = '#fff'
    c.fillText(label, top.x, top.y)
    if (this.solid!.lock) {
      // 注目：四つのかぎ形が、相手を囲んで回る
      const r = Math.max(34, 74 * at.scale)
      c.save()
      c.translate(at.x, at.y)
      c.rotate(this.frame / 70)
      for (const [w, col] of [[8, INK], [4, skin.glow]] as const) {
        c.lineWidth = w
        c.strokeStyle = col
        for (let i = 0; i < 4; i++) {
          c.beginPath()
          c.arc(0, 0, r, (i * Math.PI) / 2 + 0.35, (i * Math.PI) / 2 + 1.2)
          c.stroke()
        }
      }
      c.restore()
    }
  }

  /** ダメージの数字。大きいほど派手に */
  private numbers(still: boolean, spot: (x: number, y: number, z: number) => { x: number; y: number; front: boolean }) {
    const { c } = this
    c.save()
    c.textAlign = 'center'
    c.lineJoin = 'round'
    this.pops = this.pops.filter((p) => {
      const t = 52 - p.life
      const at = spot(p.x, p.y - t * 1.3, p.z)
      if (at.front) {
        const pop = 1 + Math.max(0, 1 - t / 8) * 1.4
        c.globalAlpha = Math.min(1, p.life / 14)
        c.font = `800 ${p.size * pop}px ${MINCHO}`
        c.lineWidth = p.size * pop * 0.2
        c.strokeStyle = INK
        const x = at.x + p.dx * t
        c.strokeText(p.text, x, at.y)
        c.fillStyle = t < 5 ? '#fff' : p.color
        c.fillText(p.text, x, at.y)
      }
      if (!still) p.life--
      return p.life > 0
    })
    c.restore()
  }

  private names(still: boolean, spot: (x: number, y: number, z: number) => { x: number; y: number; front: boolean }) {
    const { c } = this
    c.save()
    c.textAlign = 'center'
    c.lineJoin = 'round'
    this.calls = this.calls.filter((k) => {
      const at = spot(k.x, k.y, k.z ?? 0)
      if (at.front) {
        c.globalAlpha = Math.min(1, k.life / 12)
        c.font = `800 ${42 + Math.max(0, k.life - 38) * 5}px ${MINCHO}`
        c.lineWidth = 10
        c.strokeStyle = INK
        c.strokeText(k.text, at.x, Math.max(150, at.y))
        c.fillStyle = k.color
        c.fillText(k.text, at.x, Math.max(150, at.y))
      }
      if (!still) k.life--
      return k.life > 0
    })
    c.restore()
  }

  draw(w: World, still = false, title = false) {
    const { c } = this
    if (!still) this.frame++
    this.kinds = [w.fighters[0].kind, w.fighters[1].kind]
    this.stage = w.stage
    if (this.winner) return this.victory(w)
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
    for (const p of w.plats.slice(1)) this.board(p)
    for (const s of w.shots) if (s.kind === 'wall' || s.kind === 'trap' || s.kind === 'clone') this.shot(s)
    w.fighters.forEach((f, i) => this.fighter(w, f, i, !title && !w.cutin))
    for (const s of w.shots) if (s.kind !== 'wall' && s.kind !== 'trap' && s.kind !== 'clone') this.shot(s)
    w.fighters.forEach((f) => f.kind === 'guren' && f.state === 'attack' && f.move === 'ult' && !w.cutin && this.dragon(f))
    this.particles(still)
    this.callouts(still)
    c.restore()
    this.weather()
    this.screenEffects(w, still)
    if (w.cutin) this.cutin(w)
    this.numbers(still, (x, y) => ({ x: (x - this.cam.x) * this.cam.zoom + this.w / 2, y: (y - this.cam.y) * this.cam.zoom + this.h / 2, front: !title }))
    if (!title && !w.cutin) w.fighters.forEach((f, i) => this.arrow(f, i))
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
    const t = SCENERY[this.stage]
    t.sky.forEach((color, i) => g.addColorStop([0, 0.45, 0.75, 1][i], color))
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffeccb'
    if (this.stage !== 'snow') for (const s of this.stars) {
      c.globalAlpha = 0.35 + 0.3 * Math.sin(this.frame / 40 + s.x * 30)
      c.beginPath()
      c.arc(s.x * w, s.y * h, s.r, 0, TAU)
      c.fill()
    }
    c.globalAlpha = 1
    const px = this.cam.x
    const u = Math.max(w, h) / 1000
    c.fillStyle = t.orb
    c.beginPath()
    c.arc(w * t.orbAt[0] - px * 0.03, h * t.orbAt[1], t.orbAt[2] * u, 0, TAU)
    c.fill()
    // 雲の帯
    for (let i = 0; i < 7; i++) {
      const span = w + 500 * u
      const x = ((((i * 0.37 * span + this.frame * (0.12 + i * 0.03) - px * 0.06) % span) + span) % span) - 250 * u
      const y = h * (0.2 + 0.085 * i)
      c.fillStyle = t.cloud[i % 2]
      c.beginPath()
      c.roundRect(x, y, 250 * u, 17 * u, 9 * u)
      c.roundRect(x + 55 * u, y - 13 * u, 130 * u, 17 * u, 9 * u)
      c.fill()
    }
    // 遠くの町の屋根
    for (const [depth, color, base] of [[0.08, t.far[0], 0.84], [0.16, t.far[1], 0.92]] as const) {
      c.fillStyle = color
      const size = 150 * u
      for (let i = -2; i * size < w + size * 2; i++) {
        const x = i * size - ((px * depth) % size)
        const y = h * base
        c.beginPath()
        c.moveTo(x, y)
        if (this.stage === 'lake') {
          // 湖の向こうの山なみ
          c.lineTo(x + size * 0.4, y - 74 * u)
          c.lineTo(x + size * 0.62, y - 46 * u)
          c.lineTo(x + size * 0.8, y - 60 * u)
          c.lineTo(x + size, y)
        } else {
          c.quadraticCurveTo(x + size * 0.3, y - 8 * u, x + size * 0.5, y - 58 * u)
          c.quadraticCurveTo(x + size * 0.7, y - 8 * u, x + size, y)
        }
        c.lineTo(x + size, h)
        c.lineTo(x, h)
        c.fill()
      }
    }
      if (this.stage === 'lake') {
      // 水面と、ゆれる月あかり
      c.fillStyle = '#0d2347'
      c.fillRect(0, h * 0.92, w, h * 0.08)
      c.fillStyle = t.orb
      for (let i = 0; i < 9; i++) {
        c.globalAlpha = 0.5 - i * 0.04
        const wide = (26 + i * 11) * u
        c.fillRect(w * t.orbAt[0] - px * 0.03 - wide / 2 + Math.sin(this.frame / 25 + i * 1.7) * 9 * u, h * (0.925 + i * 0.008), wide, 2.5 * u)
      }
      c.globalAlpha = 1
    }
  }

  /** 雪、ホタル。いちばん手前に描く */
  private weather() {
    const { c, w, h } = this
    if (this.stage === 'dusk') return
    c.save()
    for (let i = 0; i < 60; i++) {
      const a = (i * 0.618) % 1
      const t = this.frame * (0.6 + (i % 5) * 0.22)
      if (this.stage === 'snow') {
        c.fillStyle = '#fff'
        c.globalAlpha = 0.85
        c.beginPath()
        c.arc((((a * w * 1.3 - t * 0.7 + Math.sin(t / 40 + i) * 20) % w) + w) % w, (i * 71 + t * 1.7) % h, 1.8 + (i % 4), 0, TAU)
        c.fill()
      } else if (i < 22) {
        c.fillStyle = '#d8ff8a'
        c.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t / 45 + i))
        c.beginPath()
        c.arc(a * w + Math.sin(t / 60 + i) * 50, h * (0.35 + ((i * 0.37) % 1) * 0.6) + Math.cos(t / 50 + i) * 26, 3, 0, TAU)
        c.fill()
      }
    }
    c.restore()
  }

  private roof(w: World) {
    const { c } = this
    const { half } = w.plats[0]
    const t = SCENERY[this.stage]
    c.lineJoin = 'round'
    // 下の木組み
    shape(c, t.base, () => {
      c.moveTo(-half + 60, 66)
      c.lineTo(half - 60, 66)
      c.lineTo(half - 150, 150)
      c.quadraticCurveTo(0, 270, -half + 150, 150)
      c.closePath()
    })
    c.strokeStyle = t.beam
    c.lineWidth = 9
    for (let x = -240; x <= 240; x += 80) {
      c.beginPath()
      c.moveTo(x, 76)
      c.lineTo(x * 0.82, 148)
      c.stroke()
    }
    // 瓦
    shape(c, t.tile, () => {
      c.moveTo(-half - 34, -14)
      c.quadraticCurveTo(-half - 4, 2, -half + 30, 0)
      c.lineTo(half - 30, 0)
      c.quadraticCurveTo(half + 4, 2, half + 34, -14)
      c.quadraticCurveTo(half + 26, 62, half - 34, 70)
      c.lineTo(-half + 34, 70)
      c.quadraticCurveTo(-half - 26, 62, -half - 34, -14)
    }, 6)
    c.strokeStyle = t.tileDark
    c.lineWidth = 4
    for (let x = -half + 40; x < half; x += 40) {
      c.beginPath()
      c.moveTo(x, 12)
      c.lineTo(x, 46)
      c.stroke()
    }
    for (let x = -half + 20; x <= half - 20; x += 40) shape(c, t.tileLight, () => c.arc(x, 58, 15, 0, TAU), 4)
    shape(c, t.cap, () => c.roundRect(-half + 8, -2, half * 2 - 16, 13, 6), 4)
    if (this.stage === 'snow')
      // 積もった雪
      shape(c, '#fff', () => {
        c.moveTo(-half - 30, -12)
        c.quadraticCurveTo(-half, 4, -half + 40, -1)
        c.lineTo(half - 40, -1)
        c.quadraticCurveTo(half, 4, half + 30, -12)
        c.quadraticCurveTo(half + 20, 26, half - 40, 24)
        for (let x = half - 80; x > -half; x -= 80) c.quadraticCurveTo(x + 40, 40, x, 22)
        c.quadraticCurveTo(-half - 20, 26, -half - 30, -12)
      }, 4)
  }

  private board(p: Platform) {
    const { c } = this
    const t = SCENERY[this.stage]
    const sway = Math.sin(this.frame / 30) * 3
    for (const s of [-1, 1]) {
      const x = p.x + s * (p.half - 14)
      c.strokeStyle = INK
      c.lineWidth = 4
      c.beginPath()
      c.moveTo(x, p.y + 8)
      c.lineTo(x + sway, p.y + 30)
      c.stroke()
      shape(c, t.lamp, () => oval(c, x + sway, p.y + 52, 19, 23), 5)
      c.strokeStyle = '#e07a2c'
      c.lineWidth = 3
      for (const y of [-9, 1, 11]) {
        c.beginPath()
        c.moveTo(x + sway - 14, p.y + 52 + y)
        c.lineTo(x + sway + 14, p.y + 52 + y)
        c.stroke()
      }
    }
    shape(c, t.board, () => c.roundRect(p.x - p.half, p.y - 1, p.half * 2, 17, 7), 5)
    if (this.stage === 'snow') shape(c, '#fff', () => c.roundRect(p.x - p.half + 3, p.y - 3, p.half * 2 - 6, 9, 5), 3)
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
      const big = s.kind === 'rain' ? 2.1 : 0.85 + (s.power - 1) * 1.6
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
      for (const [w, col] of [[190, skin.main], [125, skin.glow], [58, '#fff']] as const) shape(c, col, () => c.rect(-w * fade, -1300, w * 2 * fade, 1360), 0)
      shape(c, '#fff', () => {
        for (const [x, y] of [[0, 90], [175, -170], [58, -120], [-58, -120], [-175, -170]]) c.lineTo(x, y)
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
      c.translate(-590, 0)
      c.scale(7.6, 7.6)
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
    } else if (s.kind === 'tessen') {
      if (s.spent && s.age < 20) c.globalAlpha = 0.75
      c.rotate(this.frame * 0.55)
      c.translate(-28, 0)
      WEAPONS.hayate(c, skin, 0.6, this.frame)
    } else if (s.kind === 'tornado' || s.kind === 'gale') {
      const huge = s.kind === 'gale'
      const k = Math.min(1, s.age / 10) * Math.min(1, (s.life - s.age) / 8)
      const height = huge ? 620 : 135
      const wide = huge ? 250 : 58
      c.translate(0, s.h)
      c.lineCap = 'round'
      const rows = huge ? 15 : 7
      for (let i = 0; i < rows; i++) {
        const u = i / (rows - 1)
        const r = (0.22 + u * 0.9) * wide * k
        const y = -u * height * k
        const x = Math.sin(this.frame / 7 + u * 5) * wide * 0.16
        for (const [col, lw, from] of [[skin.main, huge ? 30 : 13, 0], [skin.glow, huge ? 17 : 8, 1.3], ['#fff', huge ? 8 : 4, 2.2]] as const) {
          c.globalAlpha = 0.85
          c.strokeStyle = col
          c.lineWidth = lw
          c.beginPath()
          c.ellipse(x, y, r, r * 0.27, 0, this.frame / 3 + i + from, this.frame / 3 + i + from + 3.4)
          c.stroke()
        }
      }
      if (huge) for (let i = 0; i < 3; i++) puff(spread() * 16, -14 - Math.random() * 12, 12, i % 2 ? skin.glow : '#fff', 'spark', spread() * 460, s.h - 10)
    } else if (s.kind === 'wisp') {
      const r = s.w * (s.w > 40 ? 1 : 1.1) + Math.sin(this.frame / 3) * 2
      for (const [k, col] of [[1.7, skin.main], [1.15, skin.glow], [0.6, '#fff']] as const) {
        c.globalAlpha = k > 1.5 ? 0.45 : 1
        shape(c, col, () => {
          c.moveTo(0, -r * k * 1.9)
          c.quadraticCurveTo(r * k * 1.2, -r * k * 0.2, 0, r * k)
          c.quadraticCurveTo(-r * k * 1.2, -r * k * 0.2, 0, -r * k * 1.9)
        }, 0)
      }
      if (this.frame % 3 === 0) puff(0, -2, 8, skin.glow, 'spark')
    } else if (s.kind === 'ghost') {
      this.lantern(skin, 1.15, Math.sign(s.vx), 0.35)
      if (this.frame % 3 === 0) puff(-s.vx * 0.2, 0, 16, skin.glow, 'flame')
    } else if (s.kind === 'maw') {
      // とどめ。巨大な提灯が口を開けて、かみつく
      const k = Math.min(1, s.age / 9)
      c.globalAlpha = Math.min(1, (s.life - s.age) / 12)
      this.lantern(skin, 7.5 * k, s.owner ? -1 : 1, s.age < 12 ? 1 : Math.max(0, 1 - (s.age - 12) / 4))
    } else if (s.kind === 'clone') {
      c.globalAlpha = 0.5 * Math.min(1, (s.life - s.age) / 15)
      c.translate(0, 45)
      c.scale(s.move.dash && s.owner === 0 ? 1 : -1, 1)
      const g = skin.glow
      drawWarrior(c, 'shigure', { main: g, dark: skin.main, light: '#fff', cloth: g, gold: '#fff', glow: '#fff' }, { time: this.frame })
    }
    c.restore()
  }

  /** お化け提灯。open は口の開き具合 */
  private lantern(skin: ReturnType<typeof skinOf>, k: number, dir: number, open: number) {
    const { c } = this
    c.scale(k * dir, k)
    const poly = (color: string, pts: number[][], width: number) => shape(c, color, () => {
      for (const [x, y] of pts) c.lineTo(x, y)
      c.closePath()
    }, width)
    const gap = open * 11
    shape(c, skin.cloth, () => {
      c.moveTo(-13, -28 - gap)
      c.quadraticCurveTo(-29, -14 - gap, -25, 2 - gap)
      c.lineTo(25, 2 - gap)
      c.quadraticCurveTo(29, -14 - gap, 13, -28 - gap)
      c.closePath()
    }, 3)
    shape(c, skin.cloth, () => {
      c.moveTo(-25, 4 + gap)
      c.lineTo(25, 4 + gap)
      c.quadraticCurveTo(24, 20 + gap, 13, 26 + gap)
      c.lineTo(-13, 26 + gap)
      c.quadraticCurveTo(-24, 20 + gap, -25, 4 + gap)
    }, 3)
    shape(c, '#160a24', () => c.rect(-22, 2 - gap, 44, gap * 2 + 2), 0)
    shape(c, skin.glow, () => oval(c, 0, 3, 15, 3 + gap * 0.7), 0)
    for (let x = -22; x < 22; x += 11) {
      poly('#fff', [[x, 2 - gap], [x + 11, 2 - gap], [x + 5.5, 10 - gap]], 1.5)
      poly('#fff', [[x, 4 + gap], [x + 11, 4 + gap], [x + 5.5, -4 + gap]], 1.5)
    }
    poly(skin.glow, [[-3, -14 - gap], [-15, -21 - gap], [-13, -11 - gap]], 2)
    poly(skin.glow, [[7, -14 - gap], [19, -21 - gap], [17, -11 - gap]], 2)
    shape(c, skin.dark, () => c.roundRect(-14, -34 - gap, 28, 7, 2), 2.5)
    shape(c, skin.dark, () => c.roundRect(-14, 25 + gap, 28, 6, 2), 2.5)
  }

  /** 業火天焦：焔の竜 */
  private dragon(f: Fighter, twin = false) {
    if (!twin) this.dragon(f, true)
    const m = move(f.kind, 'ult')
    const p = (f.t - m.start) / m.active
    if (p < 0 || p > 1.25) return
    const { c } = this
    const up = twin ? -1 : 1
    const at = (u: number) => [20 + u * 1050, -190 - Math.sin(u * 8.5) * 150 * up - u * 40]
    c.save()
    c.translate(f.x, f.y)
    c.scale(f.face, 1)
    c.globalAlpha = Math.min(1, (1.25 - p) * 5) * (twin ? 0.8 : 1)
    const lead = p * 1.35 - (twin ? 0.08 : 0)
    const bones: number[][] = []
    for (let i = 38; i >= 0; i--) {
      const u = lead - i * 0.021
      if (u > 0) bones.push([...at(u), 20 + (38 - i) * 1.5, i])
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
      c.scale(1.75, 1.75)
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
    const who = w.fighters.findIndex((f, i) => (f.state === 'attack' && f.move === 'ult') || w.shots.some((s) => s.owner === i && ['hammer', 'spear', 'rain', 'gale', 'ghost', 'maw'].includes(s.kind)))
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
    if (this.invert > 0) {
      if (!this.calm.matches && this.invert % 4 > 1) {
        c.globalCompositeOperation = 'difference'
        c.globalAlpha = 1
        c.fillStyle = '#fff'
        c.fillRect(0, 0, width, h)
        c.globalCompositeOperation = 'source-over'
      }
      if (!still) this.invert--
    }
    const b = this.burstOut
    if (b.t > 0) {
      // 撃破：飛ばされた側から光が走り、二文字が打ちつけられる
      const t = 62 - b.t
      const size = Math.min(width * 0.3, h * 0.42)
      const pop = 1 + Math.max(0, 1 - t / 7) * 1.5
      const seen = this.solid ? this.solid.spot(b.x, b.y, b.z) : { x: (b.x - this.cam.x) * this.cam.zoom + width / 2, y: (b.y - this.cam.y) * this.cam.zoom + h / 2 }
      const sx = Math.max(0, Math.min(width, seen.x))
      const sy = Math.max(0, Math.min(h, seen.y))
      c.save()
      c.globalAlpha = Math.min(1, b.t / 14)
      c.translate(sx, sy)
      c.fillStyle = b.color
      for (let i = 0; i < 26; i++) {
        const a = i * 2.399 + Math.floor(t / 3)
        const from = 40 + t * 16
        c.beginPath()
        c.moveTo(Math.cos(a) * from, Math.sin(a) * from)
        c.arc(0, 0, from + 260 + t * 9, a, a + 0.05)
        c.fill()
      }
      c.restore()
      c.save()
      c.globalAlpha = Math.min(1, b.t / 12)
      c.translate(width / 2 + (Math.random() - 0.5) * Math.max(0, 12 - t) * 2, h * 0.42)
      c.rotate(-0.06)
      c.scale(pop, pop)
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.lineJoin = 'round'
      c.font = `800 ${size}px ${MINCHO}`
      c.lineWidth = size * 0.14
      c.strokeStyle = INK
      c.strokeText('撃破', 0, 0)
      c.fillStyle = t % 6 < 2 && t < 16 ? '#fff' : b.color
      c.fillText('撃破', 0, 0)
      c.restore()
      if (!still) b.t--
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

    if (f.state === 'hurt' && speed > 11 && this.frame % 2 === 0) this.puffs.push({ x: f.x, y: f.y - 45, vx: 0, vy: 0, r: 20, life: 24, max: 24, color: '#fff3dc', kind: 'puff' })
    if (live && f.move === 'rise' && this.frame % 2 === 0) this.puffs.push({ x: f.x, y: f.y, vx: 0, vy: 2, r: 19, life: 20, max: 20, color: f.kind === 'gougan' ? '#c9b8a6' : f.kind === 'guren' ? '#ff8a2a' : skin.glow, kind: 'puff' })

    const { glow } = skin
    const { pose, trail } = poseOf(f, this.frame, i)
    if (f.state === 'charge' && f.t > 8 && this.frame % 3 === 0) {
      const k = Math.min(1, f.t / 60)
      this.puffs.push({ x: f.x + (Math.random() - 0.5) * 60, y: f.y, vx: 0, vy: -4 - k * 4, r: 5 + k * 6, life: 18, max: 18, color: glow, kind: 'spark' })
      if (f.t % 12 === 0) this.puffs.push({ x: f.x, y: f.y - 45, vx: 0, vy: 0, r: 120 + k * 60, life: 14, max: 14, color: glow, kind: 'ring' })
    }
    if (f.blaze > 0) this.puffs.push({ x: f.x + (Math.random() - 0.5) * 56, y: f.y - Math.random() * 70, vx: 0, vy: -3, r: 15, life: 16, max: 16, color: this.frame % 2 ? '#ff5a1f' : '#ffc23d', kind: 'flame' })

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
    if (!(live && m.vanish)) drawWarrior(c, f.kind, flash ? { main: '#fff', dark: '#ffe1c4', light: '#fff', cloth: '#fff', gold: '#fff', glow: '#ff4a36' } : skin, pose)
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
    const more = 1.12 + (f.power - 1) * 0.7 // 長おしした技ほど大きい
    const base = f.kind === 'shigure' ? 74 : f.kind === 'hayate' ? 100 : f.kind === 'yugen' ? 122 : f.kind === 'gougan' ? 100 : 112
    const far = base * more
    const [a, b] = [from, to].map((d) => (d * Math.PI) / 180)
    const back = b < a
    c.save()
    c.translate(24, -52)
    for (const [r, color, alpha] of [[far + 26, glow, 0.35], [far + 8, glow, 0.8], [far - 9, '#fff', 0.9]] as const) {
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
      if (f.kind === 'guren') for (let i = 0; i < 3; i++) puff(Math.random() * 1000 - 40, -Math.random() * 20, random() * 3, -8 - Math.random() * 10, 30, i % 2 ? '#ff5a1f' : '#ffc23d', 'flame', 28)
      else if (f.kind === 'gougan') puff(random() * 160, 0, 0, -6 - Math.random() * 8, 11, i2(this.frame) ? '#8d93a8' : '#ffd23f', 'spark', 26)
      else puff(random() * 90, -40, random() * 2, -14, 9, glow, 'spark', 22)
      return
    }
    if (f.kind === 'yugen' && (f.move === 'burst' || f.move === 'rise')) for (let i = 0; i < 2; i++) puff(random() * 230, -Math.random() * 130, random() * 4, -4, 13, glow, 'flame')
    if (f.kind === 'hayate' && (f.move === 'air' || f.move === 'rush' || f.move === 'rise')) puff(random() * 60, -20 - Math.random() * 60, -5, random() * 3, 9, glow, 'spark')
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

  /** 奥義の前の構え */
  private readyPose(kind: KindName, t: number): Pose {
    const weapon: Record<KindName, number> = { guren: -62, gougan: -118, shigure: -14, hayate: -50, yugen: -35 }
    return { time: t * 1.5, crouch: 6, weapon: weapon[kind], power: kind === 'yugen' ? 0.15 : 1, reach: kind === 'shigure' ? 8 : 0 }
  }

  celebrate(who: number) {
    this.winner = { who, t: 0 }
    this.white = 1
    this.shards = []
    if (!this.solid) return
    // 決着の瞬間の画面を写しとる
    const { solid } = this
    solid.render(this.last3!, this.bodies, this.frame, 0, true)
    const copy = document.createElement('canvas')
    copy.width = Math.round(this.w)
    copy.height = Math.round(this.h)
    const g = copy.getContext('2d')!
    g.drawImage(solid.picture, 0, 0, copy.width, copy.height)
    // 強い対比の白黒にしておく
    for (const [mode, color, power] of [['saturation', '#808080', 1], ['overlay', '#808080', 1], ['color-dodge', '#404040', 1], ['multiply', '#c8c8d0', 1]] as const) {
      g.globalCompositeOperation = mode
      g.globalAlpha = power
      g.fillStyle = color
      g.fillRect(0, 0, copy.width, copy.height)
    }
    this.frozen = copy
    this.shards = shatter(this.w, this.h)
  }
  /** 勝利の演出を1/60秒進める。画面の書きかえ回数が違っても、音とずれない */
  age() {
    if (this.winner) this.winner.t++
  }
  /** 結果まで飛ばす */
  skip() {
    if (this.winner) this.winner.t = Math.max(this.winner.t, SHOW.result)
    this.shards = []
  }

  /** 3D の決着：白黒で止まる → ひび割れて砕け散る → 勝者の登場。負けは静かに暗くなる */
  private triumph(w: World, who: number, t: number) {
    const { c, w: width, h, frozen } = this
    const lost = who === 1
    const kind = this.kinds[0]
    const side = lost ? 0 : who
    this.solid!.celebrate(lost ? kind : this.kinds[who], skinOf(this.kinds, side), lost, t)
    c.clearRect(0, 0, width, h)
    void w
    if (frozen && lost && t < 50) {
      c.globalAlpha = 1 - t / 50
      c.drawImage(frozen, 0, 0, width, h)
    } else if (frozen && !lost && t < SHOW.shatter + 14) {
      const flying = Math.max(0, t - 26)
      if (!flying) {
        c.drawImage(frozen, 0, 0, width, h)
        // 最初の数コマは反転させる
        c.fillStyle = '#fff'
        if (t < 5 && !this.calm.matches) {
          c.globalAlpha = 1
          c.globalCompositeOperation = 'difference'
          c.fillRect(0, 0, width, h)
        }
        c.globalAlpha = 1
        c.globalCompositeOperation = 'source-over'
      }
      const [ox, oy] = [width / 2, h * 0.48]
      for (const s of this.shards) {
        const grow = Math.max(0, Math.min(1, (t - 8 - s.far * 12) / 5))
        if (!flying && !grow) continue
        const f = Math.max(0, flying - s.far * 6)
        c.save()
        if (flying) {
          c.globalAlpha = Math.max(0, 1 - f / 44)
          c.translate(s.x + (s.x - ox) * f * 0.035, s.y + (s.y - oy) * f * 0.02 + f * f * 0.42)
          c.rotate(s.spin * f)
          c.scale(1 + f * 0.012, (1 + f * 0.012) * Math.cos(s.flip * f))
        } else c.translate(s.x, s.y)
        c.beginPath()
        s.at.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
        c.closePath()
        if (flying) {
          c.save()
          c.clip()
          c.drawImage(frozen, -s.x, -s.y, width, h)
          c.fillStyle = `rgb(${s.tone} ${s.tone} ${s.tone + 12} / 0.42)`
          c.fillRect(-s.x, -s.y, width, h)
          c.restore()
        }
        c.lineWidth = flying ? 2 : 1 + grow * 3
        c.strokeStyle = '#fff'
        c.stroke()
        c.restore()
      }
    }
    c.globalAlpha = 1
    const k = KINDS[lost ? kind : this.kinds[who]]
    const tall = width < h
    if (lost) {
      const show = Math.max(0, Math.min(1, (t - 110) / 50))
      c.globalAlpha = show
      c.textAlign = 'center'
      c.fillStyle = '#c9d8ea'
      const size = Math.min(width, h) * 0.085
      c.font = `500 ${size}px ${MINCHO}`
      c.fillText('敗　北', width / 2, h * 0.17)
    } else if (t > SHOW.word + 24) {
      // 名と決めぜりふは、端に縦書きで。縦向きでは「勝利」の下の左端に置く
      const line = `${k.name}　${k.winLine}`
      const size = Math.max(14, Math.min(tall ? Math.min(26, width * 0.05) : 30, (h * (tall ? 0.46 : 0.6)) / line.length))
      c.globalAlpha = Math.min(1, (t - SHOW.word - 24) / 14)
      c.font = `800 ${size}px ${MINCHO}`
      c.textAlign = 'center'
      c.lineJoin = 'round'
      c.lineWidth = size * 0.3
      c.strokeStyle = INK
      ;[...line].forEach((ch, i) => {
        if (i > (t - SHOW.word - 24) / 2) return
        const mark = '、。'.includes(ch)
        const [x, y] = [(tall ? size : width - size * 1.3) + (mark ? size * 0.55 : 0), (tall ? h * 0.04 + width * 0.5 : h * 0.06) + (i + 1) * size * 1.08 - (mark ? size * 0.5 : 0)]
        c.strokeText(ch, x, y)
        c.fillStyle = i < k.name.length ? skinOf(this.kinds, who).gold : '#fff'
        c.fillText(ch, x, y)
      })
    }
    c.globalAlpha = 1
  }

  /** 勝利の演出。勝ったキャラが大きく現れ、名と、せりふが出る */
  private victory(w: World) {
    const { c, w: width, h } = this
    const v = this.winner!
    const { t } = v
    const f = w.fighters[v.who]
    const skin = skinOf(this.kinds, v.who)
    const k = KINDS[f.kind]
    const enter = 1 - (1 - Math.min(1, t / 22)) ** 3
    const wide = width > h
    c.save()
    if (this.solid) {
      this.triumph(w, v.who, t)
      c.restore()
      return
    }
    const g = c.createRadialGradient(width * (wide ? 0.32 : 0.5), h * 0.55, 0, width * 0.4, h * 0.55, Math.max(width, h) * 0.8)
    g.addColorStop(0, skin.main)
    g.addColorStop(1, '#0a0512')
    c.fillStyle = g
    c.fillRect(0, 0, width, h)
    const cx = width * (wide ? 0.3 : 0.5)
    c.save()
    c.translate(cx, h * 0.55)
    c.fillStyle = skin.glow
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + t / 160
      c.globalAlpha = 0.16
      c.beginPath()
      c.moveTo(0, 0)
      c.arc(0, 0, Math.max(width, h), a, a + 0.19)
      c.fill()
    }
    c.restore()
    // 武器を掲げて決める
    const size = Math.min(h * (wide ? 0.78 : 0.46), width * 0.75)
    c.save()
    c.translate(cx - (1 - enter) * width * 0.6, h * (wide ? 0.93 : 0.6))
    c.scale(size / 125, size / 125)
    drawWarrior(c, f.kind, skin, this.winPose(f.kind, t))
    c.restore()
    if (t > 36 && t < 52) {
      c.globalAlpha = (52 - t) / 16
      c.lineWidth = 16
      c.strokeStyle = '#fff'
      c.beginPath()
      c.arc(cx, h * 0.5, (t - 36) * 42, 0, TAU)
      c.stroke()
    }
    c.globalAlpha = 1
    this.petals(skin.glow, skin.gold, t)
    this.winnerText(k, skin, t, wide)
    if (this.white > 0.02) {
      c.globalAlpha = this.white * (this.calm.matches ? 0.2 : 0.9)
      c.fillStyle = '#fff'
      c.fillRect(0, 0, width, h)
      this.white *= 0.86
    }
    c.restore()
  }

  private winPose(kind: KindName, t: number): Pose {
    const raise = 1 - (1 - Math.max(0, Math.min(1, (t - 24) / 14))) ** 3
    const hold: Record<KindName, number> = { guren: -78, gougan: -100, shigure: -20, hayate: -70, yugen: -58 }
    return { time: t, weapon: 30 + (hold[kind] - 30) * raise, crouch: 6 * (1 - raise), power: kind === 'yugen' ? 0 : raise }
  }

  private petals(a: string, b: string, t: number) {
    const { c, w, h } = this
    for (let i = 0; i < 70; i++) {
      const fall = t * (1.8 + (i % 5) * 0.55)
      c.save()
      c.translate((((i * 0.618) % 1) * w + Math.sin(t / 30 + i) * 36 + w) % w, ((i * 53 + fall) % (h + 60)) - 30)
      c.rotate(t / 16 + i)
      c.scale(1, Math.cos(t / 11 + i))
      c.fillStyle = [a, b, '#fff'][i % 3]
      c.fillRect(-7, -4, 14, 8)
      c.restore()
    }
  }

  private winnerText(k: (typeof KINDS)[KindName], skin: ReturnType<typeof skinOf>, t: number, wide: boolean) {
    const { c, w: width, h } = this
    const text = (str: string, x: number, y: number, size: number, color: string, edge = 0.16) => {
      c.font = `800 ${size}px ${MINCHO}`
      c.lineWidth = size * edge
      c.strokeStyle = INK
      c.strokeText(str, x, y)
      c.fillStyle = color
      c.fillText(str, x, y)
    }
    c.textAlign = 'center'
    c.lineJoin = 'round'
    const x = width * (wide ? 0.7 : 0.5)
    const big = Math.min(width * (wide ? 0.2 : 0.3), h * 0.34)
    ;[...'勝利'].forEach((ch, i) => {
      const v = t - 40 - i * 9
      if (v < 0) return
      const pop = 1 + Math.max(0, 1 - v / 8) * 1.8
      c.save()
      c.translate(x + (i - 0.5) * big * 1.02, h * (wide ? 0.4 : 0.22))
      c.scale(pop, pop)
      text(ch, 0, big * 0.36, big, v < 6 ? '#fff' : skin.gold)
      c.restore()
    })
    if (t > 66) {
      c.globalAlpha = Math.min(1, (t - 66) / 12)
      const y = h * (wide ? 0.68 : 0.76)
      text(k.name, x, y, big * 0.46, '#fff')
      text(k.yomi, x, y - big * 0.48, big * 0.15, skin.glow, 0.3)
      text(`「${k.winLine.slice(0, Math.max(0, Math.ceil((t - 78) / 2.2)))}」`, x, y + big * 0.36, Math.min(big * 0.17, 34), '#fff', 0.2)
      c.globalAlpha = 1
    }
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
    const close = this.solid && t >= 34
    c.fillStyle = '#0a0512'
    c.globalAlpha = close ? 0 : 0.9
    c.fillRect(0, 0, width, h)
    c.globalAlpha = close ? 0.4 : 1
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
    c.globalAlpha = 1

    if (t < 34) {
      // 使った瞬間。打ちつけるように現れ、そのあと少しずつ迫る
      const size = Math.min(width * 0.52, h * 0.9)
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
      const size = Math.min(h * 0.74, width * 0.62)
      const open = (size / 2) * enter * (1 - leave)
      c.save()
      c.translate(width / 2, h * 0.45)
      c.rotate(-0.07 * dir)
      if (!this.solid) {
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
      drawWarrior(c, f.kind, skin, this.readyPose(f.kind, t))
      c.restore()
      c.fillStyle = skin.gold
      c.fillRect(-width, -open - 7, width * 2, 9)
      c.fillRect(-width, open - 2, width * 2, 9)
      }
      if (!leave) {
        // 技の名を、一文字ずつ打ちつける
        const name = [...k.specials.ult]
        const letter = Math.min(size * 0.42, (width * 0.62) / name.length)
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
