// 時雨：から傘の弓武者。背中の光の大傘が、ためるほど大きく開く。顔は1つ目
import * as T from 'three'
import { drum, lathe, lit, live, Parts, pipe, slab, stuff, wrap, type Live } from './look3d'
import { ember, group, Machine, mats, Rod, Sheet, veil, type Arm, type Joints } from './rig3d'
import type { Skin } from './warriors'

const metals = (s: Skin, l: Live) => {
  const g = new T.Color(s.glow)
  return {
    ...mats(l, s.main, s.glow, s.light, 0.3, 2.5),
    paper: stuff('cloth', { tint: '#' + new T.Color(s.main).lerp(new T.Color('#0c0818'), 0.12).getHexString(), edge: 0.6, live: l, normal: 1.4, metal: 0, rough: 0.62 }),
    water: ember(l, [g.r * 0.1, g.g * 0.2, g.b * 0.45], [g.r * 1.5, g.g * 1.8, g.b * 2.1]),
    light: veil(l, s.glow, 0.85),
  }
}
type Mats = ReturnType<typeof metals>

/** 折りたたんだ傘のような、ひだのある円すい */
function pleats(points: number[][], folds: number, deep: number, size = 60) {
  const n = folds * 2
  const g = new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), n)
  const p = g.attributes.position
  const w = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const seg = Math.floor(i / points.length)
    const k = seg % 2 ? 1 - deep : 1
    p.setX(i, p.getX(i) * k)
    p.setZ(i, p.getZ(i) * k)
    w[i] = seg % 2 ? 0 : 0.55
  }
  const flat = g.toNonIndexed()
  const wear = new Float32Array(flat.attributes.position.count)
  const index = g.index!
  for (let i = 0; i < wear.length; i++) wear[i] = w[index.getX(i)]
  flat.computeVertexNormals()
  flat.setAttribute('wear', new T.BufferAttribute(wear, 1))
  return wrap(flat, size)
}

/** 機械じかけの大弓。弦と矢は光 */
export function bow(s: Skin, l: Live = live(), m: Mats = metals(s, l)): Arm {
  const g = new T.Group()
  const p = new Parts()
  p.put(slab(9, 30, 8), m.dark, 8, 0, 0)
  p.put(slab(5, 18, 9), m.cloth, 9, 0, 0)
  for (const k of [-1, 1]) {
    p.put(pipe([[8, k * 12, 0], [14, k * 20, 0], [12, k * 32, 0], [4, k * 45, 0], [-9, k * 56, 0]], 3.6, 20), m.armor)
    p.put(pipe([[13, k * 14, 0], [20, k * 24, 0], [16, k * 37, 0], [5, k * 48, 0]], 1.5, 16), m.steel)
    p.put(drum(6, 6, 6, 14), m.steel, -8, k * 54, 0, Math.PI / 2, 0, 0)
    p.put(drum(4, 4, 7.4, 12), m.glow, -8, k * 54, 0, Math.PI / 2, 0, 0)
    p.put(slab(12, 5, 7), m.dark, 12, k * 23, 0, 0, 0, k * 0.4)
    p.put(slab(7, 2, 7.6), m.glow, 13, k * 23, 0, 0, 0, k * 0.4)
  }
  p.into(g)
  const string = new T.Mesh(new T.BufferGeometry(), lit(s.glow, 2.6))
  string.geometry.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(12 * 3), 3))
  string.frustumCulled = false
  g.add(string)
  const arrow = group((q) => {
    q.put(drum(1.5, 1.5, 62, 6), m.glow, 14, 0, 0, 0, 0, Math.PI / 2)
    q.put(lathe([[0.1, 13], [5.5, -4, 1], [2, -7, 1]], 4), m.steel, 50, 0, 0, 0, 0, -Math.PI / 2)
    q.put(slab(16, 8, 0.8, 0.5), m.glow, -12, 0, 0)
  }, g)
  const quad = (o: number, a: number[], b: number[], w: number) => {
    const at = string.geometry.attributes.position as T.BufferAttribute
    const c = [[a[0], a[1], -w], [b[0], b[1], -w], [b[0], b[1], w], [a[0], a[1], -w], [b[0], b[1], w], [a[0], a[1], w]]
    c.forEach((v, i) => at.setXYZ(o + i, v[0], v[1], v[2]))
    at.needsUpdate = true
  }
  const update = (power: number) => {
    const x = -12 - power * 18
    quad(0, [-9, 54], [x, 0], 0.9)
    quad(6, [x, 0], [-9, -54], 0.9)
    arrow.visible = power > 0
    arrow.position.x = -power * 14
  }
  update(0)
  return { group: g, update }
}

