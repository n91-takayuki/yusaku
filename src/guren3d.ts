// 紅蓮：やかんの体を持つ、機械じかけの武者。関節の位置は model3d.ts の武者と同じ計算にして、当たり方の見え方を変えない
import * as T from 'three'
import { drum, lathe, lit, live, Parts, picture, pipe, slab, stuff, clock, wrap, type Live } from './look3d'
import { BUILD, REST, type Pose, type Skin } from './warriors'

const HOT = '#ff5a14'
const A = new T.Vector3()
const B = new T.Vector3()
const M = new T.Vector3()
const UP = new T.Vector3(0, 1, 0)
const D = new T.Vector3()

/** 炉の中のように、むらのある赤い光 */
function ember(l: Live, power = 1) {
  return new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { t: clock, hot: l.hot, noise: { value: picture('dirt') }, power: { value: power } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float t, hot, power; uniform sampler2D noise; varying vec3 p;
void main(){ float n = texture2D(noise, p.zy*.017+vec2(0.,-t*.05)).g*.6+texture2D(noise, p.xy*.03+vec2(t*.03,-t*.09)).r*.5;
gl_FragColor = vec4(mix(vec3(.5,.03,.0), vec3(3.4,1.05,.14), smoothstep(.25,.95,n))*power*(.55+hot*.6),1.); }`,
  })
}

interface Mats {
  armor: T.Material
  dark: T.Material
  steel: T.Material
  rust: T.Material
  cloth: T.Material
  hot: T.Material
  glow: T.Material
}
function materials(s: Skin, l: Live): Mats {
  // 主役は暗い赤。差し色は、熱の光だけ
  const paint = '#' + new T.Color(s.main).lerp(new T.Color('#1a0206'), 0.42).getHexString()
  return {
    armor: stuff('armor', { paint, wear: true, edge: 0.75, live: l, rough: 0.72, normal: 2 }),
    dark: stuff('steel', { tint: '#83838f', wear: true, edge: 0.6, live: l, rough: 0.8 }),
    steel: stuff('steel', { tint: '#e2dfe6', wear: true, edge: 0.4, live: l, rough: 0.7 }),
    rust: stuff('rust', { tint: '#c9a08c', edge: 0.4, live: l }),
    cloth: stuff('cloth', { tint: '#4a1218', edge: 0.5, live: l, normal: 2.4 }),
    hot: ember(l),
    glow: lit(HOT, 3),
  }
}

/** 大太刀。手の位置が原点、+x が先端 */
export function odachi(s: Skin, l: Live = live(), mats: Mats = materials(s, l)) {
  const g = new T.Group()
  const p = new Parts()
  // 先へいくほど反る刀身
  const curve = (x: number) => (x / 108) ** 2 * 9
  const n = 18
  const [body, heat]: [number[], number[]] = [[], []]
  const quad = (list: number[], a: number[], b: number[], c: number[], d: number[]) => list.push(...a, ...b, ...c, ...a, ...c, ...d)
  const row = (i: number) => {
    const x = 9 + (i / n) * 100
    const tip = Math.max(0, (x - 90) / 19)
    const y = curve(x)
    return { top: [x, y + 5.6 * (1 - tip * 0.25), 0], ridge: [x, y + 1.2 + tip * 2, 1.7 * (1 - tip * 0.8)], edge: [x, y - 6.4 * (1 - tip) + tip * 4, 0], out: [x, y - 7.6 * (1 - tip) + tip * 4.6, 0] }
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [row(i), row(i + 1)]
    for (const z of [1, -1]) {
      const f = (q: number[]) => [q[0], q[1], q[2] * z]
      const mid = (r: typeof a) => r.ridge.map((v, k) => (k === 2 ? v * 0.55 * z : v * 0.35 + r.edge[k] * 0.65))
      quad(body, f(a.top), f(b.top), f(b.ridge), f(a.ridge))
      quad(body, f(a.ridge), f(b.ridge), mid(b), mid(a))
      quad(heat, mid(a), mid(b), f(b.out), f(a.out))
    }
  }
  const make = (list: number[]) => {
    const o = new T.BufferGeometry()
    o.setAttribute('position', new T.Float32BufferAttribute(list, 3))
    o.computeVertexNormals()
    return o
  }
  const blade = stuff('blade', { tint: '#8d8a96', edge: 0.5, rough: 0.55, live: l })
  p.put(wrap(make(body), 70), blade)
  const edge = new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { t: clock, hot: l.hot, noise: { value: picture('dirt') } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float t, hot; uniform sampler2D noise; varying vec3 p; void main(){ float n = texture2D(noise, p.xy*.02-vec2(t*.12,0.)).g; float e = smoothstep(2.2,.1,abs(p.z)*2.4);
gl_FragColor = vec4(mix(vec3(.9,.09,.01), vec3(3.8,1.75,.42), clamp(e*.75+n*.45,0.,1.))*(.6+hot*.65),1.); }`,
  })
  p.put(wrap(make(heat)), edge)
  // 鍔、柄、刀身を熱する小さな機関
  p.put(lathe([[0.1, -2], [10, -2, 1], [12, -1, 1], [12, 1, 1], [10, 2, 1], [0.1, 2]], 8), mats.dark, 5, 0, 0, 0, 0, Math.PI / 2)
  p.put(slab(20, 7, 6.4), mats.dark, 19, 6, 0, 0, 0, 0.03)
  p.put(slab(13, 2.2, 7), mats.glow, 19, 6, 0)
  p.put(pipe([[28, 8, 0], [40, 9, 0], [54, 9.4, 0]], 1.4), mats.steel)
  p.put(drum(4, 4.4, 34, 10), mats.cloth, -13, 0, 0, 0, 0, Math.PI / 2)
  for (let i = 0; i < 5; i++) p.put(drum(4.9, 4.9, 2.2, 10), mats.dark, -2 - i * 6, 0, 0, 0, 0, Math.PI / 2)
  p.put(drum(6, 6, 6, 10), mats.steel, -31, 0, 0, 0, 0, Math.PI / 2)
  p.into(g)
  return g
}

