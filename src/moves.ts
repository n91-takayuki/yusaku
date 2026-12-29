// 全キャラ共通の技の表（キャラごとの違いは kinds.ts）。時間は 1/60 秒単位、長さは画面の座標（床が y=0、上がマイナス）
export interface Move {
  start: number // 当たりが出るまで
  active: number // 当たりが出ている間
  end: number // 終わったあとのすき
  damage: number
  kb: number // 0% のときの飛ぶ速さ
  grow: number // 100% ごとに増える速さ
  angle: number // 飛ぶ向き。0 が前、90 が真上、-90 が真下
  box: [x: number, y: number, w: number, h: number] // 右向きのときの当たり
  both?: boolean // 前後どちらにいても、外へ飛ばす
  charge?: boolean // 長おしでためられる
  spawn?: Spawn // 飛び道具や設置物を出す
  multi?: number // この間隔で何度も当たる（最後の1発で飛ばす）
  armor?: boolean // 出ている間、軽い攻撃ではひるまない
  counter?: boolean // 受け止めて反撃する構え
  grab?: boolean // つかみ。ガードできない
  dive?: number // 上がったあと、この速さで真下へ落ちる
  buff?: number // この長さの間、自分を強くする
  behind?: boolean // 相手のうしろへ瞬時に回る
  vanish?: boolean // 姿を消す（その間は当たらない）
  drift?: boolean // 上がったあとも、自由に動ける
  free?: boolean // 奥義の一部。ゲージがたまらない
  dash?: number // 前へ進む速さ（マイナスは後ろ）
  lift?: number // 上がる速さ
}

export type Spawn = 'arrow' | 'arrowUp' | 'arrowDown' | 'arrowLow' | 'fan' | 'trap' | 'clone' | 'wall' | 'waves' | 'hammer' | 'storm' | 'tessen' | 'tornado' | 'gale' | 'wisp' | 'parade' | 'ember'

export const MOVES = {
  jab: { start: 3, active: 4, end: 9, damage: 3, kb: 3.5, grow: 1.5, angle: 35, box: [10, -78, 74, 50] },
  side: { start: 6, active: 5, end: 18, damage: 10, kb: 5, grow: 8.5, angle: 38, box: [10, -84, 102, 62], charge: true },
  up: { start: 5, active: 7, end: 17, damage: 9, kb: 6, grow: 8.5, angle: 86, box: [-48, -164, 96, 100], charge: true },
  down: { start: 5, active: 6, end: 18, damage: 8, kb: 5, grow: 7, angle: 28, box: [-86, -42, 172, 44], both: true, charge: true },
  air: { start: 5, active: 10, end: 10, damage: 7, kb: 5, grow: 6.5, angle: 42, box: [-62, -98, 124, 104], both: true },
  airUp: { start: 4, active: 8, end: 11, damage: 8, kb: 5.5, grow: 7, angle: 80, box: [-46, -160, 92, 92] },
  airDown: { start: 10, active: 8, end: 16, damage: 10, kb: 5, grow: 6.5, angle: -80, box: [-38, -36, 76, 74] },
  steam: { start: 12, active: 1, end: 18, damage: 6, kb: 3.5, grow: 2.5, angle: 30, box: [0, 0, 0, 0] },
  rush: { start: 9, active: 18, end: 16, damage: 9, kb: 5.5, grow: 6.5, angle: 48, box: [-14, -84, 78, 76], dash: 13 },
  rise: { start: 5, active: 22, end: 4, damage: 7, kb: 5.5, grow: 5.5, angle: 74, box: [-44, -118, 88, 120], both: true, lift: 19 },
  burst: { start: 12, active: 7, end: 22, damage: 11, kb: 6, grow: 7.5, angle: 62, box: [-88, -128, 176, 140], both: true },
  ult: { start: 8, active: 22, end: 28, damage: 24, kb: 8, grow: 7, angle: 45, box: [-30, -170, 330, 180] },
  throw: { start: 26, active: 2, end: 16, damage: 13, kb: 7, grow: 6.5, angle: 48, box: [0, 0, 0, 0] },
  riposte: { start: 5, active: 9, end: 16, damage: 13, kb: 7, grow: 7, angle: 42, box: [-20, -100, 130, 100], dash: 15 },
} satisfies Record<string, Move>

export type MoveName = keyof typeof MOVES
