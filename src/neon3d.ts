// 3つの舞台の景色。同じ「機械の城下町」の、雨の夜・月夜の湖・雪の天守
import * as T from 'three'
import { clock, drum, lathe, lit, Parts, picture, pipe, slab, stuff, whenLoaded, wrap } from './look3d'
import { ARENA, type Top } from './sim3'
import type { StageName } from './stages'

interface Theme {
  /** 床のふち、足場のふち、灯り */
  neon: [string, string, string]
  haze: string
  fog: [number, number]
  /** 空：地平、中ほど、天頂、雲 */
  sky: [string, string, string, string]
  /** 地平のネオンの照り返し */
  glow: [string, string, string]
  /** 空に足すもの（月、オーロラ） */
  more: string
  sun: string
  over: string
  under: string
  wall: string
  tile: string
  floor: string
}
export const THEMES: Record<StageName, Theme> = {
  dusk: {
    neon: ['#22d8ff', '#ff2f9e', '#ffc02e'], haze: '#1a1238', fog: [1500, 7600],
    sky: ['#1b0826', '#05040f', '#010106', '#21081f'], glow: ['#4d0a2b', '#05293d', '#3d1f05'], more: '',
    sun: '#aebcff', over: '#7f8cff', under: '#8a2c74', wall: '#6d6a86', tile: '#8c8fa8', floor: '#b4b6cc',
  },
  lake: {
    neon: ['#38ffc0', '#8f6bff', '#ffd98a'], haze: '#0a2036', fog: [1700, 8600],
    sky: ['#0c2a40', '#04101f', '#01040c', '#0f2f45'], glow: ['#0b3a4d', '#1c1a55', '#08383a'],
    more: `vec3 m = normalize(vec3(-.36,.34,.87)); float q = dot(d,m); vec3 f = normalize(cross(vec3(0.,1.,0.),m)); vec2 s = vec2(dot(d,f),dot(d,cross(m,f)))/.21; float r = length(s);
if (q > 0.) { float crater = texture2D(noise,s*.23+.4).g*.65+texture2D(noise,s*.6).r*.35; float rift = smoothstep(.35,.7,texture2D(noise,s*.42+.1).b);
float disc = smoothstep(1.,.975,r); c = mix(c, vec3(1.25,1.3,1.12)*(.42+crater*.75)*(1.-rift*.55)+vec3(.1,1.3,.95)*rift*.8, disc); c += vec3(.28,.46,.5)*exp(-max(0.,r-1.)*1.9)*(1.-disc)*.7;
for (int i=0;i<2;i++) { float R = 1.28+float(i)*.26; float a = atan(s.y,s.x)+t*(float(i)*.05-.03); c += vec3(.1,1.1,.8)*smoothstep(.014,.0,abs(r-R))*step(.22,fract(a*(3.+float(i)*4.)/6.2832)); } }`,
    sun: '#dcecff', over: '#7fb4d8', under: '#12605e', wall: '#5e7a8c', tile: '#6f93a0', floor: '#9fc0cc',
  },
  snow: {
    neon: ['#ff8a2a', '#ff2f48', '#9fe8ff'], haze: '#22314c', fog: [1200, 7000],
    sky: ['#2a3850', '#0f1830', '#050a1a', '#33415c'], glow: ['#4a2412', '#1c3a55', '#4a1420'],
    more: `float a2 = atan(d.z,d.x); float w = texture2D(noise,vec2(a2*.35+t*.004,h*.12)).g; float band = smoothstep(.0,.12,h-.16-w*.22)*smoothstep(.5,.0,h-.2-w*.3);
c += mix(vec3(.05,.75,.5), vec3(.55,.18,.9), smoothstep(.2,.55,h))*band*(.25+.75*pow(texture2D(noise,vec2(a2*1.9-t*.01,h*.05)).g,2.)*1.6)*.55;`,
    sun: '#e6efff', over: '#a6bfe6', under: '#6a4a52', wall: '#7c8698', tile: '#7f8798', floor: '#a9b4c6',
  },
}
let seed = 11
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const add = { transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false } as const
const HASH = 'float hash(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5453); }'

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const e = document.createElement('canvas')
  e.width = w
  e.height = h
  draw(e.getContext('2d')!)
  const t = new T.CanvasTexture(e)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** 実在しない漢字。別々の字の、左半分と右半分をつなぐ */
