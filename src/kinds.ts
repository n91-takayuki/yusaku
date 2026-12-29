// キャラクターの表。足すときは、ここに1体分を書き、draw.ts に体の絵を足す
import { MOVES, type Move, type MoveName } from './moves'

export type KindName = 'guren' | 'gougan' | 'shigure'

export interface Kind {
  name: string
  tool: string
  type: string
  run: number
  air: number
  jump: number
  gravity: number
  fall: number
  weight: number // 大きいほど飛ばされにくい
  airJumps: number
  yomi: string
  weapon: string
  specials: { steam: string; rush: string; rise: string; burst: string; ult: string }
  ultYomi: string
  shot: { vx: number; vy: number; gravity: number; life: number; cool: number }
  moves?: Partial<Record<MoveName, Partial<Move>>>
}

export const KINDS: Record<KindName, Kind> = {
  guren: {
    name: '紅蓮', yomi: 'ぐれん', tool: 'やかん', weapon: '炎の大太刀', type: '標準',
    run: 6.6, air: 5.6, jump: 14.5, gravity: 0.62, fall: 12, weight: 1, airJumps: 1,
    specials: { steam: '焔弾', rush: '火走り', rise: '昇炎斬', burst: '爆炎陣', ult: '業火天焦' },
    ultYomi: 'ごうかてんしょう',
    shot: { vx: 10.5, vy: 0, gravity: 0, life: 62, cool: 48 },
  },
  gougan: {
    name: '剛巌', yomi: 'ごうがん', tool: '石うす', weapon: '岩の大槌', type: '重い・強い',
    run: 5.3, air: 4.7, jump: 14.2, gravity: 0.7, fall: 14, weight: 1.2, airJumps: 1,
    specials: { steam: '飛礫', rush: '剛輪撃', rise: '岩柱昇', burst: '地裂衝', ult: '天地砕' },
    ultYomi: 'てんちくだき',
    shot: { vx: 8, vy: -8, gravity: 0.42, life: 80, cool: 70 },
    moves: {
      jab: { start: 5, damage: 4, kb: 4.5, end: 11 },
      side: { start: 11, end: 25, damage: 12, kb: 5.5, grow: 8.6 },
      up: { start: 9, end: 22, damage: 11, grow: 8.6 },
      down: { start: 9, end: 22, damage: 9.5, box: [-98, -44, 196, 46] },
      air: { start: 8, end: 14, damage: 10, grow: 7.2 },
      airUp: { start: 7, end: 14, damage: 11 },
      airDown: { start: 13, damage: 14, grow: 7.5 },
      steam: { start: 16, end: 22, damage: 9, kb: 4.5, grow: 4, angle: 50 },
      rush: { start: 14, active: 26, end: 20, damage: 10, kb: 5.5, dash: 10.5 },
      rise: { start: 7, active: 24, damage: 9, lift: 20 },
      burst: { start: 18, active: 7, end: 27, damage: 13, grow: 7.5, angle: 72, box: [-140, -48, 280, 54] },
      ult: { start: 18, active: 12, end: 34, damage: 26, angle: 74, both: true, box: [-270, -100, 540, 110] },
    },
  },
  shigure: {
    name: '時雨', yomi: 'しぐれ', tool: 'から傘', weapon: '水の長槍', type: '速い・ふわふわ',
    run: 7.8, air: 6.6, jump: 14, gravity: 0.5, fall: 8.2, weight: 0.88, airJumps: 2,
    specials: { steam: '雨穿', rush: '水鏡一閃', rise: '翔雨', burst: '渦潮舞', ult: '五月雨千閃' },
    ultYomi: 'さみだれせんせん',
    shot: { vx: 15, vy: 0, gravity: 0, life: 38, cool: 34 },
    moves: {
      jab: { start: 2, end: 7, damage: 3 },
      side: { start: 5, end: 14, damage: 9.5, grow: 8.6, box: [10, -76, 116, 46] },
      up: { start: 4, end: 14, damage: 8.5, grow: 8.6 },
      down: { start: 4, end: 14, damage: 8 },
      air: { start: 4, end: 8, damage: 7 },
      airUp: { start: 3, end: 9, damage: 8 },
      airDown: { start: 8, damage: 8 },
      steam: { start: 8, end: 14, damage: 5, kb: 3, grow: 1.8 },
      rush: { start: 7, active: 13, end: 15, damage: 9, dash: 17 },
      rise: { start: 4, active: 22, damage: 6, lift: 17.5 },
      burst: { start: 7, active: 14, end: 17, damage: 8, grow: 7, box: [-82, -112, 164, 120] },
      ult: { start: 6, active: 17, end: 26, damage: 22, dash: 26, angle: 50, box: [-60, -110, 150, 116] },
    },
  },
}

const table = Object.fromEntries(
  Object.entries(KINDS).map(([kind, k]) => [
    kind,
    Object.fromEntries(Object.entries(MOVES).map(([name, m]) => [name, { ...m, ...k.moves?.[name as MoveName] }])),
  ]),
) as Record<KindName, Record<MoveName, Move>>

export const move = (kind: KindName, name: MoveName): Move => table[kind][name]
