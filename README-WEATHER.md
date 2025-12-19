# 天気情報自動通知システム

## ⚠️ TimeTree API終了について

TimeTreeのConnect App (API機能)は2023年12月22日に終了しました。
そのため、TimeTree API直接版は使用できません。

## 推奨される使用方法

### 方法1: LINE/Slack通知（最も簡単）

`weather-notifier.js` を使用して、予定の天気情報をLINE/Slackで通知します。

**メリット:**
- TimeTree API不要
- 簡単にセットアップ可能
- 通知で確実に情報を受け取れる

**セットアップ:**

1. LINE Notifyトークンを取得
   - https://notify-bot.line.me/ にアクセス
   - 「トークンを発行する」をクリック
   - 通知を送信したいグループまたは個人を選択
   - トークンをコピー

2. 環境変数を設定
   ```powershell
   $env:OPENWEATHER_API_KEY="your_openweather_api_key"
   $env:LINE_NOTIFY_TOKEN="your_line_notify_token"
   $env:DEFAULT_LOCATION="Tokyo,JP"
   ```

3. 実行
   ```bash
   node weather-notifier.js
   ```

### 方法2: Googleカレンダー連携

`google-calendar-weather-notifier.js` を使用して、Googleカレンダーの予定を取得し、天気情報を通知します。

**メリット:**
- GoogleカレンダーとTimeTreeを連携している場合、TimeTreeにも予定が表示される
- 予定の場所から自動的に天気を取得

**セットアップ:**

1. Google Calendar APIを設定
   - https://console.cloud.google.com/ でプロジェクトを作成
   - Calendar APIを有効化
   - OAuth 2.0認証情報を作成
   - リフレッシュトークンを取得

2. LINE NotifyまたはSlack Webhookを設定

3. 環境変数を設定
   ```powershell
   $env:OPENWEATHER_API_KEY="your_openweather_api_key"
   $env:GOOGLE_CLIENT_ID="your_client_id"
   $env:GOOGLE_CLIENT_SECRET="your_client_secret"
   $env:GOOGLE_REFRESH_TOKEN="your_refresh_token"
   $env:LINE_NOTIFY_TOKEN="your_line_notify_token"
   ```

4. 実行
   ```bash
   node google-calendar-weather-notifier.js
   ```

## 定期実行の設定

### Windows（タスクスケジューラ）

毎日21時に実行する場合：

1. タスクスケジューラを開く
2. 「基本タスクの作成」を選択
3. 名前: "天気情報通知"
4. トリガー: 毎日、21:00
5. 操作: プログラムの開始
   - プログラム: `node`
   - 引数: `C:\path\to\weather-notifier.js`
   - 開始場所: `C:\path\to\`

### GitHub Actions（クラウド実行）

`.github/workflows/weather-notify.yml` を作成：

```yaml
name: Weather Notification

on:
  schedule:
    - cron: '0 12 * * *'  # 毎日21時（JST）に実行
  workflow_dispatch:

jobs:
  notify-weather:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
        with:
          node-version: '18'
      - run: node weather-notifier.js
        env:
          OPENWEATHER_API_KEY: ${{ secrets.OPENWEATHER_API_KEY }}
          LINE_NOTIFY_TOKEN: ${{ secrets.LINE_NOTIFY_TOKEN }}
          DEFAULT_LOCATION: ${{ secrets.DEFAULT_LOCATION }}
```

## カスタマイズ

### 予定の場所から自動的に天気を取得

`google-calendar-weather-notifier.js` の `extractLocationFromEvent` 関数を改良して、予定の場所から位置情報を抽出できます。

### プランBの自動提案

雨が予想される場合に、プランBを自動で提案する機能を追加できます：

```javascript
if (weather.rain > 0) {
    message += `\n\n☔ 雨天プラン:\n- 屋内カフェ\n- 映画館\n- ショッピングモール`;
}
```

## トラブルシューティング

### LINE Notifyが動作しない

- トークンが正しいか確認
- LINE Notifyの利用規約を確認
- レート制限（1時間に1000件）を超えていないか確認

### Google Calendar APIの認証エラー

- リフレッシュトークンが有効か確認
- OAuth 2.0の設定が正しいか確認
- カレンダーIDが正しいか確認

## 注意事項

- OpenWeatherMap APIの無料プランにはレート制限（1分間に60リクエスト）があります
- LINE Notifyの無料プランにはレート制限（1時間に1000件）があります
- APIキーは環境変数で管理し、コードに直接書かないでください


