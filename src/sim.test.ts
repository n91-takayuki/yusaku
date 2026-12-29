import { expect, test } from 'vitest'
import { createAssist } from './assist'
import { createCpu } from './cpu'
import { BLAST, createWorld, idle, launchSpeed, RULES, step, type Input, type World } from './sim'

function started(): World {
  const w = createWorld()
  while (w.phase === 'ready') step(w, [idle(), idle()])
  return w
}
const run = (w: World, n: number, a: Partial<Input> = {}, b: Partial<Input> = {}) => {
  for (let i = 0; i < n; i++) step(w, [{ ...idle(), ...a }, { ...idle(), ...b }])
}
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

test('3分3ストックで始まる', () => {
  const w = started()
  expect(w.time).toBe(180 * 60)
  expect(w.fighters.map((f) => f.stocks)).toEqual([3, 3])
})

test('ダメージがたまるほど遠くへ飛ぶ', () => {
  expect(launchSpeed(5, 8, 100)).toBeGreaterThan(launchSpeed(5, 8, 0))
  const fly = (damage: number) => {
    const w = started()
    Object.assign(w.fighters[0], { x: -30 })
    Object.assign(w.fighters[1], { x: 40, damage })
    run(w, 1, { x: 1, attack: true })
    run(w, 60)
    return w.fighters[1]
  }
  expect(fly(0).damage).toBe(10)
  expect(fly(80).x).toBeGreaterThan(fly(0).x)
})

test('画面の外に出ると1ストック減り、ダメージ0で復帰する', () => {
  const w = started()
  Object.assign(w.fighters[1], { x: BLAST.right + 1, damage: 90, ground: null })
  run(w, 1)
  expect(w.fighters[1].stocks).toBe(2)
  run(w, 75)
  expect(w.fighters[1]).toMatchObject({ damage: 0, state: 'free' })
  expect(w.fighters[1].safe).toBeGreaterThan(0)
})

test('ストックがなくなると負け', () => {
  const w = started()
  Object.assign(w.fighters[1], { x: BLAST.right + 1, stocks: 1, ground: null })
  run(w, 1)
  expect(w).toMatchObject({ phase: 'over', winner: 0 })
})

test('時間切れはストック、ダメージの順で決まり、同じなら延長戦', () => {
  const end = (a: object, b: object) => {
    const w = started()
    Object.assign(w.fighters[0], a)
    Object.assign(w.fighters[1], b)
    w.time = 1
    run(w, 1)
    return w
  }
  expect(end({ stocks: 2, damage: 0 }, { stocks: 3, damage: 99 }).winner).toBe(1)
  expect(end({ damage: 10 }, { damage: 20 }).winner).toBe(0)
  const sudden = end({ damage: 20 }, { damage: 20 })
  expect(sudden).toMatchObject({ sudden: true, winner: null })
  expect(sudden.fighters[0]).toMatchObject({ stocks: 1, damage: RULES.suddenDamage })
})

test('ガード中はダメージを受けない', () => {
  const w = started()
  Object.assign(w.fighters[0], { x: -30 })
  Object.assign(w.fighters[1], { x: 40 })
  run(w, 3, {}, { shield: true })
  run(w, 1, { attack: true }, { shield: true })
  run(w, 12, {}, { shield: true })
  expect(w.fighters[1].damage).toBe(0)
  expect(w.fighters[1].shield).toBeLessThan(50)
})

test('かんたん操作は、立ち止まっていると自動でガードする', () => {
  const w = started()
  const assist = createAssist(0)
  Object.assign(w.fighters[0], { x: 0 })
  Object.assign(w.fighters[1], { x: 80 })
  const none = { x: 0, jump: false, attack: false, special: false }
  for (let i = 0; i < 60; i++) step(w, [assist(w, none), { ...idle(), x: -1, attack: i === 20 }])
  expect(w.fighters[0].damage).toBe(0)
})

test('CPU同士の試合が最後まで進み、自分で落ちるだけの試合にならない', () => {
  const ends: number[] = []
  let kos = 0
  let selfKos = 0
  const at: number[] = []
  for (let seed = 1; seed <= 12; seed++) {
    const w = createWorld()
    const cpus = [createCpu(0, undefined, seeded(seed)), createCpu(1, undefined, seeded(seed + 99))]
    let guard = 0
    while (w.phase !== 'over' && guard++ < 60 * 400) {
      const before = w.fighters.map((f) => f.damage)
      step(w, [cpus[0](w), cpus[1](w)])
      for (const e of w.events)
        if (e.type === 'ko') {
          kos++
          at.push(Math.round(before[e.who]))
          if (before[e.who] < 25) selfKos++
        }
    }
    expect(w.winner).not.toBeNull()
    ends.push(Math.round(180 - w.time / 60))
  }
  console.log('試合の長さ（秒）', ends.join(' '), '/ 飛ばされた時の%', at.join(' '))
  expect(kos).toBeGreaterThan(24)
  expect(selfKos / kos).toBeLessThan(0.1)
})
