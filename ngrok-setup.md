# ngrokを使用する方法（証明書不要・最も簡単）

ngrokを使用すると、証明書の問題を完全に回避できます。ngrokが自動的にHTTPS証明書を提供します。

## セットアップ

1. **ngrokをインストール**:
   - https://ngrok.com/download からダウンロード
   - または Chocolatey: `choco install ngrok`

2. **ngrokアカウントを作成**（無料）:
   - https://dashboard.ngrok.com/signup
   - 認証トークンを取得

3. **ngrokを認証**:
   ```bash
   ngrok config add-authtoken [あなたのトークン]
   ```

## 使用方法

1. **HTTPサーバーを起動**:
   ```bash
   npm start
   ```

2. **別のターミナルでngrokを起動**:
   ```bash
   ngrok http 8080
   ```

3. **表示されたURLを使用**:
   - 例: `https://xxxx-xxxx-xxxx.ngrok-free.app`
   - このURLは自動的にHTTPS証明書が付与されています

4. **iPhoneからアクセス**:
   - 両方のiPhoneで同じngrok URLにアクセス
   - 証明書の警告は表示されません

## 注意事項

- ngrokの無料プランでは、URLが毎回変わります
- セッション時間に制限があります
- 有料プランでは固定URLが使用できます



