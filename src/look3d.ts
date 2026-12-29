// 3D の質感と光。CC0 の画像（src/tex、出典は README）を貼った材質と、にじむ光の仕上げ
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const FILES = import.meta.glob('./tex/*.jpg', { query: '?url', import: 'default', eager: true }) as Record<string, string>
export type Skin3 = 'armor' | 'steel' | 'blade' | 'rust' | 'cloth' | 'plate' | 'road' | 'wall' | 'wave'
const made = new Map<string, T.Texture>()
const manager = new T.LoadingManager()
let loaded = false
let waiting: (() => void)[] = []
manager.onLoad = () => {
  loaded = true
  for (const f of waiting.splice(0)) f()
}
/** 画像がそろったら呼ぶ。景色の映り込みは、そのあとに撮り直す */
export const whenLoaded = (f: () => void) => (loaded ? f() : void waiting.push(f))
/** 質感の画像を全部読む。遅い回線でも6秒で打ち切り、残りは後から貼られる */
export function preload() {
  for (const url of Object.keys(FILES)) picture(url.slice(6, -4))
  return Promise.race([new Promise<void>((done) => whenLoaded(done)), new Promise<void>((done) => setTimeout(done, 6000))])
}
export function picture(name: string) {
  let t = made.get(name)
  if (!t) {
    const url = FILES[`./tex/${name}.jpg`]
    if (!url) throw new Error(`画像がない: ${name}`)
    loaded = false
    t = new T.TextureLoader(manager).load(url)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 4
    if (name.endsWith('_c')) t.colorSpace = T.SRGBColorSpace
    made.set(name, t)
  }
  return t
}
/** みんなで使う時計（秒）。雨、波紋、看板のまたたきに使う */
export const clock = { value: 0 }
/** 縁に当たるネオン。左右で色を変え、暗い所でも形が見えるようにする */
export const rim = { left: { value: new T.Color('#22d8ff') }, right: { value: new T.Color('#ff3fae') } }

/** 1人ごとに変わる値：当たった瞬間の光、傷み具合、内側の熱 */
export interface Live {
  flash: { value: T.Vector4 }
  damage: { value: number }
  hot: { value: number }
}
export const live = (): Live => ({ flash: { value: new T.Vector4(0, 0, 0, 0) }, damage: { value: 0 }, hot: { value: 1 } })

interface Option {
  tint?: string
  /** 塗装の色。armor だけに効く */
  paint?: string
  rough?: number
  metal?: number
  normal?: number
  /** すり減った角から、下の金属を出す */
  wear?: boolean
  /** ネオンの縁の光の強さ */
  edge?: number
  live?: Live
}
/** 画像を貼った材質 */
export function stuff(name: Skin3, o: Option = {}) {
  const orm = picture(`${name}_o`)
  const m = new T.MeshStandardMaterial({ map: picture(`${name}_c`), roughnessMap: orm, metalnessMap: orm, roughness: o.rough ?? 1, metalness: o.metal ?? 1, color: o.tint ?? '#fff', side: T.DoubleSide })
  if (FILES[`./tex/${name}_n.jpg`]) {
    m.normalMap = picture(`${name}_n`)
    m.normalScale.setScalar(o.normal ?? 1.4)
  }
  const l = o.live
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { dirtMap: { value: picture('dirt') }, rimL: rim.left, rimR: rim.right, paint: { value: new T.Color(o.paint ?? '#fff') }, edgePower: { value: o.edge ?? 0 }, flash: l?.flash ?? { value: new T.Vector4(0, 0, 0, 0) }, damage: l?.damage ?? { value: 0 } })
    s.vertexShader = s.vertexShader.replace('void main() {', 'attribute float wear;\nvarying float vWear;\nvoid main() {\nvWear = wear;')
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform sampler2D dirtMap; uniform vec3 rimL, rimR, paint; uniform float edgePower, damage; uniform vec4 flash; varying float vWear;\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>
vec3 dirt = texture2D(dirtMap, vMapUv*.8).rgb;
float grime = smoothstep(.3,.95,dirt.g)*.5;
${name === 'armor' ? 'float coat = smoothstep(.12,.55,texture2D(roughnessMap, vMapUv).r); diffuseColor.rgb = mix(diffuseColor.rgb*.8, diffuseColor.rgb*paint, coat);' : ''}
float worn = ${o.wear ? 'smoothstep(.34,.62, vWear*.9 + (dirt.r-.5)*.5)' : '0.'};
diffuseColor.rgb = mix(diffuseColor.rgb*(1.-grime), vec3(.4,.37,.36), worn);
${l ? `float broken = smoothstep(1.-damage, 1.12-damage, texture2D(dirtMap, vMapUv*.21+.37).g*.75+.25);
float crack = smoothstep(.2,.5, texture2D(dirtMap, vMapUv*1.1).b)*broken;
diffuseColor.rgb *= 1.-broken*.45;` : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(mix(roughnessFactor, .32, worn) + grime*.22, .06, 1.);')
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1., worn);${l ? '\ntotalEmissiveRadiance += vec3(3.4,.72,.08)*crack*min(1.,damage*1.6);' : ''}`)
      .replace('#include <opaque_fragment>', `float side = pow(1.-saturate(dot(normalize(vViewPosition), normal)), 2.6);
outgoingLight += mix(rimL, rimR, smoothstep(-.35,.35,normal.x))*side*edgePower*(.4+.6*saturate(normal.y+.5));
outgoingLight = mix(outgoingLight, flash.rgb, flash.a);
#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => `${name}${!!o.wear}${!!l}`
  return m
}
/** 光る所。1 を超える明るさは、まわりへにじむ */
export const lit = (color: string, power = 2.4) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide })

