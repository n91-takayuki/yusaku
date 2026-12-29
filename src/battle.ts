// 戦闘曲「付喪烈戦・火急」。速さ146。歪んだ低音の刻み、和太鼓、三味線、低い合唱、警報で、追われる感じを出す。
// 既存の曲のメロディーや編曲は使わない。試合の状況（0〜3）で、途切れずに層が増える
import { Orchestra } from './orchestra'

/** 0 通常 / 1 どちらかが100%以上 / 2 最後の1ストック / 3 残り30秒 */
export type Heat = 0 | 1 | 2 | 3
export const TEMPO = [146, 146, 146, 162] as const

type Note = [midi: number, beats: number]
const [D, Eb, G, Ab, A, Bb, C, Cs] = [50, 51, 55, 56, 57, 58, 60, 61]
/** 主題（2小節ずつ）：同じ音を3度打ち、半音で食い下がってから跳ね上がる */
const THEME: Note[] = [
  [D, 0.75], [D, 0.25], [D, 0.5], [Eb, 0.5], [A, 1.5], [Ab, 0.5], [G, 0.5], [Ab, 0.5], [D, 2], [Cs - 12, 1],
  [D, 0.75], [D, 0.25], [D, 0.5], [Eb, 0.5], [Bb, 1.5], [A, 0.5], [Ab, 0.5], [A, 0.5], [D + 12, 2], [Cs, 1],
  [D + 12, 0.75], [D + 12, 0.25], [D + 12, 0.5], [Eb + 12, 0.5], [D + 12, 1], [C, 0.5], [Bb, 0.5], [Bb, 0.5], [A, 0.5], [G, 1], [Bb, 2],
  [Eb, 0.75], [Eb, 0.25], [G, 0.5], [Bb, 0.5], [Eb + 12, 1.5], [D + 12, 0.5], [Cs, 0.75], [Cs, 0.25], [A, 1], [Cs, 1], [G + 12 - 3, 1],
]
/** 小節ごとの低音と、合唱の和音 */
const ROOT = [38, 38, 38, 39, 34, 31, 39, 33]
const CHORD = [[50, 53, 57], [50, 53, 57], [50, 53, 58], [51, 55, 58], [50, 53, 58], [50, 55, 58], [51, 55, 58], [49, 52, 57]]
/** 三味線の刻み（都節の音）。1小節16個、-1 は休み */
const PLUCK = [
  [74, 74, 75, 74, 69, 74, 75, 79, 81, 79, 75, 74, 75, 74, 70, 69],
  [74, 74, 75, 74, 69, 74, 75, 79, 82, 81, 79, 75, 79, 75, 74, 73],
  [70, 74, 75, 74, 70, 69, 70, 74, 75, 74, 79, 75, 74, 70, 69, 67],
  [75, 75, 79, 75, 82, 79, 75, 79, 81, 82, 81, 79, 76, 73, 69, 73],
]

export class War extends Orchestra {
  private dirt?: WaveShaperNode
  private low?: BiquadFilterNode

