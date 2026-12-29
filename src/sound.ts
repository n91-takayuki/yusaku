import type { KindName } from './kinds'
import { SHOW } from './show'
import type { GameEvent } from './sim'

// 効果音はすべてその場で合成する。素材ファイルは使わない
let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
export const sound = { on: true }
export const audio = () => ctx
let bus: AudioNode | null = null
let master: AudioNode | null = null
/** 曲と効果音を合わせる所。重なっても音割れしない */
export const mixer = () => master

/** iPad では、画面を触ったときに呼ばないと音が出ない */
export function unlock() {
  ctx ??= new AudioContext()
  if (ctx.state !== 'running') void ctx.resume()
  if (noise) return
  // 大きな音が重なっても割れないようにまとめる
  const press = ctx.createDynamicsCompressor()
  press.threshold.value = -9
  press.ratio.value = 14
  press.attack.value = 0.002
  // 大きすぎる所だけを丸めて、1 をこえないようにする
  const curve = new Float32Array(4097)
  for (let i = 0; i < 4097; i++) {
    const v = (i / 2048 - 1) * 2
    const a = Math.abs(v)
    curve[i] = Math.sign(v) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27))
  }
  const soft = ctx.createWaveShaper()
  const half = ctx.createGain()
  half.gain.value = 0.5
  soft.curve = curve
  half.connect(soft).connect(ctx.destination)
  master = half
  press.connect(master)
  // 曲に埋もれないように、効果音を前へ出す
  const front = ctx.createGain()
  front.gain.value = 2.3
  front.connect(press)
  bus = front
  noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
}

/** 決着の音だけを通す所。飛ばしたときに、まだ鳴っていない音ごと消す */
let ending: GainNode | null = null
let inEnding = false
export function hush() {
  if (ctx && ending) ending.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
  ending = null
}

function envelope(volume: number, length: number, delay: number) {
  const g = ctx!.createGain()
  const t = ctx!.currentTime + delay
  g.gain.setValueAtTime(volume, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + length)
  g.connect(inEnding && ending ? ending : bus!)
  return { g, t }
}
function tone(from: number, to: number, length: number, volume: number, type: OscillatorType = 'triangle', delay = 0) {
  const { g, t } = envelope(volume, length, delay)
  const o = ctx!.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(to, t + length)
  o.connect(g)
  o.start(t)
  o.stop(t + length)
}
function hiss(frequency: number, length: number, volume: number, delay = 0, to = frequency) {
  const { g, t } = envelope(volume, length, delay)
  const s = ctx!.createBufferSource()
  const f = ctx!.createBiquadFilter()
  s.buffer = noise
  f.type = 'bandpass'
  f.frequency.setValueAtTime(frequency, t)
  f.frequency.exponentialRampToValueAtTime(to, t + length)
  s.connect(f).connect(g)
  s.loop = true
  s.start(t)
  s.stop(t + length)
}

/** 腹に響く太鼓と爆発 */
function boom(volume: number, delay = 0) {
  tone(170, 38, 1.3, volume, 'sine', delay)
  tone(90, 44, 0.5, volume * 0.7, 'square', delay)
  hiss(420, 1.1, volume, delay, 90)
  hiss(2600, 0.18, volume * 0.5, delay)
}
function gong(volume: number, delay = 0) {
  for (const [f, v, n] of [[110, 1, 3], [163, 0.7, 2.6], [241, 0.55, 2], [322, 0.4, 1.5], [467, 0.25, 1]]) tone(f, f * 0.992, n, volume * v, 'triangle', delay)
}

/** 奥義を使った瞬間から、攻撃が始まるまで（2秒） */
function ultimate(kind: KindName) {
  boom(1)
  gong(0.45)
  for (const n of [131, 196, 262, 311]) tone(n, n, 0.7, 0.13, 'sawtooth') // 金管の一撃
  boom(0.8, 0.56) // 帯が開く
  hiss(300, 1.3, 0.3, 0.6, 5200) // 高まり
  for (let i = 0; i < 4; i++) tone(220 - i * 12, 60, 0.22, 0.6, 'triangle', 0.7 + i * 0.066) // 一文字ずつ
  if (kind === 'guren') {
    tone(65, 260, 1.1, 0.28, 'sawtooth', 0.95) // 竜の声
    tone(98, 330, 1, 0.2, 'square', 1)
  } else if (kind === 'gougan') for (let i = 0; i < 5; i++) tone(95, 42, 0.25, 0.5, 'sine', 1 + i * 0.18) // 地鳴り
  else if (kind === 'hayate') {
    hiss(300, 1.4, 0.7, 0.8, 3800) // 風が巻き上がる
    tone(420, 1700, 1.1, 0.12, 'sine', 0.95)
  } else if (kind === 'yugen') for (let i = 0; i < 6; i++) tone(620 - i * 70, 560 - i * 70, 0.6, 0.13, 'sine', 0.9 + i * 0.15) // あやしい鈴
  else for (let i = 0; i < 9; i++) tone(880 * 2 ** (i / 6), 860 * 2 ** (i / 6), 0.5, 0.08, 'sine', 0.95 + i * 0.09) // 水の鈴
}