const v = new T.Vector3()
/** 画像の向きと大きさをそろえる。size は、画像1枚ぶんの長さ */
export function wrap(from: T.BufferGeometry, size = 60, wear?: (p: T.Vector3, n: T.Vector3, i: number) => number) {
  const keep = from.attributes.wear
  const g = from.index ? from.toNonIndexed() : from
  const [p, n] = [g.attributes.position, g.attributes.normal]
  const uv = new Float32Array(p.count * 2)
  const w = new Float32Array(p.count)
  const [a, b, c, ab, ac] = [0, 1, 2, 3, 4].map(() => new T.Vector3())
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    ab.subVectors(b, a).cross(ac.subVectors(c, a))
    const [x, y, z] = [Math.abs(ab.x), Math.abs(ab.y), Math.abs(ab.z)]
    ;[a, b, c].forEach((q, k) => {
      const [s, t] = y >= x && y >= z ? [q.x, q.z] : x >= z ? [q.z, q.y] : [q.x, q.y]
      uv.set([s / size + 0.13, t / size + 0.29], (i + k) * 2)
      v.fromBufferAttribute(n, i + k)
      // 丸めた角は、法線がどの軸にも向いていない
      w[i + k] = keep ? g.attributes.wear.getX(i + k) : wear ? wear(q, v, i + k) : 0
    })
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  g.setAttribute('wear', new T.BufferAttribute(w, 1))
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'wear'].includes(name)) g.deleteAttribute(name)
  g.clearGroups()
  return g
}
const corner = (_: T.Vector3, n: T.Vector3) => Math.min(1, (1 - Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z))) * 4)
/** 角を落とした箱。taper は下の幅の割合 */
export function slab(w: number, h: number, d: number, taper = 1, size = 60) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.2)
  const out = wrap(g, size, corner)
  if (taper !== 1) {
    const p = out.attributes.position
    for (let i = 0; i < p.count; i++) {
      const k = taper + (1 - taper) * (p.getY(i) / h + 0.5)
      p.setX(i, p.getX(i) * k)
      p.setZ(i, p.getZ(i) * k)
    }
  }
  return out
}
/** ろくろの形。points は [半径, 高さ, すり減り] */
export function lathe(points: number[][], n = 28, size = 60, from = 0, sweep = Math.PI * 2) {
  const g = new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x, y)), n, from, sweep)
  const w = new Float32Array(g.attributes.position.count)
  for (let i = 0; i < w.length; i++) w[i] = points[i % points.length][2] ?? 0
  g.setAttribute('wear', new T.BufferAttribute(w, 1))
  return wrap(g, size)
}
/** 角を落とした円柱 */
export function drum(a: number, b: number, h: number, n = 24, size = 60) {
  const e = Math.min(a, b, h) * 0.16
  const y = h / 2
  return lathe([[0.01, -y], [b - e, -y, 0.6], [b, -y + e, 1], [b, -y + e * 2.2], [a, y - e * 2.2], [a, y - e, 1], [a - e, y, 0.6], [0.01, y]], n, size)
}
export function pipe(points: number[][], r: number, n = 24, size = 60) {
  const path = new T.CatmullRomCurve3(points.map(([x, y, z = 0]) => new T.Vector3(x, y, z)))
  return wrap(new T.TubeGeometry(path, n, r, 10), size)
}

/** 同じ材質の部品を1つにまとめ、描く回数を減らす */
export class Parts {
  private list = new Map<T.Material, T.BufferGeometry[]>()
  put(g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, scale: number | [number, number, number] = 1) {
    const s = typeof scale === 'number' ? new T.Vector3(scale, scale, scale) : new T.Vector3(...scale)
    const base = g.attributes.wear ? g : wrap(g)
    base.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), s))
    this.list.set(m, [...(this.list.get(m) ?? []), base])
    return this
  }
  into(root: T.Object3D, shadow = true) {
    for (const [m, list] of this.list) {
      const o = new T.Mesh(mergeGeometries(list), m)
      o.castShadow = shadow && !(m instanceof T.MeshBasicMaterial)
      o.receiveShadow = !(m instanceof T.MeshBasicMaterial)
      root.add(o)
      for (const g of list) g.dispose()
    }
    this.list.clear()
    return root
  }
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
c = min(c, vec3(9.)); float l = max(c.r,max(c.g,c.b)); if (!(l >= 0.)) { c = vec3(0.); l = 0.; } gl_FragColor = vec4(c*smoothstep(1.05,1.9,l),1.); }`,
  })
  private blur = new T.ShaderMaterial({
    depthTest: false, uniforms: { map: { value: null }, dir: { value: new T.Vector2() } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D map; uniform vec2 dir; varying vec2 u;
void main(){ vec3 c = texture2D(map,u).rgb*.227; c += (texture2D(map,u+dir*1.385).rgb+texture2D(map,u-dir*1.385).rgb)*.316; c += (texture2D(map,u+dir*3.23).rgb+texture2D(map,u-dir*3.23).rgb)*.0703; gl_FragColor = vec4(c,1.); }`,
  })
  private last = new T.ShaderMaterial({
    depthTest: false, uniforms: { map: { value: null }, near: { value: null }, far: { value: null }, glow: { value: 1 }, grey: { value: 0 }, waves: { value: [0, 1, 2].map(() => new T.Vector4()) }, shatter: { value: new T.Vector4(0, 0, 0, 0) }, tint: { value: new T.Vector4(0, 0, 0, 0) }, ratio: { value: 1 } }, vertexShader: VERT,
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
