// 幽玄：提灯の亡霊武者。足はなく、すそが鬼火になって消える。背中に、宙に浮く提灯の列
import * as T from 'three'
import { drum, lathe, lit, live, Parts, pipe, slab, wrap, type Live } from './look3d'
import { burning, ember, group, Machine, mats, Rod, Sheet, veil, type Arm, type Joints } from './rig3d'
import type { Skin } from './warriors'

const metals = (s: Skin, l: Live) => {
  const g = new T.Color(s.glow)
  return {
    ...mats(l, s.main, s.glow, '#' + new T.Color(s.main).lerp(new T.Color('#1a1026'), 0.3).getHexString(), 0.25, 2.2),
    flame: ember(l, [g.r * 0.05, g.g * 0.07, g.b * 0.06], [g.r * 1.25, g.g * 1.3, g.b * 0.7]),
    ghost: veil(l, s.glow, 0.5, 0.15),
  }
}
type Mats = ReturnType<typeof metals>

/** 提灯：黒い鉄のふた、ひだの骨、中の鬼火。r は太さ、h は高さ */
function lantern(p: Parts, m: Mats, r: number, h: number, y = 0, folds = 6) {
  const side = (k: number) => r * (0.62 + 0.38 * Math.sin(Math.PI * k) ** 0.7)
  const skin: number[][] = []
  for (let i = 0; i <= folds * 2; i++) {
    const k = i / (folds * 2)
    skin.push([side(k) * (i % 2 ? 1 : 0.93), (k - 0.5) * h])
  }
  p.put(lathe(skin, 20), m.flame, 0, y, 0)
  for (let i = 0; i < folds; i++) {
    const k = (i * 2 + 1) / (folds * 2)
    const q = side(k) + r * 0.02
    const t = r * 0.035
    p.put(lathe([[q - t, -t], [q + t, -t, 1], [q + t, t, 1], [q - t, t]], 20), m.dark, 0, y + (k - 0.5) * h, 0)
  }
  for (const k of [-1, 1]) p.put(lathe([[r * 0.3, -h * 0.05, 1], [r * 0.72, -h * 0.05, 1], [r * 0.74, h * 0.05, 1], [r * 0.3, h * 0.06, 1]], 16), m.armor, 0, y + k * h * 0.53, 0)
}

/** 鎖鎌。power で、分銅の提灯が先まで伸びる */
export function sickle(s: Skin, l: Live = live(), m: Mats = metals(s, l)): Arm {
  const g = new T.Group()
  const p = new Parts()
  p.put(drum(4, 4.4, 46, 10), m.cloth, -8, 0, 0, 0, 0, Math.PI / 2)
  for (const x of [-30, -18, -4, 12]) p.put(drum(5.4, 5.4, 4, 10), m.steel, x, 0, 0, 0, 0, Math.PI / 2)
  p.put(slab(16, 14, 8), m.dark, 17, 3, 0)
  // 欠けのある、厚い鎌の刃
  const at = (outer: boolean, k: number) => {
    const a = 0.1 + k * 1.75
    const r = outer ? 41 : 41 - 15 * (1 - k) ** 0.7 - 1
    return [58 - Math.cos(a - 0.35) * r, 6 + Math.sin(a - 0.35) * r + (outer ? 3 : 0)]
  }
  const [blade, heat]: number[][] = [[], []]
  const n = 14
  const put = (list: number[], a: number[], b: number[], c: number[], d: number[], w: number[]) => {
    for (const z of [-1, 1]) {
      const v = [a, b, c, d].map((q, i) => [q[0], q[1], z * w[i]])
      list.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3])
    }
  }
  const mix = (a: number[], b: number[], k: number) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
  for (let i = 0; i < n; i++) {
    const [k, q] = [i / n, (i + 1) / n]
    const [a, b, c, d] = [at(true, k), at(true, q), at(false, q), at(false, k)]
    const [e, f] = [mix(a, d, 0.72), mix(b, c, 0.72)]
    put(blade, a, b, f, e, [1.2, 1.2, 1, 1])
    put(heat, e, f, c, d, [1, 1, 0.1, 0.1])
  }
  const geo = (v: number[]) => {
    const o = new T.BufferGeometry()
    o.setAttribute('position', new T.Float32BufferAttribute(v, 3))
    o.computeVertexNormals()
    return wrap(o, 70)
  }
  p.put(geo(blade), m.steel).put(geo(heat), m.glow)
  p.into(g)
  const links = new T.InstancedMesh(new T.TorusGeometry(4, 1.5, 6, 10), lit(s.glow, 0.9), 22)
  links.frustumCulled = false
  const lamp = group((q) => lantern(q, m, 10, 20, 0, 4), g)
  lamp.rotation.z = Math.PI / 2
  g.add(links)
  const matrix = new T.Matrix4()
  const update = (power: number, time: number) => {
    const far = 34 + power * 175
    let i = 0
    for (let x = 14; x < far && i < 22; x += 9.5) {
      matrix.makeRotationX(i % 2 ? Math.PI / 2 : 0)
      matrix.setPosition(x, Math.sin(x / 22 + time / 4) * (power ? 5 : 9), Math.cos(x / 25 + time / 5) * 5)
      links.setMatrixAt(i++, matrix)
    }
    links.count = i
    links.instanceMatrix.needsUpdate = true
    lamp.position.set(far, power ? 0 : -10, 0)
  }
  update(0, 0)
  return { group: g, update }
}

