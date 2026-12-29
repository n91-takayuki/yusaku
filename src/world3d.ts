// 3D の舞台と、背中越しのカメラ。ルールは sim3.ts、武者は model3d.ts、光は fx3d.ts
import * as T from 'three'
import { Blaze } from './blaze3d'
import { Effects } from './fx3d'
import { Guren3D } from './guren3d'
import { KINDS, move, type KindName } from './kinds'
import { Finish, clock } from './look3d'
import { fanShape, solid, toon, block, Warrior3D, weapon3d } from './model3d'
import { City } from './neon3d'
import { SCENERY } from './scenery'
import { ARENA, edgeOf, ripe, type Fighter3, type Shot3, type World3 } from './sim3'
import type { GameEvent } from './sim'
import type { StageName } from './stages'
import { Triumph } from './triumph3d'
import { skinOf, type Pose, type Skin } from './warriors'

const FOV = 52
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

const glowing = (color: string, opacity = 1) =>
  new T.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: T.DoubleSide, depthWrite: opacity === 1 })

export class World3D {
  private gl: T.WebGLRenderer
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(FOV, 1, 12, 14000)
  private sun = new T.DirectionalLight('#fff', 2.6)
  private fill = new T.HemisphereLight('#fff', '#888', 1.5)
  private set = new T.Group() // 舞台
  private weather?: T.Points
  readonly fx = new Effects()
  /** 雨の夜の街。「夕焼け城」だけに使う */
  private neon = false
  private city?: City
  private finish?: Finish
  private blaze?: Blaze
  /** 重いときに、見た目を落とした段。1=雨なし 2=映り込みなし 3=にじみなし */
  private eased = 0
  /** 景色をゆがませる衝撃波 */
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
  private people: (Warrior3D | Guren3D | undefined)[] = []
  private skins: Skin[] = []
  private shadows: (Warrior3D | Guren3D)[] = [] // 残像
  private shots = new Map<Shot3, { o: T.Object3D; tick: (s: Shot3, frame: number) => void }>()
  private dragons: { o: T.Group; bones: T.InstancedMesh[]; head: T.Group }[] = []
  private w = 1
  private h = 1
  private dark = 0
  private sharp = Math.min(devicePixelRatio, 1.6)
  private last = 0
  private slow = 0

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = T.PCFShadowMap
    this.sun.position.set(-420, 900, 620)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 1536)
    Object.assign(this.sun.shadow.camera, { left: -950, right: 950, top: 950, bottom: -950, near: 100, far: 2600 })
    this.sun.shadow.bias = -0.002
    this.sun.shadow.normalBias = 3
    this.scene.add(this.sun, this.sun.target, this.fill, this.set, this.fx.root)
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }

  private resize() {
    this.w = this.canvas.clientWidth || 1
    this.h = this.canvas.clientHeight || 1
    this.gl.setPixelRatio(this.sharp)
    this.gl.setSize(this.w, this.h, false)
    this.finish?.size(Math.round(this.w * this.sharp), Math.round(this.h * this.sharp))
  }

  private drop(o: T.Object3D) {
    o.removeFromParent()
    o.traverse((c) => (c as T.Mesh).geometry?.dispose())
  }

  private paint(scene: T.Scene, camera: T.Camera) {
    if (this.neon) this.finish!.render(this.gl, scene, camera)
    else this.gl.render(scene, camera)
  }

  /** 雨の夜の街に切りかえる */
  private night(w: World3) {
    this.finish ??= new Finish()
    if (!this.blaze) this.scene.add((this.blaze = new Blaze()).root)
    const first = !this.city
    const city = (this.city ??= new City(w.tops))
    this.set.add(city.root)
    this.tops = city.tops
    this.scene.background = new T.Color('#05040d')
    this.scene.fog = city.haze
    this.scene.environmentIntensity = 1.15
    // 月あかりは、低いうしろから
    this.sun.color.set('#aebcff')
    this.sun.position.set(-420, 900, 620)
    this.fill.color.set('#7f8cff')
    this.fill.groundColor.set('#8a2c74')
    this.resize()
    if (first) city.capture(this.gl, this.scene, [this.fx.root, this.blaze.root])
    this.scene.environment = city.env ?? null
  }

  private build(stage: StageName, w: World3) {
    this.stage = stage
    for (const c of [...this.set.children]) {
      if (c === this.city?.root) c.removeFromParent()
      else this.drop(c)
    }
    this.weather = undefined
    this.tops = []
    if (this.neon !== (stage === 'dusk')) {
      // 紅蓮は舞台によって姿が変わるので、作り直す
      for (const p of [...this.people, ...this.shadows]) {
        p?.root.removeFromParent()
        p?.dispose()
      }
      this.people = []
      this.shadows = []
    }
    this.neon = stage === 'dusk'
    this.fx.heat = this.neon ? 1.7 : 1
    this.fx.soft = this.neon ? (x, y, z, vx, vy, vz, size, life, color, weight) => this.blaze!.puff('spark', x, y, z, vx, vy, vz, Math.min(11, size * 0.7 + 1.5), life, color, weight) : undefined
    if (this.blaze) this.blaze.root.visible = this.neon
    if (this.neon) return this.night(w)
    this.scene.environment = null
    const t = SCENERY[stage]
    const s = this.set
    this.sun.color.set(t.light)
    this.fill.color.set(t.light)
    this.fill.groundColor.set(t.shade)

    // 空。ぐるりと囲む大きな球の内側に描く
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 512
    const g2 = c.getContext('2d')!
    const g = g2.createLinearGradient(0, 0, 0, 512)
    t.sky.forEach((color, i) => g.addColorStop([0.12, 0.34, 0.46, 0.54][i], color))
    g2.fillStyle = g
    g2.fillRect(0, 0, 4, 512)
    const paint = new T.CanvasTexture(c)
    paint.colorSpace = T.SRGBColorSpace
    const dome = new T.Mesh(new T.SphereGeometry(9000, 32, 24), new T.MeshBasicMaterial({ map: paint, side: T.BackSide, fog: false, depthWrite: false }))
    dome.name = 'sky'
    dome.renderOrder = -10
    s.add(dome)
    this.scene.background = new T.Color(t.sky[3])
    this.scene.fog = new T.Fog(t.sky[2], 2400, 8000)

    const orb = new T.Mesh(new T.CircleGeometry(t.orbAt[2] * 6, 48), new T.MeshBasicMaterial({ color: t.orb, fog: false }))
    orb.position.set(-900, stage === 'dusk' ? 900 : 2600, 7600)
    orb.lookAt(0, 0, 0)
    s.add(orb)
    for (let i = 0; i < 16; i++) {
      const cloud = new T.Group()
      const m = new T.MeshBasicMaterial({ color: i % 2 ? t.sky[3] : t.sky[1], transparent: true, opacity: 0.5, fog: false, depthWrite: false })
      for (const [x, y, wide] of [[0, 0, 1300], [190, 90, 680], [-270, -84, 740]]) {
        const bar = new T.Mesh(new T.CapsuleGeometry(44, wide, 4, 10), m)
        bar.rotation.z = Math.PI / 2
        bar.position.set(x, y, 0)
        cloud.add(bar)
      }
      const a = i * 2.399
      cloud.position.set(Math.sin(a) * 7000, 700 + ((i * 0.37) % 1) * 2600, Math.cos(a) * 7000)
      cloud.lookAt(0, cloud.position.y, 0)
      s.add(cloud)
    }

    const matte = (color: string) => new T.MeshToonMaterial({ color })
    const place = (o: T.Object3D, a: number, d: number, y: number) => {
      o.position.set(Math.sin(a) * d, y, Math.cos(a) * d)
      o.rotation.y = a
      s.add(o)
    }
    /** 重ね屋根の塔 */
    const tower = (floors: number, size: number) => {
      const o = new T.Group()
      for (let i = 0; i < floors; i++) {
        const k = 1 - i * 0.17
        const wall = new T.Mesh(new T.BoxGeometry(size * k, size * 0.5, size * k), matte(stage === 'lake' ? '#8d2c26' : '#efe3cf'))
        wall.position.y = i * size * 0.72
        const roof = new T.Mesh(new T.CylinderGeometry(size * k * 0.42, size * k * 1.06, size * 0.27, 4), matte(t.tile))
        roof.rotation.y = Math.PI / 4
        roof.position.y = i * size * 0.72 + size * 0.38
        o.add(wall, roof)
        if (stage === 'snow') {
          const cap = new T.Mesh(new T.CylinderGeometry(size * k * 0.4, size * k * 0.95, size * 0.2, 4), matte('#ffffff'))
          cap.rotation.y = Math.PI / 4
          cap.position.y = i * size * 0.72 + size * 0.45
          o.add(cap)
        }
        for (const side of [0, 1, 2, 3]) {
          const lit = new T.Mesh(new T.PlaneGeometry(size * k * 0.5, size * 0.16), new T.MeshBasicMaterial({ color: t.lamp }))
          lit.position.set(Math.sin((side * Math.PI) / 2) * size * k * 0.505, i * size * 0.72, Math.cos((side * Math.PI) / 2) * size * k * 0.505)
          lit.rotation.y = (side * Math.PI) / 2
          o.add(lit)
        }
      }
      return o
    }
    if (stage === 'lake') {
      const water = new T.Mesh(new T.CircleGeometry(9000, 48), new T.MeshBasicMaterial({ color: '#15356a' }))
      water.rotation.x = -Math.PI / 2
      water.position.y = -760
      s.add(water)
      for (let i = 0; i < 20; i++) {
        const shine = new T.Mesh(new T.PlaneGeometry(220 + i * 34, 22), new T.MeshBasicMaterial({ color: t.orb, transparent: true, opacity: 0.5 - i * 0.02 }))
        shine.rotation.x = -Math.PI / 2
        shine.position.set(-560 + Math.sin(i * 2.4) * 60, -754, 5600 - i * 210)
        s.add(shine)
      }
      for (let i = 0; i < 26; i++) {
        const hill = new T.Mesh(new T.ConeGeometry(760 + (i % 4) * 190, 900 + (i % 5) * 280, 7), matte(t.far[i % 2]))
        place(hill, (i / 26) * Math.PI * 2, 5600 + (i % 3) * 420, -420)
      }
      for (const [a, d] of [[0.7, 2500], [2.5, 2900], [4.4, 2300]]) place(tower(4, 420), a, d, -640)
    } else {
      for (let i = 0; i < 74; i++) {
        const size = 300 + ((i * i * 7) % 5) * 36
        const house = new T.Group()
        const roof = new T.Mesh(new T.ConeGeometry(size, 190, 4), matte(i % 2 ? t.far[0] : t.far[1]))
        roof.rotation.y = Math.PI / 4
        const wall = new T.Mesh(new T.BoxGeometry(size * 1.05, 700, size * 1.05), matte(t.far[1]))
        wall.position.y = -440
        house.add(roof, wall)
        if (stage === 'snow') {
          const cap = new T.Mesh(new T.ConeGeometry(size * 0.88, 170, 4), matte('#ffffff'))
          cap.rotation.y = Math.PI / 4
          cap.position.y = 22
          house.add(cap)
        }
        place(house, i * 2.399, 2100 + Math.sqrt(i / 74) * 4400, -780 + ((i * 13) % 7) * 34)
      }
      place(tower(5, 640), 0.42, 3300, -500)
      place(tower(3, 460), 2.7, 2600, -560)
      place(tower(4, 480), 4.5, 3000, -600)
    }

    // 戦う屋上
    const wide = ARENA * 2
    const flat = (m: T.Mesh) => {
      m.receiveShadow = true
      return m
    }
    const tile = toon(t.tile)
    s.add(flat(solid(block(wide + 40, 46, wide + 40), tile, 0, -34)))
    s.add(flat(solid(block(wide + 10, 12, wide + 10), toon(t.cap), 0, -6)))
    if (stage !== 'snow') {
      // 床板のすじと、中央の紋
      const line = toon(t.tileLight)
      for (let i = -15; i <= 15; i++) {
        const rib = flat(new T.Mesh(new T.BoxGeometry(5, 3, wide - 40), line))
        rib.position.set(i * 54, 0.2, 0)
        s.add(rib)
      }
    } else s.add(flat(solid(block(wide + 26, 12, wide + 26), toon('#ffffff', 0.1), 0, -5.5)))
    for (const [r1, r2] of [[300, 314], [240, 247]]) {
      const crest = new T.Mesh(new T.RingGeometry(r1, r2, 64), new T.MeshBasicMaterial({ color: t.lamp, transparent: true, opacity: 0.8 }))
      crest.rotation.x = -Math.PI / 2
      crest.position.y = 2.6
      s.add(crest)
    }
    for (let i = 0; i < 4; i++) {
      // ふちの光る線。落ちるところが分かるようにする
      const rim = new T.Mesh(new T.BoxGeometry(wide + 8, 5, 7), new T.MeshBasicMaterial({ color: t.lamp }))
      const a = (i * Math.PI) / 2
      rim.position.set(Math.sin(a) * ARENA, 3, Math.cos(a) * ARENA)
      rim.rotation.y = a
      s.add(rim)
      const eave = new T.Group()
      const tube = new T.CylinderGeometry(14, 14, 60, 10)
      tube.rotateX(Math.PI / 2)
      const many = new T.InstancedMesh(tube, toon(t.tileLight), 41)
      const m4 = new T.Matrix4()
      for (let k = 0; k < 41; k++) many.setMatrixAt(k, m4.makeTranslation((k - 20) * 41, -60, ARENA + 6))
      eave.add(many)
      eave.rotation.y = a
      s.add(eave)
      const post = toon(stage === 'lake' ? '#c23a2c' : t.beam)
      const lamp = new T.Group()
      lamp.add(solid(new T.CylinderGeometry(9, 12, 170, 10), post, 0, 85))
      lamp.add(solid(new T.SphereGeometry(32, 18, 14), toon(t.lamp, 0.8), 0, 192))
      lamp.add(solid(new T.CylinderGeometry(17, 17, 9), toon(t.tileDark), 0, 224))
      const d = ARENA - 24
      lamp.position.set(i < 2 ? d : -d, 0, i % 2 ? d : -d)
      s.add(lamp)
    }
    // 屋上の下は、天守そのもの
    for (let i = 0; i < 3; i++) {
      const k = 0.86 + i * 0.13
      s.add(solid(new T.BoxGeometry(wide * k * 0.86, 230, wide * k * 0.86), toon(t.base), 0, -170 - i * 330))
      const roof = solid(new T.CylinderGeometry(wide * k * 0.62, wide * k * 0.86, 120, 4), tile, 0, -340 - i * 330)
      roof.rotation.y = Math.PI / 4
      s.add(roof)
    }
    // 乗れる足場
    for (const p of w.tops) {
      const b = new T.Group()
      b.add(flat(solid(block(p.half * 2, 18, p.half * 2), toon(t.board), 0, -9)))
      if (stage === 'snow') b.add(flat(solid(block(p.half * 2 - 8, 8, p.half * 2 - 8), toon('#ffffff', 0.1))))
      for (const x of [-1, 1])
        for (const z of [-1, 1]) b.add(solid(new T.CylinderGeometry(6, 7, -p.y, 8), toon(t.beam), x * (p.half - 14), p.y / 2 - 9, z * (p.half - 14)))
      b.position.set(p.x, -p.y, p.z)
      s.add(b)
      const m = new Set<T.Material>()
      b.traverse((o) => (o as T.Mesh).material instanceof T.MeshToonMaterial && m.add((o as T.Mesh).material as T.Material))
      for (const each of m) each.transparent = true
      this.tops.push({ o: b, m: [...m], x: p.x, y: -p.y, z: p.z, half: p.half })
    }
    if (stage !== 'dusk') {
      const n = stage === 'snow' ? 700 : 130
      const at = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) at.set([(((i * 0.618) % 1) - 0.5) * 3400, ((i * 0.377) % 1) * 1200 - 200, (((i * 0.271) % 1) - 0.5) * 3400], i * 3)
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(at, 3))
      this.weather = new T.Points(geo, new T.PointsMaterial({ color: stage === 'snow' ? '#fff' : '#d8ff8a', size: 9, transparent: true, opacity: 0.9, fog: false }))
      this.weather.frustumCulled = false
      s.add(this.weather)
    }
  }

  private person(i: number, kind: KindName, skin: Skin) {
    const old = this.people[i]
    if (old?.kind === kind && this.skins[i] === skin) return old
    for (const p of [old, this.shadows[i]]) {
      p?.root.removeFromParent()
      p?.dispose()
    }
    const g = skin.glow
    const make = (s: Skin) => (this.neon && kind === 'guren' ? new Guren3D(s) : new Warrior3D(kind, s))
    const p = make(skin)
    const shade = make({ main: g, dark: g, light: g, cloth: g, gold: g, glow: g })
    shade.ghost(0.3)
    shade.root.visible = false
    this.scene.add(p.root, shade.root)
    this.people[i] = p
    this.skins[i] = skin
    this.shadows[i] = shade
    return p
  }

  /** 飛び道具と設置物の形 */
  private make(s: Shot3, skin: Skin): { o: T.Object3D; tick: (s: Shot3, frame: number) => void } {
    const o = new T.Group()
    const add = (g: T.BufferGeometry, color: string, glow = 0.6, x = 0, y = 0, z = 0) => {
      const m = solid(g, toon(color, glow), x, y, z)
      o.add(m)
      return m
    }
    const rings = (n: number, r: number, height: number, thick: number) => {
      const list = Array.from({ length: n }, (_, i) => {
        const u = i / (n - 1)
        const m = new T.Mesh(new T.TorusGeometry((0.24 + u * 0.9) * r, thick, 6, 30, 4.4), glowing([skin.glow, '#ffffff', skin.light][i % 3], 0.8))
        m.rotation.x = Math.PI / 2
        m.position.y = u * height
        o.add(m)
        return m
      })
      return (frame: number) =>
        list.forEach((m, i) => {
          m.rotation.z = frame / 2.6 + i * 1.3
          m.position.x = Math.sin(frame / 7 + i * 0.6) * r * 0.16
          m.position.z = Math.cos(frame / 7 + i * 0.6) * r * 0.16
        })
    }
    const lantern = () => {
      const top = new T.Group()
      const low = new T.Group()
      const paper = toon(skin.cloth, 0.35)
      const shell = (from: number, length: number) => new T.SphereGeometry(27, 20, 10, 0, Math.PI * 2, from, length)
      top.add(solid(shell(0.35, 1.2), paper), solid(new T.CylinderGeometry(12, 12, 7), toon(skin.dark), 0, 27))
      low.add(solid(shell(1.6, 1.2), paper), solid(new T.CylinderGeometry(12, 12, 6), toon(skin.dark), 0, -26))
      for (const z of [-10, 10]) {
        const eye = new T.Mesh(new T.BoxGeometry(5, 6, 13), glowing(skin.glow))
        eye.position.set(23, 12, z)
        eye.rotation.x = Math.sign(z) * 0.5
        top.add(eye)
      }
      for (let i = -4; i <= 4; i++) {
        const a = i * 0.3
        for (const [g, d] of [[top, -1], [low, 1]] as const) {
          const tooth = new T.Mesh(new T.ConeGeometry(4, 10, 4), glowing('#fff'))
          tooth.position.set(Math.cos(a) * 26, d * 3.5, Math.sin(a) * 26)
          if (d < 0) tooth.rotation.x = Math.PI
          g.add(tooth)
        }
      }
      o.add(top, low, new T.Mesh(new T.SphereGeometry(17, 14, 10), glowing(skin.glow)))
      return (open: number) => {
        top.position.y = open * 12
        top.rotation.z = open * 0.45
        low.position.y = -open * 12
        low.rotation.z = -open * 0.45
      }
    }
    switch (s.kind) {
      case 'arrow':
      case 'rain': {
        const k = s.kind === 'rain' ? 2.1 : 0.9 + (s.power - 1) * 1.6
        const shaft = add(new T.CylinderGeometry(2.4, 2.4, 52, 6), '#f2fbff', 0.4, -8)
        shaft.rotation.z = Math.PI / 2
        const tip = add(new T.ConeGeometry(9, 26, 4), skin.glow, 0.9, 30)
        tip.rotation.z = -Math.PI / 2
        const tail = new T.Mesh(new T.ConeGeometry(9, 90, 8), glowing(skin.glow, 0.4))
        tail.rotation.z = Math.PI / 2
        tail.position.x = -40
        o.add(tail)
        o.scale.setScalar(k)
        o.rotation.order = 'YZX'
        return {
          o,
          tick: (s) => {
            const flat = Math.hypot(s.vx, s.vz)
            o.rotation.y = flat > 0.1 ? Math.atan2(-s.vz, s.vx) : 0
            o.rotation.z = -Math.atan2(s.vy, flat)
          },
        }
      }
      case 'spear': {
        const beams = [[190, skin.main, 0.45], [125, skin.glow, 0.65], [58, '#ffffff', 1]].map(([r, c, a]) => {
          const m = new T.Mesh(new T.CylinderGeometry(r as number, r as number, 2400, 24, 1, true), glowing(c as string, a as number))
          m.position.y = 1200
          o.add(m)
          return m
        })
        const tip = add(new T.ConeGeometry(175, 260, 6), '#ffffff', 0.8, 0, 40)
        tip.rotation.x = Math.PI
        return {
          o,
          tick: (s) => {
            const k = s.spent ? Math.max(0.01, 1 - s.age / s.life) : 1
            beams.forEach((m) => m.scale.set(k, 1, k))
            tip.scale.set(k, 1, k)
          },
        }
      }
      case 'hammer': {
        const big = weapon3d('gougan', skin)
        big.update(1, 0)
        big.group.rotation.z = -Math.PI / 2
        big.group.scale.setScalar(7.6)
        big.group.position.y = 590
        const mark = new T.Mesh(new T.CircleGeometry(1, 48), glowing('#ff3b2e', 0.55))
        mark.rotation.x = -Math.PI / 2
        o.add(big.group, mark)
        return {
          o,
          tick: (s) => {
            const near = Math.min(1, s.age / 26)
            mark.visible = !s.spent
            mark.position.y = s.y + 4
            mark.scale.setScalar(s.w * (0.4 + near * 0.6))
            const left = Math.min(1, (s.life - s.age) / 20)
            if (s.spent) big.group.scale.setScalar(7.6 * Math.max(0.01, left))
          },
        }
      }
      case 'wall': {
        const stones: T.Mesh[] = []
        for (const [x, z, r, h] of [[0, 0, 30, 125], [-14, 34, 22, 88], [12, -34, 24, 98], [18, 26, 16, 60]]) {
          const m = add(new T.ConeGeometry(r, h, 5), x ? skin.main : skin.dark, 0, x, h / 2, z)
          m.rotation.y = x
          stones.push(m)
        }
        o.userData.floor = s.h
        o.scale.set(1.6, 1, 1.6)
        o.rotation.y = s.yaw - Math.PI / 2
        return { o, tick: (s) => o.scale.set(1.6, Math.max(0.01, Math.min(1, s.age / 7) * Math.min(1, (s.life - s.age) / 10)), 1.9) }
      }
      case 'wave': {
        // 床を伝わって広がる岩の輪
        const rocks = Array.from({ length: 22 }, (_, i) => {
          const m = add(new T.ConeGeometry(20, 74 + (i % 3) * 22, 5), i % 2 ? skin.light : skin.main, 0.1)
          m.userData.a = (i / 22) * Math.PI * 2
          return m
        })
        o.userData.floor = 20
        return {
          o,
          tick: (s) => {
            const fade = Math.min(1, (s.life - s.age) / 12)
            for (const m of rocks) {
              m.position.set(Math.sin(m.userData.a) * (s.ring ?? 0), 26 * fade, Math.cos(m.userData.a) * (s.ring ?? 0))
              m.scale.setScalar(Math.max(0.01, fade * (0.8 + Math.sin(s.age + m.userData.a * 5) * 0.25)))
            }
          },
        }
      }
      case 'fire': {
        const flames = [[-7, 34, 8], [8, 46, -6], [0, 26, 16]].map(([x, h, z]) => add(new T.ConeGeometry(10, h, 6), h > 40 ? '#ffc23d' : '#ff5a1f', 0.9, x, h / 2, z))
        o.userData.floor = s.h
        return { o, tick: (s, frame) => flames.forEach((m, i) => (m.scale.y = 0.75 + Math.sin(frame / 2 + i * 2 + s.x) * 0.3)) }
      }
      case 'trap': {
        const loops = [74, 52, 28].map((r, i) => {
          const m = new T.Mesh(new T.TorusGeometry(r, 7 - i, 6, 40, 4.8), glowing([skin.main, skin.glow, '#ffffff'][i]))
          m.rotation.x = -Math.PI / 2
          m.position.y = 6 + i * 3
          o.add(m)
          return m
        })
        o.userData.floor = 12
        return {
          o,
          tick: (s, frame) => {
            loops.forEach((m, i) => (m.rotation.z = -frame / (7 - i)))
            o.scale.setScalar(Math.max(0.01, Math.min(1, s.age / 18) * Math.min(1, (s.life - s.age) / 20)))
          },
        }
      }
      case 'clone': {
        const g = skin.glow
        const twin = new Warrior3D('shigure', { main: g, dark: skin.main, light: '#fff', cloth: g, gold: '#fff', glow: '#fff' })
        twin.ghost(0.55)
        o.add(twin.root)
        o.userData.floor = 45
        o.rotation.y = s.yaw - Math.PI / 2
        return { o, tick: (_, frame) => twin.set({ time: frame }) }
      }
      case 'tessen': {
        const spin = new T.Group()
        spin.add(solid(fanShape(52, -0.8, 0.8, 4), toon(skin.cloth, 0.2), -20), solid(fanShape(52, 2.34, 3.94, 4), toon(skin.main, 0.3), 20))
        const halo = new T.Mesh(new T.TorusGeometry(46, 4, 6, 30, 5), glowing(skin.glow, 0.8))
        spin.add(halo)
        o.add(spin)
        spin.rotation.x = 0.5
        return { o, tick: (_, frame) => (spin.rotation.z = -frame * 0.55) }
      }
      case 'tornado':
      case 'gale': {
        const huge = s.kind === 'gale'
        const turn = rings(huge ? 17 : 8, huge ? 270 : 62, huge ? 660 : 140, huge ? 15 : 6)
        o.userData.floor = s.h
        return {
          o,
          tick: (s, frame) => {
            turn(frame)
            o.scale.setScalar(Math.max(0.01, Math.min(1, s.age / 10) * Math.min(1, (s.life - s.age) / 8)))
          },
        }
      }
      case 'wisp': {
        const core = new T.Mesh(new T.SphereGeometry(0.62, 14, 10), glowing('#ffffff'))
        const mid = new T.Mesh(new T.SphereGeometry(1, 14, 10), glowing(skin.glow, 0.7))
        const tail = new T.Mesh(new T.ConeGeometry(0.85, 2.4, 10), glowing(skin.glow, 0.6))
        tail.position.y = 1.2
        o.add(core, mid, tail)
        return { o, tick: (s, frame) => o.scale.setScalar(s.w * (1 + Math.sin(frame / 3) * 0.1)) }
      }
      case 'ghost': {
        const bite = lantern()
        bite(0.35)
        o.scale.setScalar(1.2)
        o.scale.setScalar(1.5)
        o.rotation.y = s.yaw - Math.PI / 2
        return { o, tick: (_, frame) => (o.rotation.z = Math.sin(frame / 5 + s.x) * 0.25) }
      }
      case 'maw': {
        const bite = lantern()
        o.rotation.y = s.yaw + Math.PI / 2 + 0.4 // 使い手のほうへ口を向ける
        return {
          o,
          tick: (s) => {
            bite(s.age < 12 ? 1.2 : Math.max(0, 1.2 - (s.age - 12) / 4))
            o.scale.setScalar(Math.max(0.01, 7.8 * Math.min(1, s.age / 9) * Math.min(1, (s.life - s.age) / 12)))
          },
        }
      }
    }
  }

  private dragon(i: number, f: Fighter3 | null, frame: number) {
    let d = this.dragons[i]
    if (!f) {
      if (d) d.o.visible = false
      return
    }
    if (!d) {
      const o = new T.Group()
      const bones: T.InstancedMesh[] = ['#ff5a1f', '#ffd23f'].map((c) => {
        const m: T.InstancedMesh = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshToonMaterial({ color: c, emissive: c, emissiveIntensity: 0.65 }), 44)
        m.frustumCulled = false
        o.add(m)
        return m
      })
      const spikes = new T.InstancedMesh(new T.ConeGeometry(0.5, 1.9, 5), new T.MeshToonMaterial({ color: '#d92c12', emissive: '#d92c12', emissiveIntensity: 0.5 }), 44)
      spikes.frustumCulled = false
      bones.push(spikes)
      const head = new T.Group()
      const add = (g: T.BufferGeometry, c: string, x: number, y: number, z: number) => {
        const m = solid(g, toon(c, 0.6), x, y, z)
        head.add(m)
        return m
      }
      add(block(120, 58, 88), '#ff5a1f', 10, 14, 0)
      add(block(96, 34, 60), '#ff7a1f', 92, 4, 0)
      const jaw = add(block(116, 18, 52), '#b81f10', 74, -42, 0)
      jaw.name = 'jaw'
      for (const z of [-1, 1]) {
        const horn = add(new T.ConeGeometry(12, 120, 6), '#ffd23f', -58, 78, z * 32)
        horn.rotation.z = 0.95
        const eye = new T.Mesh(new T.SphereGeometry(12, 10, 8), glowing('#fff6b0'))
        eye.position.set(50, 32, z * 40)
        head.add(eye)
        for (let k = 0; k < 4; k++) {
          const tooth = new T.Mesh(new T.ConeGeometry(6, 24, 4), glowing('#fff'))
          tooth.position.set(66 + k * 21, -20, z * 25)
          tooth.rotation.x = Math.PI
          head.add(tooth)
        }
        const mane = add(new T.ConeGeometry(26, 130, 5), '#ffc23d', -78, 18, z * 50)
        mane.rotation.z = 1.5
        mane.rotation.y = z * 0.4
      }
      const light = new T.PointLight('#ff7a2a', 5, 900, 0.4)
      o.add(head, light)
      light.name = 'light'
      this.scene.add(o)
      d = this.dragons[i] = { o, bones, head }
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
    const mat = new T.Matrix4()
    const v = new T.Vector3()
    for (let k = 0; k < 44; k++) {
      const u = lead - k * 0.0185
      const r = u > 0 ? (72 - k * 1.35) * (1 + Math.sin(frame / 2 + k) * 0.06) * Math.min(1, (1.25 - p) * 5) : 0.001
      at(Math.max(0, u), v)
      d.bones[0].setMatrixAt(k, mat.makeScale(r, r, r).setPosition(v))
      d.bones[1].setMatrixAt(k, mat.makeScale(r * 0.8, r * 0.8, r * 1.06).setPosition(v))
      d.bones[2].setMatrixAt(k, mat.makeScale(r * 0.7, k % 2 ? r * 0.001 : r, r * 0.7).setPosition(v.x, v.y + r * 1.25, v.z))
    }
    for (const b of d.bones) b.instanceMatrix.needsUpdate = true
    const soft = this.neon ? this.blaze : undefined
    for (const b of d.bones) b.visible = !soft
    if (soft) {
      // 竜の体は、玉を並べず、渦を巻く炎で描く
      d.o.updateMatrixWorld()
      const v2 = new T.Vector3()
      for (let k = 0; k < 15; k++) {
        const u = lead - Math.random() ** 1.2 * 0.8
        if (u < 0) continue
        const r = (76 - (lead - u) * 62) * Math.min(1, (1.25 - p) * 5)
        at(u, v2).applyMatrix4(d.o.matrixWorld)
        soft.puff('fire', v2.x + (Math.random() - 0.5) * r, v2.y + (Math.random() - 0.5) * r, v2.z + (Math.random() - 0.5) * r, (Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3, r * (0.75 + Math.random() * 0.4), 13 + Math.random() * 8, '#fff', -0.04, 0.004)
        if (k < 2) soft.puff('spark', v2.x, v2.y, v2.z, (Math.random() - 0.5) * 18, Math.random() * 12, (Math.random() - 0.5) * 18, 6, 30, '#ffb45a', 0.3)
      }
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
      // 透けている間は、輪郭線も消す
      top.o.traverse((o) => {
        const mesh = o as T.Mesh
        if (mesh.material instanceof T.ShaderMaterial) mesh.visible = top.m[0].opacity > 0.7
      })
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

  /** 街での柔らかい炎・煙・水しぶき。形のある光（輪や柱）に重ねる */
  private soften(e: GameEvent, w: World3) {
    const b = this.blaze
    if (!this.neon || !b || !('x' in e)) return
    const [x, y, z] = [e.x, -e.y, e.z ?? 0]
    const floor = Math.abs(x) < ARENA && Math.abs(z) < ARENA
    const fire = 'who' in e && w.fighters[1 - e.who].kind === 'guren'
    // ぬれた床から、水がはねる
    const splash = (n: number, speed: number, size: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28
        const v = speed * (0.4 + Math.random() * 0.7)
        b.puff('dust', x + Math.cos(a) * 20, Math.max(5, y), z + Math.sin(a) * 20, Math.cos(a) * v, v * 0.35 + Math.random() * 2, Math.sin(a) * v, size * (0.6 + Math.random() * 0.6), 18 + Math.random() * 16, '#7f93c8', 0.1, 0.018)
        if (i % 2) b.puff('spark', x, Math.max(6, y), z, Math.cos(a) * v * 1.3, 3 + v * 0.7, Math.sin(a) * v * 1.3, 2.6, 26, '#8fb8ff', 0.5)
      }
    }
    if (e.type === 'hit') {
      const tier = e.tier ?? 1
      if (fire) {
        b.sparks(x, y, z, [10, 34, 80][tier], [9, 17, 32][tier], ['#ffb45a', '#ff7a2a', '#ffe0a0'], [4, 5, 7][tier])
        b.boom(x, y, z, [3, 9, 22][tier], [36, 74, 140][tier], [3, 6, 12][tier], 0.3)
        if (tier && floor && y < 190) b.scorch(x, z, [0, 130, 260][tier], tier === 2)
      }
      if (tier && floor && y < 150) splash([0, 8, 22][tier], [0, 6, 13][tier], [0, 26, 44][tier])
      if (tier === 2) this.wave(x, y, z, e.fatal ? 900 : 460, e.fatal ? 0.1 : 0.05, e.fatal ? 38 : 26)
    } else if (e.type === 'finish' && fire) {
      b.boom(x, Math.max(40, y), z, 90, 210, 26, 0.45)
      b.sparks(x, y, z, 150, 46, ['#ffb45a', '#ffe0a0', '#ff7a2a'], 8)
      if (floor) b.scorch(x, z, 430, true, 420)
      this.wave(x, y, z, 1300, 0.1, 40)
    } else if (e.type === 'ko') {
      const s = Math.max(1, Math.hypot(x, z) / 1300)
      if (fire) b.boom(x / s, Math.max(-60, Math.min(700, y)), z / s, 90, 380, 32, 0.5)
      this.wave(x / s, Math.max(-60, Math.min(700, y)), z / s, 1900, 0.11, 44)
    } else if (e.type === 'slam') splash(34, 17, 54)
    else if ((e.type === 'land' || e.type === 'jump') && floor && y < 12) splash(7, 4.4, 17)
  }

  /** 紅蓮の蒸気、傷んだ所の火花、街の排気、衝撃波のゆがみを進める */
  private breathe(w: World3, bodies: (Body | null)[], frame: number) {
    const [b, end, city] = [this.blaze!, this.finish!, this.city!]
    const v = new T.Vector3()
    w.fighters.forEach((f, i) => {
      const p = this.people[i]
      if (!(p instanceof Guren3D) || !bodies[i] || bodies[i]!.hide) return
      p.root.updateMatrixWorld()
      const push = f.state === 'charge' || f.state === 'attack' || f.gauge >= 100
      p.spouts.forEach((o, k) => {
        if ((frame + k * 2) % (push ? 2 : 5)) return
        o.getWorldPosition(v)
        b.puff('dust', v.x, v.y, v.z, f.vx * 0.3 + (Math.random() - 0.5), 2.4 + Math.random() * 1.6 + (push ? 1.6 : 0), f.vz * 0.3 + (Math.random() - 0.5), k ? 8 : 10, 34 + Math.random() * 18, '#a79fbe', -0.02, 0.03)
      })
      if (f.damage > 60 && Math.random() < (f.damage - 45) / 900) b.sparks(f.x, 60 - f.y, f.z, 5, 7, ['#ffd08a', '#ff8a3a'], 3)
    })
    city.vents.forEach((o, k) => {
      if ((frame + k * 3) % 8) return
      b.puff('dust', o.x + (Math.random() - 0.5) * 30, o.y, o.z + (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 1.4, 3.4 + Math.random() * 1.6, (Math.random() - 0.5) * 1.4, 34 + Math.random() * 18, 70 + Math.random() * 30, k % 2 ? '#4a4670' : '#5a3a62', -0.03, 0.013)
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
        if (!this.neon || kinds[1 - e.who] !== 'guren') fx.impact(kinds[1 - e.who], tier, x, y, z, foe.vx / size, foe.vz / size, this.camera)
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
    if (f.kind === 'guren' && this.neon && this.blaze) {
      const b = this.blaze
      if (f.state === 'charge') {
        const a = frame * 0.55
        const d = Math.max(34, 120 - f.t * 1.6)
        for (const s of [0, Math.PI]) b.puff('fire', f.x + Math.cos(a + s) * d, -f.y + 16 + ((f.t * 3) % 90), f.z + Math.sin(a + s) * d, -Math.cos(a + s) * 3, 1.5, -Math.sin(a + s) * 3, 16 + Math.min(20, f.t / 2), 18, '#fff', -0.04)
      }
      if (f.blaze > 0 && frame % 3 === 0) b.puff('fire', f.x + (Math.random() - 0.5) * 50, -f.y + 30 + Math.random() * 70, f.z + (Math.random() - 0.5) * 50, 0, 2.4, 0, 24, 22, '#fff', -0.05)
    } else if (f.state === 'charge' && f.t % 3 === 0) {
      const a = Math.random() * Math.PI * 2
      fx.spark(f.x + Math.sin(a) * 110, -f.y + 20 + Math.random() * 90, f.z + Math.cos(a) * 110, -Math.sin(a) * 7, 0, -Math.cos(a) * 7, 6 + f.t / 9, 15, skin.glow, 0)
      if (f.t % 15 === 0) fx.ring(f.x, 4 - f.y, f.z, 80 + f.t * 2, skin.glow, 18)
    }
    if (f.blaze > 0 && frame % 2 === 0 && !this.neon) fx.spark(f.x + (Math.random() - 0.5) * 60, -f.y + Math.random() * 80, f.z + (Math.random() - 0.5) * 60, 0, 5, 0, 11, 22, frame % 4 ? '#ff5a1f' : '#ffc23d', -0.05)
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

    if (f.kind === 'guren' && this.neon && this.blaze) this.gurenFire(f, this.blaze, first, live, turn, tilt, reach)
    else if (f.kind === 'guren') {
      // 炎：太い三日月を何枚も重ね、火の粉を残す
      if (first && f.move !== 'steam') {
        fx.slash(f.x, y, f.z, turn, tilt, reach * 1.2, '#ff3d12', 17)
        fx.slash(f.x, y, f.z, turn, tilt + 0.16, reach * 1.02, '#ffb52e', 14)
        fx.slash(f.x, y, f.z, turn, tilt, reach * 0.82, '#fff3c8', 10)
        fx.geyser(f.x + sx * reach * 0.6, -f.y, f.z + sz * reach * 0.6, 26, 70, 15, ['#ff5a1f', '#ffc23d'], 11)
      }
      if (f.move === 'steam' && live && f.t % 7 === 0) fx.ring(f.x, y, f.z, 110, '#ffb52e', 16, false, this.camera)
      if (first && f.move === 'burst') {
        fx.pillar(f.x, 0, f.z, 95, '#ff5a1f', 46)
        fx.ring(f.x, 5, f.z, 420, '#ffc23d', 34)
        fx.geyser(f.x, 0, f.z, 110, 110, 30, ['#ff5a1f', '#ffc23d', '#fff'], 15)
      }
    } else if (f.kind === 'gougan') {
      // 岩：床が割れて、石と衝撃波が飛ぶ
      if (first && f.move !== 'steam') {
        const [px, pz] = [f.x + sx * reach * 0.7, f.z + sz * reach * 0.7]
        fx.slash(f.x, y, f.z, turn, tilt, reach * 1.15, '#ffd23f', 13)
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
        if (f.move === 'down') fx.slash(f.x, -f.y + 16, f.z, turn, 0, reach * 1.2, '#5fe0ff', 15, 0.3)
      }
    } else if (f.kind === 'hayate') {
      // 風：前へ飛んでいく、いくつもの細い輪
      if (first) {
        for (let k = 0; k < 4; k++) fx.slash(f.x + sx * k * 26, y + (k - 1.5) * 15, f.z + sz * k * 26, turn, tilt + (k - 1.5) * 0.28, reach * (0.7 + k * 0.16), k % 2 ? '#ffffff' : skin.glow, 12 + k * 2, 0.34)
        for (let k = 0; k < 24; k++) fx.spark(f.x, y + (Math.random() - 0.5) * 70, f.z, sx * 22 + (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, sz * 22 + (Math.random() - 0.5) * 9, 5, 20, k % 2 ? skin.glow : '#ffffff', 0)
      }
    } else if (first || (live && f.move === 'rise' && f.t % 3 === 0)) {
      // 妖火：鎖の先まで、緑の火が点々とともる
      const far = m.box[0] + m.box[2]
      for (let k = 1; k <= 6; k++) {
        const d = (far * k) / 6
        const [px, pz] = f.move === 'up' || f.move === 'airUp' ? [f.x, f.z] : [f.x + sx * d, f.z + sz * d]
        const py = f.move === 'up' || f.move === 'airUp' ? y + d : y
        fx.burst(px, py, pz, 6, 5, ['#b8ff5e', '#a78bd0'], 8, -0.12)
      }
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
    const key = `${kind}${skin.main}${lost}${this.neon}`
    if (this.party !== key) {
      show.open(kind, skin, lost, this.neon ? this.city?.env : undefined)
      this.party = key
    }
    show.camera.aspect = this.w / this.h
    show.update(t, this.w > this.h, this.calm.matches, this.h)
    show.camera.updateProjectionMatrix()
    if (this.neon) {
      clock.value = t / 60
      for (let i = 0; i < 3; i++) this.finish!.wave(i, 0, 0, 0, 0)
      this.finish!.tint(new T.Color('#fff'), 0)
    }
    this.paint(show.scene, show.camera)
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
    if (this.slow > 50 && this.neon && this.eased < 3) {
      // 街では先に、雨 → 映り込み → にじみの順に減らす
      this.eased++
      this.slow = 0
      this.finish!.bloom = this.eased < 3
      this.blaze!.amount = [1, 0.85, 0.7, 0.55][this.eased]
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
    this.sun.intensity = this.neon ? 2.3 - this.dark : 2.6 - this.dark * 1.5
    this.fill.intensity = this.neon ? 1.15 - this.dark * 0.5 : 1.5 - this.dark * 0.9
    if (this.neon) this.finish!.tint(new T.Color('#55507a'), this.dark * 0.55)
    const sky = this.set.getObjectByName('sky') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> | undefined
    sky?.material.color.setScalar(1 - this.dark * 0.8)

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
      if (!body) return
      const size = KINDS[f.kind].body.height / 88
      p.root.position.set(f.x, -f.y, f.z)
      p.root.scale.setScalar(size)
      p.root.rotation.y = f.yaw - Math.PI / 2 + (close ? 0 : -0.12)
      p.set(body.pose)
      const alarm = !close && !still && ripe(f) ? (0.22 + edgeOf(f) * 0.3) * (0.6 + 0.4 * Math.sin(frame / (edgeOf(f) > 0.55 ? 2.6 : 5))) : 0
      p.shine(body.flash, undefined, alarm)
      if (p instanceof Guren3D) p.hurt(f.damage)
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
        v = this.make(s, skin)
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
    if (this.weather) {
      const p = this.weather.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        if (w.stage === 'snow') {
          p.setY(i, p.getY(i) - 1.6 - (i % 4) * 0.5)
          if (p.getY(i) < -200) p.setY(i, 1000)
        } else p.setY(i, p.getY(i) + Math.sin(frame / 50 + i) * 0.5)
      }
      p.needsUpdate = true
    }
    if (!still) this.fx.tick()
    if (this.neon) {
      if (!still && !close) this.breathe(w, bodies, frame)
      this.city!.tick(frame / 60, this.eye)
      this.blaze!.root.visible = !close
    }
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
    this.paint(this.scene, this.camera)
  }

  private calm = matchMedia('(prefers-reduced-motion: reduce)')
}
