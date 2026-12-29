// オリジナル曲「付喪烈戦」。諜報もののような緊張感を、低い弦の刻み、太鼓、金管で作る。
// 既存の曲のメロディーは使わない。音はすべてその場で合成する
import { audio } from './sound'

type Note = [midi: number, beats: number]
const R = 0 // 休み
// 1小節 = 4拍。和音は [ベース, 3つの音]
const CHORDS: Record<string, [number, number[]]> = {
  Dm: [38, [62, 65, 69]], Bb: [34, [62, 65, 70]], C: [36, [60, 64, 67]], Gm: [31, [62, 67, 70]],
  Eb: [39, [63, 67, 70]], A: [33, [61, 64, 69]], F: [41, [60, 65, 69]],
}
interface Part {
  chords: string[]
  lead?: Note[]
  low?: Note[] // 低い金管の合いの手
  drums: 0 | 1 | 2
  high?: boolean // 高い弦のふるえ
}
const PARTS: Record<'stalk' | 'march' | 'clash' | 'breath', Part> = {
  // しのび寄る
  stalk: {
    chords: ['Dm', 'Dm', 'Eb', 'Dm', 'Dm', 'Dm', 'Bb', 'A'],
    low: [[R, 4], [50, 0.5], [R, 0.5], [51, 1], [45, 2], [R, 4], [50, 0.5], [R, 0.5], [48, 1], [45, 2], [R, 4], [50, 0.5], [R, 0.5], [51, 1], [57, 2], [58, 3], [55, 1], [57, 4]],
    drums: 1,
  },
  // 進軍
  march: {
    chords: ['Dm', 'C', 'Gm', 'Dm', 'Bb', 'F', 'Eb', 'A'],
    lead: [
      [57, 1], [62, 2], [60, 0.5], [62, 0.5], [64, 1.5], [60, 0.5], [55, 2],
      [58, 1], [62, 1], [67, 1.5], [65, 0.5], [64, 1], [62, 3],
      [65, 1.5], [62, 0.5], [58, 1], [65, 1], [69, 2], [67, 1], [65, 1],
      [67, 1.5], [63, 0.5], [70, 2], [69, 4],
    ],
    drums: 2,
  },
  // 激突
  clash: {
    chords: ['Bb', 'C', 'Dm', 'Dm', 'Gm', 'Bb', 'Eb', 'A'],
    lead: [
      [74, 1.5], [70, 0.5], [77, 2], [76, 1], [72, 1], [79, 2],
      [77, 0.5], [76, 0.5], [74, 3], [69, 1], [72, 1], [74, 2],
      [70, 1], [74, 0.5], [79, 1.5], [77, 1], [77, 1.5], [74, 0.5], [70, 2],
      [75, 1], [79, 1], [82, 1.5], [79, 0.5], [81, 4],
    ],
    drums: 2,
    high: true,
  },
  // 息をひそめる
  breath: {
    chords: ['Dm', 'Eb', 'Dm', 'A'],
    low: [[62, 3], [63, 1], [58, 4], [57, 3], [53, 1], [52, 4]],
    drums: 0,
    high: true,
  },
}
const BATTLE = ['stalk', 'march', 'march', 'clash', 'breath', 'stalk', 'clash', 'march'] as const
const TITLE = ['breath', 'stalk'] as const
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** 曲を書くための楽器。ctx は本番でも、書き出しのテストでも同じように使える */
export class Orchestra {
  readonly out: GainNode
  private wet: GainNode
  private noise: AudioBuffer