/** 連撃が続くほど上がっていく音（和風の五音） */
const RISE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]
/** 命中の音。弱は軽く短く、中は重く、強は腹に響く。キャラごとに響きも変える */
function impact(kind: KindName, tier: 0 | 1 | 2, chain: number, fatal: boolean) {
  if (chain > 1) {
    const n = 392 * 2 ** (RISE[Math.min(RISE.length - 1, chain - 2)] / 12)
    tone(n, n * 0.99, 0.2, 0.1 + Math.min(0.1, chain * 0.012), 'triangle')
    if (chain > 4) tone(n * 2, n * 1.98, 0.14, 0.05, 'square')
  }
  if (tier === 0) {
    hiss(2100, 0.09, 2.3)
    hiss(5200, 0.05, 2.4)
    tone(420, 170, 0.09, 0.5)
    return
  }
  if (tier === 1) {
    hiss(1300, 0.2, 3.4)
    hiss(4200, 0.08, 3)
    tone(260, 62, 0.26, 0.85)
  } else {
    tone(150, 34, 0.62, 0.95, 'sine')
    tone(74, 40, 0.34, 0.5, 'square')
    hiss(620, 0.42, 2, 0, 150)
    hiss(3400, 0.12, 2)
  }
  const v = tier === 2 ? 1 : 0.55
  if (kind === 'guren') hiss(700, 0.4, 0.45 * v, 0.02, 2600)
  else if (kind === 'gougan') for (let i = 0; i < 3 * tier; i++) hiss(300 + i * 90, 0.1, 0.4 * v, 0.06 + i * 0.05)
  else if (kind === 'shigure') tone(1500, 380, 0.3, 0.14 * v, 'sine', 0.02)
  else if (kind === 'hayate') tone(2900, 4300, 0.22, 0.07 * v, 'sawtooth')
  else tone(330, 294, 0.6, 0.2 * v, 'sine', 0.02)
  if (fatal) {
    // 撃破の一撃：音が沈み、重い鐘と太鼓が鳴る
    boom(1, 0.03)
    gong(0.5, 0.05)
    tone(46, 27, 1.7, 0.9, 'sine', 0.05)
    tone(1800, 70, 0.9, 0.14, 'sawtooth', 0.05)
  }
}

/** 決着のあとの音。登場の見せ場と、文字が打ちつけられる時刻に合わせる */
export function finale(kind: KindName, lost: boolean) {
  if (!sound.on || ctx?.state !== 'running') return
  if (lost) {
    hiss(2600, 6, 0.1, 0, 1800) // 雨
    hiss(900, 6, 0.09, 0.2)
    tone(1900, 1850, 1.4, 0.05, 'triangle', 1.23) // 武器が落ちる
    tone(2700, 2650, 0.9, 0.03, 'sine', 1.24)
    tone(120, 70, 0.4, 0.14, 'sine', 1.23)
    return
  }
  hush()
  ending = ctx.createGain()
  ending.connect(bus!)
  inEnding = true
  tone(60, 40, 0.5, 0.5, 'sine')
  for (let i = 0; i < 9; i++) tone(2400 + ((i * 733) % 2600), 1900 + ((i * 411) % 1200), 0.35, 0.05, 'triangle', 0.36 + i * 0.03) // 割れる
  hiss(5200, 0.7, 0.8, 0.42, 1800)
  const at = (SHOW.enter + { guren: 78, gougan: 42, shigure: 72, hayate: 84, yugen: 74 }[kind]) / 60
  if (kind === 'guren') {
    tone(70, 230, 1.1, 0.25, 'sawtooth', at - 1.1)
    hiss(500, 1.2, 0.5, at - 1.2, 1600)
    tone(2600, 5200, 0.2, 0.12, 'triangle', at)
  } else if (kind === 'shigure') {
    hiss(3600, at - 0.8, 0.5, 0.8, 3200)
    tone(180, 90, 0.2, 0.4, 'triangle', at - 0.1)
  } else if (kind === 'hayate') hiss(400, 1.5, 0.7, at - 1.5, 2600)
  else if (kind === 'yugen') for (let i = 0; i < 8; i++) tone(520 * 2 ** ([0, 1, 5, 7, 8, 12, 13, 17][i] / 12), 515 * 2 ** ([0, 1, 5, 7, 8, 12, 13, 17][i] / 12), 1.1, 0.09, 'sine', at + i * 0.06)
  boom(kind === 'gougan' ? 1 : 0.5, at)
  // 勝、利
  for (const d of [0, 9 / 60]) {
    boom(0.8, SHOW.word / 60 + d)
    tone(130, 44, 0.5, 0.6, 'square', SHOW.word / 60 + d)
  }
  gong(0.4, SHOW.word / 60 + 0.15)
  inEnding = false
}

