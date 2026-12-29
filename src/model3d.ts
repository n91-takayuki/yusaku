// 武者の立体モデル。関節の位置は 2D の絵（warriors.ts）と同じ計算で決める
import * as T from 'three'
import type { KindName } from './kinds'
import { BUILD, REST, type Pose, type Skin } from './warriors'

const INK = '#17101f'
const steps = new T.DataTexture(new Uint8Array([120, 200, 255]), 3, 1, T.RedFormat)
steps.needsUpdate = true

export const toon = (color: string, glow = 0) =>
  new T.MeshToonMaterial({ color, gradientMap: steps, emissive: color, emissiveIntensity: glow, side: T.DoubleSide })

// 輪郭線：裏返した面を、画面上で少しふくらませる
const outline = new T.ShaderMaterial({
  side: T.BackSide,
  uniforms: { color: { value: new T.Color(INK) }, wide: { value: 2.3 } },
  vertexShader: `uniform float wide; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); p.xyz += normalize(normalMatrix * normal) * wide; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform vec3 color;
void main(){
gl_FragColor = vec4(color,1.);
#include <colorspace_fragment>
}`,
})

export function solid(geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0, line = true) {
  const m = new T.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = true
  if (line) {
    const edge = new T.Mesh(geometry, outline)
    edge.raycast = () => {}
    m.add(edge)
  }
  return m
}

/** 角を少し丸めた箱。輪郭線がきれいにつながる */
export function block(w: number, h: number, d: number, taper = 1) {
  const g = new T.BoxGeometry(w, h, d, 2, 2, 2)
  const p = g.attributes.position
  const n = g.attributes.normal
  const v = new T.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    n.setXYZ(i, ...new T.Vector3(v.x / w, v.y / h, v.z / d).normalize().toArray())
    if (v.y < 0) p.setX(i, v.x * taper)
  }
  return g
}
const cyl = (a: number, b: number, h: number, n = 16) => new T.CylinderGeometry(a, b, h, n)
const ball = (r: number) => new T.SphereGeometry(r, 18, 14)

/** 扇の面。z 方向に少し厚みを持つ */
export function fanShape(r: number, from: number, to: number, depth = 3) {
  const s = new T.Shape()
  s.moveTo(0, 0)
  s.absarc(0, 0, r, from, to, false)
  s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 })
  g.translate(0, 0, -depth / 2)
  return g
}
function flat(points: number[][], depth: number) {
  const s = new T.Shape()
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 1 })
  g.translate(0, 0, -depth / 2)
  return g
}
function tube(points: number[][], r: number) {
  const path = new T.CatmullRomCurve3(points.map(([x, y, z = 0]) => new T.Vector3(x, y, z)))
  return new T.TubeGeometry(path, 24, r, 8)
}

const up = new T.Vector3(0, 1, 0)
const dirOf = new T.Vector3()
/** 2点の間に円柱を渡す */
function span(m: T.Object3D, a: T.Vector3, b: T.Vector3, r: number) {
  dirOf.subVectors(b, a)
  const length = dirOf.length() || 0.01
  m.position.addVectors(a, b).multiplyScalar(0.5)
  m.quaternion.setFromUnitVectors(up, dirOf.divideScalar(length))
  m.scale.set(r, length, r)
}

const rod = cyl(1, 1, 1, 10)
const joint = ball(1)

class Limb {
  private a: T.Mesh
  private b: T.Mesh
  private knee: T.Mesh
  private mid = new T.Vector3()
  constructor(root: T.Object3D, upper: T.Material, lower: T.Material, private r: number) {
    this.a = solid(rod, upper)
    this.b = solid(rod, lower)
    this.knee = solid(joint, upper)
    root.add(this.a, this.b, this.knee)
  }
  show(on: boolean) {
    this.a.visible = this.b.visible = this.knee.visible = on
  }
  set(from: T.Vector3, to: T.Vector3, bend: number) {
    this.mid.addVectors(from, to).multiplyScalar(0.5)
    this.mid.x += bend
    span(this.a, from, this.mid, this.r)
    span(this.b, this.mid, to, this.r * 0.95)
    this.knee.position.copy(this.mid)
    this.knee.scale.setScalar(this.r * 1.02)
  }
}