/** 2点の間に渡す、機械の腕や足。長さだけを伸び縮みさせる */
class Rod {
  readonly o = new T.Group()
  constructor(root: T.Object3D, build: (p: Parts) => void) {
    const p = new Parts()
    build(p)
    p.into(this.o)
    root.add(this.o)
  }
  span(a: T.Vector3, b: T.Vector3, length: number) {
    D.subVectors(b, a)
    const far = D.length() || 0.01
    this.o.position.addVectors(a, b).multiplyScalar(0.5)
    this.o.quaternion.setFromUnitVectors(UP, D.divideScalar(far))
    this.o.scale.y = far / length
  }
}

export class Guren3D {
  readonly kind = 'guren' as const
  readonly root = new T.Group()
  /** 蒸気の出る所：注ぎ口、2本の煙突 */
  readonly spouts = [new T.Object3D(), new T.Object3D(), new T.Object3D()]
  private live = live()
  private body = new T.Group()
  private torso = new T.Group()
  private hips = new T.Group()
  private head = new T.Group()
  private eyes = new T.Group()
  private feet: T.Group[] = []
  private hands: T.Group[] = []
  private legs: [Rod, Rod][] = []
  private arms: [Rod, Rod][] = []
  private knees: T.Group[] = []
  private weapon: T.Group
  private capes: { mesh: T.Mesh; at: T.BufferAttribute; side: number }[] = []

