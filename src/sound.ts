import type { GameEvent } from './sim'

// 効果音はすべてその場で合成する。素材ファイルは使わない
let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
export const sound = { on: true }
export const audio = () => ctx

/** iPad では、画面を触ったときに呼ばないと音が出ない */
export function unlock() {
  ctx ??= new AudioContext()
  if (ctx.state !== 'running') void ctx.resume()
  if (noise) return
  noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
}

function envelope(volume: number, length: number, delay: number) {
  const g = ctx!.createGain()
  const t = ctx!.currentTime + delay
  g.gain.setValueAtTime(volume, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + length)
  g.connect(ctx!.destination)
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
function hiss(frequency: number, length: number, volume: number) {
  const { g, t } = envelope(volume, length, 0)
  const s = ctx!.createBufferSource()
  const f = ctx!.createBiquadFilter()
  s.buffer = noise
  f.type = 'bandpass'
  f.frequency.value = frequency
  s.connect(f).connect(g)
  s.start(t, 0, length)
}

export function play(events: GameEvent[]) {
  if (!sound.on || ctx?.state !== 'running') return
  for (const e of events) {
    if (e.type === 'hit') {
      const k = Math.min(1, e.speed / 20)
      hiss(900 - k * 500, 0.1 + k * 0.16, 0.5 + k * 0.4)
      tone(260 - k * 90, 55, 0.12 + k * 0.2, 0.35 + k * 0.25)
      tone(1250, 900, 0.16, 0.07, 'square') // やかんの金属音
    } else if (e.type === 'swing') {
      hiss(1700, 0.09, 0.16)
      if (e.move === 'side' || e.move === 'up') tone(2100, 3200, 0.12, 0.04) // 刃の音
      if (['steam', 'rush', 'rise', 'burst'].includes(e.move)) tone(180, 720, 0.18, 0.13, 'sawtooth')
    } else if (e.type === 'ult') {
      hiss(500, 0.5, 0.6)
      tone(70, 40, 0.9, 0.6, 'sine')
      tone(330, 1320, 1.1, 0.1, 'sawtooth', 0.1)
      tone(1760, 1740, 0.5, 0.12, 'triangle', 0.16)
    } else if (e.type === 'dodge') hiss(900, 0.16, 0.2)
    else if (e.type === 'shot') hiss(4200, 0.24, 0.22)
    else if (e.type === 'jump') tone(280, 560, 0.1, 0.12)
    else if (e.type === 'block') tone(720, 520, 0.1, 0.16, 'square')
    else if (e.type === 'break') tone(1300, 160, 0.5, 0.3, 'sawtooth')
    else if (e.type === 'ko') {
      hiss(300, 0.5, 0.9)
      tone(900, 45, 0.7, 0.4, 'sawtooth')
    } else if (e.type === 'go') tone(660, 990, 0.35, 0.25)
    else if (e.type === 'sudden') tone(220, 440, 0.6, 0.3, 'sawtooth')
    else if (e.type === 'over') [523, 659, 784, 1047].forEach((n, i) => tone(n, n, 0.3, 0.2, 'triangle', 0.3 + i * 0.13))
  }
}