const LEFT = [...'銀煙湯狐鯉錆錠龍鋼朧']
const RIGHT = [...'鯨錬煌鏡餓機鮫燈鎧蝶']
function glyph(c: CanvasRenderingContext2D, n: number, x: number, y: number, size: number) {
  c.font = `900 ${size}px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (const [ch, from, wide] of [[LEFT[n % 10], -0.5, 0.42], [RIGHT[(n * 7 + 3) % 10], -0.08, 0.58]] as const) {
    c.save()
    c.beginPath()
    c.rect(x + from * size, y - size * 0.6, wide * size, size * 1.2)
    c.clip()
    c.fillText(ch, x, y)
    c.restore()
  }
}
/** 看板を8枚、1つの絵に並べる */
const signs = (NEON: string[]) =>
  canvas(1024, 512, (c) => {
    for (let i = 0; i < 8; i++) {
      const color = NEON[i % 3]
      const x = i * 128
      c.fillStyle = '#07050f'
      c.fillRect(x, 0, 128, 512)
      c.shadowColor = color
      c.shadowBlur = 16
      c.strokeStyle = color
      c.lineWidth = 6
      c.strokeRect(x + 12, 12, 104, 488)
      c.fillStyle = i % 4 === 3 ? '#ffffff' : color
      for (let k = 0; k < 4; k++) glyph(c, i * 4 + k * 3, x + 64, 74 + k * 121, 84)
      c.shadowBlur = 0
    }
  })
/** 窓明かり。ほとんどは消えている */
const windows = () =>
  canvas(256, 256, (c) => {
    c.clearRect(0, 0, 256, 256)
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const k = random()
        if (k > 0.44) continue
        c.fillStyle = k < 0.25 ? '#ffb95e' : k < 0.33 ? '#8fe6ff' : k < 0.38 ? '#ff7cc4' : '#6a5230'
        c.globalAlpha = 0.55 + random() * 0.45
        c.fillRect(x * 16 + 3, y * 16 + 4, 10, 8)
      }
  })

export class City {
  readonly root = new T.Group()
  /** 乗れる足場。カメラをふさぐときに透かす */
  readonly tops: { o: T.Group; m: T.Material[]; x: number; y: number; z: number; half: number }[] = []
  /** 蒸気の吹き出し口 */
  readonly vents: T.Vector3[] = []
  readonly haze: T.Fog
  readonly look: Theme
  private neon: string[]
  private snow?: T.Material
  private near = new T.Group() // 戦う場所。映り込みを撮るときは隠す
  private rain = new T.Group()
  private traffic: T.Group[] = []
  private holo: T.Object3D
  private wings: T.Object3D[] = []
  private beams: T.Object3D[] = []
  private eye = { value: new T.Vector3() }
  private cube = new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })
  /** 水たまりの映り込みの強さ。0 で切る */
  private mirror = { value: 1 }
  env?: T.Texture

  constructor(readonly stage: StageName, tops: readonly Top[]) {
    seed = 11
    this.look = THEMES[stage]
    this.neon = this.look.neon
    this.haze = new T.Fog(this.look.haze, ...this.look.fog)
    this.sky()
    this.town()
    if (stage === 'lake') this.water()
    if (stage === 'snow') this.peaks()
    this.holo = stage === 'dusk' ? this.fish() : stage === 'lake' ? this.lotus() : this.crane()
    this.arena()
    for (const p of tops) this.top(p)
    this.shower()
    this.root.add(this.near, this.rain)
    // 立体映像などを、先に正しい場所へ置く。映り込みを撮るときに、中心をふさがない
    this.tick(0, new T.Vector3())
  }

  private sky() {
    const { sky, glow, more } = this.look
    const rgb = (h: string) => `vec3(${new T.Color(h).toArray().map((v) => v.toFixed(4)).join(',')})`
    const dome = new T.Mesh(new T.SphereGeometry(9000, 32, 24), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: { t: clock, noise: { value: picture('dirt') } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float t; uniform sampler2D noise; varying vec3 d;
void main(){ float h = d.y; vec3 c = mix(${rgb(sky[0])}, ${rgb(sky[1])}, smoothstep(-.02,.34,h)); c = mix(c, ${rgb(sky[2])}, smoothstep(.3,.95,h));
vec2 p = d.xz/(abs(h)+.24); float n = texture2D(noise,p*.05+t*.0012).g*.6+texture2D(noise,p*.13-t*.002).g*.4; float a = atan(d.z,d.x);
c += (${rgb(glow[0])}*pow(max(0.,cos(a-.6)),3.) + ${rgb(glow[1])}*pow(max(0.,cos(a-2.9)),3.) + ${rgb(glow[2])}*pow(max(0.,cos(a-4.9)),4.))*4.*exp(-abs(h)*7.);
${more}
c += (${rgb(sky[3])}*6.*smoothstep(.42,0.,h)+vec3(.012,.02,.05))*smoothstep(.35,.85,n); gl_FragColor = vec4(c,1.); }`,
    }))
    dome.name = 'night'
    dome.renderOrder = -10
    this.root.add(dome)
  }

  /** 反った屋根。w は半分の幅 */
  private roof(w: number, h: number) {
    const g = new T.LatheGeometry([[1.12, 0.1], [1.06, 0], [0.84, 0.13], [0.62, 0.36], [0.47, 0.68], [0.42, 1]].map(([x, y]) => new T.Vector2(x * w * Math.SQRT2, y * h)), 4, Math.PI / 4)
    const flat = g.toNonIndexed()
    flat.computeVertexNormals()
    return wrap(flat, 420)
  }

  private town() {
    const p = new Parts()
    const { stage } = this
    const NEON = this.neon
    const wall = stuff('wall', { tint: this.look.wall })
    const wave = stuff('wave', { tint: this.look.wall })
    const tile = stuff('plate', { tint: this.look.tile, rough: 0.7 })
    const white = this.white()
    const lines = NEON.map((c) => lit(c, 2.1))
    const glass = new T.MeshBasicMaterial({ map: windows(), transparent: true, alphaTest: 0.05, side: T.DoubleSide, color: new T.Color(1.5, 1.5, 1.5) })
    glass.map!.wrapS = glass.map!.wrapT = T.RepeatWrapping
    const panes: T.BufferGeometry[] = []
    const board = signs(NEON)
    const boards: T.BufferGeometry[][] = [[], []]
    const sign = (x: number, y: number, z: number, turn: number, h: number, which: number) => {
      const g = new T.PlaneGeometry(h * 0.25, h)
      const uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + which) / 8)
      g.applyMatrix4(new T.Matrix4().makeRotationY(turn).setPosition(x, y, z))
      boards[which % 5 === 1 ? 1 : 0].push(g)
      p.put(slab(h * 0.27, h * 1.03, h * 0.035, 1, 420), wave, x + Math.sin(turn) * -h * 0.03, y, z - Math.cos(turn) * h * 0.03, 0, turn)
    }
    const tower = (a: number, d: number, size: number, floors: number, base: number, rise: number) => {
      const turn = a + Math.PI
      const [cx, cz] = [Math.sin(a) * d, Math.cos(a) * d]
      const place = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => p.put(g, m, cx + x * Math.cos(turn) + z * Math.sin(turn), y, cz - x * Math.sin(turn) + z * Math.cos(turn), 0, turn)
      let y = base
      const line = Math.floor(random() * 3)
      for (let i = 0; i < floors; i++) {
        const k = size * (1 - i * (0.5 / floors))
        const h = rise * (i ? 0.62 : 1.5) * (0.85 + random() * 0.3)
        place(wrap(new T.BoxGeometry(k * 2, h, k * 2), 420), i % 2 ? wave : wall, 0, y + h / 2, 0)
        // 中央を向く3面にだけ窓をつける
        for (const side of [-1, 0, 1]) {
          const g = new T.PlaneGeometry(k * 1.86, h * 0.86)
          const uv = g.attributes.uv
          const shift = Math.floor(random() * 16) / 16
          for (let n = 0; n < uv.count; n++) uv.setXY(n, (uv.getX(n) * Math.round((k * 1.86) / 34)) / 16 + shift, (uv.getY(n) * Math.round((h * 0.86) / 44)) / 16 + shift)
          g.applyMatrix4(new T.Matrix4().makeTranslation(0, 0, k * 1.012)).applyMatrix4(new T.Matrix4().makeRotationY((side * Math.PI) / 2)).applyMatrix4(new T.Matrix4().makeRotationY(turn).setPosition(cx, y + h / 2, cz))
          panes.push(g)
        }
        y += h
        const last = i === floors - 1
        const high = size * (last ? 0.62 : 0.26)
        const eave = k * 1.16
        place(this.roof(eave, high), tile, 0, y - 4, 0)
        if (stage === 'snow') place(this.roof(eave * 0.965, high * 0.98), white, 0, y + 9, 0)
        // 軒のネオン
        if (i % 2 === line % 2 || last)
          for (const s of [-1, 1]) {
            place(wrap(new T.BoxGeometry(eave * 2.1, 5 + size * 0.012, 6)), lines[(line + i) % 3], 0, y + 2, s * eave * 1.07)
            place(wrap(new T.BoxGeometry(6, 5 + size * 0.012, eave * 2.1)), lines[(line + i) % 3], s * eave * 1.07, y + 2, 0)
          }
        y += high * (last ? 1 : 0.4)
      }
      place(drum(5, 9, size * 0.9, 8), tile, 0, y + size * 0.3, 0)
      place(wrap(new T.SphereGeometry(13, 10, 8)), lines[1], 0, y + size * 0.76, 0)
    }
    if (stage === 'lake') {
      // 半分しずんだ都。水の上に、まばらに立つ
      for (let i = 0; i < 15; i++) {
        const size = 170 + random() * 150
        tower(i * 2.399 + 0.9, 2500 + Math.sqrt(i / 15) * 1500, size, 1 + Math.floor(random() * 3), -900, 300 + random() * 120)
      }
      for (let i = 0; i < 11; i++) tower((i / 11) * Math.PI * 2 + 0.35 + random() * 0.2, 4300 + random() * 2100, 300 + random() * 200, 4 + Math.floor(random() * 3), -950, 430 + random() * 220)
    } else {
      // 近くの低い町並み
      for (let i = 0; i < 46; i++) {
        const size = 150 + random() * 150
        tower(i * 2.399, 1750 + Math.sqrt(i / 46) * 1500, size, 1 + Math.floor(random() * 2), -1150, 330 + random() * 170)
      }
      // 奥にそびえる高層の城
      const n = stage === 'snow' ? 13 : 24
      for (let i = 0; i < n; i++) tower((i / n) * Math.PI * 2 + random() * 0.14, 3700 + random() * (stage === 'snow' ? 900 : 2300), 300 + random() * 240, 4 + Math.floor(random() * 4), -1150, 440 + random() * 260)
      tower(0.42, 2900, 520, 6, -1150, 540)
      tower(3.6, 3000, 460, 5, -1150, 560)
    }
    for (let i = 0; i < (stage === 'dusk' ? 26 : 12); i++) {
      const a = i * 2.399 + 0.5
      const d = (stage === 'lake' ? 2100 : 1450) + random() * 1700
      sign(Math.sin(a) * d, (stage === 'lake' ? -260 : 40) + random() * 460, Math.cos(a) * d, a + Math.PI + (random() - 0.5) * 0.7, 300 + random() * 330, i % 8)
    }
    p.into(this.root, false)
    const merge = (list: T.BufferGeometry[], m: T.Material) => {
      const q = new Parts()
      // 画像の位置を、そのまま使う
      for (const g of list) {
        const flat = g.toNonIndexed()
        flat.setAttribute('wear', new T.BufferAttribute(new Float32Array(flat.attributes.position.count), 1))
        q.put(flat, m)
      }
      q.into(this.root, false)
    }
    merge(panes, glass)
    const steady = new T.MeshBasicMaterial({ map: board, side: T.DoubleSide, color: new T.Color(2.2, 2.2, 2.2) })
    // ときどきまたたく看板
    const faulty = steady.clone()
    faulty.onBeforeCompile = (s) => {
      s.uniforms.t = clock
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float t;\nvoid main() {').replace('#include <opaque_fragment>', 'outgoingLight *= .25+.75*step(.12, fract(sin(floor(t*13.))*43.7)+step(.35,fract(t*.21)));\n#include <opaque_fragment>')
    }
    merge(boards[0], steady)
    merge(boards[1], faulty)
    // 下の、ぬれた道
    if (stage !== 'lake') {
      const road = new T.Mesh(wrap(new T.CircleGeometry(7600, 48).rotateX(-Math.PI / 2), 700), stage === 'snow' ? white : stuff('road', { rough: 0.35, tint: '#b8b4d8' }))
      road.position.y = -1150
      this.root.add(road)
    }
    // 飛び交う光。輪ごと回す
    for (let i = 0; i < 5; i++) {
      const g = new T.Group()
      const q = new Parts()
      const r = 1900 + i * 520
      for (let k = 0; k < 9; k++) {
        const a = random() * 6.28
        const y = -160 + i * 190 + random() * 90
        q.put(wrap(new T.BoxGeometry(70, 5, 7)), lit([NEON[0], '#ffffff', NEON[1], NEON[2], '#ff4a2a'][(i + k) % 5], 2.6), Math.sin(a) * r, y, Math.cos(a) * r, 0, a)
      }
      q.into(g, false)
      g.userData.speed = (i % 2 ? -1 : 1) * (0.05 + i * 0.012)
      this.traffic.push(g)
      this.root.add(g)
    }
    // 空を照らす光の帯
    for (const [a, d, c] of [[1.3, 3300, stage === 'snow' ? '#ff9a4a' : '#3b6cff'], [3.3, 3600, NEON[1]], [5.2, 3400, NEON[0]]] as const) {
      const cone = new T.Mesh(new T.CylinderGeometry(420, 26, 5200, 20, 1, true).translate(0, 2600, 0), new T.ShaderMaterial({
        ...add, uniforms: { c: { value: new T.Color(c) } },
        vertexShader: 'varying vec2 u; varying float e; void main(){ u = uv; vec4 p = modelViewMatrix*vec4(position,1.); e = abs(dot(normalize(normalMatrix*normal), normalize(p.xyz))); gl_Position = projectionMatrix*p; }',
        fragmentShader: 'uniform vec3 c; varying vec2 u; varying float e; void main(){ gl_FragColor = vec4(c*pow(1.-u.y,1.6)*e*e*.34,1.); }',
      }))
      cone.position.set(Math.sin(a) * d, -400, Math.cos(a) * d)
      this.beams.push(cone)
      this.root.add(cone)
    }
  }

  /** 城のまわりを泳ぐ、立体映像の鯉 */
  private fish() {
    const n = 40
    const [at, uv, index]: number[][] = [[], [], []]
    const ring = 14
    for (let i = 0; i <= n; i++) {
      const k = i / n
      const r = Math.max(0.17, Math.sin(Math.min(1, k * 1.12) ** 0.62 * Math.PI) * 0.9 + 0.13 * (1 - k))
      for (let j = 0; j <= ring; j++) {
        const a = (j / ring) * Math.PI * 2
        at.push((0.5 - k) * 1000, Math.sin(a) * r * 145, Math.cos(a) * r * 92)
        uv.push(k, j / ring)
        if (i < n && j < ring) {
          const o = i * (ring + 1) + j
          index.push(o, o + 1, o + ring + 1, o + 1, o + ring + 2, o + ring + 1)
        }
      }
    }
    // 尾、背びれ、胸びれ
    const fin = (...p: [number, number, number][]) => {
      const o = at.length / 3
      for (const [x, y, z] of p) {
        at.push(x, y, z)
        uv.push(0.5 - x / 1000, 0.2 + y / 900)
      }
      for (let i = 1; i < p.length - 1; i++) index.push(o, o + i, o + i + 1)
    }
    fin([-380, 0, 0], [-560, 170, 0], [-760, 230, 0], [-640, 20, 0], [-790, -190, 0], [-560, -130, 0])
    fin([190, 128, 0], [110, 250, 0], [-60, 210, 0], [-190, 96, 0])
    for (const s of [-1, 1]) fin([250, -50, s * 70], [170, -130, s * 260], [60, -140, s * 250], [130, -70, s * 78])
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    g.computeVertexNormals()
    const fish = new T.Mesh(g, new T.ShaderMaterial({
      ...add, uniforms: { t: clock },
      vertexShader: `uniform float t; varying vec2 u; varying float e, y; void main(){ u = uv; vec3 p = position; float k = .5-p.x/1000.; p.z += sin(k*5.-t*2.4)*110.*k*k; vec4 w = modelMatrix*vec4(p,1.); y = w.y; vec4 q = viewMatrix*w; vec3 n = normalMatrix*normal; e = length(n) > .001 ? clamp(1.-abs(dot(normalize(n), normalize(q.xyz))),0.,1.) : 0.; gl_Position = projectionMatrix*q; }`,
      fragmentShader: `uniform float t; varying vec2 u; varying float e, y; ${HASH}
void main(){ float line = .45+.55*step(.45,fract(y*.055-t*1.4)); vec2 s = vec2(u.x*34., u.y*14.+step(1.,mod(u.x*34.,2.))*.5); float scale = smoothstep(.34,.5,length(fract(s)-.5));
float patch_ = smoothstep(.1,.3,sin(u.x*17.+1.)*sin(u.y*12.6)); vec3 c = mix(vec3(.05,.75,1.), vec3(1.,.12,.45), patch_); float jump = step(.985,hash(vec2(floor(t*9.),floor(y*.03))));
gl_FragColor = vec4(c*(.1+pow(clamp(e,0.,1.),1.6)*1.25+scale*.28)*line*(1.+jump*2.)*.95,1.); }`,
    }))
    fish.frustumCulled = false
    this.root.add(fish)
    return fish
  }

  /** 雪。うっすら青く、細かく光る */
  private white() {
    const m = stuff('wall', { tint: '#dfe9f8', metal: 0, rough: 0.95, normal: 1 })
    const before = m.onBeforeCompile
    m.onBeforeCompile = (s, gl) => {
      before.call(m, s, gl)
      s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\ndiffuseColor.rgb = mix(vec3(.5,.58,.72), vec3(.86,.92,1.), smoothstep(.1,.8,diffuseColor.g+dirt.g*.4));')
    }
    m.customProgramCacheKey = () => 'white'
    return m
  }

  /** 立体映像の材質。走査線と、ときどきの乱れ */
  private light(a: string, b: string, power = 1) {
    return new T.ShaderMaterial({
      ...add, uniforms: { t: clock, a: { value: new T.Color(a) }, b: { value: new T.Color(b) }, power: { value: power } },
      vertexShader: 'varying vec2 u; varying float e, y; void main(){ u = uv; vec4 w = modelMatrix*vec4(position,1.); y = w.y; vec4 q = viewMatrix*w; vec3 n = normalMatrix*normal; e = length(n) > .001 ? 1.-abs(dot(normalize(n), normalize(q.xyz))) : 0.; gl_Position = projectionMatrix*q; }',
      fragmentShader: `uniform float t, power; uniform vec3 a, b; varying vec2 u; varying float e, y; ${HASH}
void main(){ float line = .5+.5*step(.45,fract(y*.05-t*1.4)); float rib = smoothstep(.42,.5,abs(fract(u.x*7.)-.5)); float jump = step(.985,hash(vec2(floor(t*9.),floor(y*.03))));
gl_FragColor = vec4(mix(a,b,clamp(u.y,0.,1.))*(.1+pow(clamp(e,0.,1.),1.6)*.9+rib*.3+smoothstep(.9,1.,u.y)*.7)*line*(1.+jump*2.)*power,1.); }`,
    })
  }

  /** 湖の上に咲く、立体映像の大きな蓮 */
  private lotus() {
    const o = new T.Group()
    const m = this.light('#1fd8b0', '#c79bff', 0.85)
    for (const [n, long, wide, lean] of [[10, 620, 210, 0.95], [9, 560, 190, 0.62], [7, 470, 160, 0.3]]) {
      const g = new T.PlaneGeometry(1, 1, 6, 12)
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) {
        const [u, k] = [p.getX(i) * 2, p.getY(i) + 0.5]
        const w = Math.sin(Math.min(1, k * 1.02) ** 0.72 * Math.PI) ** 0.8 * wide
        p.setXYZ(i, u * w * 0.5, k * long, -(u * u) * w * 0.3 + k * k * long * 0.16)
      }
      g.computeVertexNormals()
      for (let i = 0; i < n; i++) {
        const petal = new T.Mesh(g, m)
        petal.rotation.order = 'YXZ'
        petal.rotation.y = (i / n) * Math.PI * 2 + lean
        petal.userData.lean = lean
        this.wings.push(petal)
        o.add(petal)
      }
    }
    this.root.add(o)
    return o
  }

  /** 雪の空を舞う、立体映像の鶴 */
  private crane() {
    const o = new T.Group()
    const [ice, red] = [this.light('#5fd0ff', '#ffffff', 0.9), this.light('#ff3a4a', '#ffb0a0', 1.4)]
    const tube = (points: number[][], r: number, m: T.Material) => {
      const g = new T.TubeGeometry(new T.CatmullRomCurve3(points.map(([x, y]) => new T.Vector3(x, y, 0))), 26, 1, 10)
      const p = g.attributes.position
      const path = (g.parameters.path as T.Curve<T.Vector3>)
      const v = new T.Vector3()
      for (let i = 0; i < p.count; i++) {
        const k = Math.floor(i / 11) / 26
        path.getPointAt(k, v)
        const s = r * (0.16 + Math.sin(Math.PI * k ** 1.5) ** 1.2)
        p.setXYZ(i, v.x + (p.getX(i) - v.x) * s, v.y + (p.getY(i) - v.y) * s, v.z + (p.getZ(i) - v.z) * s)
      }
      g.computeVertexNormals()
      o.add(new T.Mesh(g, m))
    }
    tube([[560, 60], [430, 40], [300, -16], [120, 0], [-120, 8], [-330, 40]], 74, ice)
    const top = new T.Mesh(new T.SphereGeometry(26, 12, 10), red)
    top.position.set(520, 66, 0)
    const bill = new T.Mesh(new T.ConeGeometry(12, 130, 6).rotateZ(-Math.PI / 2), red)
    bill.position.set(620, 58, 0)
    o.add(top, bill)
    for (const z of [-14, 14]) {
      const leg = new T.Mesh(new T.CylinderGeometry(4, 4, 340, 6).rotateZ(Math.PI / 2), red)
      leg.position.set(-470, 20, z)
      o.add(leg)
    }
    for (const side of [-1, 1]) {
      const wing = new T.Group()
      for (let i = 0; i < 9; i++) {
        const long = 560 - Math.abs(i - 2.4) * 36
        const g = new T.PlaneGeometry(64, long, 2, 6).translate(0, long / 2, 0).rotateX(Math.PI / 2)
        const f = new T.Mesh(g, i > 5 ? red : ice)
        f.rotation.y = (i - 2) * 0.17
        f.position.set(90 - i * 26, i * 1.5, 0)
        wing.add(f)
      }
      wing.scale.z = side
      wing.userData.side = side
      this.wings.push(wing)
      o.add(wing)
    }
    this.root.add(o)
    return o
  }

  /** 月を映す、黒い湖。光る鳥居の列と、灯籠の小舟 */
  private water() {
    const NEON = this.neon
    const m = new T.ShaderMaterial({
      fog: false, uniforms: { t: clock, noise: { value: picture('dirt') }, city: { value: this.cube.texture }, mirror: this.mirror, haze: { value: new T.Color(this.look.haze) } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }',
      fragmentShader: `uniform float t, mirror; uniform sampler2D noise; uniform samplerCube city; uniform vec3 haze; varying vec3 w;
float high(vec2 p){ return texture2D(noise,p*.00042+t*.006).g*.6+texture2D(noise,p.yx*.0011-t*.009).g*.4; }
void main(){ vec3 ray = normalize(w-cameraPosition); float d = length(w-cameraPosition); float e = 14.; float h = high(w.xz); vec2 g = vec2(high(w.xz+vec2(e,0.))-h, high(w.xz+vec2(0.,e))-h)*1.5*exp(-d/5200.);
vec3 n = normalize(vec3(-g.x,1.,-g.y)); vec3 r = reflect(ray,n); r.y = abs(r.y)+.015; vec3 c = vec3(.006,.022,.034);
float f = .06+.94*pow(1.-clamp(-dot(ray,n),0.,1.),3.); c += min(textureCube(city,r).rgb,vec3(2.6))*f*mirror+vec3(.02,.09,.1)*f*(1.-mirror); gl_FragColor = vec4(mix(c, haze, smoothstep(3200.,8200.,d)*.85),1.); }`,
    })
    const lake = new T.Mesh(new T.CircleGeometry(8800, 64).rotateX(-Math.PI / 2), m)
    lake.position.y = -760
    this.near.add(lake)
    const p = new Parts()
    const post = stuff('steel', { tint: '#8fa4b4' })
    // 鳥居の列が、月へ向かってのびる
    for (let i = 0; i < 9; i++) {
      const a = -0.39
      const d = 1700 + i * 520
      const [x, z] = [Math.sin(a) * d, Math.cos(a) * d]
      const k = 1.5
      const at = (g: T.BufferGeometry, m: T.Material, dx: number, y: number) => p.put(g, m, x + Math.cos(a) * dx * k, -760 + y * k, z - Math.sin(a) * dx * k, 0, a, 0, k)
      for (const s of [-1, 1]) at(drum(17, 21, 400, 10), post, s * 150, 190)
      for (const s of [-1, 1]) at(wrap(new T.CylinderGeometry(5, 5, 330, 8)), lit(NEON[i % 2], 2), s * 128, 170)
      at(slab(430, 30, 46, 1, 200), post, 0, 398)
      at(wrap(new T.BoxGeometry(440, 8, 50)), lit(NEON[i % 2], 2.2), 0, 378)
      at(slab(340, 20, 30, 1, 200), post, 0, 318)
    }
    // 灯籠の小舟
    for (let i = 0; i < 40; i++) {
      const a = i * 2.399
      const d = 1150 + Math.sqrt(i / 40) * 2900
      p.put(slab(46, 12, 46, 0.7, 200), post, Math.sin(a) * d, -752, Math.cos(a) * d, 0, a)
      p.put(wrap(new T.CylinderGeometry(17, 15, 44, 8)), lit(i % 4 ? '#ffb45a' : NEON[0], 1.9), Math.sin(a) * d, -724, Math.cos(a) * d)
    }
    p.into(this.root, false)
  }

  /** 町を囲む、雪の峰 */
  private peaks() {
    const p = new Parts()
    const [rock, white] = [stuff('wall', { tint: '#56627a' }), this.white()]
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + random() * 0.2
      const d = 6300 + random() * 900
      const [r, h] = [1100 + random() * 600, 1700 + random() * 1900]
      for (const [m, k, up] of [[rock, 1, 0], [white, 0.6, 0.42]] as const) {
        const g = new T.ConeGeometry(r * k * 1.02, h * k, 11, 5)
        const at = g.attributes.position
        for (let n = 0; n < at.count; n++) {
          const [x, y, z] = [at.getX(n), at.getY(n), at.getZ(n)]
          const q = 1 + Math.sin(Math.atan2(z, x) * 5 + i) * 0.16 + Math.sin(Math.atan2(z, x) * 11 + y * 0.004) * 0.09
          at.setXYZ(n, x * q, y, z * q)
        }
        const flat = g.toNonIndexed()
        flat.computeVertexNormals()
        p.put(wrap(flat, 900), m, Math.sin(a) * d, -1150 + h * (up + k / 2), Math.cos(a) * d, 0, a)
      }
    }
    p.into(this.root, false)
  }

  /** ぬれた屋上。水たまりには、撮っておいた街を映す */
  private floor() {
    const { stage } = this
    const m = stuff('plate', { tint: this.look.floor, rough: 0.62, metal: 0.9, normal: 2 })
    const before = m.onBeforeCompile
    m.onBeforeCompile = (s, gl) => {
      before.call(m, s, gl)
      Object.assign(s.uniforms, { t: clock, city: { value: this.cube.texture }, mirror: this.mirror })
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vAt;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix*vec4(position,1.)).xyz;')
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `uniform float t, mirror; uniform samplerCube city; varying vec3 vAt; ${HASH}
vec2 ripple(vec2 p){ vec2 c = floor(p); float h = hash(c), k = fract(t*1.25+h); vec2 f = fract(p)-.5-(vec2(hash(c+3.),hash(c+9.))-.5)*.4; float d = length(f), r = k*.46; return f/max(d,.01)*sin((d-r)*52.)*smoothstep(.085,.0,abs(d-r))*(1.-k); }
void main() {`)
        .replace('float grime =', `float deep = texture2D(dirtMap, vAt.xz/1500.+.13).g*.62+texture2D(dirtMap, vAt.zx/610.).g*.38+(.5-texture2D(roughnessMap, vMapUv).r)*.3;
float pool = ${stage === 'lake' ? 'smoothstep(.27,.36,deep)' : 'smoothstep(.36,.47,deep)'};${stage === 'snow' ? '\nfloat drift = texture2D(dirtMap, vAt.xz/1500.+.41).g*.55+texture2D(dirtMap, vAt.zx/520.+.2).g*.45; vec2 rim2 = abs(vAt.xz)/' + ARENA.toFixed(1) + '; float snow = smoothstep(.42,.72,drift+smoothstep(.72,1.,max(rim2.x,rim2.y))*.26); pool = smoothstep(.3,.42,deep)*(1.-snow);' : ''}
float grime =`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\ndiffuseColor.rgb *= 1.-pool*.72;${stage === 'snow' ? ' diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.16,.21,.32), vec3(.42,.5,.64), smoothstep(.45,.85,drift)), snow);' : ''}`)
        .replace('metalnessFactor = mix(metalnessFactor, 1., worn);', `metalnessFactor *= 1.-pool; roughnessFactor = mix(roughnessFactor, .07, pool);${stage === 'snow' ? ' metalnessFactor *= 1.-snow; roughnessFactor = mix(roughnessFactor, .92, snow);' : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nvec2 wave = ${stage === 'dusk' ? '(ripple(vAt.xz/46.)+ripple(vAt.zx/31.+7.))*.16' : stage === 'lake' ? '(vec2(texture2D(dirtMap,vAt.xz/420.+t*.02).g, texture2D(dirtMap,vAt.zx/390.-t*.017).g)-.45)*.1' : '(vec2(texture2D(dirtMap,vAt.xz/200.).r, texture2D(dirtMap,vAt.zx/200.).r)-.4)*.07'};\nnormal = normalize(mix(normal, normalize((viewMatrix*vec4(wave.x,1.,wave.y,0.)).xyz), pool));`)
        .replace('float side = pow', `vec3 up = normalize(vec3(wave.x,1.,wave.y)); vec3 ray = normalize(vAt-cameraPosition); vec3 back = reflect(ray, up); back.y = abs(back.y);
float far = 3000.; vec3 o = vec3(vAt.x,0.,vAt.z)/far; float b = dot(o,back); vec3 hit = o+back*(-b+sqrt(max(0.,b*b-dot(o,o)+1.)));
float face = .1+.9*pow(1.-saturate(-dot(ray,up)),2.2); outgoingLight += min(textureCube(city, hit).rgb, vec3(${stage === 'dusk' ? '2.4' : stage === 'lake' ? '.5' : '1.05'}))*pool*face*mirror*1.15;
float side = pow`)
    }
    m.customProgramCacheKey = () => `floor${stage}`
    return m
  }

  private arena() {
    const [CYAN, PINK, GOLD] = this.neon
    const NEON = this.neon
    const p = new Parts()
    const wide = ARENA * 2
    const plate = stuff('plate', { tint: '#787c94', rough: 0.7 })
    const steel = stuff('steel', { tint: '#c4c6d8', wear: true })
    const g = this.near
    const top = new T.Mesh(wrap(new T.PlaneGeometry(wide + 10, wide + 10).rotateX(-Math.PI / 2), 430), this.floor())
    top.receiveShadow = true
    g.add(top)
    p.put(slab(wide + 40, 44, wide + 40, 1, 300), plate, 0, -24)
    // 中央の紋。床に埋めた細い光
    const crest = new T.MeshBasicMaterial({ color: new T.Color(GOLD).multiplyScalar(0.95), transparent: true, opacity: 0.8 })
    for (const [r1, r2] of [[300, 307], [240, 244]]) {
      const o = new T.Mesh(new T.RingGeometry(r1, r2, 72), crest)
      o.rotation.x = -Math.PI / 2
      o.position.y = 1.6
      g.add(o)
    }
    const edge = lit(CYAN, 2.2)
    const lamps = [lit(GOLD, 2.4), lit(PINK, 2.4)]
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const [s, c] = [Math.sin(a), Math.cos(a)]
      // ふちの光る線。落ちるところが分かるようにする
      p.put(wrap(new T.BoxGeometry(wide + 8, 5, 7)), edge, s * ARENA, 3, c * ARENA, 0, a)
      // 瓦：ぬれた黒い金属
      for (let k = -20; k <= 20; k++) p.put(drum(14, 14, 66, 10), plate, s * (ARENA + 8) + c * k * 41, -58, c * (ARENA + 8) - s * k * 41, Math.PI / 2, 0, -a)
      if (this.stage === 'snow') for (let k = -9; k <= 9; k++) p.put(wrap(new T.SphereGeometry(1, 9, 7), 0.4), this.snow ??= this.white(), s * (ARENA + 24) + c * k * 92, -34, c * (ARENA + 24) - s * k * 92, 0, a, 0, [62, 20 + ((k * k * 7) % 5) * 3, 26])
      // かどの灯り
      const d = ARENA - 24
      const [x, z] = [i < 2 ? d : -d, i % 2 ? d : -d]
      p.put(drum(7, 12, 170, 12), steel, x, 85, z)
      p.put(drum(20, 24, 12, 8), steel, x, 166, z)
      p.put(drum(28, 20, 14, 8), steel, x, 232, z)
      p.put(wrap(new T.CylinderGeometry(17, 17, 52, 14)), lamps[i % 2], x, 198, z)
      for (let k = 0; k < 6; k++) p.put(drum(1.8, 1.8, 58, 6), steel, x + Math.sin(k * 1.047) * 21, 198, z + Math.cos(k * 1.047) * 21)
      p.put(pipe([[x, 160, z], [x * 1.02, 120, z * 1.02], [x * 1.035, 40, z * 1.035], [x * 1.03, -40, z * 1.03]], 4), steel)
      // 排気口。床の外、軒の下から蒸気が上がる
      for (const q of [-0.5, 0.46]) {
        const [vx, vz] = [s * (ARENA + 62) + c * q * ARENA, c * (ARENA + 62) - s * q * ARENA]
        p.put(drum(30, 26, 90, 12), plate, vx, -96, vz)
        p.put(lathe([[30, 0], [35, 4, 1], [35, 14, 1], [28, 16, 0.6], [27, 2]], 16), steel, vx, -58, vz)
        p.put(wrap(new T.CircleGeometry(26, 14).rotateX(-Math.PI / 2)), lit('#ff5a1f', 1.3), vx, -52, vz)
        this.vents.push(new T.Vector3(vx, -44, vz))
      }
    }
    // 屋上の下は、天守そのもの
    const wall = stuff('wave', { tint: '#5d5a78' })
    for (let i = 0; i < 3; i++) {
      const k = (0.86 + i * 0.13) * ARENA
      p.put(wrap(new T.BoxGeometry(k * 1.72, 250, k * 1.72), 340), wall, 0, -175 - i * 330)
      p.put(this.roof(k * 1.16, 120), plate, 0, -400 - i * 330)
      for (const s of [-1, 1]) {
        p.put(wrap(new T.BoxGeometry(k * 2.4, 7, 7)), lit(NEON[i], 2), 0, -398 - i * 330, s * k * 1.24)
        p.put(wrap(new T.BoxGeometry(7, 7, k * 2.4)), lit(NEON[i], 2), s * k * 1.24, -398 - i * 330, 0)
      }
    }
    p.into(g)
    for (const [x, z, c] of [[-520, -520, CYAN], [560, 380, PINK], [-420, 620, GOLD]] as const) {
      const l = new T.PointLight(c, 3.4, 1300, 0.42)
      l.position.set(x, 250, z)
      g.add(l)
    }
  }

  private top(p: Top) {
    const o = new T.Group()
    const q = new Parts()
    const plate = stuff('plate', { tint: '#c0c2d6', rough: 0.55, wear: true, normal: 2 })
    const steel = stuff('steel', { tint: '#b4b6c8', wear: true })
    const glow = lit(this.neon[1], 2.2)
    const h = p.half
    q.put(slab(h * 2, 18, h * 2, 1, 260), plate, 0, -9)
    for (const s of [-1, 1]) {
      // 乗れる高さが分かるように、ふちを光らせる
      q.put(wrap(new T.BoxGeometry(h * 2 - 6, 3.4, 2)), glow, 0, -8, s * (h + 0.6))
      q.put(wrap(new T.BoxGeometry(2, 3.4, h * 2 - 6)), glow, s * (h + 0.6), -8, 0)
      for (const z of [-1, 1]) {
        q.put(drum(5.5, 7, -p.y - 14, 12), steel, s * (h - 14), p.y / 2 - 9, z * (h - 14))
        q.put(drum(11, 13, 12, 12), steel, s * (h - 14), p.y + 6, z * (h - 14))
        q.put(drum(9, 9, 9, 12), steel, s * (h - 14), p.y * 0.45, z * (h - 14))
      }
    }
    if (this.stage === 'snow') q.put(wrap(new T.SphereGeometry(1, 14, 8), 0.4), (this.snow ??= this.white()), h * 0.2, -1, -h * 0.25, 0, 0.4, 0, [h * 0.6, 5, h * 0.46])
    q.into(o)
    o.position.set(p.x, -p.y, p.z)
    this.near.add(o)
    const m = [plate, steel, glow] as T.Material[]
    for (const each of m) each.transparent = true
    this.tops.push({ o, m, x: p.x, y: -p.y, z: p.z, half: h })
  }

  private shower() {
    // 雨：カメラのまわりの箱の中だけに降らせる
    const n = 1500
    const [at, end]: number[][] = [[], []]
    for (let i = 0; i < n; i++) {
      const s = [random(), random(), random()]
      at.push(...s, ...s)
      end.push(0, 1)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
    g.setAttribute('end', new T.Float32BufferAttribute(end, 1))
    const drops = new T.LineSegments(g, new T.ShaderMaterial({
      ...add, uniforms: { t: clock, eye: this.eye },
      vertexShader: `uniform float t; uniform vec3 eye; attribute float end; varying float a; void main(){ vec3 box = vec3(1700.,1100.,1700.); vec3 v = vec3(70.,-1500.-position.x*500.,40.);
vec3 p = mod(position*box+v*t-eye, box)-box*.5; float d = length(p); p += eye - normalize(v)*end*34.; a = (1.-end*.8)*smoothstep(1000.,300.,d)*smoothstep(40.,160.,d); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(vec3(.42,.56,.86)*a*.5,1.); }',
    }))
    drops.frustumCulled = false
    if (this.stage !== 'dusk') this.rain.add(this.flakes())
    // 床ではねる水
    const ring = new T.InstancedBufferGeometry()
    const plane = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    ring.index = plane.index
    ring.setAttribute('position', plane.attributes.position)
    ring.setAttribute('uv', plane.attributes.uv)
    ring.setAttribute('id', new T.InstancedBufferAttribute(Float32Array.from({ length: 170 }, random), 1))
    ring.instanceCount = 170
    const splash = new T.Mesh(ring, new T.ShaderMaterial({
      ...add, uniforms: { t: clock },
      vertexShader: `uniform float t; attribute float id; varying vec2 u; varying float k; ${HASH}
void main(){ u = uv*2.-1.; float s = t*2.1+id*17.; k = fract(s); float c = floor(s); vec2 at = (vec2(hash(vec2(id,c)),hash(vec2(c,id+2.)))-.5)*${(ARENA * 1.94).toFixed(0)}.; gl_Position = projectionMatrix*viewMatrix*vec4(position*(3.+k*13.)+vec3(at.x,2.4,at.y),1.); }`,
      fragmentShader: 'varying vec2 u; varying float k; void main(){ float d = length(u); gl_FragColor = vec4(vec3(.5,.68,1.)*smoothstep(.2,.0,abs(d-.8))*(1.-k)*.42,1.); }',
    }))
    splash.frustumCulled = false
    if (this.stage === 'dusk') this.rain.add(drops, splash)
    // 街の底にたまる霧
    const mist = new T.Group()
    for (let i = 0; i < 12; i++) {
      const o = new T.Mesh(new T.PlaneGeometry(2600, 620), new T.ShaderMaterial({
        ...add, uniforms: { t: clock, noise: { value: picture('dirt') }, c: { value: new T.Color({ dusk: ['#3a1f6a', '#143a5c', '#5a1a4e'], lake: ['#1a5a6a', '#1c3a6c', '#1f6a5c'], snow: ['#4a5a7c', '#5c5468', '#3c5a78'] }[this.stage][i % 3]) }, s: { value: i * 0.37 } },
        vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform sampler2D noise; uniform vec3 c; uniform float t, s; varying vec2 u; void main(){ float n = texture2D(noise, vec2(u.x*.22+s+t*.004, u.y*.09)).g*.6+texture2D(noise, vec2(u.x*.09-t*.003+s, u.y*.05+.4)).g*.4;
float a = smoothstep(0.,.35,u.y)*smoothstep(1.,.35,u.y)*smoothstep(0.,.25,u.x)*smoothstep(1.,.75,u.x); gl_FragColor = vec4(c*a*smoothstep(.15,.8,n)*.62,1.); }`,
      }))
      const a = i * 0.5236
      const d = 1500 + (i % 3) * 650
      o.position.set(Math.sin(a) * d, -90 + (i % 2) * 130, Math.cos(a) * d)
      o.rotation.y = a + Math.PI
      mist.add(o)
    }
    mist.name = 'mist'
    this.root.add(mist)
  }

  /** 湖の蛍、または雪。柔らかい点 */
  private flakes() {
    const snow = this.stage === 'snow'
    const n = snow ? 1300 : 170
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: n * 3 }, random), 3))
    const dots = new T.Points(g, new T.ShaderMaterial({
      ...add, blending: snow ? T.NormalBlending : T.AdditiveBlending, uniforms: { t: clock, eye: this.eye },
      vertexShader: `uniform float t; uniform vec3 eye; varying float a; void main(){ vec3 box = vec3(1700.,1000.,1700.); vec3 s = position; vec3 v = ${snow ? 'vec3(60.+s.y*50.,-95.-s.x*70.,30.)' : 'vec3(6.,4.,-5.)'};
vec3 p = s*box+v*t+vec3(sin(t*(.6+s.z)+s.x*40.),${snow ? '0.' : 'sin(t*.7+s.z*30.)'},cos(t*(.5+s.y)+s.z*40.))*${snow ? '22.' : '46.'}; p = mod(p-eye,box)-box*.5; float d = length(p); a = smoothstep(980.,420.,d)*smoothstep(60.,190.,d)*${snow ? '.85' : '(.35+.65*pow(abs(sin(t*(.8+s.x)+s.y*20.)),3.))'};
vec4 q = viewMatrix*vec4(p+eye,1.); gl_Position = projectionMatrix*q; gl_PointSize = projectionMatrix[1][1]*${snow ? '(1900.+s.x*1900.)' : '3600.'}/-q.z; }`,
      fragmentShader: `varying float a; void main(){ float d = length(gl_PointCoord-.5)*2.; float k = smoothstep(1.,${snow ? '.1' : '.0'},d); gl_FragColor = ${snow ? 'vec4(vec3(.8,.88,1.),k*a)' : 'vec4(vec3(.7,2.4,.9)*k*k*a,1.)'}; }`,
    }))
    dots.frustumCulled = false
    return dots
  }

  /** 街を一度だけ撮り、金属と水たまりに映す */
  capture(gl: T.WebGLRenderer, scene: T.Scene, hide: T.Object3D[]) {
    whenLoaded(() => {
      const [seen, env] = [hide.map((o) => o.visible), scene.environment]
      for (const o of [...hide, this.near, this.rain]) o.visible = false
      const cam = new T.CubeCamera(20, 12000, this.cube)
      cam.position.set(0, 160, 0)
      const before = gl.getRenderTarget()
      cam.update(gl, scene)
      hide.forEach((o, i) => (o.visible = seen[i]))
      this.near.visible = this.rain.visible = true
      const pm = new T.PMREMGenerator(gl)
      this.env?.dispose()
      this.env = pm.fromCubemap(this.cube.texture).texture
      pm.dispose()
      gl.setRenderTarget(before)
      if (scene.environment === env && scene.fog === this.haze) scene.environment = this.env
    })
  }

  /** 重いときに切る。雨 → 映り込みの順 */
  ease(rain: boolean, mirror: boolean) {
    this.rain.visible = rain
    this.mirror.value = mirror ? 1 : 0
  }

  tick(seconds: number, eye: T.Vector3) {
    clock.value = seconds
    this.eye.value.copy(eye)
    for (const g of this.traffic) g.rotation.y = seconds * g.userData.speed
    const a = seconds * 0.075
    const o = this.holo
    if (this.stage === 'lake') {
      o.position.set(1500, -700, 1900)
      o.rotation.y = seconds * 0.06
      const open = 0.75 + Math.sin(seconds * 0.35) * 0.25
      for (const p of this.wings) p.rotation.x = p.userData.lean * open
    } else {
      o.position.set(Math.sin(a) * 1900, (this.stage === 'snow' ? 760 : 620) + Math.sin(seconds * 0.4) * 60, Math.cos(a) * 1900)
      o.rotation.y = a
      for (const w of this.wings) w.rotation.x = w.userData.side * (-0.2 - Math.sin(seconds * 1.5) * 0.42)
    }
    this.beams.forEach((o, i) => o.rotation.set(Math.sin(seconds * 0.21 + i * 2) * 0.42, 0, Math.cos(seconds * 0.17 + i * 1.7) * 0.42))
  }

  dispose() {
    this.root.removeFromParent()
    this.root.traverse((o) => {
      const m = o as T.Mesh
      m.geometry?.dispose()
      for (const each of [m.material].flat()) (each as T.Material | undefined)?.dispose()
    })
    this.cube.dispose()
    this.env?.dispose()
  }
}
