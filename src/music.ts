// 曲の流れ：どの曲を、どの速さと大きさで鳴らすか
import { War, TEMPO, type Heat } from './battle'
import { Orchestra, PARTS } from './orchestra'
import { audio, mixer } from './sound'

const SONGS = {
  battle: { order: ['march'], bpm: 146, volume: 0.36 }, // 中身は battle.ts
  title: { order: ['dawn', 'song'], bpm: 88, volume: 0.5 },
  victory: { order: ['triumph', 'dawn'], bpm: 112, volume: 0.66 },
} as const

type Song = keyof typeof SONGS
let band: Orchestra | null = null
let song: Song | null = null
let place = 0
let bar = 0
let next = 0
let heat: Heat = 0
export const music = { on: true }

export function playMusic(name: Song | null) {
  if (name === song) return
  song = name
  place = bar = 0
  next = 0
  heat = 0
  if (band) {
    // 前の曲の残りを消してから、新しい楽団に交代する
    const old = band
    old.out.gain.setTargetAtTime(0, audio()!.currentTime, 0.12)
    setTimeout(() => old.out.disconnect(), 700)
    band = null
  }
}
/** 試合の状況で、鳴らす層を変える。曲は途切れない */
export const heatMusic = (level: Heat) => (heat = level)
let level = 1
export function duckMusic(to: number) {
  const ctx = audio()
  if (!band || !ctx || to === level) return
  // 無音へはすぐに、戻りは一気に
  level = to
  band.out.gain.cancelScheduledValues(ctx.currentTime)
  band.out.gain.setTargetAtTime(to * (song ? SONGS[song].volume : 0), ctx.currentTime, to === 0 ? 0.012 : 0.04)
}
/** 奥義の発動と同時の、全楽器の一撃 */
export function strikeMusic() {
  const ctx = audio()
  if (band instanceof War && ctx) band.strike(ctx.currentTime + 0.01)
}

/** 少し先まで、あらかじめ並べておく。毎コマ呼ぶ */
export function pumpMusic() {
  const ctx = audio()
  const out = mixer()
  if (!ctx || !out || ctx.state !== 'running' || !song || !music.on) return
  if (!band) {
    band = song === 'battle' ? new War(ctx, out) : new Orchestra(ctx, out)
    band.out.gain.value = SONGS[song].volume
    level = 1
    next = ctx.currentTime + 0.06
  }
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05
  while (next < ctx.currentTime + 0.3) {
    if (band instanceof War) {
      band.half(bar++, next, TEMPO[heat], heat)
      next += 120 / TEMPO[heat]
      continue
    }
    const { order, bpm } = SONGS[song]
    const name = order[place < order.length ? place : 1 + ((place - 1) % (order.length - 1))]
    band.part(name, next, bpm, bar)
    next += 240 / bpm
    if (++bar >= PARTS[name].chords.length) {
      bar = 0
      place++
    }
  }
}
