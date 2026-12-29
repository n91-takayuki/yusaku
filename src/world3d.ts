// 3D の舞台と、背中越しのカメラ。ルールは sim3.ts、武者は cast3d.ts、景色は neon3d.ts、光は fx3d.ts
import * as T from 'three'
import { Blaze } from './blaze3d'
import { Effects } from './fx3d'
import { machine } from './cast3d'
import { KINDS, move, type KindName } from './kinds'
import { Finish, clock } from './look3d'
import { City } from './neon3d'
import type { Machine } from './rig3d'
import { dragonHead, shotOf, type ShotView } from './shots3d'
import { ARENA, edgeOf, ripe, type Fighter3, type Shot3, type World3 } from './sim3'
import type { GameEvent } from './sim'
import type { StageName } from './stages'
import { Triumph } from './triumph3d'
import { skinOf, type Pose, type Skin } from './warriors'

const FOV = 52
export { preload } from './look3d'
export interface Body {
  pose: Pose
  flash: boolean
  hide: boolean
}
/** 画面のどこに見えるか。front が false なら、カメラのうしろ */
export interface Spot {
  x: number
  y: number
  front: boolean
  scale: number
}

export class World3D {
  private gl: T.WebGLRenderer
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(FOV, 1, 12, 14000)
  private sun = new T.DirectionalLight('#fff', 2.6)
  private fill = new T.HemisphereLight('#fff', '#888', 1.5)
  private set = new T.Group() // 舞台
  readonly fx = new Effects()
  private city?: City
  private finish = new Finish()
  private blaze = new Blaze()
  /** 重いときに、見た目を落とした段。1=雨や雪なし 2=映り込みなし 3=にじみなし */
  private eased = 0
  /** 景色をゆがませる衝撃波 */
  private feet = [0, 1].map(() => new T.Mesh(new T.RingGeometry(45, 48.4, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, fog: false })))
  private waves: { x: number; y: number; z: number; t: number; max: number; size: number; power: number }[] = []
  /** カメラの向き。スティックの「奥」がこの向きになる */
  yaw = 0
  /** 画面から出そうなときに、よけいに引く距離 */
  private pull = 0
  /** 視点の遠さ。設定で選ぶ */
  range: 'near' | 'mid' | 'far' = 'far'
  /** 相手に注目しているか */
  lock = true
  private pitch = 0.3
  private tops: { o: T.Group; m: T.Material[]; x: number; y: number; z: number; half: number }[] = []
  private eye = new T.Vector3(0, 300, -700)
  private look = new T.Vector3()
  private shake = 0
  /** 強い一撃で、カメラが寄る量 */
  private punch = 0
  private fatal = 0
  private been = [new T.Vector3(), new T.Vector3()] // 前のコマの位置。飛んだ跡に使う
  private seen = ['', ''] // 同じ技の光を、2度出さないため
  private stage?: StageName
  private people: (Machine | undefined)[] = []
  private skins: Skin[] = []
  private shadows: (Machine)[] = [] // 残像
  private shots = new Map<Shot3, ShotView>()
  private dragons: { o: T.Group; head: T.Group }[] = []
  private w = 1
  private h = 1
  private dark = 0
  private sharp = Math.min(devicePixelRatio, 1.6)
  private last = 0
  private slow = 0

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = T.PCFShadowMap
    this.sun.position.set(-420, 900, 620)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 1536)
    Object.assign(this.sun.shadow.camera, { left: -950, right: 950, top: 950, bottom: -950, near: 100, far: 2600 })
    this.sun.shadow.bias = -0.002
    this.sun.shadow.normalBias = 3
    this.scene.add(this.sun, this.sun.target, this.fill, this.set, this.fx.root, this.blaze.root, ...this.feet)
    this.scene.background = new T.Color('#05040d')
    this.scene.environmentIntensity = 1.15
    this.fx.soft = (x, y, z, vx, vy, vz, size, life, color, weight) => this.blaze.puff('spark', x, y, z, vx, vy, vz, Math.min(11, size * 0.7 + 1.5), life, color, weight)
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }

  private resize() {
    this.w = this.canvas.clientWidth || 1
    this.h = this.canvas.clientHeight || 1
    this.gl.setPixelRatio(this.sharp)
    this.gl.setSize(this.w, this.h, false)
    this.finish.size(Math.round(this.w * this.sharp), Math.round(this.h * this.sharp))
  }

  private drop(o: T.Object3D) {
    o.removeFromParent()
    o.traverse((c) => (c as T.Mesh).geometry?.dispose())
  }

  /** 舞台を組み立てる。前の舞台は片づけて、メモリを空ける */
  private build(stage: StageName, w: World3) {
    this.stage = stage
    this.city?.dispose()
    const city = (this.city = new City(stage, w.tops))
    this.set.add(city.root)
    this.tops = city.tops
    this.scene.fog = city.haze
    this.scene.environment = null
    // 月あかりは、低いうしろから
    this.sun.color.set(city.look.sun)
    this.fill.color.set(city.look.over)
    this.fill.groundColor.set(city.look.under)
    city.capture(this.gl, this.scene, [this.fx.root, this.blaze.root, ...this.feet, ...this.people.flatMap((p) => (p ? [p.root] : [])), ...[...this.shots.values()].map((s) => s.o)])
  }

  private person(i: number, kind: KindName, skin: Skin) {
    const old = this.people[i]
    if (old?.kind === kind && this.skins[i] === skin) return old
    for (const p of [old, this.shadows[i]]) {
      p?.root.removeFromParent()
      p?.dispose()
    }
    const g = skin.glow
    const p = machine(kind, skin)
    const shade = machine(kind, skin)
    shade.ghost(0.3, g)
    shade.root.visible = false
    this.scene.add(p.root, shade.root)
    this.people[i] = p
    this.skins[i] = skin
    this.shadows[i] = shade
    return p
  }

  private dragon(i: number, f: Fighter3 | null, frame: number) {
    let d = this.dragons[i]
    if (!f) {
      if (d) d.o.visible = false
      return
    }
    if (!d) {
      const o = new T.Group()
      const head = dragonHead()
      const light = new T.PointLight('#ff7a2a', 5, 900, 0.4)
      o.add(head, light)
      light.name = 'light'
      this.scene.add(o)
      d = this.dragons[i] = { o, head }
    }
    const m = move('guren', 'ult')
    const p = (f.t - m.start) / m.active
    d.o.visible = p >= 0 && p < 1.25
    if (!d.o.visible) return
    d.o.position.set(f.x, -f.y, f.z)
    d.o.rotation.y = f.yaw - Math.PI / 2
    const twin = i % 2 ? -1 : 1
    const at = (u: number, v: T.Vector3) => v.set(20 + u * 1050, 190 + Math.sin(u * 8.5) * 150 * twin + u * 40, Math.cos(u * 8.5) * 170 * twin)
    const lead = p * 1.35 - (twin < 0 ? 0.08 : 0)
    const v = new T.Vector3()
    // 竜の体は、玉を並べず、渦を巻く炎で描く
    d.o.updateMatrixWorld()
    for (let k = 0; k < 15; k++) {
      const u = lead - Math.random() ** 1.2 * 0.8
      if (u < 0) continue
      const r = (76 - (lead - u) * 62) * Math.min(1, (1.25 - p) * 5)
      at(u, v).applyMatrix4(d.o.matrixWorld)
      this.blaze.puff('fire', v.x + (Math.random() - 0.5) * r, v.y + (Math.random() - 0.5) * r, v.z + (Math.random() - 0.5) * r, (Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3, r * (0.75 + Math.random() * 0.4), 13 + Math.random() * 8, '#fff', -0.04, 0.004)
      if (k < 2) this.blaze.puff('spark', v.x, v.y, v.z, (Math.random() - 0.5) * 18, Math.random() * 12, (Math.random() - 0.5) * 18, 6, 30, '#ffb45a', 0.3)
    }
    const before = new T.Vector3()
    at(Math.max(0.001, lead), v)
    at(Math.max(0, lead - 0.03), before)
    d.head.position.copy(v)
    d.head.rotation.set(0, Math.atan2(before.z - v.z, v.x - before.x) * 0.7, Math.atan2(v.y - before.y, v.x - before.x) * 0.7)
    d.head.scale.setScalar(1.45)
    d.head.getObjectByName('jaw')!.rotation.z = -0.25 - Math.sin(frame / 3) * 0.2
    d.o.getObjectByName('light')!.position.copy(v)
  }

  /** 背中越しのカメラ。2人が離れると自動で引き、いつも両方が画面に入るようにする */
  private chase(w: World3, still: boolean) {
    const [me, foe] = w.fighters
    const upright = this.h > this.w
    if (me.state !== 'gone' && !still) {
      const there = foe.state !== 'gone'
      const d = Math.hypot(foe.x - me.x, foe.z - me.z)
      const watch = this.lock && there
      const view = { near: { back: 400, pitch: 0.36 }, mid: { back: 500, pitch: 0.44 }, far: { back: 610, pitch: 0.52 } }[this.range]
      if (watch && d > 60) {
        const to = Math.atan2(foe.x - me.x, foe.z - me.z)
        this.yaw += Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)) * 0.075
        this.pitch += (view.pitch - this.pitch) * 0.06
      }
      // 高さの差が大きいときも、上下に入りきるように引く
      const apart = watch ? Math.min(460, d * 0.26 + Math.abs(foe.y - me.y) * 0.5) : 0
      const back = (view.back + apart + this.pull) * (upright ? 1.28 : 1)
      const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]
      const flat = back * Math.cos(this.pitch)
      // 少し右にずらして、自分の背中で相手が隠れないようにする
      const x = me.x - s * flat - c * 52
      const z = me.z - c * flat + s * 52
      const y = Math.max(-120, -me.y) * 0.8 + 70 + back * Math.sin(this.pitch)
      this.eye.lerp(new T.Vector3(x, y, z), 0.13)
      const share = watch ? 0.42 : 0
      const ahead = watch ? 0 : 200
      this.look.lerp(new T.Vector3(me.x + (foe.x - me.x) * share + s * ahead, -me.y * (1 - share) - foe.y * share + 46, me.z + (foe.z - me.z) * share + c * ahead), 0.15)
      // はみ出しそうなら、すこしずつ引く。それでも間に合わないほど速く飛ばされたら、その場で引く
      const fov = upright ? 66 : FOV
      this.point(fov, 0)
      const room = Math.max(this.reach(me), watch ? this.reach(foe) : 0)
      this.pull = Math.max(0, Math.min(1700, this.pull + (room > 0.8 ? 14 + (room - 0.8) * 90 : room < 0.68 ? -7 : 0)))
      for (let n = 0; n < 24 && Math.max(this.reach(me), watch ? this.reach(foe) : 0) > 0.93; n++) {
        const away = this.eye.clone().sub(this.look).normalize()
        this.eye.addScaledVector(away, 60)
        this.point(fov, 0)
      }
    }
    // 台がカメラと自分の間に入ったら、透かして見えるようにする
    for (const top of this.tops) {
      // 手前から2人へ向かう線の近くにある台は、画面をふさぐので透かす。上に乗っている台は残す
      const hidden = [me, foe].some((f) => {
        if (f.state === 'gone') return false
        const [dx, dz] = [f.x - this.eye.x, f.z - this.eye.z]
        const size = Math.hypot(dx, dz) || 1
        const along = ((top.x - this.eye.x) * dx + (top.z - this.eye.z) * dz) / size
        const aside = Math.abs((top.x - this.eye.x) * dz - (top.z - this.eye.z) * dx) / size
        if (along < -top.half || along > size + (f === me ? 0 : -40) || aside > top.half * 1.2 + (f === me ? 70 : 20)) return false
        const sight = this.eye.y + (60 - f.y - this.eye.y) * Math.max(0, Math.min(1, along / size))
        return f.y > -top.y - 20 && (sight < top.y + 90 || (f === me && along < size * 0.75))
      })
      for (const m of top.m) m.opacity += ((hidden ? 0.16 : 1) - m.opacity) * 0.2
    }
    const wide = this.w > this.h ? FOV : 66
    this.point(wide, 0)
    if (this.punch > 0 && !this.calm.matches) {
      // 寄るのは、2人がはみ出さない所まで
      const far = Math.max(this.reach(me), foe.state === 'gone' || !this.lock ? 0 : this.reach(foe))
      this.point(wide * Math.max(1 - this.punch * 0.34, Math.min(1, far / 0.9)), 0)
    }
    if (this.fatal > 0) this.fatal--
    this.punch = this.punch < 0.02 ? 0 : this.fatal > 0 ? this.punch : this.punch * 0.88
  }

  /** 画面の真ん中から、どれだけ端に寄って見えるか。1 で画面の端 */
  private reach(f: Fighter3) {
    const v = new T.Vector3(f.x, 45 - f.y, f.z).project(this.camera)
    return v.z > 1 ? 9 : Math.max(Math.abs(v.x), Math.abs(v.y))
  }

  private point(fov: number, shift: number) {
    const c = this.camera
    c.aspect = this.w / this.h
    c.fov = fov
    c.updateProjectionMatrix()
    const jolt = () => (Math.random() - 0.5) * this.shake
    c.position.set(this.eye.x + jolt(), this.eye.y + jolt(), this.eye.z + jolt())
    c.lookAt(this.look)
    c.projectionMatrix.elements[8] = shift
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    c.updateMatrixWorld()
  }

  /** 指でなぞって見回す */
  turn(dx: number, dy: number) {
    this.yaw -= dx * 0.0062
    this.pitch = Math.max(-0.05, Math.min(1.15, this.pitch + dy * 0.0045))
  }

  /** 試合の始めに、自分のうしろへ付く */
  home(w: World3) {
    const [me, foe] = w.fighters
    this.lock = true
    this.pull = 0
    this.yaw = Math.atan2(foe.x - me.x, foe.z - me.z)
    this.eye.set(me.x - Math.sin(this.yaw) * 1100, 760, me.z - Math.cos(this.yaw) * 1100)
    this.look.set(0, 60, 0)
    this.fx.clear()
    this.blaze?.clear()
    this.waves = []
    this.punch = this.fatal = 0
  }

  /** 舞台の位置を、画面の位置に直す */
  spot(x: number, y: number, z: number): Spot {
    const v = new T.Vector3(x, -y, z)
    const far = v.distanceTo(this.camera.position)
    v.project(this.camera)
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, front: v.z < 1, scale: 420 / Math.max(120, far) }
  }

  private wave(x: number, y: number, z: number, size: number, power: number, max = 26) {
    this.waves.push({ x, y, z, t: 0, max, size, power })
    if (this.waves.length > 3) this.waves.shift()
  }

  /** 柔らかい炎・煙・水しぶき。形のある光（輪や柱）に重ね、キャラごとに変える */
  private soften(e: GameEvent, w: World3) {
    const b = this.blaze
    if (!('x' in e)) return
    const [x, y, z] = [e.x, -e.y, e.z ?? 0]
    const floor = Math.abs(x) < ARENA && Math.abs(z) < ARENA
    const by = 'who' in e ? w.fighters[1 - e.who].kind : undefined
    const snow = this.stage === 'snow'
    // 床の水、または雪がはねる
    const splash = (n: number, speed: number, size: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28
        const v = speed * (0.4 + Math.random() * 0.7)
        b.puff('dust', x + Math.cos(a) * 20, Math.max(5, y), z + Math.sin(a) * 20, Math.cos(a) * v, v * 0.35 + Math.random() * 2, Math.sin(a) * v, size * (0.6 + Math.random() * 0.6), 18 + Math.random() * 16, snow ? '#c6d4ea' : '#7f93c8', 0.1, 0.018)
        if (i % 2 && !snow) b.puff('spark', x, Math.max(6, y), z, Math.cos(a) * v * 1.3, 3 + v * 0.7, Math.sin(a) * v * 1.3, 2.6, 26, '#8fb8ff', 0.5)
      }
    }
    /** 技の持ち主の色で、煙や炎を広げる */
    const cloud = (n: number, wide: number, speed: number, kind: 'dust' | 'smoke' | 'fire', color: string, rise = 2) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28
        const v = speed * (0.3 + Math.random() * 0.8)
        b.puff(kind, x + Math.cos(a) * wide * 0.3, Math.max(8, y + (Math.random() - 0.4) * wide * 0.5), z + Math.sin(a) * wide * 0.3, Math.cos(a) * v, rise + Math.random() * rise, Math.sin(a) * v, wide * (0.3 + Math.random() * 0.4), 22 + Math.random() * 26, color, 0, 0.02)
      }
    }
    const paint = (tier: number) => {
      const n = [2, 8, 20][tier]
      const wide = [34, 74, 140][tier]
      if (by === 'guren') {
        b.sparks(x, y, z, [10, 34, 80][tier], [9, 17, 32][tier], ['#ffb45a', '#ff7a2a', '#ffe0a0'], [4, 5, 7][tier])
        b.boom(x, y, z, [3, 9, 22][tier], wide, [3, 6, 12][tier], 0.3)
        if (tier && floor && y < 190) b.scorch(x, z, [0, 130, 260][tier], tier === 2)
      } else if (by === 'gougan') {
        cloud(n, wide * 1.25, [3, 6, 11][tier], 'dust', '#8a7a68', 1.5)
        b.sparks(x, y, z, [6, 18, 44][tier], [9, 16, 28][tier], ['#ffd23f', '#ffb45a'], [4, 5, 6][tier])
        if (tier && floor && y < 190) b.scorch(x, z, [0, 150, 300][tier], true, 300, 0, '#ffb21e')
      } else if (by === 'shigure') {
        cloud(n * 1.5, wide, [4, 7, 13][tier], 'dust', '#86c8ee', 3)
        b.sparks(x, y, z, [8, 22, 60][tier], [8, 15, 26][tier], ['#5fe0ff', '#c8f4ff'], [3, 4, 5][tier])
      } else if (by === 'hayate') {
        cloud(n, wide * 1.1, [7, 12, 20][tier], 'dust', '#6fd8a8', 1)
        b.sparks(x, y, z, [8, 22, 60][tier], [14, 24, 40][tier], ['#7dffb0', '#e8fff2'], [3, 4, 5][tier])
      } else if (by === 'yugen') {
        cloud(n * 1.3, wide, [2, 4, 8][tier], 'fire', '#9dff3a', 3)
        cloud(n * 0.6, wide * 1.2, 3, 'smoke', '#3a2a58', 2)
      }
    }
    if (e.type === 'hit') {
      const tier = e.tier ?? 1
      paint(tier)
      if (tier && floor && y < 150) splash([0, 8, 22][tier], [0, 6, 13][tier], [0, 26, 44][tier])
      if (tier === 2) this.wave(x, y, z, e.fatal ? 900 : 460, e.fatal ? 0.1 : 0.05, e.fatal ? 38 : 26)
    } else if (e.type === 'finish') {
      for (let i = 0; i < 3; i++) paint(2)
      if (by === 'guren') b.boom(x, Math.max(40, y), z, 60, 210, 26, 0.45)
      this.wave(x, y, z, 1300, 0.1, 40)
    } else if (e.type === 'ko') {
      const s = Math.max(1, Math.hypot(x, z) / 1300)
      b.sparks(x / s, Math.max(-60, Math.min(700, y)), z / s, 120, 48, [skinOf(w.fighters.map((f) => f.kind) as [KindName, KindName], e.who).glow, '#ffffff'], 9)
      this.wave(x / s, Math.max(-60, Math.min(700, y)), z / s, 1900, 0.11, 44)
    } else if (e.type === 'slam') splash(34, 17, 54)
    else if ((e.type === 'land' || e.type === 'jump') && floor && y < 12) splash(7, 4.4, 17)
  }

  /** 体から出る蒸気や鬼火、傷んだ所の火花、街の排気、衝撃波のゆがみを進める */
  private breathe(w: World3, bodies: (Body | null)[], frame: number) {
    const [b, end, city] = [this.blaze, this.finish, this.city!]
    const v = new T.Vector3()
    const rnd = () => Math.random() - 0.5
    w.fighters.forEach((f, i) => {
      const p = this.people[i]
      if (!p || !bodies[i] || bodies[i]!.hide) return
      p.root.updateMatrixWorld()
      const push = f.state === 'charge' || f.state === 'attack' || f.gauge >= 100
      const glow = this.skins[i].glow
      p.spouts.forEach((o, k) => {
        if ((frame + k * 2) % (push ? 2 : f.kind === 'yugen' ? 9 : 5)) return
        o.getWorldPosition(v)
        const [dx, dz] = [f.vx * 0.3 + rnd(), f.vz * 0.3 + rnd()]
        if (f.kind === 'guren') b.puff('dust', v.x, v.y, v.z, dx, 2.4 + Math.random() * 1.6 + (push ? 1.6 : 0), dz, k ? 8 : 10, 34 + Math.random() * 18, '#a79fbe', -0.02, 0.03)
        else if (f.kind === 'gougan') b.puff(push ? 'smoke' : 'dust', v.x, v.y, v.z, dx, 2 + Math.random() * 1.4, dz, 12, 36 + Math.random() * 18, push ? '#4a3f3a' : '#8d8478', -0.02, 0.026)
        else if (f.kind === 'shigure') b.puff('dust', v.x + rnd() * 60, v.y + 30 + rnd() * 40, v.z + rnd() * 60, dx, 0.6, dz, 11, 26, '#7fbfe6', 0.03, 0.02)
        else if (f.kind === 'hayate') {
          if (push || !f.ground || Math.hypot(f.vx, f.vz) > 3) b.puff('spark', v.x, v.y, v.z, f.vx * 0.2 + rnd() * 2, -3 - Math.random() * 3, f.vz * 0.2 + rnd() * 2, 4.4, 14, glow, 0)
        } else b.puff('fire', v.x, v.y + 6, v.z, dx * 0.5, 1.2, dz * 0.5, 9, 20, glow, -0.03, 0)
      })
      if (f.damage > 60 && Math.random() < (f.damage - 45) / 900) b.sparks(f.x, 60 - f.y, f.z, 5, 7, ['#ffd08a', '#ff8a3a'], 3)
    })
    city.vents.forEach((o, k) => {
      if ((frame + k * 3) % 8) return
      const color = { dusk: ['#4a4670', '#5a3a62'], lake: ['#2c4f62', '#334a70'], snow: ['#76839c', '#8a7a7e'] }[city.stage][k % 2]
      b.puff('dust', o.x + rnd() * 30, o.y, o.z + rnd() * 30, rnd() * 1.4, 3.4 + Math.random() * 1.6, rnd() * 1.4, 34 + Math.random() * 18, 70 + Math.random() * 30, color, -0.03, 0.013)
    })
    this.waves = this.waves.filter((s) => s.t++ < s.max)
    for (let i = 0; i < 3; i++) {
      const s = this.waves[i]
      if (!s || this.calm.matches) {
        end.wave(i, 0, 0, 0, 0)
        continue
      }
      const at = this.spot(s.x, -s.y, s.z)
      const k = s.t / s.max
      end.wave(i, at.x / this.w, 1 - at.y / this.h, (((1 - (1 - k) ** 2) * s.size * at.scale) / this.h) * 1.6, at.front ? s.power * (1 - k) : 0)
    }
    b.tick()
  }

  /** ルール側で起きたことを、立体の光にする */
  react(events: GameEvent[], w: World3) {
    const kinds = w.fighters.map((f) => f.kind) as [KindName, KindName]
    const { fx } = this
    for (const e of events) {
      if (!('x' in e)) {
        if (e.type === 'ult') this.shake = 40
        continue
      }
      this.soften(e, w)
      const [x, y, z] = [e.x, -e.y, e.z ?? 0]
      const by = skinOf(kinds, 'who' in e ? 1 - e.who : 0)
      const own = skinOf(kinds, 'who' in e ? e.who : 0)
      const colors = [by.glow, by.light, by.main, by.glow, '#ffffff']
      if (e.type === 'hit') {
        // 弱・中・強で、光の大きさと揺れをはっきり分ける
        const tier = e.tier ?? 1
        const foe = w.fighters[e.who]
        const size = Math.hypot(foe.vx, foe.vz) || 1
        if (kinds[1 - e.who] !== 'guren') fx.impact(kinds[1 - e.who], tier, x, y, z, foe.vx / size, foe.vz / size, this.camera)
        fx.burst(x, y, z, [4, 12, 26][tier], [6, 15, 30][tier], colors, [3, 4, 5][tier])
        fx.flash(x, y + 60, z, by.glow, [2, 7, 18][tier])
        this.shake = Math.max(this.shake, [1, 12, 40][tier])
        if (tier === 2) {
          // 衝撃波：床と、相手のまわりに
          fx.shock(x, 5, z, 620, '#ffffff', 26)
          fx.shock(x, y, z, 300, by.glow, 20, this.camera)
          this.punch = Math.max(this.punch, 0.55)
        }
        if (e.fatal) {
          // 撃破の一撃：時間が止まり、カメラが寄る
          this.punch = 1
          this.fatal = 46
          for (const r of [420, 900]) fx.shock(x, y, z, r, r === 420 ? '#ffffff' : by.glow, 34, this.camera)
          this.shake = 64
        }
      } else if (e.type === 'finish') {
        for (const [r, c] of [[420, '#ffffff'], [760, by.glow], [1150, by.light]] as const) fx.ring(x, 6, z, r, c, 44)
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2
          fx.pillar(x + Math.sin(a) * 230, 0, z + Math.cos(a) * 230, 60, i % 2 ? by.glow : '#ffffff', 38 + i * 2)
        }
        fx.pillar(x, 0, z, 190, by.glow, 54)
        fx.burst(x, y, z, 170, 40, colors, 17)
        fx.geyser(x, 0, z, 150, 480, 34, colors, 15)
        fx.flash(x, 160, z, by.glow, 22)
        this.shake = 74
      } else if (e.type === 'ko') {
        const s = Math.max(1, Math.hypot(x, z) / 1400)
        const [bx, bz] = [x / s, z / s]
        for (const [r, c] of [[500, '#ffffff'], [900, own.glow], [1400, own.main]] as const) fx.ring(bx, Math.max(-200, y), bz, r, c, 52, false, this.camera)
        for (let i = 0; i < 5; i++) fx.pillar(bx + (i - 2) * 90, -900, bz, 110, i % 2 ? '#ffffff' : own.glow, 60)
        fx.burst(bx, Math.max(0, y), bz, 200, 52, [own.glow, '#ffffff', own.light], 22, 0.1)
        fx.flash(bx, 200, bz, own.glow, 26)
        this.shake = 60
      } else if (e.type === 'slam') {
        for (const r of [280, 560]) fx.ring(x, 5, z, r, '#ffd23f', 32)
        fx.geyser(x, 0, z, 90, 260, 26, ['#c9b8a6', '#ffd23f', '#8d93a8'], 14)
        this.shake = 46
      } else if (e.type === 'counter') {
        fx.ring(x, y, z, 260, '#ffffff', 22, false, this.camera)
        fx.burst(x, y, z, 50, 20, ['#ffb52e', '#ffffff'], 9)
      } else if (e.type === 'break') fx.burst(x, y, z, 70, 20, ['#bfeaff', '#ffffff'], 11)
      else if (e.type === 'block' || e.type === 'armor') fx.burst(x, y, z, 16, 10, ['#bfeaff', '#ffffff'], 6)
      else if (e.type === 'grab') fx.ring(x, y, z, 130, '#ffd23f', 16, false, this.camera)
      else if (e.type === 'land' || e.type === 'jump') fx.ring(x, y + 3, z, 58, '#ffffff', 14)
      else if (e.type === 'chase') {
        fx.ring(x, y + 40, z, 130, own.glow, 18, false, this.camera)
        fx.burst(x, y + 40, z, 26, 14, [own.glow, '#ffffff'], 7, 0)
      } else if (e.type === 'dodge') {
        fx.ring(x, y + 40, z, 90, own.glow, 16, false, this.camera)
        fx.burst(x, y + 45, z, 16, 8, [own.glow, '#ffffff'], 5, 0)
      } else if (e.type === 'spawn' && (e.kind === 'arrow' || e.kind === 'tessen' || e.kind === 'wisp')) fx.burst(x, y, z, 12, 9, [own.glow, '#ffffff'], 5, 0.05)
    }
  }

  /** 紅蓮の全部の技。渦を巻く炎で、斬った跡が燃え残る */
  private gurenFire(f: Fighter3, b: Blaze, first: boolean, live: boolean, turn: number, tilt: number, reach: number) {
    const [x, y, z] = [f.x, -f.y + 54, f.z]
    const [sx, sz] = [Math.sin(f.yaw), Math.cos(f.yaw)]
    const low = f.ground ? -f.y : -9999
    if (first && f.move !== 'steam' && f.move !== 'ult') {
      const big = f.move === 'jab' || f.move === 'air' ? 1.05 : 1.3
      b.slash(x, y, z, turn, tilt, reach * big, f.move === 'jab' ? 14 : 19)
      this.fx.flash(x + sx * 80, y + 40, z + sz * 80, '#ff8436', 5 + f.power * 2)
    }
    if (first && low > -100 && ['side', 'down', 'rush', 'riposte'].includes(f.move)) b.scorch(x + sx * reach * 0.7, z + sz * reach * 0.7, reach * 0.75, false, 210, low)
    if (f.move === 'rush' && live) {
      // 突進：足もとに、燃える道を残す
      for (let i = 0; i < 4; i++) b.puff('fire', x - sx * i * 12, low > -100 ? low + 14 : y - 30, z - sz * i * 12, (Math.random() - 0.5) * 2, 1.4 + Math.random() * 2, (Math.random() - 0.5) * 2, 26 + Math.random() * 18, 26 + Math.random() * 18, '#fff', -0.05, 0.002)
    }
    if (f.move === 'steam' && live && f.t % 2 === 0) {
      // 湯気の構え：白い湯気が、体のまわりを渦巻く
      for (let i = 0; i < 3; i++) {
        const a = f.t * 0.35 + i * 2.1
        b.puff('dust', x + Math.cos(a) * 52, y - 40 + i * 22, z + Math.sin(a) * 52, -Math.sin(a) * 4, 2.2, Math.cos(a) * 4, 26, 30, '#fff1e2', -0.03, 0.02)
      }
    }
    if (f.move === 'rise' && live) for (let i = 0; i < 4; i++) {
      // のぼり技：らせんの炎
      const a = f.t * 0.7 + i * 1.57
      b.puff('fire', x + Math.cos(a) * 58, y - 30, z + Math.sin(a) * 58, -Math.sin(a) * 5, 1, Math.cos(a) * 5, 30, 22, '#fff', -0.05, 0.004)
    }
    if (first && f.move === 'burst') {
      // 火柱：三重の渦と、大きな焦げ跡
      const floor = Math.max(0, low)
      b.scorch(x, z, 330, true, 320, floor)
      this.wave(x, floor + 30, z, 620, 0.06, 32)
      for (let i = 0; i < 90; i++) {
        const a = i * 0.42
        const d = 40 + (i % 3) * 46
        b.puff('fire', x + Math.cos(a) * d, floor + i * 1.5, z + Math.sin(a) * d, -Math.sin(a) * 9, 7 + Math.random() * 15, Math.cos(a) * 9, 46 + Math.random() * 40, 24 + Math.random() * 22, '#fff', -0.08, 0.012)
      }
      b.sparks(x, floor + 40, z, 80, 24, ['#ffb45a', '#ffe0a0'], 6)
      this.punch = Math.max(this.punch, 0.5)
      this.fx.flash(x, floor + 160, z, '#ff7a2a', 16)
    }
    if (f.move === 'ult' && live) {
      this.fx.flash(x + sx * 260, 220, z + sz * 260, '#ff7a2a', 16)
      if (f.t % 9 === 0 && low > -100) b.scorch(x + sx * (160 + f.t * 9), z + sz * (160 + f.t * 9), 220, true, 330, 0)
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * 6.28
        b.puff('fire', x + Math.cos(a) * 70, Math.max(6, low), z + Math.sin(a) * 70, -Math.sin(a) * 4, 5 + Math.random() * 7, Math.cos(a) * 4, 44, 30, '#fff', -0.06, 0.008)
      }
    }
  }

  /** 技を振った瞬間の光。キャラごとに、形も色もまったく変える */
  private strike(f: Fighter3, i: number, skin: Skin, frame: number) {
    const m = move(f.kind, f.move)
    const { fx } = this
    const b = this.blaze
    const tone = { guren: '#fff', gougan: '#ffb21e', shigure: '#3fb8ff', hayate: '#3dffa0', yugen: '#9dff3a' }[f.kind]
    if (f.state === 'charge') {
      // ため：それぞれの炎・石・水・風・鬼火が、渦を巻いて集まる
      const a = frame * 0.55
      const d = Math.max(34, 120 - f.t * 1.6)
      const kind = f.kind === 'guren' || f.kind === 'yugen' ? 'fire' : 'dust'
      const color = { guren: '#fff', gougan: '#a08a6c', shigure: '#7fc8f0', hayate: '#6fd8a8', yugen: tone }[f.kind]
      for (const s of [0, Math.PI]) {
        const [c, q] = [Math.cos(a + s), Math.sin(a + s)]
        b.puff(kind, f.x + c * d, -f.y + 16 + ((f.t * 3) % 90), f.z + q * d, -c * 3, 1.5, -q * 3, 16 + Math.min(20, f.t / 2), 18, color, -0.04)
      }
      if (f.t % 15 === 0) fx.ring(f.x, 4 - f.y, f.z, 80 + f.t * 2, skin.glow, 18)
    }
    if (f.blaze > 0 && frame % 3 === 0) b.puff('fire', f.x + (Math.random() - 0.5) * 50, -f.y + 30 + Math.random() * 70, f.z + (Math.random() - 0.5) * 50, 0, 2.4, 0, 24, 22, '#fff', -0.05)
    if (f.gauge >= 100 && frame % 4 === 0) fx.spark(f.x + (Math.random() - 0.5) * 80, -f.y, f.z + (Math.random() - 0.5) * 80, 0, 6, 0, 7, 24, skin.glow, 0)
    if (f.state !== 'attack') {
      this.seen[i] = ''
      return
    }
    const turn = f.yaw - Math.PI / 2
    const y = -f.y + 54
    const [sx, sz] = [Math.sin(f.yaw), Math.cos(f.yaw)]
    const live = f.t >= m.start && f.t < m.start + m.active
    const beat = m.multi ? Math.floor((f.t - m.start) / m.multi) : 0
    const key = `${f.move}${beat}`
    const first = live && this.seen[i] !== key
    if (first) this.seen[i] = key
    const tilt = f.move === 'up' || f.move === 'airUp' || f.move === 'rise' ? Math.PI / 2 : f.move === 'down' || f.move === 'burst' ? 0 : f.move === 'airDown' ? -1.2 : beat % 2 ? 0.6 : -0.55
    const reach = Math.max(110, (m.box[0] + m.box[2]) * (f.move === 'ult' ? 0.4 : 1.25)) * (1 + (f.power - 1) * 0.9)

    if (f.kind === 'guren') this.gurenFire(f, b, first, live, turn, tilt, reach)
    else if (f.kind === 'gougan') {
      // 岩：床が割れて、石と衝撃波が飛ぶ
      if (first && f.move !== 'steam') {
        const [px, pz] = [f.x + sx * reach * 0.7, f.z + sz * reach * 0.7]
        fx.slash(f.x, y, f.z, turn, tilt, reach * 1.15, '#ffb21e', 13)
        if (f.ground) b.scorch(px, pz, reach * 0.7, true, 200, -f.y, tone)
        for (let k = 0; k < 9; k++) b.puff('dust', px, 10 - f.y, pz, (Math.random() - 0.5) * 12, 2 + Math.random() * 4, (Math.random() - 0.5) * 12, 34, 30, '#8a7a68', 0, 0.025)
        fx.ring(px, 5, pz, reach * 1.6, '#ffd23f', 24)
        fx.ring(px, 5, pz, reach, '#ffffff', 18)
        fx.geyser(px, 0, pz, 40, 90, 20, ['#8d93a8', '#c9b8a6', '#ffd23f'], 15)
        this.shake = Math.max(this.shake, 14)
      }
    } else if (f.kind === 'shigure') {
      // 水：矢を放つ輪と、しぶき
      if (first) {
        for (let k = 0; k < 3; k++) fx.ring(f.x + sx * (50 + k * 46), y, f.z + sz * (50 + k * 46), 70 - k * 16, k % 2 ? '#ffffff' : skin.glow, 16 + k * 3, false, this.camera)
        fx.burst(f.x + sx * 50, y, f.z + sz * 50, 26, 13, ['#5fe0ff', '#ffffff', '#8f7df2'], 6, 0.35)
        for (let k = 0; k < 8; k++) b.puff('dust', f.x + sx * 60, y, f.z + sz * 60, sx * (6 + k) + (Math.random() - 0.5) * 7, Math.random() * 3, sz * (6 + k) + (Math.random() - 0.5) * 7, 26, 24, '#86c8ee', 0.05, 0.02)
        if (f.move === 'down') fx.slash(f.x, -f.y + 16, f.z, turn, 0, reach * 1.2, '#5fe0ff', 15, 0.3)
      }
    } else if (f.kind === 'hayate') {
      // 風：前へ飛んでいく、いくつもの細い輪
      if (first) {
        for (let k = 0; k < 4; k++) fx.slash(f.x + sx * k * 26, y + (k - 1.5) * 15, f.z + sz * k * 26, turn, tilt + (k - 1.5) * 0.28, reach * (0.7 + k * 0.16), k % 2 ? skin.light : skin.glow, 12 + k * 2, 0.34)
        for (let k = 0; k < 6; k++) b.puff('dust', f.x + sx * k * 22, y, f.z + sz * k * 22, sx * 12, 0.5, sz * 12, 30, 18, '#6fd8a8', 0, 0.02)
        for (let k = 0; k < 24; k++) fx.spark(f.x, y + (Math.random() - 0.5) * 70, f.z, sx * 22 + (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, sz * 22 + (Math.random() - 0.5) * 9, 5, 20, k % 2 ? skin.glow : '#ffffff', 0)
      }
    } else if (first || (live && f.move === 'rise' && f.t % 3 === 0)) {
      // 妖火：鎖の先まで、緑の火が点々とともる
      const far = m.box[0] + m.box[2]
      for (let k = 1; k <= 6; k++) {
        const d = (far * k) / 6
        const [px, pz] = f.move === 'up' || f.move === 'airUp' ? [f.x, f.z] : [f.x + sx * d, f.z + sz * d]
        const py = f.move === 'up' || f.move === 'airUp' ? y + d : y
        for (let n = 0; n < 3; n++) b.puff('fire', px + (Math.random() - 0.5) * 20, py, pz + (Math.random() - 0.5) * 20, 0, 1.4 + Math.random(), 0, 22 + k * 3, 24, tone, -0.05, 0.004)
      }
      if (first && f.move !== 'rise') fx.slash(f.x, y, f.z, turn, tilt, Math.min(far, 190), '#9dff3a', 14)
      if (f.move !== 'rise') fx.ring(f.x + sx * far, y, f.z + sz * far, 90, '#b8ff5e', 20, false, this.camera)
      if (f.move === 'down' || f.move === 'burst') {
        fx.ring(f.x, 5, f.z, far * 1.5, '#b8ff5e', 28)
        fx.ring(f.x, 5, f.z, far, '#a78bd0', 34)
      }
    }
    if (f.move === 'ult' && live && f.t % 3 === 0) fx.geyser(f.x, -f.y, f.z, 7, 60, 20, [skin.glow, '#ffffff'], 9)
  }

  private triumph?: Triumph
  private party = '' // 今の勝利画面の組み合わせ
  /** 勝利（lost なら敗北）の画面。t は決着からの時間 */
  celebrate(kind: KindName, skin: Skin, lost: boolean, t: number) {
    const show = (this.triumph ??= new Triumph())
    const key = `${kind}${skin.main}${lost}${this.city?.stage}${!!this.city?.env}`
    if (this.party !== key) {
      show.open(kind, skin, lost, this.city?.env)
      this.party = key
    }
    show.camera.aspect = this.w / this.h
    show.update(t, this.w > this.h, this.calm.matches, this.h)
    show.camera.updateProjectionMatrix()
    clock.value = t / 60
    for (let i = 0; i < 3; i++) this.finish.wave(i, 0, 0, 0, 0)
    this.finish.tint(new T.Color('#fff'), 0)
    this.finish.render(this.gl, show.scene, show.camera)
  }
  /** 今の画面を、2D の絵として使う */
  get picture() {
    return this.canvas
  }

  /** title なら、舞台のまわりをゆっくり回る */
  render(w: World3, bodies: (Body | null)[], frame: number, dark: number, still: boolean, scene?: { who: number; t: number; kind: 'cutin' | 'win' | 'title' }) {
    if (this.stage !== w.stage) this.build(w.stage, w)
    const now = performance.now()
    const gap = now - this.last
    this.last = now
    if (gap < 400) this.slow = Math.max(0, this.slow + (gap > 22 ? 1 : -2))
    if (this.slow > 50 && this.eased < 3) {
      // 街では先に、雨や雪 → 映り込み → にじみの順に減らす
      this.eased++
      this.slow = 0
      this.finish.bloom = this.eased < 3
      this.blaze.amount = [1, 0.85, 0.7, 0.55][this.eased]
    }
    this.city?.ease(this.eased < 1, this.eased < 2)
    if (this.slow > 50 && this.sharp > 0.8) {
      // コマ落ちが続いたら、解像度を1段ずつ下げて動きを優先する
      this.sharp = Math.max(0.8, this.sharp - 0.3)
      this.slow = 0
      this.resize()
    }
    const close = scene && scene.kind !== 'title' ? scene : undefined
    const kinds = w.fighters.map((f) => f.kind) as [KindName, KindName]
    this.dark += (Math.max(dark, close?.kind === 'cutin' ? 1 : 0) - this.dark) * 0.2
    this.sun.intensity = 2.3 - this.dark
    this.fill.intensity = 1.15 - this.dark * 0.5
    this.finish.tint(new T.Color('#55507a'), this.dark * 0.55)
    const mid = w.fighters.map((f) => (f.state === 'gone' ? { x: 0, z: 0 } : { x: Math.max(-ARENA, Math.min(ARENA, f.x)), z: Math.max(-ARENA, Math.min(ARENA, f.z)) }))
    const [mx, mz] = [(mid[0].x + mid[1].x) / 2, (mid[0].z + mid[1].z) / 2]
    this.sun.target.position.set(mx, 0, mz)
    this.sun.position.set(mx - 420, 900, mz + 620)
    w.fighters.forEach((f, i) => {
      const skin = skinOf(kinds, i)
      const p = this.person(i, f.kind, skin)
      const body = bodies[i]
      p.root.visible = !!body && !body.hide && (!close || close.who === i)
      const shade = this.shadows[i]
      shade.root.visible = false
      this.feet[i].visible = false
      if (!body) return
      const size = KINDS[f.kind].body.height / 88
      p.root.position.set(f.x, -f.y, f.z)
      p.root.scale.setScalar(size)
      p.root.rotation.y = f.yaw - Math.PI / 2 + (close ? 0 : -0.12)
      p.set(body.pose)
      const alarm = !close && !still && ripe(f) ? (0.22 + edgeOf(f) * 0.3) * (0.6 + 0.4 * Math.sin(frame / (edgeOf(f) > 0.55 ? 2.6 : 5))) : 0
      p.shine(body.flash, undefined, alarm)
      // 足もとの光る輪。暗い舞台でも、2人の場所と高さがすぐ分かる
      const ring = this.feet[i]
      const over = f.ground ? -f.y : Math.max(0, ...this.tops.filter((o) => Math.abs(f.x - o.x) < o.half && Math.abs(f.z - o.z) < o.half && o.y <= -f.y + 4).map((o) => o.y))
      ring.visible = p.root.visible && !close && Math.abs(f.x) < ARENA && Math.abs(f.z) < ARENA && f.y < 60
      ring.position.set(f.x, over + 4, f.z)
      ring.scale.setScalar(size * (1 + Math.min(0.5, Math.max(0, -f.y - over) / 500)))
      ring.material.color.set(i ? '#ff5a4a' : '#5ad8ff').multiplyScalar(1.5)
      p.hurt(f.damage)
      const now3 = new T.Vector3(f.x, -f.y + 48, f.z)
      const pace = Math.hypot(f.vx, f.vy, f.vz)
      if (!close && !still && !w.freeze && f.state === 'hurt' && pace > 22) this.fx.trail(this.been[i], now3, Math.min(46, 12 + pace * 0.6), skinOf(kinds, 1 - i).glow)
      if (!close && !still && f.state === 'dodge' && pace > 30) this.fx.trail(this.been[i], now3, 24, skin.glow)
      this.been[i].copy(now3)
      if (close || still) return
      this.strike(f, i, skin, frame)
      const m = move(f.kind, f.move)
      if (f.state === 'dodge' || (f.state === 'attack' && ['rush', 'riposte'].includes(f.move) && f.t >= m.start && f.t < m.start + m.active)) {
        shade.root.visible = true
        shade.root.scale.setScalar(size)
        shade.root.position.set(f.x - f.vx * 5, -f.y + (f.ground ? 0 : f.vy * 5), f.z - f.vz * 5)
        shade.root.rotation.copy(p.root.rotation)
        shade.set(body.pose)
      }
    })

    for (const [s, v] of this.shots)
      if (!w.shots.includes(s)) {
        this.drop(v.o)
        this.shots.delete(s)
      }
    for (const s of w.shots) {
      if (s.age < 0) continue
      let v = this.shots.get(s)
      const skin = skinOf(kinds, s.owner)
      if (!v) {
        v = shotOf(s, skin, this.blaze)
        this.shots.set(s, v)
        this.scene.add(v.o)
      }
      v.o.visible = !close
      v.o.position.set(s.x, -s.y - (v.o.userData.floor ?? 0), s.z)
      v.tick(s, frame)
      if (still || close || frame % 2) continue
      const wild = s.kind === 'spear' || s.kind === 'gale' || s.kind === 'maw' ? 6 : s.kind === 'hammer' || s.kind === 'wall' || s.kind === 'clone' ? 0 : 1
      for (let k = 0; k < wild; k++) this.fx.spark(s.x + (Math.random() - 0.5) * s.w * 1.6, Math.max(2, -s.y + (Math.random() - 0.5) * s.h), s.z + (Math.random() - 0.5) * s.w * 1.6, (Math.random() - 0.5) * 5, 3 + Math.random() * 5 * wild, (Math.random() - 0.5) * 5, 5 + wild * 1.6, 24, s.kind === 'fire' ? (k % 2 ? '#ffc23d' : '#ff5a1f') : k % 2 ? '#ffffff' : skin.glow, 0.1)
    }
    w.fighters.forEach((f, i) => {
      const on = f.kind === 'guren' && f.state === 'attack' && f.move === 'ult' && !w.cutin && !close ? f : null
      this.dragon(i * 2, on, frame)
      this.dragon(i * 2 + 1, on, frame)
    })
    if (!still) this.fx.tick()
    if (!still && !close) this.breathe(w, bodies, frame)
    this.city!.tick(frame / 60, this.eye)
    this.blaze.root.visible = !close
    this.fx.root.visible = !close
    this.shake = this.shake < 0.5 ? 0 : this.shake * (this.calm.matches ? 0.3 : 0.88)

    if (scene?.kind === 'title') {
      const a = frame / 420
      this.eye.set(Math.sin(a) * 1250, 640, Math.cos(a) * 1250)
      this.look.set(0, 60, 0)
      this.point(this.w > this.h ? 46 : 66, this.w > this.h ? 0.35 : 0)
    } else if (close) {
      const f = w.fighters[close.who]
      const upright = this.w > this.h
      const size = KINDS[f.kind].body.height / 88
      const [angle, far, high] = close.kind === 'cutin' ? [0.62 - close.t * 0.006, 255 - close.t * 0.35, 40] : [1.9 - Math.min(1.45, close.t * 0.02) + Math.sin(close.t / 90) * 0.16, Math.max(250, 460 - close.t * 4), 84 + Math.max(0, 60 - close.t)]
      const keep = [this.eye.clone(), this.look.clone()]
      this.eye.set(f.x + Math.sin(f.yaw + angle) * far * size, -f.y + high * size, f.z + Math.cos(f.yaw + angle) * far * size)
      this.look.set(f.x, -f.y + 60 * size, f.z)
      this.point(upright ? 34 : 48, upright ? 0.42 : 0)
      this.eye.copy(keep[0])
      this.look.copy(keep[1])
    } else this.chase(w, still)
    this.finish.render(this.gl, this.scene, this.camera)
  }

  private calm = matchMedia('(prefers-reduced-motion: reduce)')
}
