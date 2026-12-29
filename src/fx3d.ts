// 3D の技の光。火花、広がる輪、斬撃の三日月、光の柱をまとめて動かす
import * as T from 'three'
import type { KindName } from './kinds'
import { picture } from './look3d'

const UP = new T.Vector3(0, 1, 0)

const MAX = 900
/** 光。重なっても白く飛ばないように、色の付いた面として重ねる */
const SHADE: Partial<Record<Shape['kind'], string>> = {
  // 斬撃は、刃の通ったふちだけが白く熱い
  slash: 'float r = length(vP.xz); diffuseColor.a *= pow(smoothstep(.36,1.,r),1.7)*(.7+.3*sin(r*70.)); diffuseColor.rgb = diffuseColor.rgb*.75+vec3(1.1)*smoothstep(.95,1.,r);',
  blade: 'float r = length(vP.xz); diffuseColor.a *= pow(smoothstep(.36,1.,r),1.7)*(.7+.3*sin(r*70.)); diffuseColor.rgb = diffuseColor.rgb*.75+vec3(1.1)*smoothstep(.95,1.,r);',
  pillar: 'float r = atan(vP.z,vP.x); diffuseColor.a *= (.35+.65*pow(abs(sin(r*7.+vP.y*9.)),3.))*smoothstep(.5,.1,vP.y);',
  spout: 'float r = atan(vP.z,vP.x); diffuseColor.a *= (.45+.55*abs(sin(r*5.+vP.y*4.)))*smoothstep(1.,.3,vP.y);',
  flame: 'diffuseColor.a *= smoothstep(1.,-.6,vP.y); diffuseColor.rgb += vec3(.7)*smoothstep(-.2,-1.,vP.y);',
  // 広がる輪：外のふちが明るく、内側へ消える
  ring: 'float r = length(vP.xy); float e = smoothstep(.84,1.,r); diffuseColor.a *= e*e*.95+.04; diffuseColor.rgb += vec3(.5)*smoothstep(.97,1.,r);',
  // 鬼火の顔：中は透ける炎、ふちと、目と口のまわりだけが強く光る
  face: 'float r = length(vP.xy*vec2(1.1,.8)); vec2 q = vec2(abs(vP.x)-.34,vP.y-.16); float hole = min(length(q/vec2(.2,.13)),length((vP.xy-vec2(0.,-.42))/vec2(.36,.2))); float lick = .5+.5*sin(vP.x*9.+sin(vP.y*7.)*2.); diffuseColor.a *= clamp(.02+.16*lick+.75*pow(smoothstep(.45,1.15,r),2.)+.8*smoothstep(1.7,1.,hole),0.,1.); diffuseColor.rgb *= .55+.6*smoothstep(1.6,1.,hole);',
  trail: 'diffuseColor.a *= smoothstep(-.5,.5,vP.y);',
}
function glow(kind: Shape['kind']) {
  if (kind === 'rock') return new T.MeshStandardMaterial({ map: picture('wall_c'), roughness: 0.9, transparent: true, side: T.DoubleSide })
  const m = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, fog: false })
  const shade = SHADE[kind]
  if (shade)
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vP;\nvoid main() {\nvP = position;')
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vP;\nvoid main() {').replace('#include <map_fragment>', shade)
    }
  m.customProgramCacheKey = () => (shade ? kind : '')
  return m
}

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

/** キャラごとに違う、飛び散る形：炎の舌 / 岩のかけら / 水の柱と玉 / 風の刃 / 鬼火の顔 / 飛んだ跡 */
type Chip = 'flame' | 'rock' | 'drop' | 'spout' | 'blade' | 'face' | 'trail'

/** 鬼火の顔。目と口をくりぬいた、ゆがんだ丸 */
function face() {
  const s = new T.Shape()
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2
    const r = 1 + Math.max(0, Math.sin(a)) ** 3 * 0.55 + Math.sin(a * 5) * 0.06
    const [x, y] = [Math.cos(a) * r * 0.86, Math.sin(a) * r]
    if (i) s.lineTo(x, y)
    else s.moveTo(x, y)
  }
  for (const [x, y, w, h] of [[-0.34, 0.16, 0.2, 0.13], [0.34, 0.16, 0.2, 0.13], [0, -0.42, 0.36, 0.2]]) {
    const hole = new T.Path()
    hole.absellipse(x, y, w, h, 0, Math.PI * 2, true, y > 0 ? (x < 0 ? -0.4 : 0.4) : 0)
    s.holes.push(hole)
  }
  return new T.ShapeGeometry(s, 10)
}

interface Shape {
  o: T.Object3D
  m: T.MeshBasicMaterial | T.MeshStandardMaterial
  life: number
  max: number
  size: number
  kind: 'ring' | 'shock' | 'slash' | 'pillar' | Chip
  spin: number
  v?: T.Vector3 // 飛んでいく形だけが持つ速さ
  fall?: number
  long?: number
}

