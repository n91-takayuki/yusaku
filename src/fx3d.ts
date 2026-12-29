// 3D の技の光。火花、広がる輪、斬撃の三日月、光の柱をまとめて動かす
import * as T from 'three'

const MAX = 900
/** 光。重なっても白く飛ばないように、色の付いた面として重ねる */
const glow = (color = '#fff') => new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false })

/** 三日月の面。始まりが細く、終わりが太い */
function crescent(sweep: number) {
  const n = 28
  const at: number[] = []
  const index: number[] = []
  for (let i = 0; i <= n; i++) {
    const k = i / n
    const a = (k - 0.5) * sweep
    const inner = 1 - 0.62 * Math.sin(k * Math.PI) * (0.35 + k * 0.65)
    at.push(Math.cos(a), 0, Math.sin(a), Math.cos(a) * inner, 0, Math.sin(a) * inner)
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
  g.setIndex(index)
  return g
}

interface Shape {
  o: T.Object3D
  m: T.MeshBasicMaterial
  life: number
  max: number
  size: number
  kind: 'ring' | 'slash' | 'pillar'
  spin: number
}

export class Effects {
  readonly root = new T.Group()
  private dots: T.InstancedMesh
  private p = new Float32Array(MAX * 8) // 位置3 速さ3 残り 大きさ
  private weight = new Float32Array(MAX)
  private next = 0
  private shapes: Shape[] = []
  private free: Record<Shape['kind'], Shape[]> = { ring: [], slash: [], pillar: [] }
  private geo = { ring: new T.RingGeometry(0.84, 1, 56), slash: crescent(2.9), pillar: new T.CylinderGeometry(1, 1, 1, 28, 1, true) }
  private lamp = new T.PointLight('#fff', 0, 1100, 0.5)
  private c = new T.Color()
  /** 1 より大きいと、光がにじむ */
  heat = 1
  private mat = new T.Matrix4()

  constructor() {
    this.dots = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ fog: false }), MAX)
    this.dots.frustumCulled = false
    for (let i = 0; i < MAX; i++) {
      this.dots.setMatrixAt(i, this.mat.makeScale(0, 0, 0))
      this.dots.setColorAt(i, this.c.set('#fff'))
    }
    this.root.add(this.dots, this.lamp)
  }

  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color: string, weight = 0.25) {
    const i = this.next
    this.next = (this.next + 1) % MAX
    this.p.set([x, y, z, vx, vy, vz, life, size * 0.72], i * 8)
    this.weight[i] = weight
    this.dots.setColorAt(i, this.c.set(color).multiplyScalar(this.heat))
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true
  }

  /** 四方へ飛び散る火花 */
  burst(x: number, y: number, z: number, count: number, speed: number, colors: string[], size = 7, weight = 0.25) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const up = Math.random() * 2 - 0.6
      const v = speed * (0.4 + Math.random() * 0.7)
      this.spark(x, y, z, Math.cos(a) * v, up * v, Math.sin(a) * v, size * (0.6 + Math.random() * 0.8), 18 + Math.random() * 22, colors[i % colors.length], weight)
    }
  }

  /** 床から噴き上がる */
  geyser(x: number, y: number, z: number, count: number, wide: number, power: number, colors: string[], size = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const d = Math.sqrt(Math.random()) * wide
      this.spark(x + Math.cos(a) * d, y, z + Math.sin(a) * d, Math.cos(a) * 2, power * (0.4 + Math.random() * 0.8), Math.sin(a) * 2, size * (0.6 + Math.random()), 26 + Math.random() * 26, colors[i % colors.length], 0.45)
    }
  }

  private take(kind: Shape['kind'], color: string, size: number, life: number): Shape {
    let s = this.free[kind].pop()
    if (!s) {
      const m = glow()
      const mesh = new T.Mesh(this.geo[kind], m)
      const o = new T.Group()
      o.add(mesh)
      s = { o, m, life: 0, max: 1, size: 1, kind, spin: 0 }
    }
    s.m.color.set(color).multiplyScalar(this.heat)
    Object.assign(s, { life, max: life, size, spin: 0 })
    s.o.rotation.set(0, 0, 0)
    s.o.children[0].rotation.set(0, 0, 0)
    s.o.scale.setScalar(0.01)
    this.root.add(s.o)
    this.shapes.push(s)
    return s
  }

  ring(x: number, y: number, z: number, size: number, color: string, life = 24, flat = true, camera?: T.Camera) {
    const s = this.take('ring', color, size, life)
    s.o.position.set(x, y, z)
    if (flat) s.o.rotation.x = -Math.PI / 2
    else if (camera) s.o.quaternion.copy(camera.quaternion)
  }

  /** turn は体の向き、tilt は斬る面のかたむき（0 が水平、π/2 が縦） */
  slash(x: number, y: number, z: number, turn: number, tilt: number, size: number, color: string, life = 13, spin = 0.12) {
    const s = this.take('slash', color, size, life)
    s.o.position.set(x, y, z)
    s.o.rotation.order = 'YXZ'
    s.o.rotation.y = turn
    s.o.rotation.x = tilt
    s.spin = spin
  }

  pillar(x: number, y: number, z: number, size: number, color: string, life = 30) {
    const s = this.take('pillar', color, size, life)
    s.o.position.set(x, y, z)
  }

  flash(x: number, y: number, z: number, color: string, power = 6) {
    this.lamp.position.set(x, y, z)
    this.lamp.color.set(color)
    this.lamp.intensity = power
  }

  tick() {
    const p = this.p
    for (let i = 0; i < MAX; i++) {
      const k = i * 8
      if (p[k + 6] <= 0) continue
      p[k + 6]--
      p[k] += p[k + 3]
      p[k + 1] += p[k + 4]
      p[k + 2] += p[k + 5]
      p[k + 3] *= 0.95
      p[k + 5] *= 0.95
      p[k + 4] = p[k + 4] * 0.97 - this.weight[i]
      const r = p[k + 6] <= 0 ? 0 : p[k + 7] * Math.min(1, p[k + 6] / 14)
      this.dots.setMatrixAt(i, this.mat.makeScale(r, r, r).setPosition(p[k], p[k + 1], p[k + 2]))
    }
    this.dots.instanceMatrix.needsUpdate = true
    this.lamp.intensity *= 0.84
    this.shapes = this.shapes.filter((s) => {
      s.life--
      if (s.life <= 0) {
        s.o.removeFromParent()
        this.free[s.kind].push(s)
        return false
      }
      const k = 1 - s.life / s.max
      const grow = 1 - (1 - k) ** 3
      s.m.opacity = Math.min(1, (1 - k) * 1.7) * (s.kind === 'pillar' ? 0.42 : s.kind === 'ring' ? 0.8 : 0.72)
      if (s.kind === 'ring') s.o.scale.setScalar(s.size * grow)
      else if (s.kind === 'slash') {
        s.o.scale.setScalar(s.size * (0.75 + grow * 0.35))
        s.o.children[0].rotation.y += s.spin
      } else {
        const wide = s.size * (k < 0.25 ? k * 4 : 1 - (k - 0.25) / 0.75)
        s.o.scale.set(Math.max(0.01, wide), 1500, Math.max(0.01, wide))
        s.o.children[0].position.y = 0.5
      }
      return true
    })
  }

  clear() {
    this.p.fill(0)
    for (let i = 0; i < MAX; i++) this.dots.setMatrixAt(i, this.mat.makeScale(0, 0, 0))
    for (const s of this.shapes) {
      s.o.removeFromParent()
      this.free[s.kind].push(s)
    }
    this.shapes = []
  }
}