class Ribbon {
  mesh: T.Mesh
  private p: T.BufferAttribute
  constructor(root: T.Object3D, color: string, private length: number, private width: number, private lag: number) {
    const g = new T.PlaneGeometry(1, 1, 7, 1)
    this.p = g.attributes.position as T.BufferAttribute
    this.mesh = new T.Mesh(g, toon(color, 0.12))
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    root.add(this.mesh)
  }
  set(x: number, y: number, z: number, time: number, lift: number) {
    for (let i = 0; i <= 7; i++) {
      const k = i / 7
      const t = time + this.lag
      const px = x - this.length * k
      const py = y - lift * k * this.length * 0.5 + Math.sin(t / 6 - k * 5) * 9 * k
      const pz = z + Math.cos(t / 7 - k * 4) * 10 * k
      const w = (this.width * (1 - k * 0.55)) / 2
      this.p.setXYZ(i, px, py + w, pz)
      this.p.setXYZ(i + 8, px, py - w, pz)
    }
    this.p.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }
}

/** 武器。手の位置が原点、+x が先端 */
export function weapon3d(kind: KindName, s: Skin) {
  const g = new T.Group()
  const parts: Record<string, T.Object3D> = {}
  const gold = toon(s.gold, 0.1)
  const dark = toon(s.dark)
  const steel = toon('#f1f3f6', 0.15)
  const along = (m: T.Mesh) => {
    m.rotation.z = Math.PI / 2
    return m
  }
  if (kind === 'guren') {
    g.add(solid(flat([[6, -5], [34, -3], [66, 0], [102, -5], [66, 9], [34, 8], [6, 6]], 3), steel))
    const heat = new T.Mesh(flat([[10, -6], [66, -3], [104, -5], [66, -1], [10, -2]], 5), toon(s.glow, 0.9))
    g.add(heat, solid(cyl(10, 10, 4), gold, 5, 0, 0), along(solid(cyl(4.5, 4.5, 28), dark, -10)))
    ;(g.children[2] as T.Mesh).rotation.z = Math.PI / 2
  } else if (kind === 'gougan') {
    g.add(along(solid(cyl(5.5, 5.5, 90), toon('#7a4a2b'), 18)), along(solid(cyl(8, 8, 9), gold, -27)))
    g.add(solid(cyl(25, 25, 46, 20), dark, 70), solid(cyl(29, 29, 15, 20), toon(s.light), 70, 26), solid(cyl(29, 29, 15, 20), toon(s.light), 70, -26))
    const runes = new T.Mesh(cyl(25.8, 25.8, 8, 20), toon(s.glow, 0.9))
    runes.position.x = 70
    g.add(runes)
    parts.glow = runes
  } else if (kind === 'shigure') {
    g.add(solid(tube([[-9, 56], [5, 44], [9, 24], [13, 10], [8, 0], [13, -10], [9, -24], [5, -44], [-9, -56]], 4), toon(s.main)))
    for (const y of [-32, 32]) g.add(solid(cyl(6.5, 6.5, 9), gold, 7, y))
    const string = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(-8, 54), new T.Vector3(-12, 0), new T.Vector3(-8, -54)]), new T.LineBasicMaterial({ color: '#ffffff' }))
    const arrow = new T.Group()
    arrow.add(along(solid(cyl(1.8, 1.8, 62), steel, 14)))
    const tip = solid(new T.ConeGeometry(7, 20, 4), toon(s.glow, 0.8), 52)
    tip.rotation.z = -Math.PI / 2
    arrow.add(tip)
    g.add(string, arrow)
    parts.string = string
    parts.arrow = arrow
  } else if (kind === 'hayate') {
    const fan = new T.Group()
    fan.position.x = -8
    fan.add(solid(fanShape(76, -0.72, 0.72, 3), toon(s.cloth)))
    const band = new T.Mesh(new T.RingGeometry(60, 77, 18, 1, -0.72, 1.44), toon(s.main, 0.2))
    band.position.z = 2.4
    const under = band.clone()
    under.position.z = -2.4
    fan.add(band, under)
    for (let a = -0.72; a < 0.73; a += 0.36) {
      const rib = new T.Mesh(cyl(1.5, 1.5, 74, 6), dark)
      rib.position.set(Math.cos(a) * 37, Math.sin(a) * 37, 2.6)
      rib.rotation.z = a + Math.PI / 2
      fan.add(rib)
    }
    fan.add(solid(ball(6), gold))
    g.add(fan)
  } else {
    g.add(along(solid(cyl(4.5, 4.5, 46), dark, -8)))
    g.add(solid(flat([[8, 3], [16, 34], [34, 45], [60, 47], [38, 33], [26, 14], [22, 2]], 3), steel))
    const links = new T.InstancedMesh(new T.TorusGeometry(4, 1.5, 6, 10), gold, 22)
    links.frustumCulled = false
    const lamp = solid(ball(14), toon(s.glow, 0.8))
    g.add(links, lamp)
    parts.links = links
    parts.lamp = lamp
  }
  const matrix = new T.Matrix4()
  const update = (power: number, time: number) => {
    if (parts.glow) ((parts.glow as T.Mesh).material as T.MeshToonMaterial).emissiveIntensity = 0.3 + power
    if (parts.string) {
      const p = (parts.string as T.Line).geometry.attributes.position
      p.setX(1, -12 - power * 18)
      p.needsUpdate = true
      parts.arrow.visible = power > 0
      parts.arrow.position.x = -power * 14
    }
    if (parts.links) {
      const far = 34 + power * 175
      const links = parts.links as T.InstancedMesh
      let n = 0
      for (let x = 14; x < far && n < 22; x += 9.5) {
        matrix.makeRotationX(n % 2 ? Math.PI / 2 : 0)
        matrix.setPosition(x, Math.sin(x / 22 + time / 4) * (power ? 5 : 9), Math.cos(x / 25 + time / 5) * 5)
        links.setMatrixAt(n++, matrix)
      }
      links.count = n
      links.instanceMatrix.needsUpdate = true
      parts.lamp.position.set(far, power ? 0 : -10, 0)
    }
  }
  update(0, 0)
  return { group: g, update }
}

