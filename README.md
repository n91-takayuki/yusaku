# yusaku

iPad で使うアプリ（PWA）。今は動作確認用の画面だけが入っている。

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
