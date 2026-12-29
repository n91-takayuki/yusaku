// 飛び道具、設置物、奥義の大きな形。形と動きだけで、当たり判定は sim3.ts
import * as T from 'three'
import type { Blaze } from './blaze3d'
import { armOf, machine } from './cast3d'
import { clock, drum, lathe, lit, Parts, picture, slab, stuff, wrap } from './look3d'
import { live } from './look3d'
import { group, veil } from './rig3d'
import type { Shot3 } from './sim3'
import type { Skin } from './warriors'

export interface ShotView {
  o: T.Object3D
  tick: (s: Shot3, frame: number) => void
}
const HALF = Math.PI / 2
/** 渦を巻く、すじ状の光。竜巻と、奥義の矢に使う */
export function swirl(color: string, twist: number, power: number, lines = 9) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    uniforms: { t: clock, c: { value: new T.Color(color) }, noise: { value: picture('dirt') }, k: { value: power } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float t, k; uniform vec3 c; uniform sampler2D noise; varying vec2 u;
void main(){ float a = u.x*${lines.toFixed(1)}+u.y*${twist.toFixed(2)}-t*3.6; float n = texture2D(noise, vec2(u.x*2.+u.y*${(twist / 5).toFixed(2)}-t*.7, u.y*.7-t*.3)).g;
float s = smoothstep(.62,.98,sin(a*6.2832)*.5+.5+(n-.5)*.5); float fade = smoothstep(0.,.08,u.y)*smoothstep(1.,.72,u.y);
gl_FragColor = vec4(mix(c,vec3(1.),s*.45)*(s*1.5+n*.22)*fade*k,1.); }`,
  })
}
const rock = (skin: Skin) => stuff('wall', { tint: '#' + new T.Color(skin.main).lerp(new T.Color('#b9b2a6'), 0.45).multiplyScalar(1.2).getHexString(), normal: 2.4, edge: 0.4 })
/** 欠けた岩。底が原点 */
function boulder(r: number, h: number, seed: number) {
  const g = new T.IcosahedronGeometry(1, 1)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const k = 0.8 + 0.3 * Math.abs(Math.sin(x * 7.1 + seed) * Math.cos(z * 6.3 + y * 5.2 + seed))
    const up = (y + 1) / 2
    p.setXYZ(i, x * k * r * (1.15 - up * 0.75), up * h * (0.86 + k * 0.14), z * k * r * (1.15 - up * 0.75))
  }
  g.computeVertexNormals()
  return wrap(g, 70)
}

/** 上下に開く、鬼火の提灯の口 */
function maw(skin: Skin) {
  const o = new T.Group()
  const armor = stuff('armor', { paint: skin.main, edge: 0.6, normal: 2 })
  const dark = stuff('steel', { tint: '#7d7d88', edge: 0.6 })
  const shell = (from: number, long: number) => wrap(new T.SphereGeometry(27, 24, 10, 0, Math.PI * 2, from, long), 50)
  const half = (up: boolean) =>
    group((p) => {
      const d = up ? 1 : -1
      p.put(shell(up ? 0.35 : 1.62, 1.17), armor)
      p.put(drum(12, 13, 7, 16), dark, 0, d * 27, 0)
      for (const a of [0.7, 1.05, 1.4]) p.put(lathe([[Math.sin(a) * 27 - 0.6, -0.9], [Math.sin(a) * 28.2, -0.9, 1], [Math.sin(a) * 28.2, 0.9, 1], [Math.sin(a) * 27 - 0.6, 0.9]], 24), dark, 0, d * Math.cos(a) * 27, 0)
      for (let i = -5; i <= 5; i++) p.put(lathe([[0.1, 7], [3, -3, 1]], 4), dark, Math.cos(i * 0.3) * 25.6, -d * 1.6, Math.sin(i * 0.3) * 25.6, up ? Math.PI : 0)
      if (up) for (const z of [-1, 1]) p.put(slab(4, 5.4, 13), lit(skin.glow, 3), 22.4, 13, z * 10, z * 0.45, z * -0.4, 0)
    }, o)
  const [top, low] = [half(true), half(false)]
  // 中の火：芯だけが明るく、ふちは透ける
  o.add(new T.Mesh(new T.SphereGeometry(9, 14, 10), lit(skin.glow, 2.2)), new T.Mesh(new T.SphereGeometry(20, 20, 14), veil(live(), skin.glow, 1.5, 0)))
  return {
    o,
    bite(open: number) {
      top.position.y = open * 12
      top.rotation.z = open * 0.45
      low.position.y = -open * 12
      low.rotation.z = -open * 0.45
    },
  }
}

export function shotOf(s: Shot3, skin: Skin, blaze: Blaze): ShotView {
  const o = new T.Group()
  const glow = lit(skin.glow, 2.2)
  switch (s.kind) {
    case 'arrow':
    case 'rain': {
      const k = s.kind === 'rain' ? 2.1 : 0.9 + (s.power - 1) * 1.6
      group((p) => {
        p.put(drum(2, 2, 54, 8), glow, -8, 0, 0, 0, 0, HALF)
        p.put(lathe([[0.1, 17], [8, -5, 1], [2.4, -9, 1]], 4), stuff('blade', { edge: 0.6 }), 28, 0, 0, 0, 0, -HALF)
        for (const r of [0, HALF]) p.put(slab(18, 10, 1, 0.6), glow, -32, 0, 0, r)
      }, o)
      const tail = new T.Mesh(new T.CylinderGeometry(9, 1, 110, 12, 1, true).rotateZ(HALF).translate(-54, 0, 0), swirl(skin.glow, 2, 0.9, 4))
      o.add(tail)
      o.scale.setScalar(k)
      o.rotation.order = 'YZX'
      return {
        o,
        tick: (s) => {
          const flat = Math.hypot(s.vx, s.vz)
          o.rotation.y = flat > 0.1 ? Math.atan2(-s.vz, s.vx) : 0
          o.rotation.z = -Math.atan2(s.vy, flat)
        },
      }
    }
    case 'spear': {
      // 天から落ちる、水の大矢
      const beams = [[190, skin.main, 1.4], [125, skin.glow, 1], [70, '#ffffff', 0.55]].map(([r, c, a], i) => {
        const m = new T.Mesh(new T.CylinderGeometry(r as number, (r as number) * 0.8, 2400, 28, 1, true).translate(0, 1200, 0), swirl(c as string, 5 + i * 3, a as number, 6))
        o.add(m)
        return m
      })
      const tip = group((p) => p.put(lathe([[0.1, -200], [150, 40, 1], [60, 110, 1], [30, 420, 1]], 6, 240), stuff('blade', { tint: '#b9c6ea', edge: 1 })).put(lathe([[152, 36], [156, 44]], 6, 240), lit(skin.glow, 3)), o)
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
      const big = armOf('gougan', skin)
      big.group.rotation.z = -HALF
      big.group.scale.setScalar(7.6)
      big.group.position.y = 590
      // 落ちる場所。暗くても、当たる範囲がはっきり分かる赤い輪
      const mark = new T.Group()
      const red = new T.MeshBasicMaterial({ color: new T.Color('#ff2a1c').multiplyScalar(2), transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false })
      const pale = new T.MeshBasicMaterial({ color: '#ff2a1c', transparent: true, opacity: 0.34, depthWrite: false })
      mark.add(new T.Mesh(new T.RingGeometry(0.94, 1, 56), red), new T.Mesh(new T.CircleGeometry(0.94, 48), pale))
      for (let i = 0; i < 4; i++) {
        const bar = new T.Mesh(new T.PlaneGeometry(0.34, 0.045), red)
        bar.position.set(Math.cos(i * HALF) * 0.72, Math.sin(i * HALF) * 0.72, 0)
        bar.rotation.z = i * HALF
        mark.add(bar)
      }
      mark.rotation.x = -HALF
      o.add(big.group, mark)
      return {
        o,
        tick: (s, frame) => {
          const near = Math.min(1, s.age / 26)
          mark.visible = !s.spent
          mark.position.y = s.y + 5
          mark.rotation.z = frame * 0.02
          mark.scale.setScalar(s.w * (0.4 + near * 0.6))
          if (s.spent) big.group.scale.setScalar(7.6 * Math.max(0.01, Math.min(1, (s.life - s.age) / 20)))
        },
      }
    }
    case 'wall': {
      const m = rock(skin)
      group((p) => {
        ;[[0, 0, 30, 125], [-14, 34, 22, 88], [12, -34, 24, 98], [18, 26, 16, 60]].forEach(([x, z, r, h], i) => p.put(boulder(r, h, i * 3), m, x, 0, z, 0, x))
        for (const [x, z, h] of [[24, 8, 60], [16, -14, 76], [2, 26, 54]]) p.put(slab(2, h, 2.4), glow, x, h / 2, z, 0.18, 0, 0.12)
      }, o)
      o.userData.floor = s.h
      o.rotation.y = s.yaw - HALF
      return { o, tick: (s) => o.scale.set(1.6, Math.max(0.01, Math.min(1, s.age / 7) * Math.min(1, (s.life - s.age) / 10)), 1.9) }
    }
    case 'wave': {
      // 床を伝わって広がる岩の輪。内側に、光る割れ目
      const m = rock(skin)
      const shapes = [0, 1, 2].map((i) => boulder(20, 74 + i * 22, i * 5))
      const rocks = Array.from({ length: 22 }, (_, i) => {
        const b = new T.Mesh(shapes[i % 3], m)
        b.castShadow = true
        b.userData.a = (i / 22) * Math.PI * 2
        o.add(b)
        return b
      })
      const line = new T.Mesh(new T.RingGeometry(0.93, 1, 64), glow)
      line.rotation.x = -HALF
      line.position.y = 4
      o.add(line)
      o.userData.floor = 20
      return {
        o,
        tick: (s) => {
          const fade = Math.min(1, (s.life - s.age) / 12)
          line.scale.setScalar(Math.max(0.01, s.ring ?? 0))
          for (const b of rocks) {
            b.position.set(Math.sin(b.userData.a) * (s.ring ?? 0), -34 * (1 - fade), Math.cos(b.userData.a) * (s.ring ?? 0))
            b.rotation.y = b.userData.a * 3
            b.scale.setScalar(Math.max(0.01, fade * (0.8 + Math.sin(s.age + b.userData.a * 5) * 0.25)))
          }
        },
      }
    }
    case 'fire': {
      const pool = new T.Mesh(new T.CircleGeometry(24, 20).rotateX(-HALF).translate(0, 3, 0), new T.MeshBasicMaterial({ color: new T.Color('#ff5a14').multiplyScalar(1.5), transparent: true, opacity: 0.5, depthWrite: false }))
      o.add(pool)
      o.userData.floor = s.h
      return {
        o,
        tick: (s, frame) => {
          if (frame % 2) return
          const [x, y, z] = [s.x + (Math.random() - 0.5) * s.w, -s.y - s.h + 8, s.z + (Math.random() - 0.5) * s.w]
          blaze.puff('fire', x, y, z, 0, 2.2 + Math.random() * 1.6, 0, 20 + Math.random() * 12, 22 + Math.random() * 10, '#fff', -0.03, -0.004)
        },
      }
    }
    case 'trap': {
      const loops = [74, 52, 28].map((r, i) => {
        const m = new T.Mesh(new T.TorusGeometry(r, 3.4 - i * 0.6, 6, 44, 4.8), lit([skin.light, skin.glow, '#ffffff'][i], [1.2, 2.2, 1.6][i]))
        m.rotation.x = -HALF
        m.position.y = 6 + i * 3
        o.add(m)
        return m
      })
      const pool = new T.Mesh(new T.ConeGeometry(74, 40, 28, 1, true).rotateX(Math.PI).translate(0, 22, 0), swirl(skin.glow, 1.6, 0.8, 5))
      o.add(pool)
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
      const twin = machine('shigure', skin)
      const m = veil(live(), skin.glow, 1.5)
      twin.root.traverse((c) => {
        if ((c as T.Mesh).isMesh) Object.assign(c, { material: m, castShadow: false })
      })
      o.add(twin.root)
      o.userData.floor = 45
      o.rotation.y = s.yaw - HALF
      return { o, tick: (_, frame) => twin.set({ time: frame }) }
    }
    case 'tessen': {
      const spin = new T.Group()
      const [a, b] = [armOf('hayate', skin).group, armOf('hayate', skin).group]
      for (const f of [a, b]) f.scale.setScalar(0.72)
      b.rotation.z = Math.PI
      const halo = new T.Mesh(new T.TorusGeometry(52, 1.6, 6, 40, 5), glow)
      spin.add(a, b, halo)
      spin.rotation.x = 0.5
      o.add(spin)
      return { o, tick: (_, frame) => (spin.rotation.z = -frame * 0.55) }
    }
    case 'tornado':
    case 'gale': {
      const huge = s.kind === 'gale'
      const [r, h] = huge ? [270, 660] : [62, 140]
      const funnel = (k: number) => {
        const list = Array.from({ length: 13 }, (_, i) => new T.Vector2((0.2 + (i / 12) ** 1.35 * 0.95) * r * k, (i / 12) * h))
        return new T.LatheGeometry(list, 30)
      }
      const layers = [[1, skin.glow, 1.1], [0.74, '#ffffff', 0.5], [1.22, skin.main, 1.2]].map(([k, c, p], i) => {
        const m = new T.Mesh(funnel(k as number), swirl(c as string, 2.4 + i, p as number, 4 + i))
        o.add(m)
        return m
      })
      // 当たる範囲を示す、床の輪
      const ring = new T.Mesh(new T.RingGeometry(r * 0.95, r, 48).rotateX(-HALF).translate(0, 4, 0), new T.MeshBasicMaterial({ color: new T.Color(skin.glow).multiplyScalar(1.4), transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false }))
      o.add(ring)
      o.userData.floor = s.h
      return {
        o,
        tick: (s, frame) => {
          layers.forEach((m, i) => {
            m.rotation.y = -frame * (0.13 + i * 0.05)
            m.position.set(Math.sin(frame / 7 + i) * r * 0.07, 0, Math.cos(frame / 7 + i) * r * 0.07)
          })
          o.scale.setScalar(Math.max(0.01, Math.min(1, s.age / 10) * Math.min(1, (s.life - s.age) / 8)))
        },
      }
    }
    case 'wisp': {
      const core = new T.Mesh(new T.SphereGeometry(0.5, 14, 10), lit('#ffffff', 1.6))
      const mid = new T.Mesh(new T.SphereGeometry(0.95, 16, 12), veil(live(), skin.glow, 2.4, 0))
      o.add(core, mid)
      return {
        o,
        tick: (s, frame) => {
          o.scale.setScalar(s.w * (1 + Math.sin(frame / 3) * 0.1))
          if (frame % 2 === 0) blaze.puff('fire', s.x, -s.y + 4, s.z, -s.vx * 0.1, 1.4, -s.vz * 0.1, s.w * 1.25, 18, skin.glow, -0.05, -0.004)
        },
      }
    }
    case 'ghost': {
      const m = maw(skin)
      m.bite(0.35)
      o.add(m.o)
      o.scale.setScalar(1.5)
      o.rotation.y = s.yaw - HALF
      return { o, tick: (_, frame) => (o.rotation.z = Math.sin(frame / 5 + s.x) * 0.25) }
    }
    case 'maw': {
      const m = maw(skin)
      o.add(m.o)
      o.rotation.y = s.yaw + HALF + 0.4 // 使い手のほうへ口を向ける
      return {
        o,
        tick: (s) => {
          m.bite(s.age < 12 ? 1.2 : Math.max(0, 1.2 - (s.age - 12) / 4))
          o.scale.setScalar(Math.max(0.01, 7.8 * Math.min(1, s.age / 9) * Math.min(1, (s.life - s.age) / 12)))
        },
      }
    }
  }
}

/** 紅蓮の奥義の竜の頭。骨は鉄、口の中は火 */
export function dragonHead() {
  const p = new Parts()
  const iron = stuff('armor', { paint: '#8e1412', edge: 0.8, normal: 2, wear: true })
  const dark = stuff('steel', { tint: '#8a8088', edge: 0.8, wear: true })
  const fire = lit('#ff6a1c', 2.4)
  p.put(slab(120, 54, 84, 1.1, 120), iron, 8, 16, 0, 0, 0, -0.08)
  p.put(slab(98, 26, 58, 0.8, 120), iron, 92, 6, 0, 0, 0, -0.1)
  p.put(slab(40, 18, 66, 0.9, 120), dark, 128, 12, 0, 0, 0, -0.1)
  p.put(slab(110, 12, 44), fire, 70, -12, 0)
  for (const z of [-1, 1]) {
    p.put(slab(60, 12, 16), dark, 44, 44, z * 28, 0, z * 0.2, 0.2)
    p.put(wrap(new T.SphereGeometry(10, 12, 10)), lit('#ffe08a', 3.4), 56, 30, z * 38)
    for (let k = 0; k < 5; k++) p.put(lathe([[0.1, -17], [6, 8, 1]], 5), dark, 58 + k * 18, -14, z * 24)
    for (const [a, l] of [[0.95, 130], [1.25, 90]]) p.put(lathe([[0.1, l], [7, l * 0.4, 1], [12, 0]], 7), dark, -44, 40, z * (24 + a * 8), z * 0.25, 0, a)
    p.put(slab(3, 3, 60), fire, -52, 14, z * 30, 0, z * 0.6)
  }
  const head = new T.Group()
  p.into(head)
  const jaw = group((q) => {
    q.put(slab(116, 16, 50, 0.8, 120), iron, 58, -10, 0)
    for (const z of [-1, 1]) for (let k = 0; k < 5; k++) q.put(lathe([[0.1, 15], [5, -6, 1]], 5), dark, 34 + k * 18, 2, z * 21)
  }, head)
  jaw.name = 'jaw'
  jaw.position.set(16, -28, 0)
  return head
}
