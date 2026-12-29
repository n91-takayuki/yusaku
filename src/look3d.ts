// 立体の質感と光。金属・布・石・木・紙を描き分け、縁の光と、にじむ光を足す
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export type Stuff = 'metal' | 'steel' | 'cloth' | 'stone' | 'wood' | 'paper' | 'dark'

/** 縁に当たる、うしろからの光。舞台ごとに色を変える */
export const rim = { color: { value: new T.Color('#ff9a4a') }, power: { value: 1.5 } }

let seed = 7
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

/** でこぼこの絵を、その場で作る。素材ファイルは使わない */
function bump(draw: (c: CanvasRenderingContext2D, n: number) => void, n = 128) {
  const e = document.createElement('canvas')
  e.width = e.height = n
  const c = e.getContext('2d')!
  c.fillStyle = '#808080'
  c.fillRect(0, 0, n, n)
  draw(c, n)
  const t = new T.CanvasTexture(e)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}
const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`
const made: Partial<Record<Stuff, T.Texture>> = {}
const DRAW: Record<Stuff, (c: CanvasRenderingContext2D, n: number) => void> = {
  // 槌で打った鉄の、浅いへこみ
  metal: (c, n) => {
    for (let i = 0; i < 150; i++) {
      const [x, y, r] = [random() * n, random() * n, 5 + random() * 9]
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, grey(96, 0.5))
      g.addColorStop(1, grey(128, 0))
      c.fillStyle = g
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
  },
  steel: (c, n) => {
    for (let i = 0; i < 260; i++) {
      c.fillStyle = grey(110 + random() * 40, 0.3)
      c.fillRect(random() * n, random() * n, 30 + random() * 50, 1)
    }
  },
  // たて糸とよこ糸
  cloth: (c, n) => {
    for (let y = 0; y < n; y += 4)
      for (let x = 0; x < n; x += 4) {
        c.fillStyle = grey((x + y) % 8 ? 160 : 90)
        c.fillRect(x, y, 3, 3)
      }
  },
  stone: (c, n) => {
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = grey(70 + random() * 120, 0.55)
      const r = 0.6 + random() ** 3 * 5
      c.fillRect(random() * n, random() * n, r, r)
    }
    c.strokeStyle = grey(50, 0.7)
    for (let i = 0; i < 6; i++) {
      c.beginPath()
      let [x, y] = [random() * n, random() * n]
      c.moveTo(x, y)
      for (let k = 0; k < 5; k++) c.lineTo((x += (random() - 0.5) * 34), (y += (random() - 0.5) * 34))
      c.stroke()
    }
  },
  wood: (c, n) => {
    for (let i = 0; i < 80; i++) {
      c.strokeStyle = grey(70 + random() * 90, 0.6)
      c.lineWidth = 0.6 + random() * 1.8
      const x = random() * n
      c.beginPath()
      c.moveTo(x, 0)
      c.bezierCurveTo(x + 7, n * 0.3, x - 7, n * 0.7, x, n)
      c.stroke()
    }
  },
  paper: (c, n) => {
    for (let i = 0; i < 260; i++) {
      c.strokeStyle = grey(110 + random() * 80, 0.35)
      const [x, y] = [random() * n, random() * n]
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + (random() - 0.5) * 26, y + (random() - 0.5) * 26)
      c.stroke()
    }
  },
  dark: () => {},
}
const NATURE: Record<Stuff, { rough: number; metal: number; bump: number; repeat: number; rim: number }> = {
  metal: { rough: 0.36, metal: 0.72, bump: 1.1, repeat: 2, rim: 1 },
  steel: { rough: 0.2, metal: 0.95, bump: 0.25, repeat: 1, rim: 0.7 },
  cloth: { rough: 0.95, metal: 0, bump: 1.6, repeat: 6, rim: 1.3 },
  stone: { rough: 0.92, metal: 0.02, bump: 2.4, repeat: 3, rim: 0.35 },
  wood: { rough: 0.68, metal: 0, bump: 1.4, repeat: 2, rim: 0.5 },
  paper: { rough: 0.85, metal: 0, bump: 0.8, repeat: 2, rim: 0.4 },
  dark: { rough: 0.7, metal: 0.1, bump: 0, repeat: 1, rim: 1.2 },
}

/** 質感のある材質。glow が 1 を超えると、まわりへにじんで光る */
export function matter(color: string, stuff: Stuff, glow = 0, repeat = 0) {
  const k = NATURE[stuff]
  const m = new T.MeshStandardMaterial({ color, roughness: k.rough, metalness: k.metal, emissive: color, emissiveIntensity: glow, side: T.DoubleSide, envMapIntensity: 0.9 })
  if (k.bump) {
    const map = (made[stuff] ??= bump(DRAW[stuff])).clone()
    map.repeat.setScalar(repeat || k.repeat)
    m.bumpMap = map
    m.bumpScale = k.bump
  }
  m.onBeforeCompile = (s) => {
    s.uniforms.rimColor = rim.color
    s.uniforms.rimPower = rim.power
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform vec3 rimColor;\nuniform float rimPower;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `float edge = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.2);
outgoingLight += rimColor * edge * rimPower * ${k.rim.toFixed(2)} * (0.45 + 0.55 * saturate(normal.y + 0.4));
#include <opaque_fragment>`,
      )
  }
  m.customProgramCacheKey = () => stuff
  return m
}

