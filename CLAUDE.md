# このリポジトリについて
iPad で遊ぶオリジナルの2D対戦ゲーム「付喪烈戦」（PWA）。Vite + TypeScript + Canvas。今は試作で、キャラ3体（紅蓮＝やかん・大太刀、剛巌＝石うす・大槌、時雨＝から傘・長槍）・ステージ1つ・CPU3段階。

- 変更後は `npm test` と `npm run build` を通す
- `main` に入ると GitHub Actions が GitHub Pages へ自動公開する
- 操作はタッチと Apple Pencil が前提。押せる要素は 44px 以上、hover に依存しない
- 横向きが基本。縦向きでも遊べることを確認する
- キャラクター、ステージ、音、名前はすべてオリジナルにする。既存作品のものは使わない
- ルールは `src/sim.ts`（描画なし・テスト対象）、共通の技は `src/moves.ts`、キャラごとの違いは `src/kinds.ts`。変えたら CPU 同士の試合のテストで、飛ばされるダメージの目安（130% 前後）と相性（勝率25〜75%）を見る
- 絵は `src/warriors.ts`（武者と武器）と `src/draw.ts`（舞台と演出）、曲は `src/music.ts`
- 公開サイトに載るため、API キーや個人情報をコードに入れない
- 保存領域（localStorage、IndexedDB）は同じアカウントの他の公開アプリと共有される。キーや DB 名は `yusaku-` で始め、`localStorage.clear()` は使わない
- パッケージは `--ignore-scripts` で入れ、公開直後の版は避ける
