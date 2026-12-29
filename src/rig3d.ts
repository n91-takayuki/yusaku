// 機械の武者の骨組み。関節の位置は model3d.ts・warriors.ts と同じ計算で決め、姿だけをキャラごとに変える
import * as T from 'three'
import type { KindName } from './kinds'
import { live, Parts, picture, clock, stuff, lit, type Live } from './look3d'
import { BUILD, REST, type Pose } from './warriors'

const A = new T.Vector3()
const B = new T.Vector3()
const M = new T.Vector3()
const D = new T.Vector3()
const UP = new T.Vector3(0, 1, 0)

/** 熱や霊気の光。むらがあって、ゆっくり流れる。low が暗い所、high が明るい所の色 */
export function ember(l: Live, low: number[], high: number[], power = 1) {
  const c = (v: number[]) => `vec3(${v.map((n) => n.toFixed(3)).join(',')})`
  return new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { t: clock, hot: l.hot, noise: { value: picture('dirt') }, power: { value: power } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float t, hot, power; uniform sampler2D noise; varying vec3 p;
void main(){ float n = texture2D(noise, p.zy*.017+vec2(0.,-t*.05)).g*.6+texture2D(noise, p.xy*.03+vec2(t*.03,-t*.09)).r*.5;
gl_FragColor = vec4(mix(${c(low)}, ${c(high)}, smoothstep(.25,.95,n))*power*(.55+hot*.6),1.); }`,
  })
}
/** 光の膜。立体映像の傘や、鬼火の衣。縁ほど明るい */
export function veil(l: Live, color: string, power = 1, lines = 0.5) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    uniforms: { t: clock, hot: l.hot, c: { value: new T.Color(color) }, power: { value: power }, flash: l.flash },
    vertexShader: 'varying vec3 p; varying float e; void main(){ p = position; vec4 q = modelViewMatrix*vec4(position,1.); e = 1.-abs(dot(normalize(normalMatrix*normal), normalize(q.xyz))); gl_Position = projectionMatrix*q; }',
    fragmentShader: `uniform vec3 c; uniform float t, hot, power; uniform vec4 flash; varying vec3 p; varying float e;
void main(){ float s = ${(1 - lines).toFixed(2)}+${lines.toFixed(2)}*step(.4,fract(length(p)*.22-t*1.1)); gl_FragColor = vec4((c*(.16+pow(clamp(e,0.,1.),2.)*.9)*s*power*(.5+hot*.6)+flash.rgb*flash.a*.3),1.); }`,
  })
}

export interface Mats {
  armor: T.Material
  dark: T.Material
  steel: T.Material
  rust: T.Material
  cloth: T.Material
  glow: T.Material
}
/** 主役の暗い色（塗装）と、差し色（光）だけを、キャラごとに変える */
export function mats(l: Live, paint: string, glow: string, cloth: string, deep = 0.3, power = 3): Mats {
  return {
    armor: stuff('armor', { paint: '#' + new T.Color(paint).lerp(new T.Color('#08030a'), deep).getHexString(), wear: true, edge: 0.95, live: l, rough: 0.72, normal: 2 }),
    dark: stuff('steel', { tint: '#7d7d8a', wear: true, edge: 0.95, live: l, rough: 0.8 }),
    steel: stuff('steel', { tint: '#d6d3da', wear: true, edge: 0.4, live: l, rough: 0.72 }),
    rust: stuff('rust', { tint: '#b98f7c', edge: 0.4, live: l }),
    cloth: stuff('cloth', { tint: cloth, edge: 0.55, live: l, normal: 1.6, metal: 0 }),
    glow: lit(glow, power),
  }
}

export interface Arm {
  group: T.Group
  update(power: number, time: number): void
}

/** 2点の間に渡す、機械の腕や足。長さだけを伸び縮みさせる */
export class Rod {
  readonly o = new T.Group()
  constructor(root: T.Object3D, private length: number, build: (p: Parts) => void) {
    const p = new Parts()
    build(p)
    p.into(this.o)
    root.add(this.o)
  }
  span(a: T.Vector3, b: T.Vector3) {
    D.subVectors(b, a)
    const far = D.length() || 0.01
    this.o.position.addVectors(a, b).multiplyScalar(0.5)
    this.o.quaternion.setFromUnitVectors(UP, D.divideScalar(far))
    this.o.scale.y = far / this.length
  }
}
export const group = (build: (p: Parts) => void, root?: T.Object3D) => {
  const g = new T.Group()
  const p = new Parts()
  build(p)
  p.into(g)
  root?.add(g)
  return g
}

/** ゆれる布。place(k, u) が、上から k（0〜1）・横に u（0〜1）の点の場所を決める */
export class Sheet {
  readonly mesh: T.Mesh
  private at: T.BufferAttribute
  constructor(root: T.Object3D, m: T.Material, private nx = 6, private ny = 12, over?: T.Material) {
    const g = new T.PlaneGeometry(1, 1, nx, ny)
    const flat = g.attributes.uv
    const cape = new Float32Array(flat.count * 2)
    const uv = new Float32Array(flat.count * 2)
    for (let i = 0; i < flat.count; i++) {
      cape.set([flat.getX(i), 1 - flat.getY(i)], i * 2)
      uv.set([flat.getX(i) * 0.6, flat.getY(i) * 1.1], i * 2)
    }
    g.setAttribute('cape', new T.BufferAttribute(cape, 2))
    g.setAttribute('uv', new T.BufferAttribute(uv, 2))
    g.setAttribute('wear', new T.BufferAttribute(new Float32Array(flat.count), 1))
    this.at = g.attributes.position as T.BufferAttribute
    this.mesh = new T.Mesh(g, m)
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    root.add(this.mesh)
    if (over) {
      const o = new T.Mesh(g, over)
      o.frustumCulled = false
      o.renderOrder = 4
      root.add(o)
    }
  }
  set(place: (k: number, u: number, v: T.Vector3) => void) {
    for (let j = 0; j <= this.ny; j++)
      for (let i = 0; i <= this.nx; i++) {
        place(j / this.ny, i / this.nx, M)
        this.at.setXYZ(j * (this.nx + 1) + i, M.x, M.y, M.z)
      }
    this.at.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }
}
/** すそが焼け落ちていく布と、その上に重なる炎。色は tone で変える */
export function burning(l: Live, tint: string, tone: string, cloth = 0.97) {
  const c = new T.Color(tone)
  const hue = `vec3(${[c.r, c.g, c.b].map((n) => n.toFixed(3)).join(',')})`
  const m = stuff('cloth', { tint, edge: 0.6, live: l, normal: 1.6, metal: 0 })
  const before = m.onBeforeCompile
  m.onBeforeCompile = (k, gl) => {
    before.call(m, k, gl)
    Object.assign(k.uniforms, { t: clock, hot: l.hot })
    k.vertexShader = k.vertexShader.replace('void main() {', 'attribute vec2 cape;\nvarying vec2 vCape;\nvoid main() {\nvCape = cape;')
    k.fragmentShader = k.fragmentShader
      .replace('void main() {', 'uniform float t, hot; varying vec2 vCape;\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>
float n = texture2D(dirtMap, vCape*vec2(.5,.42)+vec2(0.,t*.05)).g*.6+texture2D(dirtMap, vCape*vec2(1.3,.9)+vec2(0.,t*.13)).g*.4;
float ash = vCape.y+(n-.5)*.6*smoothstep(.2,.7,vCape.y); if (ash > ${cloth.toFixed(2)}) discard;
totalEmissiveRadiance += ${hue}*2.6*smoothstep(.72,.95,ash)*(.6+hot*.6); diffuseColor.rgb *= 1.-smoothstep(.5,.8,ash)*.8;`)
  }
  m.customProgramCacheKey = () => `cape${tone}${cloth}`
  const over = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    uniforms: { t: clock, hot: l.hot, noise: { value: picture('dirt') } },
    vertexShader: 'attribute vec2 cape; varying vec2 u; void main(){ u = cape; vec3 p = position; p.x -= u.y*u.y*7.; p.y -= u.y*u.y*7.; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: `uniform float t, hot; uniform sampler2D noise; varying vec2 u;
