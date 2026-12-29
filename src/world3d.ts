// 3D の舞台。キャラが戦う面（z = 0）は 2D とぴったり重なるので、
// 光や文字などの演出（draw.ts）を、上に重ねてそのまま使える
import * as T from 'three'
import { move, type KindName } from './kinds'
import { fanShape, solid, toon, block, Warrior3D, weapon3d } from './model3d'
import { SCENERY } from './scenery'
import type { Fighter, Shot, World } from './sim'
import type { StageName } from './stages'
import { skinOf, type Pose, type Skin } from './warriors'

const FOV = 34
export interface Body {
  pose: Pose
  flash: boolean
  hide: boolean
}
export interface Camera2D {
  x: number
  y: number
  zoom: number
  shake: number
}

const glowing = (color: string, opacity = 1) =>
  new T.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: T.DoubleSide, depthWrite: opacity === 1 })

export class World3D {
  private gl: T.WebGLRenderer
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(FOV, 1, 10, 9000)
  private sun = new T.DirectionalLight('#fff', 2.6)
  private fill = new T.HemisphereLight('#fff', '#888', 1.5)
  private set = new T.Group() // 舞台
  private boards: T.Group[] = []
  private weather?: T.Points
  private stage?: StageName
  private people: (Warrior3D | undefined)[] = []
  private skins: Skin[] = []
  private shadows: Warrior3D[] = [] // 残像
  private shots = new Map<Shot, { o: T.Object3D; tick: (s: Shot, frame: number) => void }>()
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
    this.sun.shadow.mapSize.set(1024, 1024)
    Object.assign(this.sun.shadow.camera, { left: -760, right: 760, top: 760, bottom: -400, near: 100, far: 2400 })
    this.sun.shadow.bias = -0.002
    this.sun.shadow.normalBias = 3
    this.scene.add(this.sun, this.fill, this.set)
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }

  private resize() {
    this.w = this.canvas.clientWidth || 1
    this.h = this.canvas.clientHeight || 1
    this.gl.setPixelRatio(this.sharp)
    this.gl.setSize(this.w, this.h, false)
  }

  private drop(o: T.Object3D) {
    o.removeFromParent()
    o.traverse((c) => (c as T.Mesh).geometry?.dispose())
  }

  private build(stage: StageName, plats: World['plats']) {
    this.stage = stage
    for (const c of [...this.set.children]) this.drop(c)
    this.boards = []
    this.weather = undefined
    const t = SCENERY[stage]
    const s = this.set
    this.sun.color.set(t.light)
    this.fill.color.set(t.light)
    this.fill.groundColor.set(t.shade)

    // 空
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 256
    const g2 = c.getContext('2d')!
    const g = g2.createLinearGradient(0, 0, 0, 256)
    t.sky.forEach((color, i) => g.addColorStop([0, 0.3, 0.52, 0.66][i], color))
    g2.fillStyle = g
    g2.fillRect(0, 0, 4, 256)
    const sky = new T.CanvasTexture(c)
    sky.colorSpace = T.SRGBColorSpace
    this.scene.background = sky
    this.scene.fog = new T.Fog(t.sky[2], 2600, 6800)

    const orb = new T.Mesh(new T.CircleGeometry(t.orbAt[2] * 4.6, 48), new T.MeshBasicMaterial({ color: t.orb, fog: false }))
    orb.position.set((t.orbAt[0] - 0.5) * 4200, (0.62 - t.orbAt[1]) * 3400 + 200, -4600)
    s.add(orb)
    for (let i = 0; i < 9; i++) {
      const cloud = new T.Group()
      const m = new T.MeshBasicMaterial({ color: i % 2 ? t.sky[3] : t.sky[1], transparent: true, opacity: 0.55, fog: false })
      for (const [x, y, w] of [[0, 0, 900], [130, 62, 470], [-190, -58, 520]]) {
        const bar = new T.Mesh(new T.CapsuleGeometry(30, w, 4, 10), m)
        bar.rotation.z = Math.PI / 2
        bar.position.set(x, y, 0)
        cloud.add(bar)
      }
      cloud.position.set(((i * 0.618) % 1) * 6400 - 3200, 260 + ((i * 0.37) % 1) * 1500, -3600 - (i % 3) * 300)
      s.add(cloud)
    }

    // 遠くの景色
    const lambert = (color: string) => new T.MeshToonMaterial({ color })
    if (stage === 'lake') {
      const water = new T.Mesh(new T.PlaneGeometry(12000, 9000), new T.MeshBasicMaterial({ color: '#15356a' }))
      water.rotation.x = -Math.PI / 2
      water.position.set(0, -520, -2600)
      s.add(water)
      for (let i = 0; i < 16; i++) {
        const shine = new T.Mesh(new T.PlaneGeometry(150 + i * 26, 16), new T.MeshBasicMaterial({ color: t.orb, transparent: true, opacity: 0.55 - i * 0.025 }))
        shine.rotation.x = -Math.PI / 2
        shine.position.set(-640 + Math.sin(i * 2.4) * 46, -516, -3300 + i * 150)
        s.add(shine)
      }
      for (let i = 0; i < 13; i++) {
        const hill = new T.Mesh(new T.ConeGeometry(480 + (i % 4) * 130, 520 + (i % 5) * 170, 7), lambert(t.far[i % 2]))
        hill.position.set((i - 6) * 640, -330, -3900 - (i % 3) * 260)
        hill.rotation.y = i
        s.add(hill)
      }
    } else
      for (let row = 0; row < 3; row++)
        for (let i = -5; i <= 5; i++) {
          // 町の屋根
          const house = new T.Group()
          const size = 210 + ((i * i * 7 + row * 13) % 5) * 22
          const roof = new T.Mesh(new T.ConeGeometry(size, 130, 4), lambert(row % 2 ? t.far[0] : t.far[1]))
          roof.rotation.y = Math.PI / 4
          const wall = new T.Mesh(new T.BoxGeometry(size, 420, size), lambert(t.far[1]))
          wall.position.y = -260
          house.add(roof, wall)
          if (stage === 'snow') {
            const cap = new T.Mesh(new T.ConeGeometry(size * 0.86, 116, 4), lambert('#ffffff'))
            cap.rotation.y = Math.PI / 4
            cap.position.y = 16
            house.add(cap)
          }
          house.position.set(i * 470 + (row % 2) * 230, -430 - ((i + 9 + row) % 3) * 60 - row * 26, -760 - row * 680)
          s.add(house)
        }

    // 戦う屋根
    const { half } = plats[0]
    const depth = 330
    const flat = (m: T.Mesh) => {
      m.receiveShadow = true
      return m
    }
    const tile = toon(t.tile)
    const lightTile = toon(t.tileLight)
    s.add(flat(solid(block(half * 2 + 30, 46, depth), tile, 0, -33)))
    s.add(flat(solid(block(half * 2 + 8, 12, depth + 8), toon(t.cap), 0, -6)))
    const rows = Math.floor((half * 2) / 40)
    const tube = new T.CylinderGeometry(13, 13, depth + 22, 12)
    tube.rotateX(Math.PI / 2)
    for (let i = 0; i <= rows; i++) s.add(solid(tube, lightTile, -half + 20 + (i * (half * 2 - 40)) / rows, -58, 0))
    if (stage !== 'snow')
      for (let i = 0; i < rows; i++) {
        // 上面の瓦のすじ
        const rib = flat(new T.Mesh(new T.BoxGeometry(5, 3, depth - 8), toon(t.tileLight)))
        rib.position.set(-half + 40 + i * 40, 0.4, 0)
        s.add(rib)
      }
    const under = block(half * 2 - 120, 150, depth * 0.72, 0.55)
    s.add(solid(under, toon(t.base), 0, -146))
    for (let x = -240; x <= 240; x += 80) s.add(solid(new T.CylinderGeometry(9, 9, 110, 8), toon(t.beam), x, -122, depth * 0.36))
    for (const side of [-1, 1])
      for (const z of [-depth / 2 + 16, depth / 2 - 16]) {
        const tip = solid(new T.ConeGeometry(20, 82, 4), tile, side * (half + 24), -14, z)
        tip.rotation.z = side * -1.05
        s.add(tip)
      }
    // うしろの飾り。戦いのじゃまにならない奥に置く
    const post = toon(stage === 'lake' ? '#c23a2c' : t.beam)
    for (let i = 0; i <= 8; i++) s.add(solid(new T.CylinderGeometry(6, 6, 62, 10), post, -half + 24 + (i * (half * 2 - 48)) / 8, 30, -depth / 2 + 14))
    for (const y of [36, 60]) {
      const rail = solid(new T.CylinderGeometry(4.5, 4.5, half * 2 - 30, 8), post, 0, y, -depth / 2 + 14)
      rail.rotation.z = Math.PI / 2
      s.add(rail)
    }
    for (const side of [-1, 1]) {
      const lamp = new T.Group()
      lamp.add(solid(new T.CylinderGeometry(7, 9, 130, 8), post, 0, 65))
      lamp.add(solid(new T.SphereGeometry(24, 16, 12), toon(t.lamp, 0.75), 0, 148))
      lamp.add(solid(new T.CylinderGeometry(13, 13, 7), toon(t.tileDark), 0, 172))
      lamp.position.set(side * (half - 60), 0, -depth / 2 + 44)
      s.add(lamp)
    }
    if (stage === 'snow') {
      const white = toon('#ffffff', 0.12)
      s.add(flat(solid(block(half * 2 + 14, 12, depth + 16), white, 0, -5.5)))
      for (let i = 0; i < 12; i++) {
        const drift = solid(new T.SphereGeometry(40, 12, 8), white, -half + i * (half / 5.6), -9, depth / 2 - 6)
        drift.scale.set(1.3, 0.38 + (i % 3) * 0.1, 0.5)
        s.add(drift)
      }
    }
    for (const p of plats.slice(1)) {
      const b = new T.Group()
      b.add(flat(solid(block(p.half * 2, 16, 130), toon(t.board), 0, -8)))
      if (stage === 'snow') b.add(flat(solid(block(p.half * 2 - 6, 7, 124), toon('#ffffff', 0.12), 0, 0)))
      for (const x of [-1, 1]) {
        b.add(solid(new T.CylinderGeometry(2, 2, 30, 6), toon(t.tileDark), x * (p.half - 14), -28))
        const lamp = solid(new T.SphereGeometry(20, 16, 12), toon(t.lamp, 0.7), x * (p.half - 14), -56)
        lamp.scale.y = 1.2
        b.add(lamp)
      }
      this.boards.push(b)
      s.add(b)
    }
    if (stage !== 'dusk') {
      const n = stage === 'snow' ? 420 : 70
      const at = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) at.set([(((i * 0.618) % 1) - 0.5) * 2600, ((i * 0.377) % 1) * 1500 - 420, ((i * 0.271) % 1) * 1500 - 1050], i * 3)
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(at, 3))
      this.weather = new T.Points(geo, new T.PointsMaterial({ color: stage === 'snow' ? '#fff' : '#d8ff8a', size: stage === 'snow' ? 9 : 11, transparent: true, opacity: 0.9, fog: false }))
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
    const p = new Warrior3D(kind, skin)
    const g = skin.glow
    const shade = new Warrior3D(kind, { main: g, dark: g, light: g, cloth: g, gold: g, glow: g })
    shade.ghost(0.3)
    shade.root.visible = false
    this.scene.add(p.root, shade.root)
    this.people[i] = p
    this.skins[i] = skin
    this.shadows[i] = shade
    return p
  }

  /** 飛び道具と設置物の形 */
  private make(s: Shot, skin: Skin): { o: T.Object3D; tick: (s: Shot, frame: number) => void } {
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
        return { o, tick: (s) => (o.rotation.z = -Math.atan2(s.vy, s.vx)) }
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
        const mark = new T.Mesh(new T.CircleGeometry(1, 40), glowing('#ff3b2e', 0.6))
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
        return { o, tick: (s) => o.scale.set(1, Math.max(0.01, Math.min(1, s.age / 7) * Math.min(1, (s.life - s.age) / 10)), 1) }
      }
      case 'wave': {
        for (const [x, h, z] of [[-20, 44, 0], [4, 76, 14], [4, 60, -28], [24, 36, 8]]) add(new T.ConeGeometry(17, h, 5), x > 0 ? skin.light : skin.main, 0, x, h / 2, z)
        o.userData.floor = s.h
        return { o, tick: (s) => (o.scale.y = 1 + Math.sin(s.age) * 0.18) }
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
        o.rotation.y = s.vx < 0 ? Math.PI : 0
        o.position.z = 0
        const side = (((s.x + s.y * 3 + s.age * 41) | 0) % 5) * 34 - 60
        o.userData.z = side
        return { o, tick: (_, frame) => (o.rotation.z = Math.sin(frame / 5 + side) * 0.25) }
      }
      case 'maw': {
        const bite = lantern()
        o.rotation.y = -0.75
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

  private dragon(i: number, f: Fighter | null, frame: number) {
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
    d.o.position.set(f.x, -f.y, 0)
    d.o.rotation.y = f.face < 0 ? Math.PI : 0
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
    const before = new T.Vector3()
    at(Math.max(0.001, lead), v)
    at(Math.max(0, lead - 0.03), before)
    d.head.position.copy(v)
    d.head.rotation.set(0, Math.atan2(before.z - v.z, v.x - before.x) * 0.7, Math.atan2(v.y - before.y, v.x - before.x) * 0.7)
    d.head.scale.setScalar(1.45)
    d.head.getObjectByName('jaw')!.rotation.z = -0.25 - Math.sin(frame / 3) * 0.2
    d.o.getObjectByName('light')!.position.copy(v)
  }

  /** z = 0 の面が 2D の座標とぴったり合うカメラ。少し上から見下ろし、奥行きだけが見える */
  private aim(cam: Camera2D, frame: number) {
    const c = this.camera
    c.aspect = this.w / this.h
    c.fov = FOV
    c.updateProjectionMatrix()
    const tan = Math.tan((FOV * Math.PI) / 360)
    const d = this.h / (2 * tan * cam.zoom)
    const rise = d * 0.17
    const side = Math.sin(frame / 260) * d * 0.045 // ゆっくり左右にゆれて、立体感を出す
    const jolt = () => (Math.random() - 0.5) * cam.shake
    c.position.set(cam.x + side + jolt(), -cam.y + rise + jolt(), d)
    c.rotation.set(0, 0, 0)
    const e = c.projectionMatrix.elements
    e[8] = -(e[0] * side) / d
    e[9] = -(e[5] * rise) / d
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
  }

  /** 奥義と勝利のときに、キャラの前へ回り込む */
  private orbit(x: number, y: number, angle: number, distance: number, height: number, shift: number) {
    const c = this.camera
    c.aspect = this.w / this.h
    c.fov = this.w > this.h ? 32 : 46
    c.updateProjectionMatrix()
    const look = new T.Vector3(x, -y + 62, 0)
    c.position.set(x + Math.sin(angle) * distance, -y + height, Math.cos(angle) * distance)
    c.lookAt(look)
    c.projectionMatrix.elements[8] = shift
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
  }

  render(w: World, bodies: (Body | null)[], cam: Camera2D, frame: number, dark: number, scene?: { who: number; t: number; kind: 'cutin' | 'win' }) {
    if (this.stage !== w.stage) this.build(w.stage, w.plats)
    // コマ落ちが続いたら、解像度を1段ずつ下げて動きを優先する
    const now = performance.now()
    const gap = now - this.last
    this.last = now
    if (gap < 400) this.slow = Math.max(0, this.slow + (gap > 22 ? 1 : -2))
    if (this.slow > 50 && this.sharp > 0.8) {
      this.sharp = Math.max(0.8, this.sharp - 0.3)
      this.slow = 0
      this.resize()
    }
    const kinds = w.fighters.map((f) => f.kind) as [KindName, KindName]
    this.dark += (Math.max(dark, scene?.kind === 'cutin' ? 1 : 0) - this.dark) * 0.2
    this.sun.intensity = 2.6 - this.dark * 1.3
    this.fill.intensity = 1.5 - this.dark * 0.8
    this.scene.backgroundIntensity = 1 - this.dark * 0.82

    w.fighters.forEach((f, i) => {
      const skin = skinOf(kinds, i)
      const p = this.person(i, f.kind, skin)
      const body = bodies[i]
      const alone = scene && scene.who !== i
      p.root.visible = !!body && !body.hide && !alone
      const shade = this.shadows[i]
      shade.root.visible = false
      if (!body) return
      p.root.position.set(f.x, -f.y, 0)
      // 進む向きへ体を向け、顔が見えるように少し手前へひねる
      p.root.rotation.y = f.face > 0 ? -0.42 : Math.PI + 0.42
      p.set(body.pose)
      p.shine(body.flash)
      const m = move(f.kind, f.move)
      const fast = f.state === 'dodge' || (f.state === 'attack' && (f.move === 'rush' || f.move === 'riposte') && f.t >= m.start && f.t < m.start + m.active)
      if (fast && !scene) {
        shade.root.visible = true
        shade.root.position.set(f.x - f.vx * 5, -f.y + (f.ground ? 0 : f.vy * 5), -12)
        shade.root.rotation.copy(p.root.rotation)
        shade.set(body.pose)
      }
    })

    w.plats.slice(1).forEach((p, i) => this.boards[i]?.position.set(p.x, -p.y, 0))
    for (const [s, v] of this.shots)
      if (!w.shots.includes(s)) {
        this.drop(v.o)
        this.shots.delete(s)
      }
    for (const s of w.shots) {
      if (s.age < 0) continue
      let v = this.shots.get(s)
      if (!v) {
        v = this.make(s, skinOf(kinds, s.owner))
        this.shots.set(s, v)
        this.scene.add(v.o)
      }
      v.o.visible = !scene
      v.o.position.set(s.x, -s.y - (v.o.userData.floor ?? 0), v.o.userData.z ?? 0)
      v.tick(s, frame)
    }
    w.fighters.forEach((f, i) => {
      const on = f.kind === 'guren' && f.state === 'attack' && f.move === 'ult' && !w.cutin && !scene ? f : null
      this.dragon(i * 2, on, frame)
      this.dragon(i * 2 + 1, on, frame)
    })
    if (this.weather) {
      const p = this.weather.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        if (w.stage === 'snow') {
          p.setY(i, p.getY(i) - 1.6 - (i % 4) * 0.5)
          p.setX(i, p.getX(i) - 0.7 + Math.sin(frame / 40 + i) * 0.4)
          if (p.getY(i) < -440) p.setY(i, 1080)
          if (p.getX(i) < -1300) p.setX(i, 1300)
        } else p.setY(i, p.getY(i) + Math.sin(frame / 50 + i) * 0.5)
      }
      p.needsUpdate = true
    }

    if (scene) {
      const f = w.fighters[scene.who]
      const wide = this.w > this.h
      if (scene.kind === 'cutin') this.orbit(f.x, f.y, (0.95 - scene.t * 0.006) * f.face, 270 - scene.t * 0.35, 46, wide ? 0.42 : 0)
      else this.orbit(f.x, f.y, (1.5 - Math.min(1.12, scene.t * 0.018)) * f.face + Math.sin(scene.t / 90) * 0.16, Math.max(250, 430 - scene.t * 4), 88 + Math.max(0, 60 - scene.t), wide ? 0.42 : 0)
    } else this.aim(cam, frame)
    this.gl.render(this.scene, this.camera)
  }

  dispose() {
    this.gl.dispose()
  }
}