export class Effects {
  readonly root = new T.Group()
  private dots: T.InstancedMesh
  private p = new Float32Array(MAX * 8) // 位置3 速さ3 残り 大きさ
  private weight = new Float32Array(MAX)
  private next = 0
  private shapes: Shape[] = []
  private free: Record<Shape['kind'], Shape[]> = { ring: [], shock: [], slash: [], pillar: [], flame: [], rock: [], drop: [], spout: [], blade: [], face: [], trail: [] }
  private geo = { ring: new T.RingGeometry(0.84, 1, 56), shock: new T.RingGeometry(0.955, 1, 72), slash: crescent(2.9), pillar: new T.CylinderGeometry(1, 1, 1, 28, 1, true), flame: new T.ConeGeometry(0.42, 2, 7), rock: new T.DodecahedronGeometry(1, 0), drop: new T.SphereGeometry(1, 10, 8), spout: new T.CylinderGeometry(0.25, 1, 1, 18, 1, true).translate(0, 0.5, 0), blade: crescent(1.5), face: face(), trail: new T.CylinderGeometry(0.55, 1, 1, 10, 1, true) }
  private lamp = new T.PointLight('#fff', 0, 1100, 0.5)
  private c = new T.Color()
  /** 1 より大きいと、光がにじむ */
  heat = 1.7
  /** 決めておくと、火花を角ばった粒でなく、柔らかい光で出す */
  soft?: (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color: string, weight: number) => void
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
    if (this.soft) return this.soft(x, y, z, vx, vy, vz, size, life, color, weight)
    const i = this.next
    this.next = (this.next + 1) % MAX
    this.p.set([x, y, z, vx, vy, vz, life, size * 0.72], i * 8)
    this.weight[i] = weight
    this.dots.setColorAt(i, this.c.set(color))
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
      const m = glow(kind)
      const mesh = new T.Mesh(this.geo[kind], m)
      const o = new T.Group()
      o.add(mesh)
      s = { o, m, life: 0, max: 1, size: 1, kind, spin: 0 }
    }
    s.m.color.set(color).multiplyScalar(kind === 'rock' ? 1.3 : this.heat)
    Object.assign(s, { life, max: life, size, spin: 0, v: undefined, fall: 0 })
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

  /** 細い衝撃波。キャラの形や、2人の姿を隠さない */
  shock(x: number, y: number, z: number, size: number, color: string, life = 24, camera?: T.Camera) {
    const s = this.take('shock', color, size, life)
    s.o.position.set(x, y, z)
    if (camera) s.o.quaternion.copy(camera.quaternion)
    else s.o.rotation.x = -Math.PI / 2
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

  private chip(kind: Chip, x: number, y: number, z: number, size: number, color: string, life: number, v?: T.Vector3, fall = 0) {
    const s = this.take(kind, color, size, life)
    s.o.position.set(x, y, z)
    s.v = v
    s.fall = fall
    s.spin = (Math.random() - 0.5) * 0.4
    if (v && kind !== 'rock') s.o.quaternion.setFromUnitVectors(UP, v.clone().normalize())
    else s.o.rotation.set(Math.random() * 6, Math.random() * 6, 0)
    return s
  }

  /** 命中の光。弱・中・強（0〜2）で大きさを変え、キャラごとに形そのものを変える */
  impact(kind: KindName, tier: number, x: number, y: number, z: number, dx: number, dz: number, camera: T.Camera) {
    const n = [4, 10, 24][tier]
    const big = [0.55, 1, 1.75][tier]
    const out = (i: number, speed: number, lift = 0.3) => {
      const a = i * 2.399
      const w = 0.35 + ((i * 0.618) % 1) * 0.65
      return new T.Vector3(Math.sin(a) * w + dx * 0.7, Math.cos(i * 1.7) * 0.6 + lift, Math.cos(a) * w + dz * 0.7).multiplyScalar(speed * (0.6 + ((i * 0.37) % 1) * 0.7))
    }
    if (kind === 'guren') {
      // 炎の舌が、花のように開く
      for (let i = 0; i < n; i++) this.chip('flame', x, y, z, 46 * big * (0.6 + (i % 3) * 0.3), ['#ff3d12', '#ffb52e', '#fff3c8'][i % 3], 16 + tier * 9, out(i, 12 * big, 0.6), -0.12)
      if (tier === 2) for (let i = 0; i < 3; i++) this.slash(x, y, z, i * 2.1, i * 1.1, 190, ['#ff3d12', '#ffb52e', '#fff3c8'][i], 20, 0.24)
    } else if (kind === 'gougan') {
      // 岩が砕けて飛び、重く落ちる
      for (let i = 0; i < n; i++) this.chip('rock', x, y, z, 20 * big * (0.6 + (i % 4) * 0.3), ['#8d93a8', '#5b5f70', '#ffd23f', '#c9b8a6'][i % 4], 30 + tier * 14, out(i, 13 * big, 0.9), 0.8)
      if (tier) this.shock(x, 5, z, 200 * big, '#ffd23f', 24)
      // 床から突き出す岩
      if (tier === 2) for (let i = 0; i < 9; i++) this.chip('rock', x + Math.sin(i * 0.7) * 130, 4, z + Math.cos(i * 0.7) * 130, 34, i % 2 ? '#5b5f70' : '#8d93a8', 40, new T.Vector3(Math.sin(i * 0.7) * 3, 13 + (i % 3) * 5, Math.cos(i * 0.7) * 3), 0.9)
    } else if (kind === 'shigure') {
      // 水柱と、水の玉と、波紋
      for (let i = 0; i < n; i++) this.chip('drop', x, y, z, 13 * big * (0.6 + (i % 3) * 0.3), i % 2 ? '#5fe0ff' : '#ffffff', 22 + tier * 8, out(i, 10 * big, 0.9), 0.6)
      if (tier) for (let i = 0; i <= tier; i++) this.chip('spout', x + Math.sin(i * 2.4) * 34 * i, 0, z + Math.cos(i * 2.4) * 60 * i, 34 * big, i % 2 ? '#ffffff' : '#5fe0ff', 26 + i * 4).o.rotation.set(0, 0, 0)
      for (let i = 0; i <= tier; i++) this.shock(x, 4, z, (110 + i * 90) * big, i % 2 ? '#8f7df2' : '#5fe0ff', 20 + i * 8)
    } else if (kind === 'hayate') {
      // 細い風の刃が、何本も突き抜ける
      const turn = Math.atan2(dx, dz) - Math.PI / 2
      for (let i = 0; i < 2 + tier * 3; i++) this.slash(x + dx * i * 26, y + (i - tier) * 9, z + dz * i * 26, turn, (i - 1) * 0.62, (80 + i * 14) * big, i % 2 ? '#ffffff' : '#7dffb0', 11 + i * 2, 0.42)
      for (let i = 0; i < n; i++) this.chip('blade', x, y, z, 26 * big, i % 2 ? '#ffffff' : '#7dffb0', 14, out(i, 17 * big, 0.1))
    } else {
      // 鬼火の顔が、にやりと浮かんで消える
      const f = this.chip('face', x, y + 60, z, 84 * big, tier ? '#b8ff5e' : '#a78bd0', 22 + tier * 10, new T.Vector3(0, 1.4, 0))
      f.o.quaternion.copy(camera.quaternion)
      f.spin = 0
      for (let i = 0; i < n; i++) this.chip('flame', x, y, z, 26 * big, i % 2 ? '#a78bd0' : '#b8ff5e', 26 + tier * 8, out(i, 6 * big, 0.6), -0.1)
    }
  }

  /** 強く飛ばされた相手の、飛んだ跡 */
  trail(from: T.Vector3, to: T.Vector3, size: number, color: string) {
    const v = to.clone().sub(from)
    const d = v.length()
    if (d < 4) return
    const s = this.chip('trail', (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2, size, color, 24, v)
    s.long = d * 1.05
    s.v = undefined
    s.spin = 0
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
      s.m.opacity = Math.min(1, (1 - k) * 1.7) * (s.kind === 'pillar' ? 0.42 : s.kind === 'ring' ? 0.8 : s.kind === 'shock' ? 0.6 : s.v ? 0.95 : 0.72)
      if (s.v) {
        s.o.position.add(s.v)
        s.v.multiplyScalar(s.kind === 'rock' ? 0.97 : 0.91)
        s.v.y -= s.fall ?? 0
        if (s.kind === 'rock' && s.o.position.y < 6 && s.v.y < 0) s.v.y *= -0.4
      }
      if (s.kind === 'trail') {
        const r = Math.max(0.01, s.size * (1 - k) ** 1.5)
        s.m.opacity = (1 - k) * 0.62
        s.o.scale.set(r, s.long!, r)
      } else if (s.kind === 'spout') {
        const r = s.size * (0.55 + k * 0.5)
        s.o.scale.set(r, s.size * 4.2 * Math.sin(Math.min(1, k * 1.5 + 0.12) * Math.PI * 0.95), r)
      } else if (s.v) {
        // 炎・岩・水・風の刃・顔
        s.o.scale.setScalar(Math.max(0.01, s.size * (s.kind === 'face' ? 0.6 + grow * 0.8 : s.kind === 'rock' ? Math.min(1, (1 - k) * 3) : 1 - k * 0.85)))
        if (s.kind === 'rock') s.o.rotateX(s.spin)
      } else if (s.kind === 'ring' || s.kind === 'shock') s.o.scale.setScalar(s.size * grow)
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