  constructor(s: Skin) {
    const l = this.live
    const m = materials(s, l)
    this.root.add(this.body)
    this.body.position.y = 48
    const inner = new T.Group()
    inner.position.y = -48
    this.body.add(inner)
    inner.add(this.torso, this.hips, this.head)

    // ── 胴：やかん。8枚の板のすき間から、赤熱した中身がのぞく
    const p = new Parts()
    const round: [number, number, number] = [0.84, 0.76, 1.02]
    p.put(wrap(new T.SphereGeometry(23.4, 24, 16)), m.hot, 0, 17, 0, 0, 0, 0, round)
    const plate = (phi: number, wide: number, from: number, to: number, r = 25) => {
      const g = new T.SphereGeometry(r, 8, 8, phi, wide, from, to - from)
      const uv = g.attributes.uv
      const wear = new Float32Array(uv.count)
      for (let i = 0; i < uv.count; i++) {
        const [u, v] = [Math.abs(uv.getX(i) - 0.5) * 2, Math.abs(uv.getY(i) - 0.5) * 2]
        wear[i] = Math.max(0, Math.max(u, v) - 0.72) * 3.2
      }
      g.setAttribute('wear', new T.BufferAttribute(wear, 1))
      return wrap(g)
    }
    for (let i = 0; i < 8; i++) {
      const phi = (i / 8) * Math.PI * 2 + 0.05
      p.put(plate(phi, Math.PI / 4 - 0.1, 0.42, 1.42), m.armor, 0, 17, 0, 0, 0, 0, round)
      p.put(plate(phi, Math.PI / 4 - 0.1, 1.66, 2.6), i % 2 ? m.armor : m.dark, 0, 17, 0, 0, 0, 0, round)
      // すき間を渡る配線
      if (i % 2) {
        const a = phi - 0.05
        const at = (r: number, y: number, t: number) => [Math.sin(a + t) * r * 0.84, 17 + y, Math.cos(a + t) * r * 1.02]
        p.put(pipe([at(24, 7, -0.12), at(27, 0, 0), at(24, -9, 0.1)], 1.1, 10), m.steel)
      }
    }
    // 胴を締める帯とびょう
    p.put(lathe([[24.4, -2.4, 1], [26.6, -1.6, 1], [26.8, 0], [26.6, 1.6, 1], [24.4, 2.4, 1]], 32), m.dark, 0, 17, 0, 0, 0, 0, [0.86, 1, 1.03])
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      p.put(wrap(new T.SphereGeometry(1.5, 8, 6)), m.steel, Math.cos(a) * 23, 17, Math.sin(a) * 27.5)
    }
    p.put(drum(12, 15, 7), m.dark, 1, 35.5, 0)
    // 胸の、のぞき窓
    p.put(lathe([[6, -1, 1], [9.5, -1, 1], [9.5, 2, 1], [6.5, 3, 1], [6, 1]], 18), m.steel, 20, 15, 0, 0, 0, -Math.PI / 2)
    p.put(wrap(new T.CircleGeometry(6.6, 16).rotateY(Math.PI / 2)), m.glow, 21.2, 15, 0)
    for (const z of [-3, 0, 3]) p.put(slab(1.4, 13, 1.1), m.dark, 22.6, 15, z)

    // ── 注ぎ口：左の肩から、大きく上へ反る
    p.put(pipe([[2, 20, -20], [6, 21, -31], [9, 30, -39], [10, 43, -41], [12, 54, -47]], 5.4, 26), m.armor)
    p.put(drum(9, 9, 5, 16), m.dark, 3, 20.5, -24, Math.PI / 2, 0, 0)
    p.put(lathe([[5.4, -4, 0.4], [6, -1], [8, 4, 1], [6.8, 4.6, 1], [5, -2]], 16), m.steel, 12.2, 55, -47.6, -0.45, 0, -0.1)
    p.put(wrap(new T.CircleGeometry(5.8, 12).rotateX(-Math.PI / 2)), m.hot, 12.4, 56.4, -48.2, -0.45, 0, 0)
    this.spouts[0].position.set(12.5, 60, -50)