void main(){ float n = texture2D(noise, vec2(u.x*.5,u.y*.36+t*.34)).g*.6+texture2D(noise, vec2(u.x*1.2+.3,u.y*.8+t*.62)).g*.4;
float a = smoothstep(.42,1.,u.y+(n-.5)*1.1)*smoothstep(1.02,.8,u.y+(n-.5)*.25)*smoothstep(0.,.12,u.x)*smoothstep(1.,.88,u.x); float h = clamp(a*(.5+n*.7),0.,1.);
gl_FragColor = vec4(mix(${hue}*vec3(.75,.32,.25), mix(${hue}*2.1, vec3(2.4), .22), h*h)*a*(.4+hot*.4), a*.3); }`,
  })
  return [m, over] as const
}

/** いまの姿勢から決まる、関節の位置 */
export interface Joints {
  pose: Pose
  time: number
  run: number
  air: boolean
  hurt: boolean
  power: number
  hip: number
  neck: number
  lean: number
  /** 布が、うしろへ流れる強さ（0〜1） */
  blow: number
}
interface Limbs {
  legs?: { hipZ: number; drop: number; footZ: number; bend: number; parts: { thigh: Rod; shin: Rod; knee: T.Object3D; foot: T.Object3D }[] }
  arms: { z: number; y: number; bend: number; parts: { upper: Rod; lower: Rod; hand: T.Object3D }[] }
}

export abstract class Machine {
  readonly root = new T.Group()
  /** 蒸気や水や鬼火の出る所 */
  readonly spouts: T.Object3D[] = []
  protected live: Live
  protected inner = new T.Group()
  protected torso = new T.Group()
  protected hips = new T.Group()
  protected head = new T.Group()
  protected eyes = new T.Group()
  protected limbs!: Limbs
  protected weapon!: Arm
  /** 頭の位置と向き。[前, 上, 左右の向き] */
  protected skull = [6, 16, -0.22]
  private body = new T.Group()

  constructor(readonly kind: KindName, l: Live = live()) {
    this.live = l
    this.root.add(this.body)
    this.body.position.y = 48
    this.inner.position.y = -48
    this.body.add(this.inner)
    this.inner.add(this.torso, this.hips, this.head)
    this.head.add(this.eyes)
  }

  /** キャラだけの動き（炉、石うす、傘、翼、提灯） */
  protected abstract extra(j: Joints): void

  protected spout(x: number, y: number, z: number, root: T.Object3D = this.torso) {
    const o = new T.Object3D()
    o.position.set(x, y, z)
    root.add(o)
    this.spouts.push(o)
  }

  /** 頭から足までの高さ */
  get tall() {
    this.root.updateMatrixWorld(true)
    const box = new T.Box3()
    for (const o of [this.torso, this.hips, this.head, ...(this.limbs.legs?.parts.map((p) => p.foot) ?? [])]) box.expandByObject(o)
    return Math.min(box.max.y - this.root.position.y, this.top)
  }
  /** 決めの画面から、傘や翼の開き具合をじかに決める */
  unfold?: number
  /** 決めの画面で、画面に入れる高さの上限 */
  protected top = 140

  /** 傷み。ダメージが増えると、装甲がひび割れて中の光がのぞく */
  hurt(damage: number) {
    this.live.damage.value = Math.max(0, Math.min(1, (damage - 25) / 115))
  }

  /** 当たった瞬間は白く、撃破のねらいどきは赤く脈打つ（alarm は 0〜1） */
  shine(on: boolean, color = '#ffffff', alarm = 0) {
    const f = this.live.flash.value
    if (on) {
      const c = new T.Color(color)
      f.set(c.r, c.g, c.b, 0.85)
    } else f.set(1, 0.05, 0.02, alarm * 0.75)
  }

  ghost(opacity: number, color: string) {
    const m = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    this.root.traverse((o) => {
      const mesh = o as T.Mesh
      if (mesh.isMesh) Object.assign(mesh, { material: m, castShadow: false })
    })
  }

  set(pose: Pose) {
    const { time = 0, run = 0, air = false, crouch = 0, hurt = false, power = 0 } = pose
    const b = BUILD[this.kind]
    this.live.hot.value = 0.75 + power * 0.7 + Math.sin(time / 9) * 0.12
    const breath = run || air ? 0 : Math.sin(time / 18) * 1.2
    const hip = 38 + b.height - crouch + (run ? Math.abs(Math.sin(run)) * 3 : 0)
    const neck = hip + 32 - breath
    const lean = run ? 7 : crouch ? 5 : hurt ? -6 : 2
    this.body.rotation.z = -(pose.tilt ?? 0)
    this.torso.position.set(lean * 0.4, hip, 0)
    this.torso.rotation.z = -lean / 40
    this.hips.position.set(0, hip, 0)
    this.head.position.set(lean + this.skull[0], neck + this.skull[1], 0)
    this.head.rotation.set(0, this.skull[2], hurt ? 0.3 : run ? -0.08 : 0)
    this.eyes.visible = !hurt || Math.floor(time / 3) % 2 === 0

    const { legs, arms } = this.limbs
    if (legs)
      [1, -1].forEach((side, i) => {
        let x = side * (13 + b.waist * 0.2 + crouch * 0.6)
        let y = 4
        if (air) {
          x = side * 12 - (pose.rise ? 6 : 0)
          y = side > 0 ? 16 : 2
        } else if (run) {
          x = Math.sin(run) * 24 * side
          y = 4 + Math.max(0, Math.cos(run) * side) * 15
        }
        const p = legs.parts[i]
        A.set(side * 3.6, hip - legs.drop, side * legs.hipZ)
        B.set(x, y + 6, side * legs.footZ)
        M.addVectors(A, B).multiplyScalar(0.5)
        M.x += legs.bend
        p.thigh.span(A, M)
        p.shin.span(B, M)
        p.knee.position.copy(M)
        p.foot.position.set(x + 3, y, side * legs.footZ)
        p.foot.rotation.z = run ? -Math.max(0, Math.cos(run) * side) * 0.4 : 0
      })

    const hx = 17 + lean + (pose.reach ?? 0)
    const hy = neck - 17 - crouch * 0.3
    const angle = -((pose.weapon ?? REST[this.kind]) * Math.PI) / 180
    const front = b.shoulder * 0.55
    const back = this.kind === 'gougan' ? 20 : this.kind === 'shigure' ? 13 + power * 17 : 15
    this.weapon.group.position.set(hx, hy, front)
    this.weapon.group.rotation.z = angle
    this.weapon.update(power, time)
    const arm = (i: number, side: number, x: number, y: number, z: number, bend: number, turn: number) => {
      const p = arms.parts[i]
      A.set(lean, neck - arms.y, side * arms.z)
      B.set(x, y, z)
      M.addVectors(A, B).multiplyScalar(0.5)
      M.x += bend
      M.z += side * 5
      M.y -= 3
      p.upper.span(A, M)
      p.lower.span(B, M)
      p.hand.position.copy(B)
      p.hand.rotation.z = turn
    }
    arm(0, 1, hx, hy, front, arms.bend, angle)
    const [bx, by] = [hx - Math.cos(angle) * back, hy - Math.sin(angle) * back]
    if (this.kind === 'hayate') arm(1, -1, bx - 16, by - 2, -b.shoulder * 0.95 - 6, -arms.bend, angle)
    else arm(1, -1, bx, by, front, -arms.bend, angle)
    this.extra({ pose, time, run, air, hurt, power, hip, neck, lean, blow: run ? 1 : air ? 0.75 : 0.24 })
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as T.Mesh
      m.geometry?.dispose()
      if (m.material instanceof T.Material) m.material.dispose()
    })
  }
}
