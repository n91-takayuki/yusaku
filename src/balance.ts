// CPU 同士の 3D の試合を大量に動かして、試合の流れを数字で確かめる
import { createCpu3 } from './cpu3'
import { KINDS, type KindName } from './kinds'
import { createWorld3, step3 } from './sim3'
import type { StageName } from './stages'

const NAMES = Object.keys(KINDS) as KindName[]
const STAGES: StageName[] = ['dusk', 'lake', 'snow']
const SPECIALS = ['steam', 'rush', 'rise', 'burst', 'riposte', 'throw']
export const seeded = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32

export function measure(each: number) {
  const pairs = NAMES.flatMap((a, i) => NAMES.slice(i + 1).map((b) => [a, b] as [KindName, KindName]))
  const rates: Record<string, number> = {}
  const first: number[] = []
  const kosAt: number[] = []
  const finishers: Record<string, number> = {}
  /** キャラごとの、撃破に使えた「わざ」 */
  const arts: Record<string, Record<string, number>> = {}
  let [ults, seconds, kos, afterUlt, matches, timeUp, ultHits, selfOut] = [0, 0, 0, 0, 0, 0, 0, 0]
  for (const pair of pairs) {
    let wins = 0
    for (let n = 0; n < each; n++) {
      const flip = n % 2
      const w = createWorld3(flip ? [pair[1], pair[0]] : pair, STAGES[n % 3])
      const cpus = [0, 1].map((i) => createCpu3(i as 0 | 1, 'normal', seeded(n * 31 + i * 99 + 1)))
      const lastUlt = [-9999, -9999]
      const lastHit = ['', '']
      let hitUlt = -1
      let opened = false
      let limit = 60 * 600
      while (w.phase !== 'over' && limit--) {
        const before = w.fighters.map((f) => f.damage)
        step3(w, [cpus[0](w), cpus[1](w)])
        for (const e of w.events) {
          if (e.type === 'ult') {
            ults++
            lastUlt[e.who] = w.clock
            hitUlt = e.who
            if (!opened) first.push(w.clock / 60)
            opened = true
          } else if (e.type === 'hit') {
            lastHit[e.who] = e.by ?? '?'
            if (hitUlt === 1 - e.who && w.clock - lastUlt[hitUlt] < 150) {
              ultHits++
              hitUlt = -1
            }
          } else if (e.type === 'ko') {
            kos++
            kosAt.push(before[e.who])
            if (before[e.who] < 25) selfOut++
            // 奥義が始まってから 2.5 秒以内の撃破
            if (w.clock - lastUlt[1 - e.who] <= 150) afterUlt++
            const [kind, by] = [w.fighters[1 - e.who].kind, lastHit[e.who]]
            if (SPECIALS.includes(by)) (arts[kind] ??= {})[by] = (arts[kind][by] ?? 0) + 1
            finishers[lastHit[e.who]] = (finishers[lastHit[e.who]] ?? 0) + 1
          }
        }
      }
      if ((w.winner === 0) !== !!flip) wins++
      seconds += w.clock / 60
      if (w.time <= 0 || w.sudden) timeUp++
      matches++
    }
    rates[`${KINDS[pair[0]].name} 対 ${KINDS[pair[1]].name}`] = wins / each
  }
  first.sort((a, b) => a - b)
  kosAt.sort((a, b) => a - b)
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / (v.length || 1)
  return {
    matches, ults: ults / matches, ultHit: ultHits / (ults || 1), first: mean(first), firstMedian: first[first.length >> 1], firstMin: first[0], early: first.filter((t) => t < 45).length / first.length,
    afterUlt: afterUlt / kos, seconds: seconds / matches, kos: kos / matches, timeUp: timeUp / matches, damageAtKo: kosAt[kosAt.length >> 1], selfOut: selfOut / kos, finishers, rates,
    // 「わざ」（返し技と投げもふくむ）、奥義、いちばん多い技の割合
    arts, special: SPECIALS.reduce((a, k) => a + (finishers[k] ?? 0), 0) / kos, ultKo: (finishers.ult ?? 0) / kos, top: Math.max(...Object.values(finishers)) / kos,
  }
}
export function report(name: string, m: ReturnType<typeof measure>) {
  const p = (v: number) => `${Math.round(v * 100)}%`
  return `■ ${name}（${m.matches}試合）
奥義 ${m.ults.toFixed(2)}回/試合（命中 ${p(m.ultHit)}） 最初の奥義 平均${m.first.toFixed(1)}秒 中央${m.firstMedian.toFixed(1)}秒 最短${m.firstMin.toFixed(1)}秒 45秒未満 ${p(m.early)}
奥義直後の撃破 ${p(m.afterUlt)} 試合 ${m.seconds.toFixed(0)}秒 撃破 ${m.kos.toFixed(1)}回/試合 時間切れ ${p(m.timeUp)} 撃破時 ${m.damageAtKo.toFixed(0)}% 自滅 ${p(m.selfOut)}
わざで撃破 ${p(m.special)} 奥義で撃破 ${p(m.ultKo)} 最多の技 ${p(m.top)}
決まり手 ${Object.entries(m.finishers).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' ')}
撃破に使えたわざ ${Object.entries(m.arts).map(([k, v]) => `${KINDS[k as KindName].name}(${Object.entries(v).map(([a, n]) => `${a}:${n}`).join(' ')})`).join(' ')}
${Object.entries(m.rates).map(([k, v]) => `${k} ${p(v)}`).join(' / ')}`
}
