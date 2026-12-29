// キャラクターの表。足すときは、ここに1体分を書き、warriors.ts に絵を足す
import { MOVES, type Move, type MoveName } from './moves'

export type KindName = 'guren' | 'gougan' | 'shigure'

export interface Kind {
  name: string
  yomi: string
  tool: string
  weapon: string
  type: string
  hint: string // 戦い方のこつ
  run: number
  air: number
  jump: number
  gravity: number
  fall: number
  weight: number // 大きいほど飛ばされにくい
  airJumps: number
  range: number // CPU が保とうとする間合い
  specials: { steam: string; rush: string; rise: string; burst: string; ult: string }
  ultYomi: string
  ultLine: string // 奥義の字幕
  moves?: Partial<Record<MoveName, Partial<Move>>>
}

const none: Move['box'] = [0, 0, 0, 0]

export const KINDS: Record<KindName, Kind> = {
  // 近距離：手数で押し、相手の攻撃を受け流して斬り返す
  guren: {
    name: '紅蓮', yomi: 'ぐれん', tool: 'やかん', weapon: '炎の大太刀', type: '近距離・連撃',
    hint: '近づいて連続で斬る。相手の攻撃に「陽炎」を合わせると斬り返す',
    run: 7.5, air: 6, jump: 14.5, gravity: 0.62, fall: 12, weight: 1.06, airJumps: 1, range: 0,
    specials: { steam: '陽炎', rush: '火走り', rise: '昇炎斬', burst: '焔車', ult: '業火天焦' },
    ultYomi: 'ごうかてんしょう', ultLine: '天を焦がせ、焔の竜よ！',
    moves: {
      jab: { active: 13, multi: 4, damage: 2.3, kb: 4.5, grow: 2.5 },
      steam: { start: 4, active: 26, end: 20, counter: true, damage: 0 },
      side: { start: 5, end: 16, damage: 11, grow: 9 },
      up: { damage: 10, grow: 9 },
      rush: { start: 7, damage: 10, dash: 14 },
      rise: { active: 22, multi: 6, damage: 2.4, kb: 6, grow: 5.5, both: true },
      burst: { start: 9, active: 28, end: 18, multi: 6, damage: 2.9, kb: 6.5, grow: 7, angle: 60, box: [-92, -118, 184, 122] },
      ult: { start: 10, active: 66, end: 26, multi: 8, damage: 3.3, kb: 11, grow: 7, angle: 52, box: [-20, -230, 620, 236], free: true },
    },
  },
  // 重量級：ひるまず近づき、ガードごとつかんで投げる
  gougan: {
    name: '剛巌', yomi: 'ごうがん', tool: '石うす', weapon: '岩の大槌', type: '重量・投げ',
    hint: '大技の途中はひるまない。ガードする相手には「岩石投げ」',
    run: 5.4, air: 4.7, jump: 14.2, gravity: 0.7, fall: 14, weight: 1.25, airJumps: 1, range: 0,
    specials: { steam: '岩壁', rush: '岩石投げ', rise: '隕石落', burst: '地裂衝', ult: '天地砕' },
    ultYomi: 'てんちくだき', ultLine: '天も地も、まとめて砕けろ！',
    moves: {
      jab: { start: 5, damage: 4, kb: 4.5, end: 11 },
      side: { start: 12, end: 24, damage: 13, kb: 5.5, grow: 8.6, armor: true },
      up: { start: 10, end: 22, damage: 11, grow: 8.6, armor: true },
      down: { start: 10, end: 22, damage: 9.5, box: [-98, -44, 196, 46], armor: true },
      air: { start: 8, end: 14, damage: 10, grow: 7.2 },
      airUp: { start: 7, end: 14, damage: 11 },
      airDown: { start: 13, damage: 14, grow: 7.5 },
      steam: { start: 14, active: 1, end: 20, damage: 8, kb: 6, grow: 4, angle: 75, spawn: 'wall' },
      rush: { start: 11, active: 15, end: 24, damage: 0, dash: 9.5, box: [0, -88, 62, 88], grab: true, armor: true },
      rise: { start: 8, active: 20, end: 10, damage: 12, kb: 6, grow: 7, angle: 65, lift: 20, dive: 21, box: [-56, -96, 112, 104] },
      burst: { start: 18, active: 1, end: 26, damage: 10, kb: 6, grow: 6.5, angle: 74, spawn: 'waves', armor: true, box: none },
      ult: { start: 14, active: 60, end: 26, damage: 27, kb: 10, grow: 7, angle: 72, spawn: 'hammer', free: true, both: true, box: none },
    },
  },
  // 遠距離：弓と罠で近づけさせない。近づかれると弱い
  shigure: {
    name: '時雨', yomi: 'しぐれ', tool: 'から傘', weapon: '水の大弓', type: '遠距離・弓',
    hint: '離れて矢を射る。長おしで強い矢。近づかれたら「水分身」で下がる',
    run: 6.1, air: 5.9, jump: 14, gravity: 0.5, fall: 8.2, weight: 0.8, airJumps: 2, range: 330,
    specials: { steam: '三連矢', rush: '水分身', rise: '傘飛翔', burst: '渦潮', ult: '五月雨千閃' },
    ultYomi: 'さみだれせんせん', ultLine: '千の雨矢、逃れるすべなし。',
    moves: {
      jab: { start: 4, active: 4, end: 11, damage: 3, kb: 5.5, grow: 2.5 },
      side: { start: 9, active: 1, end: 27, damage: 5, kb: 2.6, grow: 5.2, angle: 32, spawn: 'arrow', box: none },
      up: { start: 8, active: 1, end: 25, damage: 6, kb: 4.5, grow: 6, angle: 86, spawn: 'arrowUp', box: none },
      down: { start: 5, end: 17, damage: 6, kb: 7, grow: 4.5 },
      air: { start: 8, active: 1, end: 20, damage: 4, kb: 2.6, grow: 4, spawn: 'arrowLow', box: none },
      airUp: { start: 5, active: 1, end: 15, damage: 6, kb: 5, grow: 5.5, spawn: 'arrowUp', box: none },
      airDown: { start: 7, active: 1, end: 17, damage: 6, kb: 4.5, grow: 5, angle: 60, spawn: 'arrowDown', box: none },
      steam: { start: 16, active: 1, end: 30, damage: 2.8, kb: 2.4, grow: 2.5, spawn: 'fan' },
      rush: { start: 5, active: 12, end: 16, damage: 6, kb: 5, grow: 4, angle: 62, dash: -14, spawn: 'clone', box: none },
      rise: { start: 4, active: 22, damage: 5, lift: 17.5 },
      burst: { start: 16, active: 1, end: 24, damage: 7, kb: 5.5, grow: 5, angle: 80, spawn: 'trap', box: none },
      ult: { start: 12, active: 84, end: 16, damage: 1.6, kb: 11, grow: 7, angle: 66, spawn: 'storm', free: true, box: none },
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