  constructor(private ctx: BaseAudioContext, target: AudioNode) {
    this.out = ctx.createGain()
    const press = ctx.createDynamicsCompressor()
    press.threshold.value = -16
    press.ratio.value = 5
    this.out.connect(press).connect(target)
    // ホールの響き
    this.noise = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = this.noise.getChannelData(ch)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    const hall = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = hall.getChannelData(ch)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2
    }
    const reverb = ctx.createConvolver()
    reverb.buffer = hall
    this.wet = ctx.createGain()
    this.wet.gain.value = 0.3
    this.wet.connect(reverb).connect(this.out)
  }

  private voice(t: number, length: number, volume: number, attack: number, release: number) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + attack)
    g.gain.setValueAtTime(volume, Math.max(t + attack, t + length - release))
    g.gain.linearRampToValueAtTime(0, t + length)
    g.connect(this.out)
    g.connect(this.wet)
    return g
  }

  private saws(midi: number, t: number, length: number, detune: number[], to: AudioNode, type: OscillatorType = 'sawtooth') {
    for (const d of detune) {
      const o = this.ctx.createOscillator()
      o.type = type
      o.frequency.value = hz(midi)
      o.detune.value = d
      o.connect(to)
      o.start(t)
      o.stop(t + length + 0.02)
    }
  }

  private filter(t: number, from: number, peak: number, rise: number, fall: number) {
    const f = this.ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.Q.value = 0.8
    f.frequency.setValueAtTime(from, t)
    f.frequency.linearRampToValueAtTime(peak, t + rise)
    f.frequency.exponentialRampToValueAtTime(from, t + rise + fall)
    return f
  }

  /** 低い弦の、短い刻み */
  chop(midi: number, t: number, accent: boolean) {
    const length = accent ? 0.13 : 0.09
    const f = this.filter(t, 260, accent ? 2600 : 1300, 0.008, length)
    f.connect(this.voice(t, length, accent ? 0.2 : 0.11, 0.005, 0.05))
    this.saws(midi, t, length, [-7, 6], f)
    this.saws(midi - 12, t, length, [0], f)
  }

  brass(midi: number, t: number, length: number, volume: number) {
    const f = this.filter(t, 520, 3600, 0.07, Math.max(0.2, length * 0.8))
    f.connect(this.voice(t, length, volume, 0.035, Math.min(0.12, length * 0.3)))
    this.saws(midi, t, length, [-9, 0, 8], f)
    this.saws(midi - 12, t, length, [4], f)
  }

  pad(notes: number[], t: number, length: number, volume: number) {
    const f = this.ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 1400
    f.connect(this.voice(t, length, volume, 0.3, 0.3))
    for (const n of notes) this.saws(n, t, length, [-10, 9], f)
  }

  /** 高い弦のふるえ */
  tremolo(midi: number, t: number, length: number) {
    const g = this.voice(t, length, 0.04, 0.2, 0.2)
    const shake = this.ctx.createGain()
    shake.gain.value = 0.6
    const lfo = this.ctx.createOscillator()
    const depth = this.ctx.createGain()
    lfo.frequency.value = 13
    depth.gain.value = 0.4
    lfo.connect(depth).connect(shake.gain)
    lfo.start(t)
    lfo.stop(t + length)
    shake.connect(g)
    this.saws(midi, t, length, [-8, 7], shake)
  }

  drum(t: number, volume: number, pitch = 84) {
    const g = this.voice(t, 0.5, volume, 0.003, 0.48)
    const o = this.ctx.createOscillator()
    o.frequency.setValueAtTime(pitch * 2.4, t)
    o.frequency.exponentialRampToValueAtTime(pitch, t + 0.07)
    o.connect(g)
    o.start(t)
    o.stop(t + 0.5)
    this.hit(t, 0.05, volume * 0.7, 900)
  }

  hit(t: number, length: number, volume: number, frequency: number) {
    const s = this.ctx.createBufferSource()
    const f = this.ctx.createBiquadFilter()
    s.buffer = this.noise
    f.type = 'bandpass'
    f.frequency.value = frequency
    f.Q.value = 0.7
    s.connect(f).connect(this.voice(t, length, volume, 0.002, length * 0.95))
    s.start(t, (t * 7.3) % 1, length)
  }

  /** 1つの部分を、時刻 t から並べる。長さ（秒）を返す */
  part(name: keyof typeof PARTS, t: number, bpm: number, only?: number) {
    const p = PARTS[name]
    const beat = 60 / bpm
    const line = (notes: Note[], volume: number) => {
      let at = 0
      for (const [midi, beats] of notes) {
        if (midi !== R && (only === undefined || (at >= only * 4 && at < only * 4 + 4)))
          this.brass(midi, t + (at - (only ?? 0) * 4) * beat, beats * beat * 0.94, volume)
        at += beats
      }
    }
    // 16分音符の刻み。3・3・3・3・2・2 で強くして、追われる感じにする
    const steps = [0, 0, 7, 0, 0, 8, 0, 0, 7, 0, 0, 3, 0, 2, 3, 2]
    const accents = [0, 3, 6, 9, 12, 14]
    p.chords.forEach((name, bar) => {
      if (only !== undefined && bar !== only) return
      const at = t + (bar - (only ?? 0)) * 4 * beat
      const [bass, notes] = CHORDS[name]
      if (p.drums) steps.forEach((s, i) => this.chop(bass + 24 + s, at + (i * beat) / 4, accents.includes(i)))
      else for (const i of [0, 2]) this.chop(bass + 24, at + i * beat, true)
      this.pad(notes, at, 4 * beat, p.drums === 2 ? 0.05 : 0.035)
      if (p.high) this.tremolo(notes[2] + 12, at, 4 * beat)
      if (p.drums) {
        this.drum(at, 0.45)
        this.drum(at + 1.5 * beat, 0.3, 104)
        this.drum(at + 3 * beat, 0.36, 94)
      }
      if (p.drums === 2) {
        for (const i of [2, 6, 10, 14]) this.hit(at + (i * beat) / 4, 0.09, 0.16, 2600)
        for (const i of [0, 3, 4, 7, 8, 11, 12, 13, 14, 15]) this.hit(at + (i * beat) / 4, 0.035, 0.07, 6000)
      }
      if (bar === p.chords.length - 1 && p.drums) for (let i = 8; i < 16; i++) this.drum(at + (i * beat) / 4, 0.12 + (i - 8) * 0.04, 120)
      if (!p.drums) this.drum(at, 0.3, 50)
    })
    if (p.lead) line(p.lead, 0.17)
    if (p.low) line(p.low, 0.15)
    return p.chords.length
  }
}

