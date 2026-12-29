// 剛巌：石うすを積み重ねた体の重機武者。背中で、大きな石うすが2枚、逆向きに回る
import * as T from 'three'
import { drum, lathe, lit, live, Parts, pipe, slab, stuff, wrap, type Live } from './look3d'
import { ember, group, Machine, mats, Rod, type Arm, type Joints } from './rig3d'
import type { Skin } from './warriors'

const metals = (s: Skin, l: Live) => {
  const rock = new T.Color(s.main).lerp(new T.Color('#b9b2a6'), 0.45).multiplyScalar(1.25)
  const g = new T.Color(s.glow)
  return {
    ...mats(l, s.main, s.glow, '#5a4632', 0.42, 1.7),
    stone: stuff('wall', { tint: '#' + rock.getHexString(), edge: 0.45, live: l, normal: 2.4, rough: 1 }),
    core: ember(l, [g.r * 0.4, g.g * 0.16, g.b * 0.1], [g.r * 2.6, g.g * 1.9, g.b * 0.9]),
  }
}
type Mats = ReturnType<typeof metals>

/** 石うす1枚。軸は y。上の面に、放射状のみぞが光る */
function mill(p: Parts, m: Mats, r: number, h: number, y: number, grooves = 0) {
  const e = r * 0.06
  p.put(lathe([[r * 0.2, -h / 2], [r - e, -h / 2, 0.5], [r, -h / 2 + e, 0.8], [r * 0.985, 0], [r, h / 2 - e, 0.8], [r - e, h / 2, 0.5], [r * 0.2, h / 2]], 30), m.stone, 0, y, 0)
  // 縁を締める鉄の輪
  p.put(lathe([[r * 0.98, -h * 0.13, 1], [r * 1.045, -h * 0.13, 1], [r * 1.045, h * 0.13, 1], [r * 0.98, h * 0.13, 1]], 30), m.dark, 0, y, 0)
  for (let i = 0; i < grooves; i++) {
    const a = (i / grooves) * Math.PI * 2
    for (const [from, wide] of [[0.62, 0.62], [0.74, 0.3]]) {
      const b = a + (wide < 0.5 ? 0.22 : 0)
      p.put(wrap(new T.BoxGeometry(r * wide, 1.6, r * 0.045)), m.glow, Math.cos(b) * r * from, y + h / 2 + 0.3, -Math.sin(b) * r * from, 0, b + 0.25, 0)
    }
  }
}

/** 大槌。頭は、2枚の石うすと推進器 */
export function hammer(s: Skin, l: Live = live(), m: Mats = metals(s, l)): Arm {
  const g = new T.Group()
  const p = new Parts()
  const along = Math.PI / 2
  p.put(drum(5.4, 5.4, 92, 12), m.dark, 18, 0, 0, 0, 0, along)
  for (let i = 0; i < 6; i++) p.put(drum(6.6, 6.6, 3, 12), m.steel, -22 + i * 9, 0, 0, 0, 0, along)
  p.put(drum(9, 9, 10, 12), m.steel, -28, 0, 0, 0, 0, along)
  p.put(drum(12, 14, 14, 14), m.dark, 44, 0, 0, 0, 0, along)
  for (const side of [-1, 1]) {
    const q = new Parts()
    mill(q, m, 28, 20, 0, 8)
    const o = q.into(new T.Group())
    o.position.set(70, side * 26, 0)
    if (side < 0) o.rotation.x = Math.PI
    g.add(o)
    p.put(pipe([[46, side * 9, 9], [56, side * 22, 24], [66, side * 24, 28]], 2.2, 12), m.steel)
  }
  p.put(drum(21, 21, 34, 20), m.dark, 70, 0, 0)
  const glow = wrap(new T.CylinderGeometry(21.8, 21.8, 9, 24, 1, true))
  p.put(glow, m.core, 70, 0, 0)
  for (let i = 0; i < 6; i++) p.put(slab(4, 32, 6), m.steel, 70 + Math.cos(i * 1.047) * 22, 0, Math.sin(i * 1.047) * 22, 0, -i * 1.047, 0)
  p.into(g)
  return { group: g, update() {} }
}

export class Gougan3D extends Machine {
  private wheels: T.Group[] = []