  /** ひずんだ電子ベース */
  private growl(midi: number, t: number, length: number, volume: number) {
    if (!this.dirt) {
      const curve = new Float32Array(1024)
      for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 512 - 1) * 4.5) * 0.85
      this.dirt = this.ctx.createWaveShaper()
      this.dirt.curve = curve
      this.low = this.ctx.createBiquadFilter()
      this.low.type = 'lowpass'
      this.low.frequency.value = 2200
      const level = this.ctx.createGain()
      level.gain.value = 0.17
      this.dirt.connect(this.low).connect(level).connect(this.out)
    }
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + 0.004)
    g.gain.setValueAtTime(volume, t + length * 0.55)
    g.gain.linearRampToValueAtTime(0, t + length)
    const f = this.filter(t, 180, 1900 * volume + 300, 0.006, length)
    f.Q.value = 5
    f.connect(g).connect(this.dirt)
    this.saws(midi, t, length, [-6, 7], f)
    this.saws(midi + 12, t, length, [3], f, 'square')
  }

  /** 三味線ふう：ばちの当たる音と、さわりのうなり、すぐ減る弦 */
  private shami(midi: number, t: number, volume: number) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + 0.002)
    g.gain.exponentialRampToValueAtTime(volume * 0.28, t + 0.06)
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.26)
    const f = this.ctx.createBiquadFilter()
    f.type = 'peaking'
    f.frequency.value = 2300
    f.gain.value = 9
    const cut = this.ctx.createBiquadFilter()
    cut.type = 'highpass'
    cut.frequency.value = 340
    f.connect(cut).connect(g)
    g.connect(this.out)
    const base = 440 * 2 ** ((midi - 69) / 12)
    for (const [ratio, d] of [[1, 0], [1, 11], [2.003, 0]]) {
      const o = this.ctx.createOscillator()
      o.type = 'sawtooth'
      o.detune.value = d
      o.frequency.setValueAtTime(base * ratio * 1.03, t)
      o.frequency.exponentialRampToValueAtTime(base * ratio, t + 0.025)
      o.connect(f)
      o.start(t)
      o.stop(t + 0.28)
    }
    this.hit(t, 0.022, volume * 1.1, 1700)
  }

  /** 警報：半音で行き来する、細い音 */
  private alarm(t: number, beat: number, volume: number) {
    const g = this.ctx.createGain()
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = 1300
    f.Q.value = 1.4
    g.gain.setValueAtTime(0, t)
    f.connect(g).connect(this.out)
    const o = this.ctx.createOscillator()
    o.type = 'square'
    for (let i = 0; i < 4; i++) {
      const at = t + i * beat * 0.5
      o.frequency.setValueAtTime(i % 2 ? 932 : 880, at)
      g.gain.linearRampToValueAtTime(volume, at + 0.012)
      g.gain.setValueAtTime(volume, at + beat * 0.3)
      g.gain.linearRampToValueAtTime(0, at + beat * 0.42)
    }
    o.connect(f)
    o.start(t)
    o.stop(t + beat * 2.1)
  }

  /** 大太鼓。小さなスピーカーでも聞こえるように、皮を打つ音を足す */
  private taiko(t: number, volume: number) {
    this.drum(t, volume * 0.6, 62)
    this.drum(t, volume * 0.42, 128)
    this.hit(t, 0.14, volume * 0.8, 420)
    this.hit(t, 0.03, volume * 0.5, 1500)
  }

  /** 半小節ぶんを並べる。half は曲の頭からの半小節の番号。状況の変化が、すぐ次の拍から効く */
  half(half: number, t: number, bpm: number, heat: Heat) {
    const beat = 60 / bpm
    const bar = half >> 1
    const second = half % 2
    const b = bar % 8
    const round = Math.floor(bar / 8)
    const root = ROOT[b]
    const s16 = beat / 4
    // 低音：馬が駆ける刻み。小節の終わりは半音上とぶつける
    for (let i = 0; i < 8; i++) {
      if (i % 4 === 1 && heat < 2) continue
      const clash = second && i >= 6 && b % 2 === 1
      this.growl(root + (clash ? 1 : 0) + (i % 4 === 3 ? 12 : 0), t + i * s16, s16 * 0.92, i % 4 === 0 ? 0.95 : 0.66)
    }
    // 太鼓：最初の1拍から重く
    for (const [at, v] of second ? [[0.5, 0.5], [1, 0.62], [1.75, 0.34]] : [[0, 0.8], [0.75, 0.4], [1.5, 0.56]]) this.taiko(t + at * beat, v)
    for (let i = 0; i < 8; i++) this.hit(t + i * s16, 0.028, i % 4 === 2 ? 0.12 : 0.05, 6200)
    this.hit(t + beat, 0.13, 0.24, 1900)
    if (b === 7 && second) for (let i = 0; i < 8; i++) this.drum(t + i * s16, 0.16 + i * 0.055, 120 - i * 5)
    if (b === 0 && !second) {
      this.gong(t, 0.13)
      this.hit(t, 0.9, 0.16, 5200)
    }
    // 三味線：1まわり目の主題の間は合いの手、2まわり目は弾きっぱなし
    const solo = round % 2 === 1
    const row = PLUCK[b % 4]
    for (let i = 0; i < 8; i++) {
      const n = i + second * 8
      if (!solo && b % 2 === 0 && n < 10) continue
      this.shami(row[n], t + i * s16, (i % 4 === 0 ? 0.17 : 0.11) * (solo ? 2.3 : 1.9))
    }
    // 低い合唱：通常は遠く、最後の1ストックから全開
    const full = heat >= 2
    const notes = CHORD[b]
    this.choir([notes[0] - 12, notes[2] - 12], t, beat * 2, full ? 0.34 : 0.2)
    if (full) this.choir(notes, t, beat * 2, 0.24)
    // 半音でぶつかる高い弦
    if (heat > 0) this.tremolo(b % 4 === 3 ? 82 : 81, t, beat * 2)
    if (heat > 0) {
      // 危機：太鼓の連打と警報
      for (let i = 0; i < 8; i++) this.drum(t + i * s16, [0.3, 0.1, 0.16, 0.24, 0.12, 0.1, 0.28, 0.16][i], i % 3 ? 128 : 104)
      if (b % 2 === 0 || heat === 3) this.alarm(t, beat, heat === 3 ? 0.15 : 0.11)
    }
    if (heat === 3) for (let i = 0; i < 4; i++) this.hit(t + i * beat * 0.5, 0.06, 0.2, 3200)
    // 主題：1まわり目は金管。最後の1ストックからは、いつも合唱と重ねて鳴らす
    if (!solo || full) {
      let at = 0
      for (const [midi, beats] of THEME) {
        const here = at - (b * 4 + second * 2)
        at += beats
        if (here < 0 || here >= 2) continue
        const length = beats * beat * 0.94
        this.brass(midi, t + here * beat, length, full ? 0.4 : 0.36)
        if (full) {
          this.brass(midi + 12, t + here * beat, length, 0.2)
          this.choir([midi, midi + 12], t + here * beat, length, 0.34)
        }
      }
    }
  }

  /** 奥義の発動：全部の楽器の一撃 */
  strike(t: number) {
    this.taiko(t, 1)
    this.gong(t, 0.3)
    this.hit(t, 1.2, 0.3, 4600)
    this.brass(38, t, 1.1, 0.3)
    this.choir([50, 51, 57, 62], t, 1.6, 0.3)
  }
}