type Song = 'battle' | 'title'
let band: Orchestra | null = null
let song: Song | null = null
let place = 0
let bar = 0
let next = 0
let fast = false
export const music = { on: true }

export function playMusic(name: Song | null) {
  if (name === song) return
  song = name
  place = bar = 0
  next = 0
  fast = false
  if (band) {
    // 前の曲の残りを消してから、新しい楽団に交代する
    const old = band
    old.out.gain.setTargetAtTime(0, audio()!.currentTime, 0.12)
    setTimeout(() => old.out.disconnect(), 700)
    band = null
  }
}
/** 残り30秒からは速くする */
export const hurryMusic = (on: boolean) => (fast = on)
export function duckMusic(level: number) {
  const ctx = audio()
  if (band && ctx) band.out.gain.setTargetAtTime(level * (song === 'title' ? 0.5 : 0.62), ctx.currentTime, 0.06)
}

/** 少し先の小節まで、あらかじめ並べておく。毎コマ呼ぶ */
export function pumpMusic() {
  const ctx = audio()
  if (!ctx || ctx.state !== 'running' || !song || !music.on) return
  if (!band) {
    band = new Orchestra(ctx, ctx.destination)
    band.out.gain.value = song === 'title' ? 0.5 : 0.62
    next = ctx.currentTime + 0.1
  }
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05
  while (next < ctx.currentTime + 0.35) {
    const order = song === 'battle' ? BATTLE : TITLE
    const name = order[place % order.length]
    const bpm = song === 'title' ? 116 : fast ? 156 : 138
    band.part(name, next, bpm, bar)
    next += 240 / bpm
    if (++bar >= PARTS[name].chords.length) {
      bar = 0
      place++
    }
  }
}
