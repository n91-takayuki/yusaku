import { expect, test } from 'vitest'
import { createAssist } from './assist'
import { createCpu, type Level } from './cpu'
import { KINDS, type KindName } from './kinds'
import type { StageName } from './stages'
import { STAGE_NAMES, BLAST, createWorld, CUTIN, idle, launchSpeed, RULES, step, type Input, type World } from './sim'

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
  expect(fly(0).damage).toBeGreaterThan(5)
  expect(fly(80).x).toBeGreaterThan(fly(0).x)
})

test('画面の外に出ると1ストック減り、ダメージ0で復帰する', () => {
  const w = started()
  Object.assign(w.fighters[1], { x: BLAST.right + 1, damage: 90, ground: null })
  run(w, 1)
  expect(w.fighters[1].stocks).toBe(2)
  run(w, 92)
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
  const none = { x: 0, jump: false, attack: false, special: false, dodge: false, ult: false }
  for (let i = 0; i < 60; i++) step(w, [assist(w, none), { ...idle(), x: -1, attack: i === 20 }])
  expect(w.fighters[0].damage).toBe(0)
})

test('回避中は攻撃が当たらず、続けては使えない', () => {
  const w = started()
  Object.assign(w.fighters[0], { x: -30 })
  Object.assign(w.fighters[1], { x: 40 })
  run(w, 1, { attack: true }, { dodge: true })
  run(w, 12)
  expect(w.fighters[1].damage).toBe(0)
  run(w, 14)
  run(w, 1, {}, { dodge: true })
  expect(w.fighters[1].state).toBe('free')
})

test('奥義はゲージが満タンのときだけ出て、演出のあと当たる', () => {
  for (const kind of Object.keys(KINDS) as KindName[]) {
    const w = createWorld([kind, 'guren'])
    while (w.phase === 'ready') step(w, [idle(), idle()])
    Object.assign(w.fighters[0], { x: -80 })
    Object.assign(w.fighters[1], { x: 60 })
    run(w, 1, { ult: true })
    expect(w.cutin).toBeNull()
    run(w, 10)
    w.fighters[0].gauge = 100
    run(w, 1, { ult: true })
    expect(w.cutin?.who).toBe(0)
    const { time } = w
    run(w, CUTIN - 1)
    expect(w.time).toBe(time)
    run(w, 200)
    expect(w.fighters[1].damage, kind).toBeGreaterThan(20)
    expect(w.fighters[0].gauge).toBeLessThan(5)
  }
})

test('5体は、戦い方がはっきり違う', () => {
  const setup = (a: KindName, b: KindName, gap: number) => {
    const w = createWorld([a, b])
    while (w.phase === 'ready') step(w, [idle(), idle()])
    w.fighters[0].x = -gap / 2
    w.fighters[1].x = gap / 2
    return w
  }
  // 通常の攻撃が離れた相手に届くのは、時雨だけ
  for (const kind of Object.keys(KINDS) as KindName[]) {
    const w = setup(kind, 'guren', 460)
    run(w, 5, { x: 1, attack: true })
    run(w, 60)
    expect(w.fighters[1].damage > 0, kind).toBe(kind === 'shigure')
  }
  // 剛巌は、ガードごと投げる
  const t = setup('gougan', 'guren', 130)
  run(t, 12, {}, { shield: true })
  run(t, 1, { x: 1, special: true }, { shield: true })
  run(t, 80, {}, { shield: true })
  expect(t.fighters[1].damage).toBeGreaterThan(10)
  // 紅蓮は、攻撃を受け流して斬り返す
  const c = setup('guren', 'guren', 80)
  run(c, 1, { special: true })
  run(c, 6)
  run(c, 1, {}, { attack: true })
  run(c, 60)
  expect(c.fighters[0].damage).toBe(0)
  expect(c.fighters[1].damage).toBeGreaterThan(10)
  // 岩壁は、矢を止める
  const s = setup('gougan', 'shigure', 460)
  run(s, 1, { special: true })
  run(s, 25)
  run(s, 5, {}, { x: -1, attack: true })
  run(s, 60)
  expect(s.fighters[0].damage).toBe(0)
})