  constructor(s: Skin) {
    super('gougan')
    const l = this.live
    const m = metals(s, l)
    this.top = 112
    this.skull = [12, 7, -0.16]

    // ── 胴：積み重なった石うす。合わせ目から、熱い光がもれる
    const p = new Parts()
    const flat: [number, number, number] = [0.78, 1, 1]
    const body = new Parts()
    mill(body, m, 33, 17, 5)
    mill(body, m, 41, 20, 27)
    const stack = body.into(new T.Group())
    stack.scale.set(...flat)
    this.torso.add(stack)
    p.put(wrap(new T.CylinderGeometry(35, 32, 5, 30, 1, true)), m.core, 0, 15.2, 0, 0, 0, 0, flat)
    p.put(drum(20, 27, 8, 20), m.dark, 0, 39, 0, 0, 0, 0, flat)
    // 胸の締め具と、のぞき窓
    p.put(slab(8, 34, 22, 0.8), m.armor, 29, 17, 0, 0, 0, 0.05)
    p.put(lathe([[5, -1, 1], [8.5, -1, 1], [8.5, 2.4, 1], [5.4, 3, 1]], 8), m.steel, 33, 20, 0, 0, 0, -Math.PI / 2)
    p.put(wrap(new T.CircleGeometry(5.6, 8).rotateY(Math.PI / 2)), m.glow, 34.4, 20, 0)
    for (const z of [-1, 1]) {
      p.put(slab(7, 26, 11, 0.9), m.dark, 26, 18, z * 20, 0, z * -0.5)
      for (const y of [8, 28]) p.put(wrap(new T.SphereGeometry(2.2, 8, 6)), m.steel, 30, y, z * 21)
      // 肩：石の丸太と、ずんぐりした装甲
      p.put(drum(15.5, 15.5, 25, 18), m.dark, 0, 27, z * 46, Math.PI / 2, 0, 0)
      p.put(slab(37, 26, 25, 0.86), m.armor, 0, 36, z * 47, z * 0.22)
      p.put(slab(41, 6, 28), m.dark, 0, 25, z * 49, z * 0.22)
      p.put(slab(20, 3, 3), m.glow, 0, 25, z * 63, z * 0.22)
      for (const x of [-11, 11]) p.put(wrap(new T.SphereGeometry(2.6, 8, 6)), m.steel, x, 46, z * 55)
      // 背中の太い排気管
      p.put(pipe([[-22, 26, z * 24], [-30, 42, z * 29], [-27, 58, z * 32]], 6.5, 14), m.rust)
      p.put(lathe([[6.6, -4, 0.5], [9, -3, 1], [9, 3, 1], [7, 4, 1], [6, -1]], 14), m.dark, -27, 59, z * 32)
      p.put(wrap(new T.CircleGeometry(6.6, 12).rotateX(-Math.PI / 2)), m.glow, -27, 61.5, z * 32)
      this.spout(-27, 66, z * 32)
      p.put(pipe([[-26, 10, z * 14], [-8, 0, z * 34], [16, 8, z * 34], [27, 12, z * 14]], 2.3, 20), m.steel)
    }
    p.put(drum(10, 10, 40, 14), m.dark, -34, 26, 0, 0, 0, Math.PI / 2)
    p.into(this.torso)

    // ── 背中の、回る巨大な石うす
    ;[[45, 13, -58], [33, 11, -44]].forEach(([r, h, x], i) => {
      const q = new Parts()
      mill(q, m, r, h, 0, i ? 0 : 10)
      if (!i) {
        q.put(drum(15, 17, 6, 8), m.dark, 0, h / 2 + 3, 0)
        q.put(wrap(new T.CylinderGeometry(9, 9, 1.4, 16)), m.glow, 0, h / 2 + 6.4, 0)
        // 引き手の軸。石うすの横に飛び出す
        q.put(drum(5, 5, 20, 12), m.rust, r * 0.8, h / 2 + 10, 0)
        for (let k = 0; k < 8; k++) q.put(slab(9, h * 0.8, 13), m.dark, Math.cos(k * 0.785) * r * 1.03, 0, Math.sin(k * 0.785) * r * 1.03, 0, -k * 0.785)
      }
      const wheel = q.into(new T.Group()) as T.Group
      const hold = new T.Group()
      hold.position.set(x, 40, 0)
      hold.rotation.z = Math.PI / 2
      hold.add(wheel)
      this.torso.add(hold)
      this.wheels.push(wheel)
    })

    // ── 腰
    const q = new Parts()
    q.put(drum(17, 19, 14, 18), m.dark, 0, -4, 0)
    q.put(drum(9, 9, 52, 14), m.dark, 0, -7, 0, Math.PI / 2, 0, 0)
    q.put(slab(6, 20, 22, 0.75), m.armor, 20, -8, 0, 0, 0, 0.16)
    for (const z of [-1, 1]) q.put(slab(28, 18, 6, 0.8), m.armor, 0, -7, z * 31, z * -0.24)
    q.into(this.hips)

    // ── 頭：低く埋まった、小さなうす
    const h = new Parts()
    h.put(slab(24, 19, 27, 0.85), m.dark)
    h.put(slab(9, 9, 24, 0.8), m.steel, 11, -7, 0)
    for (const z of [-6, -2, 2, 6]) h.put(slab(1.6, 5, 1.6), m.dark, 16, -7, z)
    const cap = new Parts()
    mill(cap, m, 21, 10, 12)
    const lid = cap.into(new T.Group())
    this.head.add(lid)
    h.put(drum(3.4, 3.4, 19, 10), m.rust, -12, 25, 5)
    h.put(drum(5, 4, 5, 10), m.dark, -12, 34, 5)
    h.into(this.head)
    const e = new Parts()
    e.put(slab(2.4, 3.6, 21), lit(s.glow, 2.8), 12.4, 2.4, 0)
    e.into(this.eyes)

    // ── 手足：油圧の太い柱
    const legs = [1, -1].map((side) => ({
      thigh: new Rod(this.inner, 14, (r) => r.put(drum(10.5, 11.5, 15), m.dark).put(slab(20, 13, 9), m.armor, 2, 1, side * 8)),
      shin: new Rod(this.inner, 13, (r) => r.put(drum(9, 9, 15), m.dark).put(lathe([[13, 7, 1], [15, 5, 0.6], [14.5, 0], [17, -7, 0.8], [15, -8, 1]], 8), m.armor).put(drum(2.4, 2.4, 15, 8), m.steel, -15, 0, 0)),
      knee: group((r) => r.put(drum(10, 10, 24, 14), m.dark, 0, 0, 0, Math.PI / 2, 0, 0).put(slab(7, 13, 16), m.stone, 10, 0, 0), this.inner),
      foot: group((r) => r.put(slab(38, 11, 27, 1.1), m.stone, 1, 1.5, 0).put(slab(41, 5, 30), m.dark, 1, -2, 0).put(slab(10, 10, 27), m.armor, 18, 1, 0), this.inner),
    }))
    const arms = [1, -1].map((side) => ({
      upper: new Rod(this.inner, 18, (r) => r.put(drum(9, 9.5, 18), m.dark).put(drum(2.4, 2.4, 18, 8), m.steel, -10, 0, side * 5)),
      lower: new Rod(this.inner, 18, (r) => r.put(drum(8, 8, 19), m.dark).put(lathe([[11, 9, 1], [13, 8, 0.8], [15.5, -6, 0.3], [15.5, -9, 1], [12, -10, 1]], 10), m.stone).put(lathe([[15.4, -2, 1], [16.6, -2, 1], [16.6, 2, 1], [14.6, 2, 1]], 10), m.dark, 0, -3, 0)),
      hand: group((f) => {
        f.put(slab(17, 17, 15), m.dark).put(slab(12, 7, 17), m.armor, 0, 9, 0)
        for (let i = 0; i < 3; i++) f.put(slab(4.6, 15, 5), m.steel, -5.5 + i * 5.5, -1, 9)
      }, this.inner),
    }))
    this.limbs = { legs: { hipZ: 18, drop: 6, footZ: 23, bend: 6, parts: legs }, arms: { z: 47, y: 7, bend: 7, parts: arms } }
    this.weapon = hammer(s, l, m)
    this.inner.add(this.weapon.group)
  }

  protected extra({ time, power, run }: Joints) {
    // 力をためるほど、石うすが速く回る
    const speed = 0.02 + (run ? 0.03 : 0) + power * 0.09
    this.turn += Math.max(0, Math.min(4, time - this.last)) * speed
    this.last = time
    this.wheels[0].rotation.y = this.turn
    this.wheels[1].rotation.y = -this.turn * 1.6
  }
  private turn = 0
  private last = 0
}
