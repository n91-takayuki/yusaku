// 舞台の表。床（屋根）の広さは同じで、足場の動きと景色が違う
import type { Platform } from './sim'

export type StageName = 'dusk' | 'lake' | 'snow'
export interface Stage {
  name: string
  yomi: string
  note: string
  /** 足場の位置。t は 1/60 秒 */
  boards: { half: number; at: (t: number) => [x: number, y: number] }[]
}

export const STAGES: Record<StageName, Stage> = {
  dusk: {
    name: '夕焼け城', yomi: 'ゆうやけじょう', note: '左右に動く足場',
    boards: [{ half: 115, at: (t) => [Math.sin(t / 150) * 210, -185] }],
  },
  lake: {
    name: '月夜の湖', yomi: 'つきよのみずうみ', note: '上下に動く足場が2つ',
    boards: [
      { half: 92, at: (t) => [-245, -165 + Math.sin(t / 95) * 55] },
      { half: 92, at: (t) => [245, -165 - Math.sin(t / 95) * 55] },
    ],
  },
  snow: {
    name: '雪の天守', yomi: 'ゆきのてんしゅ', note: '高さの違う足場',
    boards: [
      { half: 96, at: () => [-190, -140] },
      { half: 88, at: () => [150, -265] },
    ],
  },
}

export function moveBoards(stage: StageName, plats: Platform[], t: number) {
  STAGES[stage].boards.forEach((b, i) => {
    const p = plats[i + 1]
    const [x, y] = b.at(t)
    p.vx = x - p.x
    p.x = x
    p.y = y
  })
}
