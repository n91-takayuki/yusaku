// 疾風：扇子の、軽い空戦武者。背中に、鉄扇を広げた2枚の翼。胸で風車が回る
import * as T from 'three'
import { drum, lathe, lit, live, Parts, pipe, slab, wrap, type Live } from './look3d'
import { group, Machine, mats, Rod, Sheet, veil, type Arm, type Joints } from './rig3d'
import type { Skin } from './warriors'

const metals = (s: Skin, l: Live) => ({ ...mats(l, s.main, s.glow, '#' + new T.Color(s.cloth).multiplyScalar(0.62).getHexString(), 0.22, 2.2), wind: veil(l, s.glow, 0.6, 0.2) })
type Mats = ReturnType<typeof metals>

/** 扇の骨1本ぶんの、先が広がった薄い鉄の板。+x が先、z が厚み */
function leaf(from: number, to: number, wide: number, thick = 1.6, cut = 0.35) {
  const s = new T.Shape()
  s.moveTo(from, -wide * 0.16)
  s.lineTo(to - wide * cut, -wide * 0.5)
  s.lineTo(to, -wide * 0.12)
  s.lineTo(to - wide * 0.1, wide * 0.5)
  s.lineTo(from, wide * 0.16)
  s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.7, bevelThickness: 0.5, bevelSegments: 1 })
  g.translate(0, 0, -thick / 2)
  return wrap(g, 60, (p) => Math.max(0, (p.x - to + wide * 0.8) / wide) * 0.8)
}
const rimOf = (to: number, wide: number) => wrap(new T.BoxGeometry(1.8, wide * 0.72, 2.8).translate(to - wide * 0.02, wide * 0.18, 0).rotateZ(0.02))

/** 鉄扇 */
export function fan(s: Skin, l: Live = live(), m: Mats = metals(s, l)): Arm {
  const g = new T.Group()
  const p = new Parts()
  for (let i = 0; i < 9; i++) {
    const a = -0.68 + (i / 8) * 1.36
    const [x, y, z] = [-8, 0, (i % 2 ? 1 : -1) * 1.1]
    p.put(leaf(6, 74, 15.5), i % 2 ? m.armor : m.dark, x, y, z, 0, 0, a)
    p.put(rimOf(74.6, 15.5), m.glow, x, y, z, 0, 0, a)
    p.put(drum(0.9, 0.9, 56, 6), m.steel, x + Math.cos(a) * 36, y + Math.sin(a) * 36, z * 2.4, 0, 0, a + Math.PI / 2)
  }
  p.put(drum(6, 6, 9, 12), m.steel, -8, 0, 0, Math.PI / 2, 0, 0)
  p.put(drum(3, 3, 10.4, 12), m.glow, -8, 0, 0, Math.PI / 2, 0, 0)
  p.into(g)
  return { group: g, update() {} }
}

export class Hayate3D extends Machine {
  private wings: { root: T.Group; blades: T.Group[]; side: number }[] = []
  private rotor = new T.Group()
  private crest: T.Group[] = []
  private second: Arm
  private scarf: Sheet[] = []
  private spread = 0.6
  private last = 0
  private turn = 0