export class Shigure3D extends Machine {
  private canopy = new T.Group()
  private skirt = new T.Group()
  private open = 0.5
  private last = 0
  private tails: Sheet[] = []

  constructor(s: Skin) {
    super('shigure')
    const l = this.live
    const m = metals(s, l)
    this.top = 128
    this.skull = [5, 15, -0.24]

    // ── 胴：細い軸と、水をためた透明な筒
    const p = new Parts()
    p.put(drum(7, 8.5, 32, 16), m.dark, 0, 14, 0)
    p.put(wrap(new T.CylinderGeometry(6.4, 6.4, 15, 16, 1, true)), m.water, 5.5, 14, 0)
    for (const y of [6, 14, 22]) p.put(lathe([[7, -1, 1], [8.4, -1, 1], [8.4, 1, 1], [7, 1, 1]], 16), m.steel, 5, y, 0)
    // 傘を重ねた胸当てとえり
    p.put(pleats([[11, 33], [18, 24], [21, 19]], 9, 0.13), m.armor, 0, 0, 0, 0, 0, 0, [0.8, 1, 1.04])
    p.put(pleats([[13, 17], [16, 9], [18, 4]], 9, 0.13), m.armor, 0, -1, 0, 0, 0, 0, [0.8, 1, 0.9])
    p.put(drum(7.5, 9, 7, 14), m.dark, 1, 33, 0)
    for (const z of [-1, 1]) {
      // 肩：小さな傘を、非対称に
      const k = z > 0 ? 1 : 0.74
      p.put(pleats([[1, 11], [10, 6], [17, -3]], 8, 0.12), m.armor, 0, 25, z * 18, z * 0.55, 0, 0, k)
      p.put(drum(2.4, 2.4, 8, 8), m.steel, 0, 35 * (0.6 + k * 0.4), z * 24, z * 0.55, 0, 0)
      p.put(pipe([[-8, 28, z * 5], [-15, 18, z * 13], [-9, 6, z * 14], [2, 3, z * 10]], 1.6, 18), m.steel)
    }
    // 矢筒。腰の後ろに、ななめに下がる
    p.put(drum(6, 5, 34, 12), m.dark, -14, 6, 9, 0.5, 0, 0.5)
    for (let i = 0; i < 4; i++) p.put(drum(0.9, 0.9, 14, 6), m.glow, -22 + (i % 2) * 3, 24, 18 + (i >> 1) * 3, 0.5, 0, 0.5)
    // 傘の柄を支える腕
    p.put(drum(4.5, 4.5, 14, 12), m.dark, -12, 24, 0, Math.PI / 2, 0, 0)
    p.into(this.torso)
    this.spout(-18, 30, 0)

    // ── 背中の大傘。骨は鉄、面は立体映像の光
    const frame = new T.Group()
    frame.position.set(-13, 22, 0)
    frame.rotation.z = 0.62
    const q = new Parts()
    q.put(drum(2.2, 2.2, 74, 10), m.steel, 0, 32, 0)
    q.put(drum(4, 4, 7, 10), m.dark, 0, 44, 0)
    q.put(lathe([[0.1, 12], [2, 8, 1], [4.6, 0, 1], [3, -3, 1]], 10), m.dark, 0, 72, 0)
    q.put(pipe([[0, -5, 0], [1, -13, 0], [7, -16, 0], [10, -10, 0]], 2.4, 12), m.armor)
    q.into(frame)
    const n = 12
    const R = 60
    const ribs = new Parts()
    const [at, edge]: number[][] = [[], []]
    const point = (i: number, k: number) => {
      const a = ((i % n) / n) * Math.PI * 2
      const r = k * R
      return [Math.cos(a) * r, -26 * k ** 1.7, Math.sin(a) * r]
    }
    const mid = (i: number, k: number) => {
      const a = ((i + 0.5) / n) * Math.PI * 2
      const r = k * R * 0.93
      return [Math.cos(a) * r, -26 * k ** 1.7 + 2.4 * k, Math.sin(a) * r]
    }
    for (let i = 0; i < n; i++) {
      ribs.put(pipe([point(i, 0.03), point(i, 0.4), point(i, 0.72), point(i, 1.03)], 1.15, 8), m.steel)
      for (let j = 0; j < 4; j++) {
        const [a, b] = [0.06 + (j / 4) * 0.92, 0.06 + ((j + 1) / 4) * 0.92]
        for (const [u, v] of [[point, mid], [mid, point]] as const) {
          const k = u === mid ? i + 1 : i
          const f = (g: typeof point, q: number) => g(g === mid ? i : g === point && u === mid ? k : i, q)
          at.push(...f(u, a), ...f(v, a), ...f(v, b), ...f(u, a), ...f(v, b), ...f(u, b))
        }
      }
      const [a, b, c] = [point(i, 0.985), mid(i, 0.985), point(i + 1, 0.985)]
      for (const [u, v] of [[a, b], [b, c]]) edge.push(...u, ...v, v[0], v[1] - 2.2, v[2], ...u, v[0], v[1] - 2.2, v[2], u[0], u[1] - 2.2, u[2])
    }
    const geo = (v: number[]) => {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
      g.computeVertexNormals()
      return g
    }
    ribs.into(this.canopy)
    // 蛇の目の輪だけは、和紙の布
    const paper = at.filter((_, i) => Math.floor(i / 18) % 4 === 2)
    const film = new T.Mesh(geo(at), m.light)
    film.renderOrder = 3
    this.canopy.add(film, new T.Mesh(wrap(geo(paper)), m.paper), new T.Mesh(geo(edge), m.glow))
    this.canopy.position.y = 70
    frame.add(this.canopy)
    this.torso.add(frame)

    // ── 腰：たたんだ傘のような、長いひだの袴
    const k = new Parts()
    k.put(pleats([[8, 3], [14, -4], [19, -17], [25, -31], [29, -41]], 13, 0.2), m.paper)
    k.put(pleats([[9, 4], [16, -4], [20, -14]], 11, 0.15), m.armor, 0, 0.6, 0)
    k.put(pleats([[29.4, -39.6], [30.2, -42]], 13, 0.2), m.glow)
    k.put(drum(9, 10, 6, 16), m.dark, 0, 2, 0)
    k.into(this.skirt)
    this.hips.add(this.skirt)

    // ── 頭：骨の見える、すぼめた傘。1つ目
    const h = new Parts()
    h.put(wrap(new T.SphereGeometry(11.5, 20, 16)), m.dark, 0, 0, 0, 0, 0, 0, [1, 1.08, 0.94])
    h.put(slab(8, 7, 14, 0.7), m.dark, 7, -8, 0)
    h.put(pleats([[0.6, 34], [5, 28], [11, 17], [18, 8], [25, 1]], 12, 0.12), m.paper, -1, 3, 0)
    h.put(pleats([[25, 1.4], [25.8, -0.6]], 12, 0.12), m.glow, -1, 3, 0)
    h.put(lathe([[1.6, 42, 1], [2.6, 38, 1], [2.6, 34, 1], [5, 33, 1], [5.4, 29, 1]], 12), m.steel, -1, 3, 0)
    h.put(lathe([[6.4, -1, 1], [9.4, -1, 1], [9, 2.6, 1], [6.6, 2.6, 1]], 20), m.steel, 9.6, -0.6, 0, 0, 0, -Math.PI / 2)
    h.into(this.head)
    const e = new Parts()
    const eye = lit(s.glow, 3)
    e.put(wrap(new T.SphereGeometry(6.4, 16, 12)), eye, 9.4, -0.6, 0, 0, 0, 0, [0.6, 1, 1])
    e.put(slab(2, 9, 2), m.dark, 13.2, -0.6, 0)
    e.into(this.eyes)

    // ── 手足：細い軸。足は高いげた
    const legs = [1, -1].map(() => ({
      thigh: new Rod(this.inner, 18, (r) => r.put(drum(3.6, 4, 19, 10), m.dark)),
      shin: new Rod(this.inner, 18, (r) => r.put(drum(3, 3, 19, 10), m.steel).put(slab(7, 14, 7), m.armor, 1, 0, 0)),
      knee: group((r) => r.put(drum(4, 4, 8, 10), m.dark, 0, 0, 0, Math.PI / 2, 0, 0), this.inner),
      foot: group((r) => r.put(slab(23, 3.4, 12), m.armor, 1, 3, 0).put(slab(3.4, 7, 12), m.dark, -5, -0.8, 0).put(slab(3.4, 7, 12), m.dark, 7, -0.8, 0).put(slab(12, 4, 7), m.dark, 1, 6, 0), this.inner),
    }))
    const arms = [1, -1].map((side) => ({
      upper: new Rod(this.inner, 16, (r) => r.put(drum(3.2, 3.6, 17, 10), m.dark).put(drum(1, 1, 16, 6), m.steel, 0, 0, side * 4)),
      lower: new Rod(this.inner, 16, (r) => r.put(drum(2.9, 2.9, 17, 10), m.dark).put(pleats([[4, 8], [6, 2], [9.4, -7]], 7, 0.16), m.paper)),
      hand: group((f) => {
        f.put(slab(7, 7, 6), m.dark)
        for (let i = 0; i < 3; i++) f.put(slab(1.8, 7, 2.2), m.steel, -2.4 + i * 2.4, -1, 3.6)
      }, this.inner),
    }))
    this.limbs = { legs: { hipZ: 6, drop: 8, footZ: 10, bend: 4, parts: legs }, arms: { z: 18, y: 5, bend: 4, parts: arms } }
    this.weapon = bow(s, l, m)
    this.inner.add(this.weapon.group)
    for (let i = 0; i < 2; i++) this.tails.push(new Sheet(this.inner, m.cloth, 2, 10))
  }