export function play(events: GameEvent[], kinds: [KindName, KindName]) {
  if (!sound.on || ctx?.state !== 'running') return
  for (const e of events) {
    if (e.type === 'hit') {
      if (e.tier === undefined) {
        const k = Math.min(1, e.speed / 20)
        hiss(900 - k * 500, 0.1 + k * 0.16, 0.5 + k * 0.4)
        tone(260 - k * 90, 55, 0.12 + k * 0.2, 0.35 + k * 0.25)
        tone(1250, 900, 0.16, 0.07, 'square') // 金属音
      } else impact(kinds[1 - e.who], e.tier, e.chain ?? 1, !!e.fatal)
    } else if (e.type === 'swing') {
      hiss(1700, 0.09, 0.16)
      if (e.move === 'side' || e.move === 'up') tone(2100, 3200, 0.12, 0.04) // 刃の音
      const kind = kinds[e.who]
      if (['steam', 'rush', 'rise', 'burst'].includes(e.move)) {
        if (kind === 'guren') hiss(600, 0.35, 0.4, 0, 2400)
        else if (kind === 'gougan') tone(120, 55, 0.35, 0.4)
        else if (kind === 'hayate') hiss(1400, 0.3, 0.35, 0, 4200)
        else if (kind === 'yugen') tone(360, 210, 0.4, 0.2, 'sine')
        else tone(740, 1480, 0.22, 0.12, 'sine')
      }
      if (e.move === 'ult' && kind === 'guren') {
        // 竜の咆哮（演出が終わってから）
        const at = 2.1
        tone(70, 210, 1.1, 0.4, 'sawtooth', at)
        tone(105, 160, 1.1, 0.25, 'square', at)
        hiss(500, 1.2, 0.6, at, 1500)
      }
    } else if (e.type === 'ult') ultimate(kinds[e.who])
    else if (e.type === 'finish') {
      boom(1)
      boom(0.7, 0.14)
      gong(0.4)
      tone(2200, 300, 0.9, 0.12, 'sawtooth')
    } else if (e.type === 'slam') boom(0.85)
    else if (e.type === 'counter') {
      tone(2600, 2560, 0.6, 0.2)
      tone(3900, 3860, 0.4, 0.1)
      hiss(3000, 0.15, 0.3)
    } else if (e.type === 'armor') tone(210, 120, 0.12, 0.25, 'square')
    else if (e.type === 'grab') tone(160, 80, 0.2, 0.4)
    else if (e.type === 'spawn') {
      if (e.kind === 'tessen') hiss(2600, 0.3, 0.3, 0, 900)
      else if (e.kind === 'tornado') hiss(500, 0.8, 0.45, 0, 1900)
      else if (e.kind === 'gale') hiss(260, 1.6, 0.9, 0, 1500)
      else if (e.kind === 'wisp') tone(300, 640, 0.35, 0.16, 'sine')
      else if (e.kind === 'ghost') tone(520, 240, 0.25, 0.14, 'sine')
      else if (e.kind === 'maw') {
        tone(60, 190, 0.5, 0.5, 'sawtooth')
        boom(0.9, 0.24)
      } else if (e.kind === 'arrow') {
        tone(520, 180, 0.12, 0.14) // 弦
        hiss(3200, 0.14, 0.2)
      } else if (e.kind === 'rain') hiss(4200, 0.12, 0.22, 0, 900)
      else if (e.kind === 'spear') {
        tone(1800, 120, 0.7, 0.3, 'sawtooth')
        boom(0.7, 0.3)
      } else if (e.kind === 'wall' || e.kind === 'wave') boom(0.3)
      else if (e.kind === 'trap' || e.kind === 'clone') tone(420, 900, 0.3, 0.14, 'sine')
      else if (e.kind === 'hammer') hiss(200, 0.7, 0.5, 0, 1800)
    } else if (e.type === 'chase') {
      hiss(700, 0.32, 0.45, 0, 4600)
      tone(180, 720, 0.24, 0.16, 'sawtooth')
    } else if (e.type === 'dodge') hiss(900, 0.16, 0.2)
    else if (e.type === 'jump') tone(280, 560, 0.1, 0.12)
    else if (e.type === 'block') tone(720, 520, 0.1, 0.16, 'square')
    else if (e.type === 'break') tone(1300, 160, 0.5, 0.3, 'sawtooth')
      else if (e.type === 'ko') {
      // 撃破：爆発、尾を引く音、太鼓の連打
      boom(1)
      boom(0.8, 0.2)
      gong(0.4)
      tone(1500, 45, 1.1, 0.35, 'sawtooth')
      hiss(3600, 1.3, 0.45, 0.05, 260)
      for (let i = 0; i < 5; i++) tone(240, 58, 0.24, 0.5, 'triangle', 0.45 + i * 0.075)
    } else if (e.type === 'go') tone(660, 990, 0.35, 0.25)
    else if (e.type === 'sudden') tone(220, 440, 0.6, 0.3, 'sawtooth')
    else if (e.type === 'over') gong(0.5, 0.2)
  }
}