  constructor(s: Skin) {
    super('hayate')
    const l = this.live
    const m = metals(s, l)
    this.top = 126
    this.skull = [6, 14, -0.24]

    // ── 胴：くびれた骨組みと、胸の風車
    const p = new Parts()
    p.put(drum(4.6, 6, 18, 14), m.dark, 0, 5, 0)
    for (const y of [0, 5, 10]) p.put(lathe([[5.4, -1.2, 1], [7, -1, 1], [7, 1, 1], [5.4, 1.2, 1]], 14), m.steel, 0, y, 0)
    p.put(slab(17, 18, 25, 0.62), m.dark, 0, 23, 0)
    for (const z of [-1, 1]) {
      // 前へとがった、くちばしのような胸板
      p.put(slab(15, 20, 4.4, 0.55), m.armor, 6, 24, z * 11.5, z * 0.3, z * 0.42, 0.18)
      p.put(slab(2.2, 14, 2, 0.6), m.glow, 13, 23, z * 14, z * 0.3, z * 0.42, 0.18)
      p.put(pipe([[-6, 30, z * 7], [-13, 20, z * 10], [-8, 6, z * 8], [0, 0, z * 6]], 1.4, 16), m.steel)
      p.put(wrap(new T.SphereGeometry(5, 12, 10)), m.dark, 0, 27, z * 15)
      // 肩：細い羽根を3枚
      for (let i = 0; i < 3; i++) p.put(leaf(0, 25 - i * 4, 11, 1.8), i % 2 ? m.dark : m.armor, -2, 32 - i * 4, z * (14 + i * 1.6), 0, z * (-1.15 - i * 0.12), -0.22 - i * 0.2)
    }
    p.put(lathe([[8.2, -2, 1], [10.6, -2, 1], [10.6, 3, 1], [8.6, 4, 1]], 20), m.steel, 11, 23, 0, 0, 0, -Math.PI / 2)
    p.put(wrap(new T.CircleGeometry(8.4, 18).rotateY(Math.PI / 2)), m.dark, 9.6, 23, 0)
    // 翼の付け根
    p.put(drum(7, 7, 24, 14), m.dark, -12, 26, 0, Math.PI / 2, 0, 0)
    for (const z of [-1, 1]) {
      p.put(drum(8.4, 8.4, 5, 14), m.steel, -15, 28, z * 10, 0, 0, Math.PI / 2)
      p.put(drum(4.6, 4.6, 7, 12), m.glow, -16, 28, z * 10, 0, 0, Math.PI / 2)
      // 推進の口
      p.put(lathe([[3, 5], [4, 0, 0.5], [6, -8, 1], [5, -8, 1], [3, -2]], 12), m.dark, -16, 12, z * 7, 0, 0, -0.5)
      p.put(wrap(new T.CircleGeometry(4.6, 10).rotateX(Math.PI / 2)), m.glow, -19, 6.4, z * 7, 0, 0, -0.5)
      this.spout(-20, 4, z * 7)
    }
    p.into(this.torso)
    const r = new Parts()
    for (let i = 0; i < 6; i++) r.put(slab(1.6, 8, 4), m.glow, 0, Math.cos(i * 1.047) * 4.4, Math.sin(i * 1.047) * 4.4, i * 1.047, 0.5, 0)
    r.put(drum(2.4, 2.4, 4, 10), m.steel, 1, 0, 0, 0, 0, Math.PI / 2)
    r.into(this.rotor)
    this.rotor.position.set(12.6, 23, 0)
    this.torso.add(this.rotor)

    // ── 翼：1枚ずつ動く、長い鉄扇
    for (const side of [-1, 1]) {
      const root = new T.Group()
      root.position.set(-17, 28, side * 10)
      const blades = Array.from({ length: 7 }, (_, i) => {
        const long = 76 - Math.abs(i - 1.6) * 6.4
        const g = group((q) => {
          // 板の面は、うしろを向く。+y が先
          const up = (o: T.BufferGeometry) => o.applyMatrix4(new T.Matrix4().makeRotationY(Math.PI / 2).multiply(new T.Matrix4().makeRotationZ(Math.PI / 2)))
          q.put(up(leaf(7, long, 16.5, 1.8)), i % 2 ? m.dark : m.armor)
          q.put(up(rimOf(long + 0.6, 16)), m.glow)
          q.put(drum(1.1, 1.1, long * 0.74, 6), m.steel, -2.2, long * 0.45, 0)
        }, root)
        g.position.x = -i * 1.3
        return g
      })
      this.torso.add(root)
      this.wings.push({ root, blades, side })
    }

    // ── 腰
    const q = new Parts()
    q.put(drum(7, 6, 10, 14), m.dark, 0, -2, 0)
    q.put(drum(5, 5, 18, 12), m.dark, 0, -6, 0, Math.PI / 2, 0, 0)
    for (const z of [-1, 1]) for (let i = 0; i < 2; i++) q.put(leaf(0, 24 - i * 5, 11, 1.8), i ? m.dark : m.armor, 3 - i * 7, -1, z * (8 + i), 0, z * -0.35, -1.25 - i * 0.35)
    q.into(this.hips)

    // ── 頭：細いかぶとと、横一文字の光。額に、たたんだ扇
    const h = new Parts()
    h.put(wrap(new T.SphereGeometry(11, 20, 16)), m.dark, 0, 0, 0, 0, 0, 0, [1.12, 1, 0.86])
    h.put(slab(19, 8, 15, 0.8), m.armor, 1, 7, 0, 0, 0, -0.14)
    h.put(lathe([[0.1, 9], [3.6, 0, 1], [4.4, -4, 1]], 4), m.armor, 14, -5, 0, 0, 0, -1.9)
    for (const z of [-1, 1]) {
      h.put(leaf(0, 27, 9, 1.8), m.armor, -3, 3, z * 9.6, 0, z * 0.24, Math.PI - 0.5)
      h.put(slab(12, 8, 2.6, 0.7), m.dark, 3, -5, z * 9)
    }
    h.into(this.head)
    for (let i = 0; i < 5; i++) {
      const o = group((c) => c.put(leaf(2, 28 - Math.abs(i - 2) * 2, 8.4, 1.4), i % 2 ? m.cloth : m.armor).put(rimOf(28.4 - Math.abs(i - 2) * 2, 8), m.glow), this.head)
      o.position.set(3, 10, (i - 2) * 0.7)
      this.crest.push(o)
    }
    const e = new Parts()
    e.put(slab(2.4, 2.8, 16.5), lit(s.glow, 2.8), 11.4, -0.4, 0)
    for (const z of [-1, 1]) e.put(slab(9, 2.4, 1.6), lit(s.glow, 2.8), 7.6, -0.2, z * 9.2, 0, z * 0.42, 0.06)
    e.into(this.eyes)

    // ── 手足：鳥のように細く、刃のようなすね
    const legs = [1, -1].map((side) => ({
      thigh: new Rod(this.inner, 18, (r) => r.put(drum(3.8, 5, 18, 12), m.dark).put(slab(11, 14, 4), m.armor, 1, 1, side * 4)),
      shin: new Rod(this.inner, 17, (r) => r.put(drum(2.8, 2.8, 18, 10), m.steel).put(slab(8, 17, 6.4, 0.7), m.armor, 1.6, 1, 0).put(slab(12, 15, 1.6, 0.3), m.dark, -7, -2, 0)),
      knee: group((r) => r.put(drum(4, 4, 9, 12), m.dark, 0, 0, 0, Math.PI / 2, 0, 0).put(lathe([[0.1, 8], [3.6, -2, 1]], 4), m.armor, 5, 0, 0, 0, 0, -1.2), this.inner),
      foot: group((r) => {
        r.put(slab(16, 5, 8), m.dark, 0, 1, 0).put(slab(12, 4, 9), m.armor, 1, 4, 0)
        for (const z of [-1, 0, 1]) r.put(slab(13, 3, 2.6), m.steel, 11, -2, z * 3.2, 0, z * -0.22, -0.1)
        r.put(slab(9, 3, 2.6), m.steel, -9, -2, 0)
      }, this.inner),
    }))
    const arms = [1, -1].map((side) => ({
      upper: new Rod(this.inner, 16, (r) => r.put(drum(3, 3.4, 17, 10), m.dark)),
      lower: new Rod(this.inner, 16, (r) => r.put(drum(2.7, 2.7, 17, 10), m.dark).put(slab(8, 14, 6.4, 0.75), m.armor, 0, -1, side * 1.4).put(slab(2, 10, 1.4), m.glow, 0, -1, side * 5)),
      hand: group((f) => f.put(slab(7, 7, 6.4), m.dark).put(slab(5, 3, 7), m.armor, 0, 4, 0), this.inner),
    }))
    this.limbs = { legs: { hipZ: 6.5, drop: 6, footZ: 8, bend: 10, parts: legs }, arms: { z: 15, y: 5, bend: 4, parts: arms } }
    this.weapon = fan(s, l, m)
    this.second = fan(s, l, m)
    this.second.group.scale.setScalar(0.75)
    this.inner.add(this.weapon.group, this.second.group)
    for (let i = 0; i < 2; i++) this.scarf.push(new Sheet(this.inner, m.cloth, 2, 12))
  }

