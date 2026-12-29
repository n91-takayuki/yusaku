// キャラクターの表。足すときは、ここに1体分を書き、warriors.ts に絵を足す
import { MOVES, type Move, type MoveName } from './moves'

export type KindName = 'guren' | 'gougan' | 'shigure' | 'hayate' | 'yugen'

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
  body: { half: number; height: number } // 体の大きさ
  weight: number // 大きいほど飛ばされにくい
  airJumps: number
  range: number // CPU が保とうとする間合い
  specials: { steam: string; rush: string; rise: string; burst: string; ult: string }
  ultYomi: string
  ultLine: string // 奥義の字幕
  winLine: string // 勝ったときのせりふ
  moves?: Partial<Record<MoveName, Partial<Move>>>
}

const none: Move['box'] = [0, 0, 0, 0]

export const KINDS: Record<KindName, Kind> = {
  // 近距離：手数で押し、相手の攻撃を受け流して斬り返す
  guren: {
    name: '紅蓮', yomi: 'ぐれん', tool: 'やかん', weapon: '炎の大太刀', type: '近距離・連撃',
    hint: '近づいて連続で斬る。「陽炎」で斬り返し、「焔纏い」で7秒間、力と速さを上げる',
    run: 7.5, air: 6, jump: 14.5, gravity: 0.62, fall: 12, body: { half: 30, height: 88 }, weight: 1.06, airJumps: 1, range: 0,
    specials: { steam: '陽炎', rush: '火走り', rise: '昇炎斬', burst: '焔纏い', ult: '業火天焦' },
    ultYomi: 'ごうかてんしょう', ultLine: '天を焦がせ、焔の竜よ！', winLine: 'わが焔、いまだ消えず。',
    moves: {
      jab: { active: 13, multi: 4, damage: 2.3, kb: 4.5, grow: 2.5 },
      steam: { start: 4, active: 26, end: 20, counter: true, damage: 0 },
      side: { start: 5, end: 16, damage: 11, grow: 9 },
      up: { damage: 10, grow: 9 },
      rush: { start: 7, damage: 10, dash: 14 },
      rise: { active: 22, multi: 6, damage: 2.4, kb: 6, grow: 5.5, both: true },
      burst: { start: 14, active: 8, end: 12, damage: 7, kb: 7, grow: 3, angle: 60, both: true, buff: 420, box: [-90, -130, 180, 140] },
      ult: { start: 10, active: 84, end: 24, multi: 7, damage: 2.9, kb: 13, grow: 7.5, angle: 50, box: [-60, -420, 1100, 430], free: true },
    },
  },
  // 重量級：ひるまず近づき、ガードごとつかんで投げる
  gougan: {
    name: '剛巌', yomi: 'ごうがん', tool: '石うす', weapon: '岩の大槌', type: '重量・投げ',
    hint: '大技の途中はひるまない。ガードする相手には「岩石投げ」',
    run: 5.4, air: 4.7, jump: 14.2, gravity: 0.7, fall: 14, body: { half: 40, height: 108 }, weight: 1.3, airJumps: 1, range: 0,
    specials: { steam: '岩壁', rush: '岩石投げ', rise: '隕石落', burst: '地裂衝', ult: '天地砕' },
    ultYomi: 'てんちくだき', ultLine: '天も地も、まとめて砕けろ！', winLine: '山は、動かぬ。',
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
      ult: { start: 14, active: 60, end: 26, damage: 32, kb: 13, grow: 7.5, angle: 72, spawn: 'hammer', free: true, both: true, box: none },
    },
  },
  // 遠距離：弓と罠で近づけさせない。近づかれると弱い
  shigure: {
    name: '時雨', yomi: 'しぐれ', tool: 'から傘', weapon: '水の大弓', type: '遠距離・弓',
    hint: '離れて矢を射る。長おしで強い矢。近づかれたら「水分身」で下がる',
    run: 6.1, air: 5.9, jump: 14, gravity: 0.5, fall: 8.2, body: { half: 28, height: 90 }, weight: 0.8, airJumps: 2, range: 330,
    specials: { steam: '三連矢', rush: '水分身', rise: '傘飛翔', burst: '渦潮', ult: '五月雨千閃' },
    ultYomi: 'さみだれせんせん', ultLine: '千の雨矢、逃れるすべなし。', winLine: '雨は、すでに上がりました。',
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
  // 空中戦：3回の空中ジャンプと風で、上から攻め続ける
  hayate: {
    name: '疾風', yomi: 'はやて', tool: '扇子', weapon: '双つの鉄扇', type: '空中・風',
    hint: '空中で3回とべる。「残影」で相手のうしろへ回り、突風で押し出す',
    run: 8, air: 8, jump: 14.6, gravity: 0.56, fall: 10.5, body: { half: 25, height: 82 }, weight: 0.94, airJumps: 3, range: 0,
    specials: { steam: '鎌鼬', rush: '残影', rise: '風翼', burst: '竜巻', ult: '嵐天翔破' },
    ultYomi: 'らんてんしょうは', ultLine: '嵐よ、空ごと巻き上げろ！', winLine: '風は、つかめないさ。',
    moves: {
      jab: { start: 4, active: 6, end: 9, damage: 3.5, kb: 9.5, grow: 1.2, angle: 16, box: [10, -90, 128, 84] },
      side: { start: 5, end: 13, damage: 11, grow: 9, box: [6, -86, 104, 66] },
      up: { start: 4, end: 13, damage: 10, grow: 9 },
      down: { start: 4, end: 14, damage: 9 },
      air: { start: 3, active: 14, end: 7, multi: 5, damage: 3.5, kb: 5.5, grow: 7.4, box: [-66, -104, 132, 112] },
      airUp: { start: 3, end: 8, damage: 10, grow: 8.4 },
      airDown: { start: 7, active: 12, end: 12, damage: 12 },
      steam: { start: 9, active: 1, end: 15, damage: 6, kb: 3.6, grow: 3.4, angle: 55, spawn: 'tessen', box: none },
      rush: { start: 9, active: 6, end: 13, damage: 9, kb: 5.5, grow: 7, angle: 52, behind: true, box: [-20, -100, 110, 104] },
      rise: { start: 4, active: 24, multi: 6, damage: 2.2, kb: 6, grow: 5.6, lift: 18, drift: true },
      burst: { start: 13, active: 1, end: 20, damage: 2.2, kb: 6, grow: 5.5, angle: 82, spawn: 'tornado', box: none },
      ult: { start: 12, active: 84, end: 16, damage: 2.3, kb: 11, grow: 7, angle: 80, spawn: 'gale', free: true, box: none },
    },
  },
  // 中距離：長い鎖で引き寄せ、追いかける鬼火で惑わす
  yugen: {
    name: '幽玄', yomi: 'ゆうげん', tool: '提灯', weapon: '妖火の鎖鎌', type: '中距離・妖術',
    hint: '長い鎖で先に当てる。「影縫い」で引き寄せ、「鬼火」に追わせる',
    run: 6.6, air: 6, jump: 14.2, gravity: 0.54, fall: 9.5, body: { half: 29, height: 98 }, weight: 1.06, airJumps: 1, range: 0,
    specials: { steam: '鬼火', rush: '影縫い', rise: '朧抜け', burst: '蛍火陣', ult: '百鬼灯籠' },
    ultYomi: 'ひゃっきとうろう', ultLine: 'さあ、灯籠たちの宵祭りだ。', winLine: 'よい夢を、見られましたか。',
    moves: {
      jab: { start: 4, end: 8, damage: 4.5, kb: 4.5, grow: 2.5, box: [14, -72, 112, 36] },
      side: { start: 9, active: 5, end: 18, damage: 11, grow: 8.8, box: [20, -78, 158, 42] },
      up: { start: 8, end: 20, damage: 9, box: [-44, -196, 88, 130] },
      down: { start: 8, end: 19, damage: 8, box: [-124, -36, 248, 38] },
      air: { start: 7, active: 10, end: 12, damage: 7.5, box: [-96, -88, 192, 78] },
      airUp: { start: 6, damage: 8, box: [-40, -188, 80, 118] },
      steam: { start: 14, active: 1, end: 20, damage: 5, kb: 3.6, grow: 3, angle: 60, spawn: 'wisp', box: none },
      rush: { start: 12, active: 6, end: 20, damage: 5, kb: 9, grow: 0, angle: 158, box: [30, -80, 236, 46] },
      rise: { start: 6, active: 22, end: 6, damage: 0, lift: 19.5, vanish: true, box: none },
      burst: { start: 13, active: 8, end: 20, damage: 10.5, kb: 6, grow: 7.6, angle: 65, box: [-118, -130, 236, 140], spawn: 'ember' },
      ult: { start: 12, active: 88, end: 16, damage: 1.7, kb: 11, grow: 7, angle: 58, spawn: 'parade', free: true, box: none },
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
