import { expect, test } from 'vitest'
import type { Level } from './cpu'
import { measure, report } from './balance'
import { createCpu3 } from './cpu3'
import { KINDS, type KindName } from './kinds'
import { CUTIN } from './sim'
import { ARENA, BLAST3, createWorld3, idle3, step3, walkOf, type Input3, type World3 } from './sim3'
import type { StageName } from './stages'

const NAMES = Object.keys(KINDS) as KindName[]
const STAGES: StageName[] = ['dusk', 'lake', 'snow']
const seeded = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
function started(kinds?: [KindName, KindName], stage?: StageName) {
  const w = createWorld3(kinds, stage)
  while (w.phase === 'ready') step3(w, [idle3(), idle3()])
  return w
}
const run = (w: World3, n: number, a: Partial<Input3> = {}, b: Partial<Input3> = {}) => {
  for (let i = 0; i < n; i++) step3(w, [{ ...idle3(), ...a }, { ...idle3(), ...b }])
}

test('スティックの向きは、カメラから見た向きになる', () => {
  const near = (v: number[], x: number, z: number) => v.forEach((n, i) => expect(n).toBeCloseTo([x, z][i]))
  near(walkOf({ ...idle3(0), y: -1 }), 0, 1) // 奥
  near(walkOf({ ...idle3(0), x: 1 }), -1, 0) // 右（+z を向くと、右は -x）
  near(walkOf({ ...idle3(Math.PI / 2), y: -1 }), 1, 0)
})

test('前後左右に動ける', () => {
  const w = started()
  const [x, z] = [w.fighters[0].x, w.fighters[0].z]
  run(w, 30, { x: 1 })
  expect(w.fighters[0].x).toBeLessThan(x - 100)
  run(w, 30, { y: 1 })
  expect(w.fighters[0].z).toBeLessThan(z - 60)
})

test('床の外へ落ちると1ストック減り、戻ってくる', () => {
  const w = started()
  Object.assign(w.fighters[1], { x: ARENA + 200, ground: null, y: BLAST3.bottom + 1 })
  run(w, 1)
  expect(w.fighters[1].stocks).toBe(2)
  run(w, 92)
  expect(w.fighters[1]).toMatchObject({ state: 'free', damage: 0 })
})

test('どのキャラも、床の外から大ジャンプで戻れる', () => {
  for (const kind of NAMES) {
    const w = started([kind, 'guren'])
    Object.assign(w.fighters[0], { x: ARENA + 90, z: 200, y: 40, ground: null, jumps: 0 })
    run(w, 1, { y: -1, cam: -Math.PI / 2, special: true })
    run(w, 90, { y: -1, cam: -Math.PI / 2 })
    expect(w.fighters[0].stocks).toBe(3)
    expect(w.fighters[0].ground, kind).not.toBeNull()
  }
})

test('奥義は全員、演出のあと当たる', () => {
  for (const kind of NAMES) {
    const w = started([kind, 'gougan'])
    w.fighters[1].z = 0
    w.fighters[0].gauge = 100
    run(w, 1, { ult: true })
    expect(w.cutin?.who).toBe(0)
    run(w, CUTIN + 260)
    expect(w.fighters[1].damage + (3 - w.fighters[1].stocks) * 100, kind).toBeGreaterThan(12)
  }
})

function match(kinds: [KindName, KindName], levels: [Level, Level], seed: number) {
  const w = createWorld3(kinds, STAGES[seed % 3])
  const cpus = levels.map((l, i) => createCpu3(i as 0 | 1, l, seeded(seed * 31 + i * 99 + 1)))
  let limit = 60 * 600
  while (w.phase !== 'over' && limit--) step3(w, [cpus[0](w), cpus[1](w)])
  expect(w.winner).not.toBeNull()
  return { winner: w.winner! }
}

test('400試合の数字が、遊びやすさの条件に入る', () => {
  const m = measure(40)
  console.log(report('3D', m))
  expect(m.ults).toBeGreaterThanOrEqual(2)
  expect(m.ults).toBeLessThanOrEqual(3)
  expect(m.firstMin).toBeGreaterThanOrEqual(45)
  expect(m.afterUlt).toBeLessThanOrEqual(0.2)
  expect(m.seconds).toBeGreaterThan(100)
  expect(m.seconds).toBeLessThan(140)
  expect(m.top).toBeLessThanOrEqual(0.25)
  expect(m.special).toBeGreaterThanOrEqual(0.3)
  expect(m.ultKo).toBeGreaterThanOrEqual(0.1)
  expect(m.ultKo).toBeLessThanOrEqual(0.15)
  expect(m.damageAtKo).toBeGreaterThanOrEqual(100)
  expect(m.damageAtKo).toBeLessThanOrEqual(130)
  // どのキャラにも、撃破を狙える「わざ」が2つ以上ある
  for (const [kind, arts] of Object.entries(m.arts)) expect(Object.values(arts).filter((n) => n >= 10).length, kind).toBeGreaterThanOrEqual(2)
  for (const [pair, rate] of Object.entries(m.rates)) {
    expect(rate, pair).toBeGreaterThanOrEqual(0.3)
    expect(rate, pair).toBeLessThanOrEqual(0.7)
  }
}, 240_000)

test('3D の CPU も、よわい < ふつう < つよい', () => {
  for (const pair of [['normal', 'easy'], ['hard', 'normal']] as [Level, Level][]) {
    let wins = 0
    for (let seed = 0; seed < 40; seed++) {
      const flip = seed % 2
      const kind = NAMES[seed % 5]
      const m = match([kind, kind], flip ? [pair[1], pair[0]] : pair, seed + 7)
      if ((m.winner === 0) !== !!flip) wins++
    }
    console.log(`3D ${pair[0]} 対 ${pair[1]}: ${wins}勝 / 40試合`)
    expect(wins).toBeGreaterThan(25)
  }
}, 90_000)
