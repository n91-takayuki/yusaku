// 状態と技の時間から、武者の構えを決める。2D と 3D で同じものを使う
import { move } from './kinds'
import type { Fighter } from './sim'
import { swing, type Pose } from './warriors'

const TAU = Math.PI * 2

/** speed は床の上の速さ。trail は武器の軌跡の始まり（なければ null） */
export function poseOf(f: Fighter, frame: number, i: number, speed = Math.abs(f.vx), stride = f.x / 15): { pose: Pose; trail: number | null; live: boolean } {
  const m = move(f.kind, f.move)
  const attacking = f.state === 'attack'
  const live = attacking && f.t >= m.start && f.t < m.start + m.active
  const fast = Math.hypot(speed, f.vy) > 11
  const pose: Pose = { time: frame + i * 40, run: f.ground && f.state === 'free' && speed > 0.8 ? stride : 0, air: !f.ground, rise: f.vy < 0, hurt: ['hurt', 'dizzy', 'held'].includes(f.state) }
  let trail: number | null = null
  if (attacking) {
    const s = swing(f.kind, f.move, f.t, m.start, m.active, m.end)
    Object.assign(pose, { weapon: s.weapon, reach: s.reach, crouch: f.ground ? (live ? 7 : 4) : 0, power: f.move === 'ult' ? 1 : live || f.t < m.start ? 0.6 : 0 })
    trail = s.trail
    if (f.move === 'rush') pose.tilt = live ? (f.kind === 'shigure' ? -0.25 : 0.3) : 0
    if (f.move === 'riposte' && live) pose.tilt = 0.25
    if (f.move === 'throw' && f.t < m.start) pose.crouch = 0
    if (live && f.move === 'air' && f.kind === 'gougan') pose.tilt = 0.2
  } else if (f.state === 'charge') {
    const k = Math.min(1, f.t / 60)
    pose.weapon = f.kind === 'shigure' ? (f.move === 'up' ? -86 : f.move === 'down' ? -20 : 0) : f.move === 'up' ? 50 : f.move === 'down' ? -20 : -165
    pose.crouch = 8
    pose.power = 0.3 + k * 0.7
    if (f.t > 8) pose.tilt = Math.sin(frame * 1.9) * 0.015 * (1 + k * 2)
  }
  if (f.state === 'hurt') pose.tilt = -0.3 - (fast ? frame * 0.35 : 0)
  if (f.state === 'dizzy') pose.tilt = Math.sin(frame / 9) * 0.16
  if (f.state === 'shield') Object.assign(pose, { weapon: -80, crouch: 8, reach: 6 })
  if (f.state === 'dodge') Object.assign(pose, { tilt: f.ground && speed > 3 ? (f.t / 25) * TAU : 0.25, crouch: 9 })
  if (f.state === 'helpless') Object.assign(pose, { tilt: Math.sin(frame / 10) * 0.2, weapon: 100 })
  return { pose, trail, live }
}
