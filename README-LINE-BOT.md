# LINE AI ボット セットアップ

## 概要
- ExpressでLINE Messaging APIのWebhookを受信
- OpenAIで回答を生成
- 「天気 <場所>」でWeatherAPIから明日の天気を返信（場所省略時はDEFAULT_LOCATION）

## 必要な環境変数
- `LINE_CHANNEL_SECRET` : Messaging API チャネルシークレット
- `LINE_CHANNEL_TOKEN`  : ロングタームチャネルアクセストークン
- `OPENAI_API_KEY`      : OpenAI APIキー
- `WEATHER_API_KEY`     : WeatherAPI.com のキー（もしくは `OPENWEATHER_API_KEY`）
- `LINE_USER_ID`        : 送信先 userId（push用途）。replyでは不要。
- `DEFAULT_LOCATION`    : 省略時の場所（例: `Tokyo`）

## インストール
```bash
npm install
```

## ローカル起動
```bash
$env:LINE_CHANNEL_SECRET="..."
$env:LINE_CHANNEL_TOKEN="..."
$env:OPENAI_API_KEY="..."
$env:WEATHER_API_KEY="..."
$env:DEFAULT_LOCATION="Tokyo"
node line-bot-server.js
```
※ PowerShell例。bashなら `export` を使用。

## Webhook設定（LINE Developers）
1. 「Messaging API設定」→ Webhook URL に `https://<your-domain>/line/webhook` を設定
2. 「接続確認」を実行して `Success` を確認
3. Botを友だち追加

## 動作
- テキストメッセージを受信すると、デフォルトでOpenAIに投げて回答
- 先頭が「天気」の場合は天気APIを呼び出し

## 本番運用のヒント
- HTTPS必須（ALB+ACM, もしくはNginx+Let’s Encrypt）
- `line-bot-server.js` を PM2 / systemd で常駐
- 環境変数やSecretsは SSM Parameter Store / Secrets Manager で管理
- EventBridge + Lambda でサーバーレス運用も可能（この場合はHTTPサーバーではなくLambdaハンドラを用意する）

