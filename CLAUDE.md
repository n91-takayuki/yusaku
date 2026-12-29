# このリポジトリについて
iPad で使うアプリ「yusaku」（PWA）。Vite + TypeScript。アプリの内容は未定で、今の画面は動作確認用。

- 変更後は `npm test` と `npm run build` を通す
- `main` に入ると GitHub Actions が GitHub Pages へ自動公開する
- 操作はタッチと Apple Pencil が前提。押せる要素は 44px 以上、hover に依存しない
- 縦横両方の向き、ライト / ダーク両方で確認する
- 公開サイトに載るため、API キーや個人情報をコードに入れない
- 保存領域（localStorage、IndexedDB）は同じアカウントの他の公開アプリと共有される。キーや DB 名は `yusaku-` で始め、`localStorage.clear()` は使わない
- パッケージは `--ignore-scripts` で入れ、公開直後の版は避ける
