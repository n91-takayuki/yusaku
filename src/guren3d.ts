// 紅蓮：やかんの体を持つ、機械じかけの武者。背中に炉と2本の煙突、頭の上に大きなつる
import * as T from 'three'
import { clock, drum, lathe, lit, live, Parts, picture, pipe, slab, stuff, wrap, type Live } from './look3d'
import { burning, ember, group, Machine, mats, Rod, Sheet, type Arm, type Joints } from './rig3d'
import type { Skin } from './warriors'

const fire = (l: Live) => ember(l, [0.5, 0.03, 0], [3.2, 1, 0.13])
const metals = (s: Skin, l: Live) => ({ ...mats(l, s.main, '#ff5a14', '#6a1a20', 0.3), hot: fire(l) })
type Mats = ReturnType<typeof metals>

/** 大太刀。手の位置が原点、+x が先端 */
export function odachi(s: Skin, l: Live = live(), m: Mats = metals(s, l)): Arm {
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
gl_FragColor = vec4(mix(vec3(.9,.09,.01), vec3(3.1,1.15,.2), clamp(e*.75+n*.45,0.,1.))*(.6+hot*.65),1.); }`,
  })
  p.put(wrap(make(heat)), edge)
  // 鍔、柄、刀身を熱する小さな機関
  p.put(lathe([[0.1, -2], [10, -2, 1], [12, -1, 1], [12, 1, 1], [10, 2, 1], [0.1, 2]], 8), m.dark, 5, 0, 0, 0, 0, Math.PI / 2)
  p.put(slab(20, 7, 6.4), m.dark, 19, 6, 0, 0, 0, 0.03)
  p.put(slab(13, 2.2, 7), m.glow, 19, 6, 0)
  p.put(pipe([[28, 8, 0], [40, 9, 0], [54, 9.4, 0]], 1.4), m.steel)
  p.put(drum(4, 4.4, 34, 10), m.cloth, -13, 0, 0, 0, 0, Math.PI / 2)
  for (let i = 0; i < 5; i++) p.put(drum(4.9, 4.9, 2.2, 10), m.dark, -2 - i * 6, 0, 0, 0, 0, Math.PI / 2)
  p.put(drum(6, 6, 6, 10), m.steel, -31, 0, 0, 0, 0, Math.PI / 2)
  p.into(g)
  return { group: g, update() {} }
}

export class Guren3D extends Machine {
  private capes: Sheet[] = []

  constructor(s: Skin) {
    super('guren')
    const l = this.live
    const m = metals(s, l)
    this.top = 126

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
    this.spout(12.5, 60, -50)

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
      this.spout(-45, 73, z * 23)
      // 炉と胴をつなぐ管
      p.put(pipe([[-30, 26, z * 12], [-22, 32, z * 22], [-8, 30, z * 25], [2, 22, z * 25]], 2.1, 22), m.steel)
      p.put(pipe([[-28, 6, z * 13], [-18, 1, z * 21], [-4, 4, z * 22]], 1.7, 18), m.dark)
    }
    // ── 肩当て：右だけ大きい3枚重ね。左は注ぎ口に場所をゆずる
    for (let i = 0; i < 3; i++) p.put(plate(-0.95, 1.9, 0.5, 1.25, 17 - i * 0.6), i % 2 ? m.dark : m.armor, 1, 20 - i * 6.5, 23 + i * 2.6, 0.25 + i * 0.2)
    p.put(plate(Math.PI - 0.8, 1.6, 0.5, 1.2, 14), m.dark, -2, 20, -22, -0.35)
    for (const z of [-1, 1]) p.put(wrap(new T.SphereGeometry(7.4, 16, 12)), m.dark, 1, 27, z * 19)
    p.into(this.torso)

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

    // ── 手足：黒い軸と、赤い外装
    const legs = [1, -1].map((side) => ({
      thigh: new Rod(this.inner, 16, (r) => r.put(drum(6, 6.6, 16), m.dark).put(slab(11, 12, 6), m.armor, 2.4, 1, side * 4).put(drum(1.5, 1.5, 16, 8), m.steel, -6, 0, 0)),
      shin: new Rod(this.inner, 15, (r) => r.put(drum(4.2, 4.2, 18), m.dark).put(lathe([[7, 7, 1], [8.4, 5.6, 0.7], [8, 0], [10.6, -7, 0.7], [9.4, -8, 1]], 14), m.armor).put(drum(1.4, 1.4, 14, 8), m.steel, -8.5, 1, 0)),
      knee: group((r) => r.put(drum(5.6, 5.6, 14, 14), m.dark, 0, 0, 0, Math.PI / 2, 0, 0).put(slab(4, 9, 9.6), m.armor, 5.6, 0, 0), this.inner),
      foot: group((r) => r.put(slab(25, 7, 14.5), m.armor, 1, 1, 0).put(slab(27, 3.4, 16), m.dark, 1, -2.6, 0).put(slab(9, 6, 5.4), m.dark, 14.4, 0, 4).put(slab(9, 6, 5.4), m.dark, 14.4, 0, -4).put(drum(5, 5, 12, 12), m.dark, -3, 5, 0, Math.PI / 2, 0, 0), this.inner),
    }))
    const arms = [1, -1].map((side) => ({
      upper: new Rod(this.inner, 13, (r) => r.put(drum(4.6, 5, 13), m.dark).put(drum(1.3, 1.3, 13, 8), m.steel, 0, 0, side * 5.4)),
      lower: new Rod(this.inner, 14, (r) => r.put(drum(4, 4, 14), m.dark).put(lathe([[6, 7, 1], [6.6, 6, 0.8], [8.6, -4, 0.3], [8.8, -6, 1], [7, -6.8, 1]], 14), m.armor).put(slab(3, 9, 5), m.glow, 0, 0, side * 6.2, 0, 0, 0, [0.6, 0.7, 0.9])),
      hand: group((f) => {
        f.put(slab(9, 9, 8), m.dark).put(slab(6, 4, 9), m.armor, 0, 5, 0)
        for (let i = 0; i < 4; i++) f.put(slab(2.2, 8, 3), m.steel, -3.6 + i * 2.5, -1, 4.8)
      }, this.inner),
    }))
    this.limbs = { legs: { hipZ: 10.5, drop: 8, footZ: 12.5, bend: 7, parts: legs }, arms: { z: 19, y: 5, bend: 3, parts: arms } }
    this.weapon = odachi(s, l, m)
    this.inner.add(this.weapon.group)
    // ── 炎のマント：炉の左右に分かれ、すそから燃える
    const [cloth, over] = burning(l, '#7a2026', '#ff8226')
    for (let i = 0; i < 2; i++) this.capes.push(new Sheet(this.inner, cloth, 6, 12, over))
  }

  protected extra({ time, neck, lean, blow }: Joints) {
    // マントは、動くほどうしろへ流れる
    this.capes.forEach((c, n) => {
      const side = n ? 1 : -1
      c.set((k, u, v) => {
        const wave = Math.sin(time / 8 - k * 4.4 + u * 1.7 + side) * 4.6 * k + Math.sin(time / 5 - k * 7 + u * 3) * 1.8 * k
        v.set(lean - 13 - k * (13 + blow * 48) + wave - Math.sin(u * Math.PI) * 3.5, neck - 3 - 62 * k * (1 - blow * 0.42) + Math.sin(time / 7 + u * 4 + k * 3) * 1.6 * k, side * (8 + u * (18 + k * 20) + k * 3) + wave * 0.25)
      })
    })
  }
}
