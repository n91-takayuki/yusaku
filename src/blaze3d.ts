// やわらかい炎・煙・火花、燃える斬撃、床に残る跡。角ばった粒は使わず、1回の描画にまとめて軽くする
import * as T from 'three'

const MAX = 1700
export type Puff = 'fire' | 'smoke' | 'spark' | 'dust'
const KIND: Record<Puff, number> = { fire: 0, smoke: 1, spark: 2, dust: 3 }

/** 継ぎ目のない、なめらかなむら。炎の形をくずすのに使う */
function clouds(n = 128) {
  const at = new Float32Array(n * n)
  for (const [step, power] of [[32, 0.5], [16, 0.27], [8, 0.15], [4, 0.08]]) {
    const m = n / step
    const grid = Float32Array.from({ length: m * m }, () => Math.random())
    const s = (k: number) => k * k * (3 - 2 * k)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const [gx, gy] = [Math.floor(x / step), Math.floor(y / step)]
        const [fx, fy] = [s((x % step) / step), s((y % step) / step)]
        const v = (a: number, b: number) => grid[((gy + b) % m) * m + ((gx + a) % m)]
        at[y * n + x] += power * ((v(0, 0) * (1 - fx) + v(1, 0) * fx) * (1 - fy) + (v(0, 1) * (1 - fx) + v(1, 1) * fx) * fy)
      }
  }
  const data = new Uint8Array(n * n * 4)
  at.forEach((v, i) => data.fill(Math.max(0, Math.min(255, (v - 0.5) * 1.9 * 255 + 128)), i * 4, i * 4 + 4))
  const t = new T.DataTexture(data, n, n)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

const HEAT = `vec3 heat(float h){ return h<.35 ? mix(vec3(.16,.012,.004), vec3(1.25,.13,.015), h/.35) : h<.72 ? mix(vec3(1.25,.13,.015), vec3(2.6,.85,.1), (h-.35)/.37) : mix(vec3(2.6,.85,.1), vec3(3.6,2.7,1.5), (h-.72)/.28); }`
/** 炎の色を変える。白のままなら、ふつうの炎 */
const HUE = 'vec3 hue(vec3 q, vec3 c){ if (min(c.r,min(c.g,c.b)) > .95) return q; float l = max(q.r,max(q.g,q.b)); return mix(c, vec3(1.), smoothstep(1.6,3.6,l)*.6)*l; }'
/** 足し算の光と、かぶせる煙を、同じ描画で混ぜる */
const BLEND = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide } as const