export class Yugen3D extends Machine {
  private row: T.Group[] = []
  private chain: T.InstancedMesh
  private hem: Sheet[] = []
  private jaw: T.Group
  private mat = new T.Matrix4()

  constructor(s: Skin) {
    super('yugen')
    const l = this.live
    const m = metals(s, l)
    this.top = 132
    this.skull = [6, 17, -0.24]

    // ── 胴：鉄の骨の提灯。中で鬼火がゆれる
    const p = new Parts()
    lantern(p, m, 19, 38, 15, 7)
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + 0.5
      const c = (r: number, y: number) => [Math.cos(a) * r, y, Math.sin(a) * r]
      p.put(pipe([c(13, -5), c(20.5, 6), c(21.5, 16), c(20, 26), c(12, 35)], 1.5, 14), m.steel)
    }
    p.put(drum(8, 11, 7, 14), m.dark, 1, 36, 0)
    for (const z of [-1, 1]) {
      // 肩：割れた提灯の鉄ぶたを、低く重ねる
      for (let i = 0; i < 3; i++) p.put(lathe([[5 + i * 4, 9 - i * 5, 1], [13 + i * 3.4, 3 - i * 5, 0.5], [16 + i * 3.4, -2 - i * 5, 1]], 14, 60, z > 0 ? -1.9 : 1.24, 3.8), i % 2 ? m.dark : m.armor, 0, 29, z * 17, z * 0.25)
      p.put(pipe([[-8, 34, z * 8], [-19, 24, z * 15], [-13, 8, z * 18], [4, 2, z * 17]], 1.5, 18), m.dark)
    }
    // 首から下がる、注連縄のような鎖と札
    for (const z of [-7, 0, 7]) p.put(slab(1.4, 15, 5.4), m.cloth, 20.4 - Math.abs(z) * 0.2, 11, z, 0, 0, 0.04)
    p.put(pipe([[12, 32, -13], [21, 21, -8], [22, 19, 0], [21, 21, 8], [12, 32, 13]], 2, 20), m.steel)
    // 背中の、提灯の列を支える輪の軸
    p.put(drum(6, 8, 9, 14), m.dark, -21, 24, 0, 0, 0, Math.PI / 2)
    p.put(drum(4, 4, 11, 12), m.glow, -22, 24, 0, 0, 0, Math.PI / 2)
    p.into(this.torso)