  protected extra({ time, power, run, air, hip, lean, blow, hurt }: Joints) {
    // 傘：走るとすぼみ、跳ぶ・ためると大きく開く
    const want = this.unfold ?? (hurt ? 0.3 : power > 0 ? 0.75 + power * 0.4 : air ? 1.05 : run ? 0.5 : 0.8 + Math.sin(time / 26) * 0.06)
    const step = Math.max(0, Math.min(4, time - this.last))
    this.last = time
    this.open += (want - this.open) * (1 - 0.84 ** step)
    if ((!step && time === 0) || this.unfold !== undefined) this.open = want
    this.canopy.scale.set(this.open, 1.75 - this.open * 0.72, this.open)
    this.canopy.rotation.y = time * 0.006
    this.skirt.rotation.z = run ? 0.24 : Math.sin(time / 14) * 0.03
    this.tails.forEach((c, n) => {
      const side = n ? 1 : -1
      c.set((k, u, v) => {
        const wave = Math.sin(time / 7 - k * 5 + n) * 6 * k
        v.set(lean - 13 - k * (12 + blow * 44), hip + 4 - k * 44 * (1 - blow * 0.6) + wave * 0.5, side * (5 + k * 9) + (u - 0.5) * 11 + wave * 0.4)
      })
    })
  }
}