  protected extra({ time, power, run, air, hurt, neck, lean, blow, pose }: Joints) {
    const step = Math.max(0, Math.min(4, time - this.last))
    this.last = time
    this.turn += step * (0.12 + power * 0.4 + (run || air ? 0.25 : 0))
    this.rotor.rotation.x = this.turn
    // 翼：立つと半開き、走ると後ろへ流れ、空では大きく開く
    const want = this.unfold ?? (hurt ? 0.35 : air ? 1.05 : run ? 0.62 : 0.72 + Math.sin(time / 24) * 0.04 + power * 0.2)
    this.spread = this.unfold === undefined && time ? this.spread + (want - this.spread) * (1 - 0.8 ** step) : want
    const flap = air ? Math.sin(time / 4) * 0.12 : Math.sin(time / 22) * 0.03
    for (const { root, blades, side } of this.wings) {
      root.rotation.set(0, side * (run ? 0.75 : 0.32), run ? 0.35 : 0.12, 'YXZ')
      blades.forEach((b, i) => (b.rotation.x = side * (0.34 + flap + i * 0.3 * this.spread)))
    }
    this.crest.forEach((o, i) => (o.rotation.z = Math.PI / 2 + 0.32 + (i - 2) * (0.17 + this.spread * 0.12)))
    const at = this.limbs.arms.parts[1].hand
    this.second.group.position.copy(at.position)
    this.second.group.rotation.z = -((pose.weapon ?? -30) * Math.PI) / 180 + Math.PI - 0.45
    this.scarf.forEach((c, n) =>
      c.set((k, u, v) => {
        const wave = Math.sin(time / 5 - k * 5 + n * 2) * 8 * k
        v.set(lean - 7 - k * (26 + blow * 44), neck + 1 - k * 40 * (1 - blow * 0.85) + wave * 0.6 + (u - 0.5) * 9 * (1 - k * 0.4), (n ? 5 : -5) * (1 + k * 2) + wave * 0.5)
      }),
    )
  }
}