const NAMES = Object.keys(KINDS) as KindName[]
function match(kinds: [KindName, KindName], levels: [Level, Level], seed: number, stage?: StageName) {
  const w = createWorld(kinds, stage)
  const cpus = levels.map((l, i) => createCpu(i as 0 | 1, l, seeded(seed + i * 99)))
  const kos: number[] = []
  let ults = 0
  let limit = 60 * 500
  while (w.phase !== 'over' && limit--) {
    const before = w.fighters.map((f) => f.damage)
    step(w, [cpus[0](w), cpus[1](w)])
    for (const e of w.events) if (e.type === 'ult') ults++
    for (const e of w.events) if (e.type === 'ko') kos.push(Math.round(before[e.who]))
  }
  expect(w.winner).not.toBeNull()
  return { winner: w.winner!, kos, ults, seconds: 180 - w.time / 60 }
}

test('どのキャラ同士でも決着がつき、自滅や一方的な相性にならない', () => {
  const kos: number[] = []
  let ults = 0
  const rates: number[] = []
  for (const [a, b] of NAMES.flatMap((a, i) => NAMES.slice(i + 1).map((b) => [a, b] as const))) {
    let wins = 0
    const n = 60
    for (let seed = 0; seed < n; seed++) {
      // 左右を入れかえて公平にする
      const flip = seed % 2
      const m = match(flip ? [b, a] : [a, b], ['normal', 'normal'], seed * 7 + 1, STAGE_NAMES[seed % STAGE_NAMES.length])
      if ((m.winner === 0) !== !!flip) wins++
      kos.push(...m.kos)
      ults += m.ults
    }
    console.log(`${KINDS[a].name} 対 ${KINDS[b].name}: ${wins}勝 / ${n}試合`)
    rates.push(wins / n)
  }
  console.log(`奥義 1試合 ${(ults / (rates.length * 60)).toFixed(1)}回`)
  for (const rate of rates) {
    expect(rate).toBeGreaterThan(0.25)
    expect(rate).toBeLessThan(0.75)
  }
  kos.sort((x, y) => x - y)
  console.log(`飛ばされた時の% 中央値 ${kos[kos.length >> 1]} / 25%未満 ${kos.filter((k) => k < 25).length} / ${kos.length}`)
  expect(kos.filter((k) => k < 25).length / kos.length).toBeLessThan(0.1)
}, 60_000)

test('CPU は、よわい < ふつう < つよい の順に勝つ', () => {
  for (const pair of [['normal', 'easy'], ['hard', 'normal']] as [Level, Level][]) {
    let wins = 0
    for (let seed = 0; seed < 45; seed++) {
      const kind = NAMES[seed % NAMES.length]
      const flip = seed % 2
      const m = match([kind, kind], flip ? [pair[1], pair[0]] : pair, seed * 5 + 3)
      if ((m.winner === 0) !== !!flip) wins++
    }
    console.log(`${pair[0]} 対 ${pair[1]}: ${wins}勝 / 45試合`)
    expect(wins).toBeGreaterThan(30)
  }
}, 60_000)

test('どのキャラも、がけの外から大ジャンプで戻れる', () => {
  for (const kind of NAMES) {
    const w = createWorld([kind, 'guren'])
    while (w.phase === 'ready') step(w, [idle(), idle()])
    Object.assign(w.fighters[0], { x: -560, y: 60, ground: null, jumps: 0 })
    for (let i = 0; i < 90; i++) step(w, [{ ...idle(), x: 0.4, y: -1, special: i === 0 }, idle()])
    expect(w.fighters[0].stocks).toBe(3)
    expect(w.fighters[0].ground, kind).not.toBeNull()
  }
})