    // ── つる：頭のうしろに立つ、大きな持ち手。遠くからの目印
    const arch: number[][] = []
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI
      arch.push([-9 - Math.sin(a) * 7, 26 + Math.sin(a) * 63, Math.cos(a) * 33])
    }
    p.put(pipe(arch, 2.7, 48), m.dark)
    for (const z of [-1, 1]) p.put(drum(6.5, 6.5, 6, 14), m.steel, -8, 26, z * 32, Math.PI / 2, 0, 0)
    // 握り
    p.put(pipe(arch.slice(4, 9), 5, 20), m.armor)
    for (const i of [4, 8]) p.put(wrap(new T.SphereGeometry(6, 12, 10)), m.dark, ...(arch[i] as [number, number, number]))

    // ── 背中の炉
    p.put(drum(13.5, 15, 36), m.rust, -27, 16, 0)
    p.put(lathe([[14.4, -2, 1], [16.4, -1.4, 1], [16.4, 1.4, 1], [14.4, 2, 1]], 24), m.dark, -27, 31, 0)
    p.put(lathe([[15, -2, 1], [17.2, -1.4, 1], [17.2, 1.4, 1], [15, 2, 1]], 24), m.dark, -27, 2, 0)
    // 炉のふた。丸い火の窓を、格子でおさえる
    p.put(lathe([[8.4, -1, 1], [12, -1, 1], [12, 2, 1], [9, 3, 1], [8.4, 1]], 20), m.dark, -40.5, 17, 0, 0, 0, Math.PI / 2)
    p.put(wrap(new T.CircleGeometry(9, 20).rotateY(-Math.PI / 2)), m.hot, -42, 17, 0)
    for (const y of [-4.6, 0, 4.6]) p.put(slab(1.6, 1.7, 17), m.dark, -43.2, 17 + y, 0)
    p.put(slab(1.8, 18, 1.8), m.dark, -43.6, 17, 0)
    for (const z of [-1, 1]) {
      // 煙突
      p.put(pipe([[-26, 32, z * 7], [-30, 42, z * 11], [-36, 54, z * 17], [-42, 66, z * 21]], 4.3, 18), m.rust)
      p.put(lathe([[4.4, -3, 0.5], [6.4, -2, 1], [6.6, 3, 1], [5.2, 3.6, 1], [4.6, -1]], 14), m.dark, -42.4, 67, z * 21.3, z * 0.3, 0, 0.45)
      p.put(wrap(new T.CircleGeometry(5, 12).rotateX(-Math.PI / 2)), m.glow, -43, 69, z * 21.7, z * 0.3, 0, 0.45)
      this.spouts[z < 0 ? 1 : 2].position.set(-45, 73, z * 23)
      // 炉と胴をつなぐ管
      p.put(pipe([[-30, 26, z * 12], [-22, 32, z * 22], [-8, 30, z * 25], [2, 22, z * 25]], 2.1, 22), m.steel)
      p.put(pipe([[-28, 6, z * 13], [-18, 1, z * 21], [-4, 4, z * 22]], 1.7, 18), m.dark)
    }
    // ── 肩当て：右だけ大きい3枚重ね。左は注ぎ口に場所をゆずる
    for (let i = 0; i < 3; i++) p.put(plate(-0.95, 1.9, 0.5, 1.25, 17 - i * 0.6), i % 2 ? m.dark : m.armor, 1, 20 - i * 6.5, 23 + i * 2.6, 0.25 + i * 0.2)
    p.put(plate(Math.PI - 0.8, 1.6, 0.5, 1.2, 14), m.dark, -2, 20, -22, -0.35)
    for (const z of [-1, 1]) p.put(wrap(new T.SphereGeometry(7.4, 16, 12)), m.dark, 1, 27, z * 19)
    p.into(this.torso)
    this.torso.add(...this.spouts)

    // ── 腰：黒い機械の関節と、赤い板
    const q = new Parts()
    q.put(drum(9.5, 9.5, 14), m.dark, 0, -2, 0)
    q.put(wrap(new T.SphereGeometry(8, 14, 10)), m.hot, 0, -3, 0, 0, 0, 0, [1.1, 0.5, 1.1])
    q.put(drum(8, 8, 30, 16), m.dark, 0, -8, 0, Math.PI / 2, 0, 0)
    for (const z of [-1, 1]) {
      q.put(slab(19, 17, 3.4, 0.7), m.armor, 0, -10, z * 18, z * -0.28)
      q.put(drum(5, 5, 4, 12), m.steel, 0, -5, z * 18.8, Math.PI / 2, 0, 0)
    }
    q.put(slab(3.4, 17, 13, 0.7), m.armor, 11.5, -11, 0, 0, 0, 0.2)
    q.into(this.hips)

    // ── 頭：ふたの笠と、黒い面
    const h = new Parts()
    h.put(wrap(new T.SphereGeometry(13.5, 20, 16)), m.dark, 0, 0, 0, 0, 0, 0, [1.02, 1, 0.96])
    h.put(slab(10, 9, 19, 0.72), m.dark, 8.5, -7.5, 0, 0, 0, 0.12)
    for (const z of [-5, 0, 5]) h.put(slab(1.6, 4.4, 1.5), m.glow, 13.6, -8.4, z)
    h.put(slab(8, 3.4, 23), m.armor, 11, 5, 0, 0, 0, -0.3)
    h.put(lathe([[22, 0, 1], [24.4, 1.4, 1], [24, 3.6, 1], [20, 6], [15, 10.5], [8, 14], [5, 14.6, 0.7]], 30), m.armor, -1, 4.5, 0)
    h.put(lathe([[21, 0.4], [13, 2], [0.1, 3]], 24), m.dark, -1, 4.5, 0)
    h.put(lathe([[4, 0, 1], [4, 2.4], [7.4, 5, 0.6], [8, 8.4, 1], [5, 11, 0.7], [0.1, 11.6]], 18), m.dark, -1, 18.6, 0)
    h.put(lathe([[4.5, 0], [4.5, 1.7]], 14), m.glow, -1, 19.4, 0)
    for (const z of [-1, 1]) {
      h.put(slab(12, 15, 3, 0.8), m.armor, -6, -4, z * 15.4, z * -0.24)
      h.put(drum(4.4, 4.4, 4, 12), m.steel, 0, 1.5, z * 14, Math.PI / 2, 0, 0)
    }
    h.into(this.head)
    const e = new Parts()
    for (const z of [-1, 1]) e.put(slab(2.4, 3, 8.6), lit('#ffb02e', 3.2), 13.6, 0.6, z * 5.6, z * 0.3, z * -0.42, 0)
    e.into(this.eyes)
    this.head.add(this.eyes)

    // ── 手足：黒い軸と、赤い外装
    const thigh = 16
    const shin = 15
    for (const side of [1, -1]) {
      this.legs.push([
        new Rod(inner, (r) => r.put(drum(6, 6.6, thigh), m.dark).put(slab(11, 12, 6), m.armor, 2.4, 1, side * 4).put(drum(1.5, 1.5, 16, 8), m.steel, -6, 0, 0)),
        new Rod(inner, (r) => r.put(drum(4.2, 4.2, shin + 3), m.dark).put(lathe([[7, 7, 1], [8.4, 5.6, 0.7], [8, 0], [10.6, -7, 0.7], [9.4, -8, 1]], 14), m.armor).put(drum(1.4, 1.4, 14, 8), m.steel, -8.5, 1, 0)),
      ])
      const knee = new T.Group()
      new Parts().put(drum(5.6, 5.6, 14, 14), m.dark, 0, 0, 0, Math.PI / 2, 0, 0).put(slab(4, 9, 9.6), m.armor, 5.6, 0, 0).into(knee)
      const foot = new T.Group()
      new Parts()
        .put(slab(25, 7, 14.5), m.armor, 1, 1, 0).put(slab(27, 3.4, 16), m.dark, 1, -2.6, 0).put(slab(9, 6, 5.4), m.dark, 14.4, 0, 4).put(slab(9, 6, 5.4), m.dark, 14.4, 0, -4)
        .put(drum(5, 5, 12, 12), m.dark, -3, 5, 0, Math.PI / 2, 0, 0).into(foot)
      this.knees.push(knee)
      this.feet.push(foot)
      this.arms.push([
        new Rod(inner, (r) => r.put(drum(4.6, 5, 13), m.dark).put(drum(1.3, 1.3, 13, 8), m.steel, 0, 0, side * 5.4)),
        new Rod(inner, (r) => r.put(drum(4, 4, 14), m.dark).put(lathe([[6, 7, 1], [6.6, 6, 0.8], [8.6, -4, 0.3], [8.8, -6, 1], [7, -6.8, 1]], 14), m.armor).put(slab(3, 9, 5), m.glow, 0, 0, side * 6.2, 0, 0, 0, [0.6, 0.7, 0.9])),
      ])
      const hand = new T.Group()
      const f = new Parts()
      f.put(slab(9, 9, 8), m.dark).put(slab(6, 4, 9), m.armor, 0, 5, 0)
      for (let i = 0; i < 4; i++) f.put(slab(2.2, 8, 3), m.steel, -3.6 + i * 2.5, -1, 4.8)
      f.into(hand)
      this.hands.push(hand)
    }
    this.weapon = odachi(s, l, m)
    inner.add(...this.knees, ...this.feet, ...this.hands, this.weapon)

    // ── 炎のマント：炉の左右に分かれ、すそから燃える
    const burning = stuff('cloth', { tint: '#5a141a', edge: 0.7, live: l, normal: 2.6 })
    const before = burning.onBeforeCompile
    burning.onBeforeCompile = (k, gl) => {
      before.call(burning, k, gl)
      Object.assign(k.uniforms, { t: clock, hot: l.hot })
      k.vertexShader = k.vertexShader.replace('void main() {', 'attribute vec2 cape;\nvarying vec2 vCape;\nvoid main() {\nvCape = cape;')
      k.fragmentShader = k.fragmentShader
        .replace('void main() {', 'uniform float t, hot; varying vec2 vCape;\nvoid main() {')
        .replace('#include <map_fragment>', `#include <map_fragment>
float n = texture2D(dirtMap, vCape*vec2(.5,.42)+vec2(0.,t*.05)).g*.6+texture2D(dirtMap, vCape*vec2(1.3,.9)+vec2(0.,t*.13)).g*.4;
float ash = vCape.y+(n-.5)*.75; if (ash > .97) discard;
totalEmissiveRadiance += vec3(3.6,.85,.09)*smoothstep(.7,.95,ash)*(.6+hot*.6); diffuseColor.rgb *= 1.-smoothstep(.45,.75,ash)*.85;`)
    }
    burning.customProgramCacheKey = () => 'cape'
    const flame = new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      uniforms: { t: clock, hot: l.hot, noise: { value: picture('dirt') } },
      vertexShader: 'attribute vec2 cape; varying vec2 u; void main(){ u = cape; vec3 p = position; p.x -= u.y*u.y*7.; p.y -= u.y*u.y*7.; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
      fragmentShader: `uniform float t, hot; uniform sampler2D noise; varying vec2 u;
void main(){ float n = texture2D(noise, vec2(u.x*.5,u.y*.36+t*.34)).g*.6+texture2D(noise, vec2(u.x*1.2+.3,u.y*.8+t*.62)).g*.4;
float a = smoothstep(.3,.95,u.y+(n-.5)*1.1)*smoothstep(1.02,.8,u.y+(n-.5)*.25)*smoothstep(0.,.12,u.x)*smoothstep(1.,.88,u.x); float h = clamp(a*(.6+n*.7),0.,1.);
gl_FragColor = vec4(mix(vec3(1.3,.12,.01), vec3(3.4,1.6,.3), h*h)*a*(.5+hot*.55), a*.3); }`,
    })
    for (const side of [-1, 1]) {
      const g = new T.PlaneGeometry(1, 1, 6, 12)
      const flat = g.attributes.uv
      const cape = new Float32Array(flat.count * 2)
      const uv = new Float32Array(flat.count * 2)
      for (let i = 0; i < flat.count; i++) {
        cape.set([flat.getX(i), 1 - flat.getY(i)], i * 2)
        uv.set([flat.getX(i) * 0.5, flat.getY(i) * 1.1], i * 2)
      }
      g.setAttribute('cape', new T.BufferAttribute(cape, 2))
      g.setAttribute('uv', new T.BufferAttribute(uv, 2))
      g.setAttribute('wear', new T.BufferAttribute(new Float32Array(flat.count), 1))
      const mesh = new T.Mesh(g, burning)
      mesh.castShadow = true
      const fire = new T.Mesh(g, flame)
      mesh.frustumCulled = fire.frustumCulled = false
      fire.renderOrder = 4
      inner.add(mesh, fire)
      this.capes.push({ mesh, at: g.attributes.position as T.BufferAttribute, side })
    }
  }

  get tall() {
    this.root.updateMatrixWorld(true)
    const box = new T.Box3()
    for (const o of [this.torso, this.head, ...this.feet]) box.expandByObject(o)
    return box.max.y - this.root.position.y
  }

  /** 傷み。ダメージが増えると、装甲がひび割れて中の火がのぞく */
  hurt(damage: number) {
    this.live.damage.value = Math.max(0, Math.min(1, (damage - 25) / 115))
  }

  shine(on: boolean, color = '#ffffff', alarm = 0) {
    const f = this.live.flash.value
    if (on) {
      const c = new T.Color(color)
      f.set(c.r, c.g, c.b, 0.85)
    }
    else f.set(1, 0.05, 0.02, alarm * 0.75)
  }

  ghost(opacity: number, color = HOT) {
    const m = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    this.root.traverse((o) => {
      const mesh = o as T.Mesh
      if (mesh.isMesh) Object.assign(mesh, { material: m, castShadow: false })
    })
  }

  set(pose: Pose) {
    const { time = 0, run = 0, air = false, crouch = 0, hurt = false, power = 0 } = pose
    const b = BUILD.guren
    this.live.hot.value = 0.75 + power * 0.7 + Math.sin(time / 9) * 0.12
    const breath = run || air ? 0 : Math.sin(time / 18) * 1.2
    const hip = 38 - crouch + (run ? Math.abs(Math.sin(run)) * 3 : 0)
    const neck = hip + 32 - breath
    const lean = run ? 7 : crouch ? 5 : hurt ? -6 : 2
    this.body.rotation.z = -(pose.tilt ?? 0)
    this.torso.position.set(lean * 0.4, hip, 0)
    this.torso.rotation.z = -lean / 40
    this.hips.position.set(0, hip, 0)
    this.head.position.set(lean + 6, neck + 16, 0)
    this.head.rotation.set(0, -0.22, hurt ? 0.3 : run ? -0.08 : 0)
    this.eyes.visible = !hurt || Math.floor(time / 3) % 2 === 0

    const z = 10.5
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
      A.set(side * 3.6, hip - 8, side * z)
      B.set(x, y + 6, side * (z + 2))
      M.addVectors(A, B).multiplyScalar(0.5)
      M.x += 7
      this.legs[i][0].span(A, M, 16)
      this.legs[i][1].span(B, M, 15)
      this.knees[i].position.copy(M)
      this.feet[i].position.set(x + 3, y, side * (z + 2))
      this.feet[i].rotation.z = run ? -Math.max(0, Math.cos(run) * side) * 0.4 : 0
    })

    const hx = 17 + lean + (pose.reach ?? 0)
    const hy = neck - 17 - crouch * 0.3
    const angle = -((pose.weapon ?? REST.guren) * Math.PI) / 180
    const front = b.shoulder * 0.55
    this.weapon.position.set(hx, hy, front)
    this.weapon.rotation.z = angle
    const arm = (i: number, side: number, x: number, y: number, bend: number) => {
      A.set(lean, neck - 5, side * 19)
      B.set(x, y, front)
      M.addVectors(A, B).multiplyScalar(0.5)
      M.x += bend
      M.z += side * 5
      M.y -= 3
      this.arms[i][0].span(A, M, 13)
      this.arms[i][1].span(B, M, 14)
      this.hands[i].position.set(x, y, front)
      this.hands[i].rotation.z = angle
    }
    arm(0, 1, hx, hy, 3)
    arm(1, -1, hx - Math.cos(angle) * 15, hy - Math.sin(angle) * 15, -3)

    // マントは、動くほどうしろへ流れる
    const blow = run ? 1 : air ? 0.75 : 0.24
    for (const { at, side, mesh } of this.capes) {
      for (let j = 0; j <= 12; j++)
        for (let i = 0; i <= 6; i++) {
          const [k, u] = [j / 12, i / 6]
          const wave = Math.sin(time / 8 - k * 4.4 + u * 1.7 + side) * 4.6 * k + Math.sin(time / 5 - k * 7 + u * 3) * 1.8 * k
          const fall = 62 * k * (1 - blow * 0.42)
          at.setXYZ(j * 7 + i, lean - 13 - k * (13 + blow * 48) + wave - Math.sin(u * Math.PI) * 3.5, neck - 3 - fall + Math.sin(time / 7 + u * 4 + k * 3) * 1.6 * k, side * (10 + u * (13 + k * 17) + k * 3) + wave * 0.25)
        }
      at.needsUpdate = true
      mesh.geometry.computeVertexNormals()
    }
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as T.Mesh
      m.geometry?.dispose()
      if (m.material instanceof T.Material) m.material.dispose()
    })
  }
}
