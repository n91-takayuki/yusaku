# 付喪烈戦

道具おばけが空の上で戦う、オリジナルの2D対戦ゲーム（PWA）。自分 対 CPU、3分3ストック。
今は試作で、キャラクターは「紅蓮（やかん・炎の大太刀）」「剛巌（石うす・岩の大槌）」「時雨（から傘・水の大弓）」「疾風（扇子・双つの鉄扇）」「幽玄（提灯・妖火の鎖鎌）」、舞台は「夕焼け城」「月夜の湖」「雪の天守」。見た目は 2D と 3D を選べる。絵と音はすべてプログラムで作っている。

## 改良するときに見るファイル
| ファイル | 内容 |
| --- | --- |
| `src/kinds.ts` | キャラごとの速さ、重さ、技の違い |
| `src/moves.ts` | 全キャラ共通の技の強さ、速さ、当たる広さ |
| `src/sim.ts` | 試合時間、ストック、移動、ジャンプ、飛びやすさ（`TEMPO`） |
| `src/cpu.ts` | CPU の動きと、3段階の強さ（`LEVELS`） |
| `src/assist.ts` | かんたん操作の自動ねらいと自動ガード |
| `src/controls.ts` | スティック、ボタン、キーボード |
| `src/warriors.ts` | キャラと武器の絵、武器の振り方 |
| `src/stages.ts` / `src/scenery.ts` | 舞台の足場 / 舞台の色 |
| `src/sim3.ts` / `src/cpu3.ts` | 3D（背中越し視点）のルール / CPU |
| `src/balance.ts` | 3D の試合の流れと相性を、CPU 同士の試合で数える |
| `src/model3d.ts` / `src/world3d.ts` / `src/fx3d.ts` | 3D のキャラ / 舞台とカメラ / 技の光 |
| `src/ownsong.ts` | 自分の曲を端末の中で流す |
| `src/draw.ts` | 屋根、背景、技と奥義の演出 |
| `src/triumph3d.ts` / `src/show.ts` | 3D の勝利・敗北の画面 / その時刻 |
| `src/sound.ts` / `src/music.ts` | 効果音 / 曲の切り替え |
| `src/battle.ts` / `src/orchestra.ts` | 戦闘曲 / 楽器と、ほかの曲 |

PC では、矢印キー / WASD で移動、スペースでジャンプ、J でこうげき、K でわざ、L でガード、O で回避、I で奥義、U で注目（3D）。

## 公開の設定（最初に1回）
1. Settings → Pages → Build and deployment → Source を **GitHub Actions** にする
2. Actions → Deploy → Run workflow を実行する

以後は `main` への反映で自動公開される。公開 URL: https://n91-takayuki.github.io/yusaku/

## iPad に入れる
公開 URL を Safari で開き、共有 → ホーム画面に追加。

## 開発（Windows）
Node.js 22 以上と Git が必要。

```powershell
git clone https://github.com/n91-takayuki/yusaku.git
cd yusaku
npm ci
npm run dev
```

表示される Network の URL を同じ Wi-Fi の iPad で開くと、保存のたびに反映される。
PowerShell で `npm` がスクリプト実行エラーになるときは `npm.cmd` と打つ。
iPad から開けないときは、Windows ファイアウォールで Node.js のプライベートネットワーク通信を許可する。

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー |
| `npm test` | テスト（`src/*.test.ts`） |
| `npm run build` | 型チェックとビルド |

オフライン動作は HTTPS が必要なので、公開 URL で確認する。
GitHub Codespaces でも開ける（`.devcontainer`）。
