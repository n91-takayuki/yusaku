// 3D の決着のあと：勝者の登場 → 見上げる決め → 「勝利」の文字。負けたときは、雨の中に武器が落ちる
import * as T from 'three'
import { armOf, machine } from './cast3d'
import { KINDS, type KindName } from './kinds'
import { clock, picture, stuff, wrap } from './look3d'
import type { Machine } from './rig3d'
import { BAR, SHOW } from './show'
import { swirl } from './shots3d'
import type { Pose, Skin } from './warriors'

const N = 420
const FACE = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'
const smooth = (v: number) => ((v = Math.max(0, Math.min(1, v))), v * v * (3 - 2 * v))
const out = (v: number) => 1 - (1 - Math.max(0, Math.min(1, v))) ** 3
const rnd = (i: number, k = 1) => (((Math.sin(i * 12.9898 * k + k * 4.1) * 43758.5453) % 1) + 1) % 1
/** 技を決めた瞬間（登場が始まってからの時間） */
const PEAK: Record<KindName, number> = { guren: 78, gougan: 42, shigure: 72, hayate: 84, yugen: 74 }
/** 決めの武器の角度。顔と「利」の字をふさがない向き（剛巌は肩にかつぎ、幽玄は鎌を前へ下げる） */
const HOLD: Record<KindName, number> = { guren: -41, gougan: -142, shigure: 48, hayate: 62, yugen: 34 }
/** 体の向き。武器が顔の前を通らないように、少し横を向く */
const TURN: Record<KindName, number> = { guren: 0.95, gougan: 0.75, shigure: 0.85, hayate: 0.7, yugen: 0.8 }

/** 炎や灯籠の、柔らかい光の粒。置いた形の長さと向きのまま、いつもこちらを向く */
const soft = (flame: boolean) =>
  new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    uniforms: { t: clock, noise: { value: picture('dirt') } },
    vertexShader: `varying vec2 u; varying vec3 c; varying float id; void main(){ u = position.xy; c = instanceColor; id = fract(float(gl_InstanceID)*.618);
mat4 m = modelViewMatrix*instanceMatrix; vec4 p = m*vec4(0.,0.,0.,1.); vec2 up = m[1].xy; float wide = length(instanceMatrix[0].xyz), high = length(instanceMatrix[1].xyz); up = length(up) > .001 ? normalize(up) : vec2(0.,1.);
p.xy += (vec2(up.y,-up.x)*u.x*wide + up*u.y*high)*${flame ? '1.9' : '1.5'}; gl_Position = projectionMatrix*p; }`,
    fragmentShader: `uniform float t; uniform sampler2D noise; varying vec2 u; varying vec3 c; varying float id;
void main(){ float d = length(u); ${flame
  ? 'float n = texture2D(noise, u*.2+vec2(id*7., id*3.-t*.9)).g; float a = smoothstep(1.,.05,d+(n-.5)*1.3+max(0.,u.y)*.25); gl_FragColor = vec4(c*a*(.4+a*.95)+vec3(.8,.4,.1)*a*a*a*.45, a*.4);'
  : 'vec2 q = abs(u)*vec2(1.5,1.15); float body = smoothstep(.8,.62,max(q.x,length(q)*.86)); float rib = .72+.28*step(.35,fract(u.y*4.)); gl_FragColor = vec4(c*(body*rib*1.7+exp(-d*d*5.)*.5), body*.8);'} }`,
  })