function face(head: T.Group, s: Skin, z = 0) {
  head.add(solid(ball(16), toon(INK), 1, 0, 0))
  const eyes = new T.Group()
  for (const side of [-1, 1]) {
    // 左右の目。顔の正面（+x）につける
    const eye = new T.Mesh(new T.BoxGeometry(3, 4, 9), toon(s.glow, 1))
    eye.position.set(15.5, -1, side * 7 + z)
    eye.rotation.x = side * 0.42
    eye.rotation.y = side * -0.35
    eyes.add(eye)
  }
  head.add(eyes)
  return eyes
}

const HEADS: Record<KindName, (g: T.Group, s: Skin) => void> = {
  guren(g, s) {
    g.add(solid(new T.SphereGeometry(23, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(s.main), 0, 6))
    g.add(solid(cyl(25, 27, 5, 20), toon(s.gold, 0.1), 0, 6))
    const arch = solid(new T.TorusGeometry(25, 3.2, 8, 24, Math.PI), toon(s.gold, 0.15), -1, 22)
    arch.rotation.y = Math.PI / 2 + 0.35
    g.add(arch, solid(ball(5.5), toon(s.gold, 0.1), 0, 31))
    g.add(solid(tube([[18, 12], [32, 14], [39, 26], [41, 42]], 5), toon(s.main)))
    for (const z of [-1, 1]) {
      const flap = solid(block(13, 20, 4), toon(s.dark), -8, -6, z * 19)
      flap.rotation.x = z * -0.25
      g.add(flap)
    }
    g.add(solid(block(12, 8, 24, 0.7), toon(s.dark), 9, -11))
  },
  gougan(g, s) {
    g.add(solid(cyl(33, 33, 12, 24), toon(s.dark), 0, 11), solid(cyl(27, 27, 17, 24), toon(s.main), 0, 26))
    g.add(solid(cyl(27.5, 27.5, 4, 24), toon(s.light), 0, 36), solid(cyl(4.5, 4.5, 22, 10), toon(s.gold), -19, 45))
    g.add(solid(block(16, 14, 32, 0.8), toon(s.main), 8, -13))
  },
  shigure(g, s) {
    g.add(solid(new T.ConeGeometry(42, 36, 12, 1, true), toon(s.main), 0, 21))
    const band = new T.Mesh(cyl(20.5, 29, 8, 12), toon('#eef2fb'))
    band.position.y = 21
    g.add(band)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12
      const rib = new T.Mesh(cyl(1, 1, 55, 5), toon(s.dark))
      rib.position.set(Math.sin(a) * 21, 21, Math.cos(a) * 21)
      rib.rotation.set(-Math.cos(a) * 0.86, 0, Math.sin(a) * 0.86)
      g.add(rib)
    }
    g.add(solid(cyl(3, 3, 14, 8), toon(s.gold, 0.1), 0, 43))
    g.add(solid(block(14, 9, 25, 0.8), toon(s.cloth), 8, -11))
  },
  hayate(g, s) {
    const crest = new T.Group()
    crest.add(solid(fanShape(37, Math.PI * 0.14, Math.PI * 0.86, 3), toon(s.cloth)))
    for (const z of [-2.2, 2.2]) {
      const band = new T.Mesh(new T.RingGeometry(25, 37.5, 18, 1, Math.PI * 0.14, Math.PI * 0.72), toon(s.main, 0.2))
      band.position.z = z
      crest.add(band)
    }
    crest.position.set(8, 9, 0)
    crest.rotation.y = 0.75
    g.add(crest)
    const rim = solid(new T.TorusGeometry(16, 3.4, 8, 24), toon(s.gold, 0.1), 0, 9)
    rim.rotation.x = Math.PI / 2
    g.add(rim, solid(block(15, 12, 26, 0.8), toon(s.main), 7, -11), solid(ball(8), toon('#22304a'), -13, 13))
  },
  yugen(g, s) {
    const body = new T.LatheGeometry([[13, -18], [21, -8], [24, 6], [21, 20], [13, 32]].map(([x, y]) => new T.Vector2(x, y)), 20)
    const paper = toon(s.cloth, 0.35)
    g.add(solid(body, paper, 0, 0))
    for (const [y, r] of [[-9, 21], [16, 22.8], [25, 18]]) {
      const ring = new T.Mesh(new T.TorusGeometry(r, 1, 5, 24), toon('#a58f66'))
      ring.rotation.x = Math.PI / 2
      ring.position.y = y
      g.add(ring)
    }
    g.add(solid(cyl(15, 15, 8), toon(s.dark), 0, 36), solid(cyl(14, 14, 5), toon(s.dark), 0, -19))
    for (let i = 0; i < 5; i++) {
      // 裂けた口
      const a = (i - 2) * 0.32
      const tooth = new T.Mesh(new T.ConeGeometry(4.4, 9, 3), toon(s.glow, 1))
      tooth.position.set(Math.cos(a) * 22.5, -7, Math.sin(a) * 22.5)
      g.add(tooth)
    }
  },
}