/** 角の丸い箱。taper は下の幅の割合 */
export function smoothBlock(w: number, h: number, d: number, taper = 1) {
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.24)
  if (taper !== 1) {
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (taper + (1 - taper) * (p.getY(i) / h + 0.5)))
    g.computeVertexNormals()
  }
  return g
}

/** 金属に映り込む景色。空の色から作る */
export function reflection(gl: T.WebGLRenderer, sky: readonly string[], sun: string) {
  const scene = new T.Scene()
  const e = document.createElement('canvas')
  e.width = 256
  e.height = 128
  const c = e.getContext('2d')!
  const g = c.createLinearGradient(0, 0, 0, 128)
  sky.forEach((color, i) => g.addColorStop([0, 0.3, 0.44, 0.52][i], color))
  g.addColorStop(0.56, '#3a2430')
  g.addColorStop(1, '#1c1420')
  c.fillStyle = g
  c.fillRect(0, 0, 256, 128)
  const t = new T.CanvasTexture(e)
  t.colorSpace = T.SRGBColorSpace
  scene.add(new T.Mesh(new T.SphereGeometry(50, 24, 16), new T.MeshBasicMaterial({ map: t, side: T.BackSide })))
  const ball = new T.Mesh(new T.SphereGeometry(7, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(sun).multiplyScalar(14) }))
  ball.position.set(-8, 10, 40)
  scene.add(ball)
  const pm = new T.PMREMGenerator(gl)
  const out = pm.fromScene(scene, 0.03).texture
  pm.dispose()
  t.dispose()
  return out
}

const VERT = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }'