export class Triumph {
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(34, 1, 4, 6000)
  private hero?: Machine
  private bits: T.InstancedMesh<T.BufferGeometry, T.Material>
  private props = new T.Group()
  private words: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = []
  private back = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    depthWrite: false, uniforms: { color: { value: new T.Color() }, power: { value: 0 }, t: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 color; uniform float power, t; varying vec2 u;
void main(){ float d = length(u*vec2(1.2,1.)); float a = atan(u.y,u.x); float ray = .75 + .25*sin(a*18. + t*.012)*smoothstep(.05,.3,d);
gl_FragColor = vec4(mix(vec3(.012,.008,.024), color, power*ray*exp(-d*d*13.)*.85), 1.);
#include <colorspace_fragment>
}`,
  }))
  private rim = new T.DirectionalLight('#fff', 5)
  private key = new T.DirectionalLight('#fff3e0', 2.3)
  private lamp = new T.PointLight('#fff', 0, 900, 0.4)
  private kind: KindName = 'guren'
  private skin!: Skin
  private lost = false
  private fallen?: T.Group
  private m = new T.Matrix4()
  private c = new T.Color()
  private shake = 0
  private near = 0
  private tall = 120
  private last = -1 // 前に描いた時刻
  private now = 0

  constructor() {
    this.bits = new T.InstancedMesh<T.BufferGeometry, T.Material>(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), N)
    this.bits.frustumCulled = false
    const floor = new T.Mesh(wrap(new T.CircleGeometry(1500, 48).rotateX(-Math.PI / 2), 260), stuff('plate', { tint: '#5d5f78', rough: 0.45, normal: 1.6 }))
    floor.receiveShadow = true
    this.back.position.z = -900
    this.back.scale.set(5200, 3400, 1)
    this.back.renderOrder = -5
    this.rim.position.set(-160, 190, -240)
    this.key.position.set(210, 260, 330)
    this.scene.add(this.back, floor, this.bits, this.props, this.rim, this.rim.target, this.key, new T.HemisphereLight('#b9b4ff', '#201830', 0.9), this.lamp)
  }

  /** env は、金属に映す舞台の景色 */
  open(kind: KindName, skin: Skin, lost: boolean, env?: T.Texture) {
    this.scene.environment = env ?? null
    this.scene.environmentIntensity = 0.9
    this.hero?.root.removeFromParent()
    this.hero?.dispose()
    this.hero = undefined
    this.fallen?.removeFromParent()
    this.fallen = undefined
    for (const p of [...this.props.children]) {
      p.removeFromParent()
      p.traverse((o) => (o as T.Mesh).geometry?.dispose())
    }
    for (const w of this.words) {
      w.removeFromParent()
      w.geometry.dispose()
      w.material.map?.dispose()
      w.material.dispose()
    }
    this.words = []
    Object.assign(this, { kind, skin, lost, last: -1, shake: 0 })
    this.bits.geometry.dispose()
    const sprite = !lost && (kind === 'guren' || kind === 'yugen')
    this.bits.geometry = sprite ? new T.PlaneGeometry(2, 2) : !lost && kind === 'gougan' ? wrap(new T.DodecahedronGeometry(1, 0), 3) : new T.BoxGeometry(1, 1, 1)
    this.bits.material.dispose()
    this.bits.material = sprite ? soft(kind === 'guren') : !lost && kind === 'gougan' ? new T.MeshStandardMaterial({ map: picture('wall_c'), roughness: 0.92 }) : new T.MeshBasicMaterial({ color: new T.Color(1, 1, 1).multiplyScalar(lost ? 1.1 : 1.6) })
    ;(this.back.material.uniforms.color.value as T.Color).set(lost ? '#22364e' : kind === 'gougan' ? '#b0711c' : skin.glow)
    this.rim.color.set(lost ? '#7fa6d8' : skin.glow)
    this.lamp.color.set(skin.glow)
    if (lost) {
      this.fallen = new T.Group()
      this.fallen.add(armOf(kind, skin).group)
      this.scene.add(this.fallen)
      return
    }
    this.hero = machine(kind, skin)
    this.scene.add(this.hero.root)
    this.hero.root.scale.setScalar(KINDS[kind].body.height / 88)
    this.hero.set({ time: 0, weapon: HOLD[kind] })
    // 幽玄は宙に浮いているぶんも見込む
    this.tall = this.hero.tall + (kind === 'yugen' ? 12 : 0)
    if (kind === 'hayate') {
      // 体を包む竜巻
      const g = new T.LatheGeometry(Array.from({ length: 12 }, (_, i) => new T.Vector2(46 + (i / 11) ** 1.3 * 180, (i / 11) * 430)), 32)
      for (const [c, k] of [[skin.glow, 1], ['#ffffff', 0.5]] as const) {
        const m = new T.Mesh(g, swirl(c, 3, k, 5))
        m.name = 'storm'
        this.props.add(m)
      }
    }
    if (kind === 'gougan')
      for (let i = 0; i < 11; i++) {
        const crack = new T.Mesh(new T.BoxGeometry(1, 0.6, 1).translate(0, 0, 0.5), new T.MeshBasicMaterial({ color: new T.Color(skin.glow).multiplyScalar(2.2) }))
        crack.rotation.y = i * 0.571 + rnd(i) * 0.3
        crack.name = 'crack'
        this.props.add(crack)
      }
    if (kind === 'guren') {
      // 斬る軌跡の、大きな光
      const s = new T.Shape()
      s.absarc(0, 0, 1, -1.35, 1.35, false)
      s.absellipse(-0.18, 0, 1, 0.94, 1.3, -1.3, true, 0)
      const cut = new T.Mesh(new T.ShapeGeometry(s, 30), new T.MeshBasicMaterial({ color: new T.Color('#ffd9a0').multiplyScalar(2.4), transparent: true, side: T.DoubleSide, depthWrite: false }))
      cut.name = 'cut'
      this.props.add(cut)
    }
    ;[...'勝利'].forEach((ch) => {
      const e = document.createElement('canvas')
      e.width = e.height = 640
      const c = e.getContext('2d')!
      c.translate(320, 320)
      c.font = `800 560px ${FACE}`
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.lineJoin = 'round'
      c.lineWidth = 56
      c.strokeStyle = '#0c0714'
      c.strokeText(ch, 0, 22)
      c.lineWidth = 26
      c.strokeStyle = skin.glow
      c.strokeText(ch, 0, 22)
      const g = c.createLinearGradient(0, -280, 0, 280)
      g.addColorStop(0, '#fffbe8')
      g.addColorStop(0.55, skin.gold)
      g.addColorStop(1, skin.main)
      c.fillStyle = g
      c.fillText(ch, 0, 22)
      const map = new T.CanvasTexture(e)
      map.colorSpace = T.SRGBColorSpace
      const w = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
      w.renderOrder = -2
      this.words.push(w)
      this.scene.add(w)
    })
  }

  /** i 番目の光を置く */
  private bit(i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string | null, dir?: T.Vector3) {
    // 決めの構図では、勝者の前をふさがない
    if (this.near > 0 && !this.lost && z > -36) {
      const k = 1 - this.near
      sx *= k
      sy *= k
      sz *= k
    }
    const q = new T.Quaternion()
    if (dir) q.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
    this.bits.setMatrixAt(i, this.m.compose(new T.Vector3(x, y, z), q, new T.Vector3(sx, sy, sz)))
    if (color) this.bits.setColorAt(i, this.c.set(color))
  }

  /** 時刻 at を、いま通りすぎたか。1コマに何回進んでも、1度だけ成り立つ（途中を飛ばしたときは除く） */
  private hit(at: number) {
    return this.last < at && this.now >= at && this.now - this.last < 20
  }

  /** 登場の動き。e は登場が始まってからの時間 */
  private enter(e: number): Pose {
    const { kind, skin } = this
    const root = this.hero!.root
    const peak = PEAK[kind]
    const after = e - peak
    const hold = HOLD[kind]
    const pose: Pose = { time: e, weapon: hold, power: kind === 'yugen' || (kind === 'shigure' && after > 0) ? 0 : after > 0 ? 1 : 0.4 }
    root.position.set(0, 0, 0)
    root.scale.setScalar(KINDS[kind].body.height / 88)
    root.rotation.set(0, -Math.PI / 2 + TURN[kind], 0)
    if (this.hit(SHOW.enter + peak)) this.shake = kind === 'gougan' ? 60 : 34
    this.lamp.position.set(0, 90, 90)
    this.lamp.intensity = after >= 0 ? 7 * Math.exp(-after / 14) + (kind === 'yugen' ? 0.2 : 1.4) : 0.6 // 幽玄は顔の紙が白く飛ぶと、目が見えない

    if (kind === 'guren') {
      // 炎の竜が迫り、一太刀で上下に裂ける
      const path = (u: number) => new T.Vector3(Math.sin(u * 8.5) * 330 * (1.08 - u) + 40, 150 + Math.cos(u * 7) * 110 * (1.1 - u) - u * 40, -820 + u * 870)
      const lead = Math.min(1, e / peak) ** 1.3
      for (let i = 0; i < 150; i++) {
        const k = Math.floor(i / 3)
        const u = lead - k * 0.017
        const side = i % 2 ? 1 : -1
        const p = path(Math.max(0, u))
        const r = (after > 0 ? Math.max(0, 1 - after / 46) : 1) * (u > 0 ? 62 - k * 0.8 : 0) * (0.8 + rnd(i + Math.floor(e / 3)) * 0.5)
        if (after > 0) p.add(new T.Vector3(side * after * 5 + (rnd(i) - 0.5) * after * 3, side * after * 2.6, after * 3))
        const a = i * 2.4 + e * 0.3
        this.bit(i, p.x + Math.cos(a) * r * 0.5, Math.max(4, p.y + Math.sin(a) * r * 0.5), p.z, r * 0.8, r * 1.2, r * 0.8, ['#ff3d12', '#ff8a1f', '#ffe08a'][i % 3], new T.Vector3(Math.cos(a), Math.sin(a) + 0.3, -1.2).normalize())
      }
      for (let i = 150; i < N; i++) {
        // 舞い上がる火の粉と、まわりに残る炎
        const near = i < 230
        const a = i * 2.399
        const d = near ? 120 + rnd(i) * 130 : 60 + rnd(i) * 420
        const y = (rnd(i, 2) * 300 + e * (1 + rnd(i, 3) * 2)) % 300
        const s = after > 0 ? (near ? 15 * (1 - y / 300) * smooth(after / 24) : 2.6) : near ? 0 : 1.6
        this.bit(i, Math.cos(a) * d, near ? y * 0.28 : y, Math.sin(a) * d - 70, s, s * (near ? 1.9 : 1), s, ['#ff5a1f', '#ffc23d', '#ff2a0c'][i % 3])
      }
      pose.weapon = after < -6 ? -130 : after < 8 ? -130 + smooth((after + 6) / 12) * 200 : 70 + (hold - 70) * smooth((after - 26) / 26)
      pose.crouch = after < 20 ? 9 : 9 * (1 - smooth((after - 20) / 20))
      const cut = this.props.getObjectByName('cut') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
      cut.visible = after >= -2 && after < 26
      cut.position.set(-110, 84, 70)
      cut.rotation.set(0, 0, -0.5 + after * 0.012)
      cut.scale.setScalar(150 + after * 7)
      cut.material.opacity = Math.max(0, 1 - after / 26)
    } else if (kind === 'gougan') {
      // 天から落ちて、大地が割れる
      root.position.y = after < 0 ? 620 * (1 - (Math.max(0, e - 14) / (peak - 14)) ** 2) : 0
      pose.air = after < 0
      pose.weapon = after < -4 ? -120 : after < 26 ? 48 : 48 + (hold - 48) * smooth((after - 26) / 26)
      pose.crouch = after >= 0 ? 15 * (1 - smooth((after - 14) / 26)) : 0
      for (let i = 0; i < N; i++) {
        const slab = i < 90
        const a = i * 2.399
        const d = slab ? 105 + (i % 6) * 58 + rnd(i) * 40 : rnd(i) * 300
        const k = out((after - d / 22) / 14)
        if (slab) this.bit(i, Math.cos(a) * d, -46 + k * (34 + rnd(i, 2) * (18 + d * 0.16)), Math.sin(a) * d - 40, 24 + rnd(i, 3) * 20, 40 + rnd(i, 4) * 34, 22 + rnd(i) * 14, ['#a79fb4', '#b8a888', '#857d96'][i % 3], new T.Vector3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize())
        else {
          const f = Math.max(0, after)
          const y = 6 + f * (5 + rnd(i, 2) * 9) - f * f * 0.13
          const s = after > 0 ? 2 + rnd(i, 3) * 7 : 0
          this.bit(i, Math.cos(a) * (40 + d + f * 2.4), y < 3 ? 3 : y, Math.sin(a) * (40 + d + f * 2.4) - 30, s, s, s, i % 4 ? '#b0a6b4' : skin.glow)
        }
      }
      for (const [i, c] of this.props.children.entries()) c.scale.set(5 + (i % 3) * 3, 1, Math.max(0.01, 620 * out(after / 16)))
    } else if (kind === 'shigure') {
      // 豪雨が、傘のひと開きで宙に止まり、散る
      const stop = Math.min(e, peak) + Math.max(0, after) * 0.05
      const push = out((after - 22) / 34)
      for (let i = 0; i < N; i++) {
        const a = i * 2.399
        const d = 34 + rnd(i) * 520
        const y = (((rnd(i, 2) * 420 - stop * (15 + rnd(i, 3) * 6)) % 420) + 420) % 420
        const long = after < 0 ? 38 : 38 - 31 * smooth(after / 12)
        this.bit(i, Math.cos(a) * (d + push * 210), y + push * 40, Math.sin(a) * (d + push * 210) - 40, after < 0 ? 0.8 : 1.6 + smooth(after / 12) * 1.4, long, after < 0 ? 0.8 : 1.6 + smooth(after / 12) * 1.4, i % 3 ? '#5fc8ff' : '#e6f6ff')
      }
      // 背中の大傘が、ひと開きで広がる
      this.hero!.unfold = 0.2 + 0.98 * out((after + 8) / 12) - 0.12 * smooth((after - 34) / 30)
      pose.crouch = after < 0 ? 5 : 0
      pose.weapon = after < 0 ? 40 : 40 + (hold - 40) * smooth(after / 20)
    } else if (kind === 'hayate') {
      // 竜巻の中を、回りながら降りてくる
      const down = out((e - 8) / (peak - 8))
      root.position.y = 360 * (1 - down)
      root.rotation.y += (1 - down) * 26
      pose.air = after < 0
      pose.crouch = after >= 0 ? 12 * (1 - smooth((after - 8) / 22)) : 0
      const wide = after > 0 ? 1 + after * 0.05 : 1
      const thin = after > 0 ? Math.max(0, 1 - after / 60) : smooth(e / 16)
      for (let i = 0; i < N; i++) {
        const leaf = i >= 330
        const y = leaf ? (rnd(i) * 320 + e * 1.3) % 320 : (i / 330) * 430
        const a = i * 0.41 + e * (leaf ? 0.05 : 0.24) + y * 0.004
        const r = leaf ? 90 + rnd(i, 2) * 260 : (46 + y * 0.42) * wide
        const q = new T.Vector3(-Math.sin(a), 0.12, Math.cos(a)).normalize()
        const s = leaf ? 1 : thin
        this.bit(i, Math.cos(a) * r, y, Math.sin(a) * r - 20, leaf ? 3 : 1.2 * s, leaf ? 9 : 40 * s, leaf ? 0.6 : 1.2 * s, leaf ? (i % 2 ? '#7dffb0' : '#ffd23f') : ['#7dffb0', '#ffffff', '#2f9f74'][i % 3], q)
      }
      pose.weapon = hold
      this.hero!.unfold = after < 0 ? 0.35 : 0.35 + 0.8 * out(after / 14)
      this.props.children.forEach((o, i) => {
        o.visible = thin > 0.01
        o.rotation.y = -e * (0.22 + i * 0.07)
        o.scale.set(wide, 1, wide)
        ;((o as T.Mesh).material as T.ShaderMaterial).uniforms.k.value = thin * (i ? 0.5 : 1)
      })
    } else {
      // 闇の中で、千の灯籠が中央から外へ、一斉にともる
      root.position.y = 6 + Math.sin(e / 22) * 4
      const show = smooth((e - 30) / 36)
      root.scale.multiplyScalar(Math.max(0.01, show))
      for (let i = 0; i < N; i++) {
        const row = i % 14
        const a = Math.floor(i / 14) * 0.2094 + (row % 2) * 0.1
        const d = 170 + row * 46
        const x = Math.cos(a) * d
        const z = Math.sin(a) * d - 60
        const lit = after - d / 26
        const y = 18 + ((row * 37) % 210) + Math.sin(e / 30 + i) * 6 + Math.max(0, after) * 0.14
        const s = 6 + rnd(i) * 5
        const glow = lit > 0 ? 1 : 0.06
        this.bit(i, x, y, z > 120 ? z + 500 : z, s, s * 1.35, s, null)
        this.bits.setColorAt(i, this.c.set(i % 5 ? '#ffb347' : skin.glow).multiplyScalar(glow * (0.85 + Math.sin(e / 7 + i) * 0.15) * (lit > 0 && lit < 5 ? 1.7 : 1)))
      }
      pose.weapon = 20 + (hold - 20) * smooth(after / 24)
    }
    return pose
  }

  /** 負けたとき。雨の中へ武器が落ち、静かに濡れていく */
  private rain(t: number, wide: boolean) {
    for (let i = 0; i < N; i++) {
      const splash = i > 330
      const x = (rnd(i) - 0.5) * 620
      const z = (rnd(i, 2) - 0.6) * 520
      if (splash) {
        const k = (t / 22 + rnd(i, 3)) % 1
        this.bit(i, x, 1, z, 7 * k, 0.4, 7 * k, '#5f7fa6')
      } else this.bit(i, x, (((rnd(i, 3) * 360 - t * (8 + rnd(i, 4) * 3)) % 360) + 360) % 360, z, 0.45, 24, 0.45, i % 3 ? '#5c7ba3' : '#a9c3e2')
    }
    const g = this.fallen!
    // 落ちて、地面に突き立ち、わずかに揺れて止まる
    const k = Math.min(1, Math.max(0, t - 40) / 34)
    const hit = Math.max(0, t - 74)
    g.position.set(0, (this.kind === 'shigure' ? 30 : 74) + 280 * (1 - k * k), 0)
    g.rotation.set(0, 0.55, -Math.PI / 2 + 0.2 + (1 - k) * 2.6 + Math.sin(hit * 0.7) * 0.09 * Math.exp(-hit / 12))
    if (this.hit(74)) this.shake = 5
    this.lamp.position.set(0, 60, 80)
    this.lamp.intensity = 0.5
    this.back.material.uniforms.power.value = 0.75 * smooth(t / 60)
    const far = (330 + t * 0.12) * (wide ? 1 : 1.35)
    this.camera.position.set(40, 46, far)
    this.camera.lookAt(0, 84, 0)
  }

  /** t は決着からの時間。calm なら揺らさない */
  update(t: number, wide: boolean, calm: boolean, high: number) {
    this.now = t
    const u = this.back.material.uniforms
    u.t.value = t
    if (this.lost) this.rain(t, wide)
    else {
      const e = t - SHOW.enter
      this.near = smooth((t - SHOW.close) / 30)
      const pose = this.enter(Math.max(0, e))
      this.hero!.set(pose)
      const { near } = this
      u.power.value = 0.25 + 0.75 * smooth((e - PEAK[this.kind]) / 20)
      // 決め：低い位置から見上げる。足もとは結果の帯より上に置き、縦向きでは頭の上に文字の場所をあける
      const { tall } = this
      this.camera.fov = 34
      const foot = wide ? BAR / high + 0.025 : 0.17
      const part = wide ? Math.min(0.8, (1 - foot) * 0.9) : 0.52
      const girth = this.kind !== 'gougan' ? 1 : wide ? 1.3 : 1.45 // 剛巌は横に大きいので、少し引いて文字を見せる
      const d = (tall * girth) / part / (2 * Math.tan((17 * Math.PI) / 180))
      const from = new T.Vector3(150, 120, 560)
      const to = new T.Vector3(Math.sin(t / 130) * 14, tall * 0.13, d)
      this.camera.position.lerpVectors(from, to, near)
      this.camera.lookAt(new T.Vector3(0, 96, 0).lerp(new T.Vector3(0, ((tall * girth) / part) * (0.5 - foot), 0), near))
      this.words.forEach((w, i) => {
        const v = t - SHOW.word - i * 9
        w.visible = v >= 0
        if (v < 0) return
        if (this.hit(SHOW.word + i * 9 + 1)) this.shake = 30
        // 勝者の後ろの面に、体の左右（縦向きでは頭の上）へ分けて置く。体で隠さない
        const depth = 330
        const span = 2 * (d + depth) * Math.tan((17 * Math.PI) / 180)
        const broad = span * this.camera.aspect
        const slam = 1 + (1 - out(v / 7)) * 2.4
        const glyph = wide ? Math.min(span * 0.72, broad * 0.4) : broad * 0.48
        w.position.set(0, 0, 0)
        const at = wide ? new T.Vector3(broad * (girth > 1 ? (i ? 0.3 : -0.35) : i ? 0.265 : -0.3), span * (i ? 0.08 : 0.12), 0) : new T.Vector3((i ? 1 : -1) * broad * 0.24, span * 0.48 - glyph * (i ? 0.52 : 0.48), 0)
        w.quaternion.copy(this.camera.quaternion)
        w.position.copy(this.camera.position).add(new T.Vector3(at.x, at.y, -(d + depth)).applyQuaternion(this.camera.quaternion))
        w.rotateZ(i ? -0.05 : 0.06)
        w.scale.set(glyph * slam, glyph * slam * (wide ? 1.04 : 1), 1)
        w.material.opacity = Math.min(1, (v + 1) / 3)
      })
    }
    this.bits.instanceMatrix.needsUpdate = true
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true
    if (this.shake > 0.4 && !calm) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.4
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.4
    }
    this.shake *= 0.86 ** Math.max(0, t - this.last)
    this.last = t
  }
}