const A = new T.Vector3()
const B = new T.Vector3()

export class Warrior3D {
  readonly root = new T.Group()
  private body = new T.Group() // かたむきの中心は腰
  private head = new T.Group()
  private eyes: T.Group
  private torso = new T.Group()
  private legs: Limb[]
  private feet: T.Mesh[]
  private arms: Limb[]
  private hands: T.Mesh[]
  private weapon: ReturnType<typeof weapon3d>
  private second?: ReturnType<typeof weapon3d>
  private ribbons: Ribbon[] = []
  private skirt = new T.Group()
  private robe?: T.Mesh
  private lit: { m: T.MeshToonMaterial; color: T.Color; glow: number }[] = []
  private shining = false
  private red = false

  constructor(readonly kind: KindName, s: Skin) {
    const b = BUILD[kind]
    const main = toon(s.main)
    const dark = toon(s.dark)
    const light = toon(s.light)
    const gold = toon(s.gold, 0.1)
    const cloth = toon(s.cloth)
    this.root.add(this.body)
    this.body.position.y = 48
    const inner = new T.Group()
    inner.position.y = -48
    this.body.add(inner)

    // 胴と腰
    const width = b.shoulder * 1.75
    this.torso.add(solid(block(b.shoulder * 1.35, 33, width, 0.75), main, 0, 16))
    this.torso.add(solid(block(5, 15, width * 0.62, 0.7), light, b.shoulder * 0.62, 21))
    this.torso.add(solid(block(b.waist * 2 + 4, 7, width * 0.8), gold, 0, 1))
    for (const z of [-1, 1]) {
      const pad = solid(block(b.shoulder * 1.15, 15, b.shoulder * 0.85, 1.15), main, 0, 30, z * (width / 2 + b.shoulder * 0.2))
      pad.rotation.x = z * 0.35
      const trim = solid(block(b.shoulder * 1.25, 5, b.shoulder * 0.95), gold, 0, 22, z * (width / 2 + b.shoulder * 0.34))
      trim.rotation.x = z * 0.35
      this.torso.add(pad, trim)
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      const plate = solid(block(4, 20, b.waist * 1.05, 1), i % 2 ? dark : main, Math.cos(a) * (b.waist + 3), -10, Math.sin(a) * (b.waist + 5))
      plate.rotation.order = 'YXZ'
      plate.rotation.y = -a
      plate.rotation.z = 0.3
      this.skirt.add(plate)
    }
    this.eyes = face(this.head, s, 0)
    HEADS[kind](this.head, s)
    if (kind === 'yugen') {
      this.eyes.position.set(8, 6, 0)
      this.eyes.scale.setScalar(1.15)
      // 明るい紙の上でも目が分かるように、まわりを暗くくりぬく
      for (const eye of [...this.eyes.children]) {
        const hole = new T.Mesh(new T.BoxGeometry(2, 8, 13), toon(INK))
        hole.position.copy(eye.position).add(new T.Vector3(-1.2, 0, 0))
        hole.rotation.copy(eye.rotation)
        this.eyes.add(hole)
      }
    }
    inner.add(this.torso, this.skirt, this.head)

    if (kind === 'yugen' || kind === 'shigure') {
      // 幽玄は足のない煙の裾、時雨は長い袴
      const points = kind === 'yugen' ? [[15, 40], [17, 26], [14, 12], [7, 2], [1, -6]] : [[13, 44], [19, 28], [26, 12], [31, 1]]
      this.robe = solid(new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x, y)), 14), kind === 'yugen' ? dark : main)
      inner.add(this.robe)
    }
    if (kind === 'gougan') {
      // 背中に負った大岩
      const rock = solid(new T.DodecahedronGeometry(27), dark, -32, 24)
      rock.scale.set(0.8, 1.1, 1.35)
      this.torso.add(rock)
      for (const z of [-20, 4, 22]) {
        const spike = solid(new T.ConeGeometry(9, 34, 5), light, -42, 44, z)
        spike.rotation.z = 0.6
        this.torso.add(spike)
      }
    }
    if (kind === 'hayate')
      for (const z of [-1, 1]) {
        // 背中の羽根のような布
        const wing = solid(fanShape(52, 2.3, 3.5, 2), toon(s.light, 0.25), -10, 22, z * 9)
        wing.rotation.y = z * 0.55
        this.torso.add(wing)
      }
    this.legs = [new Limb(inner, cloth, main, b.limb * 0.68), new Limb(inner, dark, main, b.limb * 0.68)]
    this.feet = [solid(block(21, 9, 13), dark), solid(block(21, 9, 13), dark)]
    this.arms = [new Limb(inner, main, dark, b.limb * 0.56), new Limb(inner, dark, dark, b.limb * 0.56)]
    this.hands = [solid(ball(b.limb * 0.72 + 1), toon(INK)), solid(ball(b.limb * 0.72 + 1), toon(INK))]
    this.weapon = weapon3d(kind, s)
    inner.add(...this.feet, ...this.hands, this.weapon.group)
    if (kind === 'hayate') {
      this.second = weapon3d(kind, s)
      this.second.group.scale.setScalar(0.75)
      inner.add(this.second.group)
      this.ribbons.push(new Ribbon(inner, s.glow, 70, 11, 0), new Ribbon(inner, '#22304a', 52, 13, 9))
    } else if (kind === 'guren') this.ribbons.push(new Ribbon(inner, s.light, 60, 15, 0), new Ribbon(inner, s.gold, 46, 11, 20))
    else if (kind === 'shigure') this.ribbons.push(new Ribbon(inner, '#e8edf8', 52, 14, 9), new Ribbon(inner, s.light, 50, 13, 24))
    else this.ribbons.push(new Ribbon(inner, kind === 'yugen' ? s.dark : s.cloth, 46, 34, 0))

    this.root.traverse((o) => {
      const m = (o as T.Mesh).material
      if (m instanceof T.MeshToonMaterial && !this.lit.some((l) => l.m === m)) this.lit.push({ m, color: m.emissive.clone(), glow: m.emissiveIntensity })
    })
  }

  /** 当たった瞬間に白く光らせる。色を渡すと、全身がその色の影になる */
  /** 頭から足までの高さ（武器とはたなびく布は数えない） */
  get tall() {
    this.root.updateMatrixWorld(true)
    const box = new T.Box3()
    for (const o of [this.torso, this.skirt, this.head, ...this.feet]) box.expandByObject(o)
    return box.max.y - this.root.position.y
  }

  /** 当たった瞬間は白く、撃破のねらいどきは赤く脈打つ（alarm は 0〜1） */
  shine(on: boolean, color = '#ffffff', alarm = 0) {
    if (!on && alarm > 0) {
      this.shining = this.red = true
      for (const l of this.lit) {
        l.m.emissive.set('#ff1c0c')
        l.m.emissiveIntensity = alarm
      }
      return
    }
    if (on === this.shining && !this.red) return
    this.shining = on
    this.red = false
    for (const l of this.lit) {
      l.m.emissive.set(on ? color : l.color)
      l.m.emissiveIntensity = on ? 0.95 : l.glow
    }
  }

  ghost(opacity: number) {
    this.root.traverse((o) => {
      const m = o as T.Mesh
      if (!m.isMesh) return
      m.castShadow = false
      if (m.material === outline) m.visible = false
      else Object.assign(m.material, { transparent: true, opacity, depthWrite: false })
    })
  }

  set(pose: Pose) {
    const { time = 0, run = 0, air = false, crouch = 0, hurt = false, power = 0 } = pose
    const b = BUILD[this.kind]
    const breath = run || air ? 0 : Math.sin(time / 18) * 1.2
    const hip = 38 + b.height - crouch + (run ? Math.abs(Math.sin(run)) * 3 : 0)
    const neck = hip + 32 - breath
    const lean = run ? 7 : crouch ? 5 : hurt ? -6 : 2
    this.body.rotation.z = -(pose.tilt ?? 0)

    this.torso.position.set(lean * 0.4, hip, 0)
    this.torso.rotation.z = -lean / 40
    this.skirt.position.set(0, hip, 0)
    this.head.position.set(lean + 3, neck + 14, 0)
    this.head.rotation.z = hurt ? 0.3 : run ? -0.08 : 0
    this.head.rotation.y = -0.45 // 顔を少し手前へ向ける
    this.eyes.visible = !hurt || Math.floor(time / 3) % 2 === 0

    if (this.robe) {
      this.robe.rotation.z = run ? 0.22 : Math.sin(time / 14) * 0.05
      this.robe.position.x = run ? -4 : 0
    }
    const z = b.waist * 0.75
    ;[1, -1].forEach((side, i) => {
      let x = side * (13 + b.waist * 0.2 + crouch * 0.6)
      let y = 4
      if (air) {
        x = side * 12 - (pose.rise ? 6 : 0)
        y = side > 0 ? 16 : 2
      } else if (run) {
        x = Math.sin(run) * 24 * side
        y = 4 + Math.max(0, Math.cos(run) * side) * 15
      }
      this.legs[i].set(A.set(side * b.waist * 0.3, hip, side * z), B.set(x, y + 5, side * (z + 2)), 7)
      this.feet[i].position.set(x + 3, y, side * (z + 2))
      this.legs[i].show(!this.robe)
      this.feet[i].visible = !this.robe || this.kind === 'shigure'
    })

    const hx = 17 + lean + (pose.reach ?? 0)
    const hy = neck - 17 - crouch * 0.3
    const angle = -((pose.weapon ?? REST[this.kind]) * Math.PI) / 180
    const back = this.kind === 'gougan' ? 20 : this.kind === 'shigure' ? 13 + power * 17 : 15
    const bx = hx - Math.cos(angle) * back
    const by = hy - Math.sin(angle) * back
    const front = b.shoulder * 0.55
    this.weapon.group.position.set(hx, hy, front)
    this.weapon.group.rotation.z = angle
    this.weapon.update(power, time)
    const reachZ = b.shoulder * 0.95
    this.arms[0].set(A.set(lean, neck - 4, reachZ), B.set(hx, hy, front), 5)
    this.hands[0].position.set(hx, hy, front)
    if (this.second) {
      B.set(bx - 16, by - 2, -reachZ - 6)
      this.second.group.position.copy(B)
      this.second.group.rotation.z = angle + Math.PI - 0.45
    } else B.set(bx, by, front)
    this.arms[1].set(A.set(lean, neck - 4, -reachZ), B, -5)
    this.hands[1].position.copy(B)

    const wind = run || air ? 0.05 : 0.75
    this.ribbons[0].set(lean - b.shoulder * 0.6, neck - 3, 4, time, wind)
    this.ribbons[1]?.set(this.kind === 'hayate' ? lean - 12 : lean - 8, this.kind === 'hayate' ? neck + 27 : this.kind === 'shigure' ? hip + 4 : neck - 6, -5, time, wind + 0.25)
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as T.Mesh
      if (m.geometry && m.geometry !== rod && m.geometry !== joint) m.geometry.dispose()
      if (m.material instanceof T.MeshToonMaterial) m.material.dispose()
    })
  }
}
