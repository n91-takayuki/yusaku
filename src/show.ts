// 決着のあとの流れの時刻。triumph3d.ts、draw.ts、main.ts が同じものを使う
/** 演出の区切り（1/60 秒）。CSS と main.ts もこれに合わせる */
export const SHOW = { shatter: 62, enter: 50, close: 168, word: 200, result: 262 }
/** 下の結果の帯の高さ（ホームバーのぶんも見込む）。勝者の足もとは、これより上に置く */
export const BAR = 74
