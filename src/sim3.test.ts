import { expect, test } from 'vitest'
import type { Level } from './cpu'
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
    expect(w.fighters[1].damage + (3 - w.fighters[1].stocks) * 100, kind).toBeGreaterThan(25)
  }
})

function match(kinds: [KindName, KindName], levels: [Level, Level], seed: number) {
  const w = createWorld3(kinds, STAGES[seed % 3])
  const cpus = levels.map((l, i) => createCpu3(i as 0 | 1, l, seeded(seed * 31 + i * 99 + 1)))
  const kos: number[] = []
  let limit = 60 * 500
  while (w.phase !== 'over' && limit--) {
    const before = w.fighters.map((f) => f.damage)
    step3(w, [cpus[0](w), cpus[1](w)])
    for (const e of w.events) if (e.type === 'ko') kos.push(Math.round(before[e.who]))
  }
  expect(w.winner).not.toBeNull()
  return { winner: w.winner!, kos, seconds: 180 - w.time / 60 }
}

test('3D でも、どのキャラ同士も一方的にならない', () => {
  const kos: number[] = []
  const rates: number[] = []
  let seconds = 0
  for (const [a, b] of NAMES.flatMap((a, i) => NAMES.slice(i + 1).map((b) => [a, b] as const))) {
    let wins = 0
    const n = 40
    for (let seed = 0; seed < n; seed++) {
      const flip = seed % 2
      const m = match(flip ? [b, a] : [a, b], ['normal', 'normal'], seed)
      if ((m.winner === 0) !== !!flip) wins++
      kos.push(...m.kos)
      seconds += m.seconds / (n * 10)
    }
    console.log(`3D ${KINDS[a].name} 対 ${KINDS[b].name}: ${wins}勝 / ${n}試合`)
    rates.push(wins / n)
  }
  kos.sort((x, y) => x - y)
  console.log(`3D 中央値 ${kos[kos.length >> 1]} / 40%未満 ${kos.filter((k) => k < 40).length} / ${kos.length} / 平均 ${Math.round(seconds)}秒`)
  for (const rate of rates) {
    expect(rate).toBeGreaterThan(0.2)
    expect(rate).toBeLessThan(0.8)
  }
}, 90_000)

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
