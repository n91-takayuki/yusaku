// 「夕焼け城」の新しい景色：雨の夜、ネオンに照らされた未来の城下町
import * as T from 'three'
import { clock, drum, lathe, lit, Parts, picture, pipe, slab, stuff, whenLoaded, wrap } from './look3d'
import { ARENA, type Top } from './sim3'

const CYAN = '#22d8ff'
const PINK = '#ff2f9e'
const GOLD = '#ffc02e'
const NEON = [CYAN, PINK, GOLD]
const HAZE = '#1a1238'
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
const signs = () =>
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
  readonly haze = new T.Fog(HAZE, 1500, 7600)
  private near = new T.Group() // 戦う場所。映り込みを撮るときは隠す
  private rain = new T.Group()
  private traffic: T.Group[] = []
  private koi: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  private beams: T.Object3D[] = []
  private eye = { value: new T.Vector3() }
  private cube = new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })
  /** 水たまりの映り込みの強さ。0 で切る */
  private mirror = { value: 1 }
  env?: T.Texture

  constructor(tops: readonly Top[]) {
    this.sky()
    this.town()
    this.koi = this.fish()
    this.arena()
    for (const p of tops) this.top(p)
    this.shower()
    this.root.add(this.near, this.rain)
  }

  private sky() {
    const dome = new T.Mesh(new T.SphereGeometry(9000, 32, 24), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: { t: clock, noise: { value: picture('dirt') } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float t; uniform sampler2D noise; varying vec3 d;
void main(){ float h = d.y; vec3 c = mix(vec3(.105,.03,.15), vec3(.018,.014,.06), smoothstep(-.02,.34,h)); c = mix(c, vec3(.005,.006,.022), smoothstep(.3,.95,h));
vec2 p = d.xz/(abs(h)+.24); float n = texture2D(noise,p*.05+t*.0012).g*.6+texture2D(noise,p*.13-t*.002).g*.4;
c += (vec3(.13,.03,.13)*smoothstep(.42,0.,h)+vec3(.012,.02,.05))*smoothstep(.35,.85,n); float a = atan(d.z,d.x);
c += (vec3(.3,.04,.17)*pow(max(0.,cos(a-.6)),3.) + vec3(.02,.16,.24)*pow(max(0.,cos(a-2.9)),3.) + vec3(.24,.12,.02)*pow(max(0.,cos(a-4.9)),4.))*exp(-abs(h)*7.); gl_FragColor = vec4(c,1.); }`,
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
    const wall = stuff('wall', { tint: '#6d6a86' })
    const wave = stuff('wave', { tint: '#7a7694' })
    const tile = stuff('plate', { tint: '#8c8fa8', rough: 0.7 })
    const lines = NEON.map((c) => lit(c, 2.1))
    const glass = new T.MeshBasicMaterial({ map: windows(), transparent: true, alphaTest: 0.05, side: T.DoubleSide, color: new T.Color(1.5, 1.5, 1.5) })
    glass.map!.wrapS = glass.map!.wrapT = T.RepeatWrapping
    const panes: T.BufferGeometry[] = []
    const board = signs()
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
    // 近くの低い町並み
    for (let i = 0; i < 46; i++) {
      const size = 150 + random() * 150
      tower(i * 2.399, 1750 + Math.sqrt(i / 46) * 1500, size, 1 + Math.floor(random() * 2), -1150, 330 + random() * 170)
    }
    // 奥にそびえる高層の城
    for (let i = 0; i < 24; i++) tower((i / 24) * Math.PI * 2 + random() * 0.14, 3700 + random() * 2300, 300 + random() * 240, 4 + Math.floor(random() * 4), -1150, 440 + random() * 260)
    tower(0.42, 2900, 520, 6, -1150, 540)
    tower(3.6, 3000, 460, 5, -1150, 560)
    for (let i = 0; i < 26; i++) {
      const a = i * 2.399 + 0.5
      const d = 1450 + random() * 1700
      sign(Math.sin(a) * d, 40 + random() * 460, Math.cos(a) * d, a + Math.PI + (random() - 0.5) * 0.7, 300 + random() * 330, i % 8)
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
    const road = new T.Mesh(wrap(new T.CircleGeometry(7600, 48).rotateX(-Math.PI / 2), 700), stuff('road', { rough: 0.35, tint: '#b8b4d8' }))
    road.position.y = -1150
    this.root.add(road)
    // 飛び交う光。輪ごと回す
    for (let i = 0; i < 5; i++) {
      const g = new T.Group()
      const q = new Parts()
      const r = 1900 + i * 520
      for (let k = 0; k < 9; k++) {
        const a = random() * 6.28
        const y = -160 + i * 190 + random() * 90
        q.put(wrap(new T.BoxGeometry(70, 5, 7)), lit([CYAN, '#ffffff', PINK, GOLD, '#ff4a2a'][(i + k) % 5], 2.6), Math.sin(a) * r, y, Math.cos(a) * r, 0, a)
      }
      q.into(g, false)
      g.userData.speed = (i % 2 ? -1 : 1) * (0.05 + i * 0.012)
      this.traffic.push(g)
      this.root.add(g)
    }
    // 空を照らす光の帯
    for (const [a, d, c] of [[1.3, 3300, '#3b6cff'], [3.3, 3600, '#ff3fae'], [5.2, 3400, '#22d8ff']] as const) {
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
      const r = Math.sin(Math.min(1, k * 1.25) ** 0.62 * Math.PI) * 0.9 + 0.13 * (1 - k)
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
      vertexShader: `uniform float t; varying vec2 u; varying float e, y; void main(){ u = uv; vec3 p = position; float k = .5-p.x/1000.; p.z += sin(k*5.-t*2.4)*110.*k*k; vec4 w = modelMatrix*vec4(p,1.); y = w.y; vec4 q = viewMatrix*w; e = 1.-abs(dot(normalize(normalMatrix*normal), normalize(q.xyz))); gl_Position = projectionMatrix*q; }`,
      fragmentShader: `uniform float t; varying vec2 u; varying float e, y; ${HASH}
void main(){ float line = .45+.55*step(.45,fract(y*.055-t*1.4)); vec2 s = vec2(u.x*34., u.y*14.+step(1.,mod(u.x*34.,2.))*.5); float scale = smoothstep(.34,.5,length(fract(s)-.5));
float patch_ = smoothstep(.1,.3,sin(u.x*17.+1.)*sin(u.y*12.6)); vec3 c = mix(vec3(.05,.75,1.), vec3(1.,.12,.45), patch_); float jump = step(.985,hash(vec2(floor(t*9.),floor(y*.03))));
gl_FragColor = vec4(c*(.1+pow(e,1.6)*1.25+scale*.28)*line*(1.+jump*2.)*.95,1.); }`,
    }))
    fish.frustumCulled = false
    this.root.add(fish)
    return fish
  }

  /** ぬれた屋上。水たまりには、撮っておいた街を映す */
  private floor() {
    const m = stuff('plate', { tint: '#b4b6cc', rough: 0.62, metal: 0.9, normal: 2 })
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
float pool = smoothstep(.36,.47,deep);
float grime =`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\ndiffuseColor.rgb *= 1.-pool*.72;')
        .replace('metalnessFactor = mix(metalnessFactor, 1., worn);', 'metalnessFactor *= 1.-pool; roughnessFactor = mix(roughnessFactor, .07, pool);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 wave = (ripple(vAt.xz/46.)+ripple(vAt.zx/31.+7.))*.16;\nnormal = normalize(mix(normal, normalize((viewMatrix*vec4(wave.x,1.,wave.y,0.)).xyz), pool));')
        .replace('float side = pow', `vec3 up = normalize(vec3(wave.x,1.,wave.y)); vec3 ray = normalize(vAt-cameraPosition); vec3 back = reflect(ray, up); back.y = abs(back.y);
float far = 3000.; vec3 o = vec3(vAt.x,0.,vAt.z)/far; float b = dot(o,back); vec3 hit = o+back*(-b+sqrt(max(0.,b*b-dot(o,o)+1.)));
float face = .1+.9*pow(1.-saturate(-dot(ray,up)),2.2); outgoingLight += min(textureCube(city, hit).rgb, vec3(2.4))*pool*face*mirror*1.15;
float side = pow`)
    }
    m.customProgramCacheKey = () => 'floor'
    return m
  }

  private arena() {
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
    const glow = lit(PINK, 2)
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
    this.rain.add(drops, splash)
    // 街の底にたまる霧
    const mist = new T.Group()
    for (let i = 0; i < 12; i++) {
      const o = new T.Mesh(new T.PlaneGeometry(2600, 620), new T.ShaderMaterial({
        ...add, uniforms: { t: clock, noise: { value: picture('dirt') }, c: { value: new T.Color(['#3a1f6a', '#143a5c', '#5a1a4e'][i % 3]) }, s: { value: i * 0.37 } },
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
    this.koi.position.set(Math.sin(a) * 1900, 620 + Math.sin(seconds * 0.4) * 60, Math.cos(a) * 1900)
    this.koi.rotation.y = a
    this.beams.forEach((o, i) => o.rotation.set(Math.sin(seconds * 0.21 + i * 2) * 0.42, 0, Math.cos(seconds * 0.17 + i * 1.7) * 0.42))
  }
}