    // ── 背中に浮く、7つの提灯
    for (let i = 0; i < 7; i++) {
      const o = group((q) => {
        lantern(q, m, i % 2 ? 9.5 : 11.5, i % 2 ? 19 : 24, 0, 4)
        q.put(drum(0.8, 0.8, 7, 6), m.steel, 0, 15, 0)
        q.put(slab(1, 11, 2.4), m.cloth, 0, -18, 0)
      }, this.torso)
      this.row.push(o)
      this.spouts.push(o)
    }
    this.chain = new T.InstancedMesh(new T.TorusGeometry(2, 0.7, 5, 8), lit(s.glow, 0.8), 54)
    this.chain.frustumCulled = false
    this.torso.add(this.chain)

    // ── 腰：鉄の輪だけ。下は何もない
    const q = new Parts()
    q.put(lathe([[13, -2, 1], [18, -2, 1], [18, 3, 1], [13, 4, 1]], 24), m.armor, 0, -5, 0)
    q.put(wrap(new T.SphereGeometry(9, 14, 10)), m.flame, 0, -8, 0, 0, 0, 0, [1, 1.3, 1])
    q.into(this.hips)
    const tail = new T.Mesh(new T.LatheGeometry([[11, 0], [12, -10], [8, -24], [3, -38], [0.1, -46]].map(([x, y]) => new T.Vector2(x, y)), 16), m.ghost)
    tail.renderOrder = 3
    this.hips.add(tail)

    // ── 頭：大きく裂けた口の提灯
    const h = new Parts()
    const shell = (from: number, long: number) => new T.SphereGeometry(18, 22, 8, 0, Math.PI * 2, from, long)
    h.put(wrap(shell(0.3, 1.05)), m.armor, 0, 2, 0, 0, 0, 0, [1, 1.16, 1])
    for (const [a, r] of [[0.62, 11], [0.95, 15], [1.28, 17.6]]) h.put(lathe([[r - 0.6, -0.8], [r + 1, -0.7, 1], [r + 1, 0.7, 1], [r - 0.6, 0.8]], 24), m.dark, 0, 2 + Math.cos(a) * 20.9, 0)
    h.put(lathe([[5, 0, 1], [9, 0, 1], [9, 4, 1], [6, 6, 1], [0.1, 6]], 16), m.dark, 0, 21, 0)
    h.put(pipe([[0, 26, -5], [0, 34, -4], [0, 36, 0], [0, 34, 4], [0, 26, 5]], 1.5, 14), m.steel)
    h.put(wrap(new T.SphereGeometry(13.6, 18, 12)), m.flame, 0, -2, 0)
    // 目の上の、ひさし
    h.put(slab(7, 3.4, 26, 1), m.dark, 14.5, 12, 0, 0, 0, -0.3)
    for (let i = -3; i <= 3; i++) h.put(lathe([[0.1, -5.4], [2.4, 1.4, 1]], 4), m.steel, Math.cos(i * 0.34) * 16.8, 0.5, Math.sin(i * 0.34) * 16.8)
    h.into(this.head)
    this.jaw = group((j) => {
      j.put(wrap(shell(1.78, 1)), m.armor, 0, 2, 0, 0, 0, 0, [1, 1.1, 1])
      j.put(lathe([[9, -2, 1], [11, -2, 1], [11, 2, 1], [9, 2, 1]], 16), m.dark, 0, -16, 0)
      for (let i = -3; i < 3; i++) j.put(lathe([[0.1, 5], [2.4, -1.6, 1]], 4), m.steel, Math.cos(i * 0.34 + 0.17) * 16.6, -3, Math.sin(i * 0.34 + 0.17) * 16.6)
    }, this.head)
    const e = new Parts()
    const eye = lit(s.glow, 3)
    for (const z of [-1, 1]) {
      // 黒いくぼみの中で光る目
      e.put(slab(3, 9, 12), m.dark, 15.2, 6.6, z * 7.4, z * 0.3, z * -0.42, 0)
      e.put(slab(3, 4, 8.6), eye, 16.4, 6.4, z * 7.6, z * 0.42, z * -0.42, 0)
    }
    e.into(this.eyes)