/** 燃える三日月の面。u が振る向き、v が内から外 */
function arc(sweep: number) {
  const n = 40
  const [at, uv, index]: number[][] = [[], [], []]
  for (let i = 0; i <= n; i++) {
    const k = i / n
    const a = (k - 0.5) * sweep
    const inner = 1 - 0.7 * Math.sin(Math.min(1, k * 1.04) * Math.PI) ** 0.8
    at.push(Math.cos(a) * inner, 0, Math.sin(a) * inner, Math.cos(a), 0, Math.sin(a))
    uv.push(k, 0, k, 1)
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}

interface Mark { o: T.Mesh<T.BufferGeometry, T.ShaderMaterial>; life: number; max: number }

export class Blaze {
  readonly root = new T.Group()
  /** 重いときは、出す量を減らす */
  amount = 1
  private noise = clouds()
  private p = new Float32Array(MAX * 12) // 位置3 速さ3 残り 長さ 大きさ 種類 重さ ふくらみ
  private next = 0
  private put = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)
  private vel = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)
  private info = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  private tint = new T.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)
  private arcs: Mark[] = []
  private marks: Mark[] = []
  private c = new T.Color()

  constructor() {
    const g = new T.InstancedBufferGeometry()
    g.index = new T.PlaneGeometry(2, 2).index
    g.setAttribute('position', new T.PlaneGeometry(2, 2).attributes.position)
    for (const [name, a] of [['put', this.put], ['vel', this.vel], ['info', this.info], ['tint', this.tint]] as const) {
      a.setUsage(T.DynamicDrawUsage)
      g.setAttribute(name, a)
    }
    g.instanceCount = MAX
    const dots = new T.Mesh(g, new T.ShaderMaterial({
      ...BLEND, uniforms: { noise: { value: this.noise } },
      vertexShader: `attribute vec3 put, vel, tint; attribute vec4 info; varying vec2 u; varying vec3 col; varying vec4 i;
void main(){ u = position.xy; col = tint; i = info; float s = info.y;
if (s <= 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
vec4 c = modelViewMatrix * vec4(put,1.); vec2 o;
if (info.z > 1.5 && info.z < 2.5) { vec2 d = (viewMatrix*vec4(vel,0.)).xy; float l = length(d); d = l>.01 ? d/l : vec2(0.,1.); o = d*position.y*s*(1.+l*.34) + vec2(-d.y,d.x)*position.x*s*.42; }
else { float a = info.w*6.28 + info.x*(info.w-.5)*3.; o = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*s; }
c.xy += o; gl_Position = projectionMatrix*c; }`,
      fragmentShader: `uniform sampler2D noise; varying vec2 u; varying vec3 col; varying vec4 i; ${HEAT} ${HUE}
void main(){ float k = i.x, d = length(u);
if (i.z > 1.5 && i.z < 2.5) { float a = pow(max(0.,1.-d),1.6)*(1.-k*k); gl_FragColor = vec4(col*a*3.4 + vec3(a*a*1.6), a*.25); return; }
float n = texture2D(noise, u*.23+vec2(i.w*7.3, i.w*3.1-k*.35)).r, m = texture2D(noise, u*.55+vec2(i.w*2.7+k*.2, i.w*5.9-k*.5)).r;
float shape = smoothstep(1., .12, d + (n-.5)*1.05 + (m-.5)*.45 + k*.18);
if (i.z < .5) { float h = clamp(shape*1.25 - k*.85 + (m-.5)*.4, 0., 1.); float a = shape*smoothstep(1.,.62,k); gl_FragColor = vec4(hue(heat(h),col)*a*(.35+h*.75), a*(.28+k*.4)); }
else { float a = shape*(1.-k)*smoothstep(0.,.14,k)*(i.z < 1.5 ? .46 : .4); vec3 c = col*(.55+m*.6+max(0.,u.y)*.2); gl_FragColor = vec4(c*a, a); } }`,
    }))
    dots.frustumCulled = false
    dots.renderOrder = 5
    this.root.add(dots)

    const flame = arc(3)
    for (let n = 0; n < 8; n++) {
      const o = new T.Mesh(flame, new T.ShaderMaterial({
        ...BLEND, uniforms: { noise: { value: this.noise }, k: { value: 0 }, seed: { value: 0 }, tone: { value: new T.Color('#fff') } },
        vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform sampler2D noise; uniform float k, seed; uniform vec3 tone; varying vec2 u; ${HEAT} ${HUE}
void main(){ float n = texture2D(noise, vec2(u.x*1.1-k*.7+seed, u.y*.45+k*.5)).r, m = texture2D(noise, vec2(u.x*2.7-k*1.4, u.y*1.1+seed)).r;
float head = k*2.4, trail = smoothstep(head+.02, head-.08, u.x)*smoothstep(-.1+k*1.15-.25, k*1.15+.12, u.x + (n-.5)*.35);
float edge = smoothstep(0.,.5, u.y + (n-.62)*1.1 - k*.35)*smoothstep(1., .93, u.y + (m-.5)*.12);
float a = trail*edge*smoothstep(0.,.08,u.x)*smoothstep(1.,.9,u.x); float h = clamp(u.y*.95 + (n-.5)*.7 + .2 - k*.75, 0., 1.);
gl_FragColor = vec4(hue(heat(h),tone)*a*(1.1-k*.4), a*.55); }`,
      }))
      o.visible = false
      o.rotation.order = 'YXZ'
      o.renderOrder = 6
      this.arcs.push({ o, life: 0, max: 1 })
      this.root.add(o)
    }
    const plate = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    for (let n = 0; n < 10; n++) {
      const o = new T.Mesh(plate, new T.ShaderMaterial({
        ...BLEND, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
        uniforms: { noise: { value: this.noise }, k: { value: 0 }, hot: { value: 0 }, seed: { value: 0 }, crack: { value: 0 }, tone: { value: new T.Color('#fff') } },
        vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform sampler2D noise; uniform float k, hot, seed, crack; uniform vec3 tone; varying vec2 u; ${HEAT} ${HUE}
void main(){ float d = length(u), an = atan(u.y,u.x)/6.2832; float n = texture2D(noise,u*.32+seed).r, m = texture2D(noise,u*1.3+seed*2.).r;
float burn = smoothstep(1.,.1,d+(n-.5)*1.1+(m-.5)*.3)*(crack>.5?.45:.9);
float w = an*11.+(n-.5)*2.6+seed*9.; float line = abs(fract(w)-.5); float len = .45+.5*fract(sin(floor(w)*12.9+seed)*43.7);
float rift = crack*smoothstep(.055*(1.1-d)/max(d,.12)+.012, .0, line)*smoothstep(len,len-.12,d)*smoothstep(.0,.05,d);
float glow = smoothstep(.09,.0,abs(n-.5+(m-.5)*.25))*burn*hot + rift*hot*1.4; float fade = smoothstep(1.,.72,k);
float a = clamp(burn*.78+rift*.95,0.,.95)*fade; gl_FragColor = vec4(vec3(.018,.012,.012)*a + hue(heat(clamp(glow,0.,1.)*.75),tone)*min(1.,glow*1.3)*fade, a); }`,
      }))
      o.visible = false
      o.renderOrder = 1
      this.marks.push({ o, life: 0, max: 1 })
      this.root.add(o)
    }
  }

  puff(kind: Puff, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color = '#fff', weight = 0, swell = 0.012) {
    if (Math.random() > this.amount) return
    const i = this.next
    this.next = (this.next + 1) % MAX
    this.p.set([x, y, z, vx, vy, vz, life, life, size, KIND[kind], weight, swell], i * 12)
    this.c.set(color)
    this.tint.setXYZ(i, this.c.r, this.c.g, this.c.b)
    this.info.setW(i, Math.random())
    this.tint.needsUpdate = true
  }

  /** 四方へ飛ぶ火花。落ちるときに尾を引く */
  sparks(x: number, y: number, z: number, count: number, speed: number, colors: string[], size = 5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const up = Math.random() * 1.7 - 0.45
      const v = speed * (0.3 + Math.random() ** 2 * 1.1)
      this.puff('spark', x, y, z, Math.cos(a) * v, up * v, Math.sin(a) * v, size * (0.6 + Math.random() * 0.7), 16 + Math.random() * 30, colors[i % colors.length], 0.42)
    }
  }

  /** ふくらむ火の玉と、あとに残る煙 */
  boom(x: number, y: number, z: number, count: number, wide: number, speed: number, smoke = 0.4, tone = '#fff') {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random())
      const v = speed * (0.3 + Math.random() * 0.7)
      const [cx, cz] = [Math.cos(a) * r, Math.sin(a) * r]
      this.puff('fire', x + cx * wide * 0.5, y + (Math.random() - 0.3) * wide * 0.6, z + cz * wide * 0.5, cx * v, v * (0.25 + Math.random() * 0.8), cz * v, wide * (0.32 + Math.random() * 0.36), 20 + Math.random() * 20, tone, -0.06, 0.03)
      if (Math.random() < smoke) this.puff('smoke', x + cx * wide * 0.7, y + wide * 0.3, z + cz * wide * 0.7, cx * v * 0.5, 2 + Math.random() * 3, cz * v * 0.5, wide * (0.4 + Math.random() * 0.4), 60 + Math.random() * 50, '#3a2c2c', -0.02, 0.014)
    }
  }

  /** 燃える斬撃。斬った跡に、火がしばらく残る */
  slash(x: number, y: number, z: number, turn: number, tilt: number, size: number, life = 18, tone = '#fff', spark = '#ff9a3c') {
    const s = this.arcs.reduce((a, b) => (a.life <= b.life ? a : b))
    s.life = s.max = life
    s.o.position.set(x, y, z)
    s.o.rotation.set(tilt, turn, 0)
    s.o.scale.setScalar(size)
    s.o.material.uniforms.seed.value = Math.random() * 9
    s.o.material.uniforms.tone.value.set(tone)
    s.o.updateMatrixWorld()
    const v = new T.Vector3()
    for (let i = 0; i < 20; i++) {
      const a = (i / 19 - 0.5) * 2.7
      const r = 0.78 + Math.random() * 0.2
      v.set(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(s.o.matrix)
      this.puff('fire', v.x, v.y, v.z, (v.x - x) * 0.008, 0.9 + Math.random() * 1.6, (v.z - z) * 0.008, size * (0.09 + Math.random() * 0.09), 14 + i * 0.7 + Math.random() * 16, tone, -0.07, 0.004)
      if (i % 3 === 0) this.puff('spark', v.x, v.y, v.z, (v.x - x) * 0.07, 2 + Math.random() * 5, (v.z - z) * 0.07, 4, 24 + Math.random() * 16, spark, 0.3)
    }
  }

  /** 床に残る焦げ跡（crack なら、赤く光るひびも） */
  scorch(x: number, z: number, size: number, crack = false, life = 280, y = 0, tone = '#fff') {
    const s = this.marks.reduce((a, b) => (a.life <= b.life ? a : b))
    s.life = s.max = life
    s.o.position.set(x, y + 3.2 + this.marks.indexOf(s) * 0.12, z)
    s.o.rotation.y = Math.random() * 6.28
    s.o.scale.setScalar(size)
    s.o.material.uniforms.seed.value = Math.random() * 9
    s.o.material.uniforms.crack.value = crack ? 1 : 0
    s.o.material.uniforms.tone.value.set(tone)
  }

  tick() {
    const p = this.p
    for (let i = 0; i < MAX; i++) {
      const k = i * 12
      if (p[k + 6] <= 0) {
        if (this.info.array[i * 4 + 1] > 0) this.info.setY(i, 0)
        continue
      }
      p[k + 6]--
      const spark = p[k + 9] === 2
      for (let a = 0; a < 3; a++) p[k + a] += p[k + 3 + a]
      const drag = spark ? 0.965 : 0.93
      p[k + 3] *= drag
      p[k + 5] *= drag
      p[k + 4] = p[k + 4] * drag - p[k + 10]
      if (spark && p[k + 1] < 3 && p[k + 4] < 0 && Math.abs(p[k]) < 840 && Math.abs(p[k + 2]) < 840) p[k + 4] *= -0.45
      p[k + 8] *= 1 + p[k + 11]
      const done = 1 - p[k + 6] / p[k + 7]
      this.put.setXYZ(i, p[k], p[k + 1], p[k + 2])
      this.vel.setXYZ(i, p[k + 3], p[k + 4], p[k + 5])
      this.info.setXYZ(i, done, p[k + 6] <= 0 ? 0 : p[k + 8], p[k + 9])
    }
    this.put.needsUpdate = this.vel.needsUpdate = this.info.needsUpdate = true
    for (const s of this.arcs) {
      s.o.visible = s.life > 0
      if (s.life > 0) s.o.material.uniforms.k.value = 1 - s.life-- / s.max
    }
    for (const s of this.marks) {
      s.o.visible = s.life > 0
      if (s.life <= 0) continue
      const age = s.max - s.life--
      s.o.material.uniforms.k.value = age / s.max
      s.o.material.uniforms.hot.value = Math.max(0, 1 - age / 130)
    }
  }

  clear() {
    this.p.fill(0)
    for (const s of [...this.arcs, ...this.marks]) s.life = 0
    this.tick()
  }
}
