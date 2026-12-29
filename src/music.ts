// オリジナル曲「付喪烈戦・決戦の章」。重い低音の歩み、歌う弦、金管、合唱で大きく広がる曲。
// 既存の曲のメロディーや編曲は使わない。音はすべてその場で合成する
import { audio } from './sound'

type Note = [midi: number, beats: number]
// 1小節 = 4拍。和音は [ベース, 3つの音]
const CHORDS: Record<string, [number, number[]]> = {
  Cm: [36, [60, 63, 67]], Ab: [32, [60, 63, 68]], Bb: [34, [62, 65, 70]], Eb: [39, [58, 63, 67]],
  Fm: [41, [60, 65, 68]], G: [31, [59, 62, 67]], Db: [37, [61, 65, 68]], C: [36, [60, 64, 67]],
}
interface Part {
  chords: string[]
  lead?: Note[]
  high?: Note[] // 合唱の上の声
  strings?: Note[] // 歌う弦
  up?: number // 転調
  drums: 0 | 1 | 2
}
// 主題：低く問いかけ、少しずつ高みへ登っていく
const THEME: Note[] = [
  [48, 1], [55, 2], [58, 0.5], [56, 0.5], [55, 2.5], [51, 1.5],
  [53, 1], [56, 2], [60, 0.5], [58, 0.5], [56, 3], [55, 1],
  [55, 1], [62, 2], [65, 0.5], [63, 0.5], [62, 2.5], [58, 1.5],
  [56, 1], [60, 1], [65, 1], [63, 1], [62, 2], [59, 2],
]
// 歌う弦：主題とは別の、長い旋律
const SONG: Note[] = [
  [75, 3], [74, 1], [70, 4], [72, 2], [68, 2], [75, 3], [72, 1],
  [77, 3], [75, 1], [74, 2], [70, 2], [72, 2], [77, 2], [79, 4],
]
const THEME_CHORDS = ['Cm', 'Cm', 'Fm', 'Ab', 'Bb', 'Bb', 'Fm', 'G']
const SONG_CHORDS = ['Cm', 'Bb', 'Ab', 'Ab', 'Fm', 'Bb', 'Fm', 'G']
const PARTS: Record<'dawn' | 'march' | 'song' | 'siege' | 'summit' | 'triumph', Part> = {
  // 夜明け前：合唱と、遠い太鼓
  dawn: { chords: ['Cm', 'Fm', 'Ab', 'G'], high: [[63, 2], [62, 2], [60, 3], [65, 1], [63, 2], [60, 2], [59, 4]], drums: 0 },
  march: { chords: THEME_CHORDS, lead: THEME, drums: 1 },
  song: { chords: SONG_CHORDS, strings: SONG, drums: 1 },
  // 攻城：短い金管の合図が重なる
  siege: {
    chords: ['Cm', 'Db', 'Cm', 'Db', 'Fm', 'Ab', 'Db', 'G'],
    lead: [
      [60, 0.5], [60, 0.5], [67, 1], [66, 0.5], [67, 1.5], [65, 0.5], [65, 0.5], [68, 1], [65, 2],
      [63, 0.5], [63, 0.5], [72, 1], [70, 0.5], [67, 1.5], [68, 0.5], [68, 0.5], [73, 1], [72, 2],
      [68, 1], [72, 1], [77, 2], [75, 1], [72, 1], [68, 2], [73, 1.5], [72, 0.5], [70, 1], [68, 1], [71, 2], [74, 2],
    ],
    drums: 2,
  },
  // 頂：全音上げ、主題と歌が同時に鳴る
  summit: { chords: SONG_CHORDS, lead: SONG.map(([n, b]): Note => [n - 12, b]), strings: SONG, high: SONG, up: 2, drums: 2 },
  // 勝利：長調のファンファーレ
  triumph: {
    chords: ['Ab', 'Bb', 'C', 'C'],
    lead: [[60, 0.5], [60, 0.5], [63, 1], [68, 2], [62, 0.5], [65, 0.5], [70, 1], [74, 2], [76, 6], [72, 2]],
    high: [[72, 4], [74, 4], [76, 8]],
    drums: 2,
  },
}
const SONGS = {
  battle: { order: ['dawn', 'march', 'song', 'siege', 'summit', 'siege'], bpm: 112, volume: 0.62 },
  title: { order: ['dawn', 'song'], bpm: 88, volume: 0.5 },
  victory: { order: ['triumph', 'dawn'], bpm: 112, volume: 0.66 },
} as const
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
    const hall = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = hall.getChannelData(ch)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2
    }
    const reverb = ctx.createConvolver()
    reverb.buffer = hall
    this.wet = ctx.createGain()
    this.wet.gain.value = 0.36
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

  /** 歌う弦。少しずつゆれを深くする */
  sing(midi: number, t: number, length: number, volume: number) {
    const f = this.filter(t, 1500, 3400, Math.min(0.4, length * 0.4), Math.max(0.3, length * 0.6))
    f.connect(this.voice(t, length, volume, 0.09, Math.min(0.25, length * 0.3)))
    const lfo = this.ctx.createOscillator()
    const depth = this.ctx.createGain()
    lfo.frequency.value = 5.4
    depth.gain.setValueAtTime(0, t)
    depth.gain.linearRampToValueAtTime(15, t + Math.min(0.7, length))
    lfo.connect(depth)
    lfo.start(t)
    lfo.stop(t + length)
    for (const [shift, d] of [[0, -8], [0, 7], [-12, 2]]) {
      const o = this.ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = hz(midi + shift)
      o.detune.value = d
      depth.connect(o.detune)
      o.connect(f)
      o.start(t)
      o.stop(t + length + 0.02)
    }
  }

  /** 言葉のない合唱。母音「あ」の響きを、2つの共鳴で作る */
  choir(notes: number[], t: number, length: number, volume: number) {
    const g = this.voice(t, length, volume, Math.min(0.22, length * 0.3), Math.min(0.3, length * 0.3))
    for (const [frequency, level] of [[720, 1], [1150, 0.6], [2700, 0.16]]) {
      const f = this.ctx.createBiquadFilter()
      const mix = this.ctx.createGain()
      f.type = 'bandpass'
      f.frequency.value = frequency
      f.Q.value = 3.2
      mix.gain.value = level
      f.connect(mix).connect(g)
      for (const n of notes) this.saws(n, t, length, [-14, -3, 11], f)
    }
  }

  gong(t: number, volume: number) {
    for (const [ratio, level, length] of [[1, 1, 3.6], [1.48, 0.6, 3], [2.13, 0.5, 2.2], [2.91, 0.35, 1.5], [4.2, 0.2, 0.9]]) {
      const o = this.ctx.createOscillator()
      o.frequency.value = 98 * ratio
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(volume * level, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + length)
      o.connect(g)
      g.connect(this.out)
      g.connect(this.wet)
      o.start(t)
      o.stop(t + length)
    }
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

  /** 1つの部分を、時刻 t から並べる。小節数を返す */
  part(name: keyof typeof PARTS, t: number, bpm: number, only?: number) {
    const p = PARTS[name]
    const up = p.up ?? 0
    const beat = 60 / bpm
    const line = (notes: Note[], sing: (midi: number, at: number, length: number) => void) => {
      let at = 0
      for (const [midi, beats] of notes) {
        if (only === undefined || (at >= only * 4 && at < only * 4 + 4)) sing(midi + up, t + (at - (only ?? 0) * 4) * beat, beats * beat)
        at += beats
      }
    }
    p.chords.forEach((chord, bar) => {
      if (only !== undefined && bar !== only) return
      const at = t + (bar - (only ?? 0)) * 4 * beat
      const [bass, base] = CHORDS[chord]
      const notes = base.map((n) => n + up)
      if (bar === 0) this.gong(at, p.drums ? 0.16 : 0.24)
      this.pad([bass + 12 + up, ...notes], at, 4 * beat, p.drums === 2 ? 0.05 : 0.04)
      this.choir(notes, at, 4 * beat, p.drums === 2 ? 0.14 : p.drums ? 0.06 : 0.2)
      if (!p.drums) {
        this.drum(at, 0.5, 70)
        this.drum(at + 2 * beat, 0.3, 84)
        if (bar === p.chords.length - 1) for (let i = 0; i < 12; i++) this.drum(at + 1 * beat + (i * beat) / 4, 0.08 + i * 0.03, 110)
        return
      }
      // 弦：重い低音の歩みと、間を埋める細かい刻み
      for (let i = 0; i < 4; i++) {
        const chordTone = notes[[0, 2, 1, 2][i]] - 12
        this.chop(bass + 24 + up, at + i * beat, true)
        this.chop(bass + 12 + up, at + i * beat, i % 2 === 0)
        for (const n of [1, 2, 3]) this.chop(chordTone + (n === 2 ? 12 : 0), at + (i + n / 4) * beat, false)
      }
      this.drum(at, 0.5, 72)
      this.drum(at + 2 * beat, 0.4, 84)
      this.drum(at + 3.5 * beat, 0.3, 100)
      if (p.drums === 2) {
        this.drum(at + 1.5 * beat, 0.26, 100)
        // 行進の小太鼓
        for (const [i, v] of [[0, 0.12], [2, 0.06], [3, 0.06], [4, 0.14], [6, 0.06], [8, 0.12], [10, 0.06], [11, 0.06], [12, 0.14], [13, 0.07], [14, 0.08], [15, 0.09]]) this.hit(at + (i * beat) / 4, 0.07, v, 2400)
        this.tremolo(notes[2] + 12, at, 4 * beat)
      }
      if (bar === p.chords.length - 1) for (let i = 8; i < 16; i++) this.drum(at + (i * beat) / 4, 0.12 + (i - 8) * 0.045, 118)
    })
    if (p.lead) line(p.lead, (n, at, length) => this.brass(n, at, length * 0.96, 0.17))
    if (p.strings) line(p.strings, (n, at, length) => this.sing(n, at, length, p.lead ? 0.07 : 0.11))
    if (p.high) line(p.high, (n, at, length) => this.choir([n, n - 12], at, length, 0.2))
    return p.chords.length
  }
}

type Song = keyof typeof SONGS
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
  if (band && ctx) band.out.gain.setTargetAtTime(level * (song ? SONGS[song].volume : 0), ctx.currentTime, 0.06)
}

/** 少し先の小節まで、あらかじめ並べておく。毎コマ呼ぶ */
export function pumpMusic() {
  const ctx = audio()
  if (!ctx || ctx.state !== 'running' || !song || !music.on) return
  if (!band) {
    band = new Orchestra(ctx, ctx.destination)
    band.out.gain.value = SONGS[song].volume
    next = ctx.currentTime + 0.1
  }
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05
  while (next < ctx.currentTime + 0.35) {
    const { order } = SONGS[song]
    const name = order[place < order.length ? place : 1 + ((place - 1) % (order.length - 1))]
    const bpm = fast ? 134 : SONGS[song].bpm
    band.part(name, next, bpm, bar)
    next += 240 / bpm
    if (++bar >= PARTS[name].chords.length) {
      bar = 0
      place++
    }
  }
}