    // ── 腕：骨だけの細い腕に、ぼろのそで
    const arms = [1, -1].map(() => ({
      upper: new Rod(this.inner, 17, (r) => r.put(drum(2.6, 3, 18, 10), m.dark).put(lathe([[4, 8, 0.6], [6.4, 0], [8, -8, 0.8]], 10), m.cloth)),
      lower: new Rod(this.inner, 17, (r) => r.put(drum(2.4, 2.4, 18, 10), m.steel).put(lathe([[4, 4], [8, -3], [11.5, -9, 0.9]], 10), m.cloth)),
      hand: group((f) => {
        f.put(slab(7, 7, 6), m.dark)
        for (let i = 0; i < 4; i++) f.put(slab(1.7, 10, 2), m.steel, -3 + i * 2, -1.5, 3.8)
      }, this.inner),
    }))
    this.limbs = { arms: { z: 18, y: 5, bend: 4, parts: arms } }
    this.weapon = sickle(s, l, m)
    this.inner.add(this.weapon.group)
    // ── すその衣。下から鬼火になって消える
    const [cloth, over] = burning(l, '#' + new T.Color(s.main).multiplyScalar(0.85).getHexString(), s.glow, 0.78)
    for (let i = 0; i < 4; i++) this.hem.push(new Sheet(this.inner, cloth, 5, 10, over))
  }

  protected extra({ time, power, hurt, hip, lean, blow, run }: Joints) {
    this.jaw.rotation.z = -0.16 - power * 0.3 - Math.max(0, Math.sin(time / 17)) * 0.07 - (hurt ? 0.3 : 0)
    this.jaw.position.y = -power * 2.5
    // 提灯の列は、うしろの空に弧をえがく。動くと少し遅れてついてくる
    const at = (k: number) => {
      const a = (k - 3) * 0.6
      return [-30 - blow * 12 - Math.cos(a) * 5 - Math.abs(k - 3) * blow * 4, 26 + Math.cos(a) * 51 + Math.sin(time / 19 + k * 1.3) * 3.2, Math.sin(a) * 57]
    }
    this.row.forEach((o, i) => {
      const [x, y, z] = at(i)
      o.position.set(x, y, z)
      o.rotation.set(Math.sin(time / 16 + i) * 0.1, 0, 0.12 + blow * 0.3 + Math.sin(time / 21 + i * 2) * 0.08)
    })
    for (let i = 0; i < 54; i++) {
      const k = (i / 53) * 6
      const [x, y, z] = at(k)
      const sag = Math.sin((k % 1) * Math.PI) * 7
      this.mat.makeRotationX(i % 2 ? 1.57 : 0)
      this.mat.setPosition(x, y + 17 - sag, z)
      this.chain.setMatrixAt(i, this.mat)
    }
    this.chain.instanceMatrix.needsUpdate = true
    this.hem.forEach((c, n) => {
      const from = (n / 4) * Math.PI * 2 + 0.78
      c.set((k, u, v) => {
        const a = from + (u - 0.5) * 1.85
        const wave = Math.sin(time / 9 - k * 4.6 + a * 2) * 4.4 * k
        const r = (14 + Math.sin(k * 1.9) * 6) * (1 - k * 0.35 + 0.22 * k * Math.sin(u * 9 + n * 2 + time / 15))
        v.set(lean * 0.3 + Math.cos(a) * r - k * k * (6 + blow * 40) + wave, hip - 1 - k * (50 + 9 * Math.sin(n * 2.6 + u * 5)) * (1 - blow * 0.28) + (run ? k * 4 : 0), Math.sin(a) * r * 1.1 + wave * 0.5)
      })
    })
  }
}