/** 光のにじみと色の仕上げ。にじみは 1/4 の大きさで計算して軽くする */
export class Finish {
  private full: T.WebGLRenderTarget
  private a: T.WebGLRenderTarget
  private b: T.WebGLRenderTarget
  private c: T.WebGLRenderTarget
  private d: T.WebGLRenderTarget
  private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  private scene = new T.Scene().add(this.quad)
  /** 重い端末では、にじみを切る */
  bloom = true
  private pick = new T.ShaderMaterial({
    depthTest: false, uniforms: { map: { value: null }, px: { value: new T.Vector2() } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D map; uniform vec2 px; varying vec2 u;
void main(){ vec3 c = (texture2D(map,u+px*vec2(-1.,-1.)).rgb+texture2D(map,u+px*vec2(1.,-1.)).rgb+texture2D(map,u+px*vec2(-1.,1.)).rgb+texture2D(map,u+px*vec2(1.,1.)).rgb)*.25;
c = min(c, vec3(9.)); float l = max(c.r,max(c.g,c.b)); gl_FragColor = vec4(c*smoothstep(1.05,1.9,l),1.); }`,
  })
  private blur = new T.ShaderMaterial({
    depthTest: false, uniforms: { map: { value: null }, dir: { value: new T.Vector2() } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D map; uniform vec2 dir; varying vec2 u;
void main(){ vec3 c = texture2D(map,u).rgb*.227; c += (texture2D(map,u+dir*1.385).rgb+texture2D(map,u-dir*1.385).rgb)*.316; c += (texture2D(map,u+dir*3.23).rgb+texture2D(map,u-dir*3.23).rgb)*.0703; gl_FragColor = vec4(c,1.); }`,
  })
  private last = new T.ShaderMaterial({
    depthTest: false, uniforms: { map: { value: null }, near: { value: null }, far: { value: null }, glow: { value: 1 }, grey: { value: 0 }, waves: { value: [0, 1, 2].map(() => new T.Vector4()) }, shatter: { value: new T.Vector4() }, tint: { value: new T.Vector4() }, ratio: { value: 1 } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D map, near, far; uniform float glow, grey, ratio; uniform vec4 waves[3], shatter, tint; varying vec2 u;
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
// 色あいを保ったまま、明るすぎる所だけをなだらかに抑える
vec3 film(vec3 x){ float m = max(x.r,max(x.g,x.b)); float k = m < .72 ? m : .72+.28*(1.-exp(-(m-.72)/.55)); vec3 c = x*(k/max(m,1e-4)); return mix(c, vec3(k), clamp((m-1.6)*.16,0.,.55)); }
void main(){ vec2 p = u; float line = 0.;
for (int i=0;i<3;i++) { vec4 w = waves[i]; if (w.w > 0.) { vec2 d = (u-w.xy)*vec2(ratio,1.); float l = length(d); float e = (l-w.z)/(.03+w.z*.16); p -= d/max(l,.001)/vec2(ratio,1.)*exp(-e*e)*w.w*(e*.5+.5); } }
if (shatter.z > 0.) { vec2 d = (u-shatter.xy)*vec2(ratio,1.); float l = length(d), a = atan(d.y,d.x)/6.2832*13.+hash(vec2(3.,1.))*.5; float ring = l*5.5+sin(a*2.7)*.35; vec2 cell = vec2(floor(a),floor(ring));
float h = hash(cell); float on = step(l, shatter.z*1.7); vec2 off = vec2(h-.5, hash(cell+7.)-.5); p += off*.055*on*shatter.w; float ea = min(fract(a),1.-fract(a))*l*.5, er = min(fract(ring),1.-fract(ring))*.18;
line = (smoothstep(.0042,.0,min(ea,er)) + (h-.5)*.16)*on*shatter.w; }
vec3 c = texture2D(map,p).rgb; if(glow>0.) c += (texture2D(near,p).rgb*.6+texture2D(far,p).rgb*.8)*glow;
c = mix(c, c*tint.rgb, tint.a); c = film(c*.95); float v = length((u-.5)*vec2(1.05,1.)); c *= 1. - smoothstep(.46,.9,v)*.36;
c = mix(c, vec3(dot(c,vec3(.3,.59,.11)))*vec3(.82,.92,1.1), grey); c = clamp(c + line*vec3(.9,.95,1.), 0., 1.);
gl_FragColor = vec4(c,1.);
#include <colorspace_fragment>
}`,
  })

  /** 景色をゆがませる輪。画面の位置（0〜1）と大きさ */
  wave(i: number, x: number, y: number, r: number, power: number) {
    ;(this.last.uniforms.waves.value as T.Vector4[])[i].set(x, y, r, power)
  }
  /** 画面が割れる。grow はひびの広がり、power は強さ */
  shatter(x: number, y: number, grow: number, power: number) {
    ;(this.last.uniforms.shatter.value as T.Vector4).set(x, y, power > 0 ? grow : 0, power)
  }
  /** 奥義のあいだ、景色全体の色を変える */
  tint(c: T.Color, power: number) {
    ;(this.last.uniforms.tint.value as T.Vector4).set(c.r, c.g, c.b, power)
  }

  constructor() {
    const make = (samples = 0) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples, depthBuffer: samples > 0 })
    this.full = make(4)
    this.a = make()
    this.b = make()
    this.c = make()
    this.d = make()
  }
  size(w: number, h: number) {
    this.full.setSize(w, h)
    this.last.uniforms.ratio.value = w / h
    for (const t of [this.a, this.b]) t.setSize(Math.max(4, w >> 2), Math.max(4, h >> 2))
    for (const t of [this.c, this.d]) t.setSize(Math.max(4, w >> 4), Math.max(4, h >> 4))
  }
  private pass(gl: T.WebGLRenderer, m: T.ShaderMaterial, from: T.WebGLRenderTarget, to: T.WebGLRenderTarget | null) {
    m.uniforms.map.value = from.texture
    this.quad.material = m
    gl.setRenderTarget(to)
    gl.render(this.scene, this.cam)
  }
  render(gl: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, grey = 0) {
    gl.setRenderTarget(this.full)
    gl.render(scene, camera)
    if (this.bloom) {
      const { a, b, c, d } = this
      this.pick.uniforms.px.value.set(1 / this.full.width, 1 / this.full.height)
      this.pass(gl, this.pick, this.full, a)
      const dir = this.blur.uniforms.dir.value as T.Vector2
      dir.set(1 / a.width, 0)
      this.pass(gl, this.blur, a, b)
      dir.set(0, 1 / a.height)
      this.pass(gl, this.blur, b, a)
      dir.set(1 / c.width, 0)
      this.pass(gl, this.blur, a, c)
      dir.set(0, 1 / c.height)
      this.pass(gl, this.blur, c, d)
      this.last.uniforms.near.value = a.texture
      this.last.uniforms.far.value = d.texture
    }
    this.last.uniforms.glow.value = this.bloom ? 1 : 0
    this.last.uniforms.grey.value = grey
    this.pass(gl, this.last, this.full, null)
  }
}
