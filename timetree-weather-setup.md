# TimeTree天気情報自動追記セットアップガイド

## ⚠️ 重要なお知らせ

**TimeTree APIは2023年12月22日に終了しました。**
そのため、TimeTree API直接版（`timetree-weather-updater.js`）は動作しません。

## 代替案

以下の方法をご利用ください：

1. **LINE Messaging API版（推奨）**
   - `line-weather.js`
   - Messaging APIのロングタームチャネルアクセストークンとuserIdが必要
   - 毎日決まった時間に「明日の天気」をLINEにプッシュ通知

2. **ローカル通知/メールなど**
   - `weather-notifier.js`（Slack/Discord/メール拡張用の土台）
   - `google-calendar-weather-notifier.js`（Googleカレンダー連携用）

## LINE Messaging API版のセットアップ

1. LINE DevelopersでMessaging APIチャネルを作成（Bot用途）
2. 「チャネル基本設定」→「チャネルアクセストークン（ロングターム）」を発行
3. Botを友だち追加し、Webhook受信などで `userId` を取得
4. 環境変数を設定（PowerShell例）：
   ```powershell
   $env:WEATHER_API_KEY="your_weatherapi_key"          # WeatherAPI.com のキー
   $env:LINE_CHANNEL_TOKEN="your_line_channel_token"   # ロングターム
   $env:LINE_USER_ID="Uxxxxxxxxxxxxxxxxxxxxxxx"        # 送信先 userId
   $env:DEFAULT_LOCATION="Tokyo"                       # 任意
   node line-weather.js
   ```
5. タスクスケジューラで毎日21:00に `node line-weather.js` を実行すると、前日に通知されます。

### メモ
- `WEATHER_API_KEY` は WeatherAPI.com を想定（OpenWeatherキーでも流用可：`OPENWEATHER_API_KEY`）
- 複数宛先へ送りたい場合は、LINEのマルチキャスト/ブロードキャストを利用

## 必要な準備

### 1. OpenWeatherMap APIキーの取得

1. [OpenWeatherMap](https://openweathermap.org/api) にアクセス
2. 無料アカウントを作成（1分で完了）
3. API KeysページでAPIキーをコピー

### 2. TimeTree APIアクセストークンの取得

1. TimeTreeアプリを開く
2. 設定 > アプリ連携 > API を開く
3. 「新しいアクセストークンを作成」をタップ
4. カレンダーを選択し、アクセストークンをコピー
5. カレンダーIDもメモしておく（URLに含まれています）

## インストール

```bash
# 必要なパッケージをインストール（このスクリプトは標準ライブラリのみ使用）
# 追加のパッケージは不要です
```

## 設定方法

### 方法1: 環境変数で設定（推奨）

```bash
# Windows PowerShell
$env:OPENWEATHER_API_KEY="your_openweather_api_key"
$env:TIMETREE_ACCESS_TOKEN="your_timetree_access_token"
$env:TIMETREE_CALENDAR_ID="your_calendar_id"
$env:DEFAULT_LOCATION="Tokyo,JP"
$env:DAYS_AHEAD="7"

# Linux/Mac
export OPENWEATHER_API_KEY="your_openweather_api_key"
export TIMETREE_ACCESS_TOKEN="your_timetree_access_token"
export TIMETREE_CALENDAR_ID="your_calendar_id"
export DEFAULT_LOCATION="Tokyo,JP"
export DAYS_AHEAD="7"
```

### 方法2: コード内で直接設定

`timetree-weather-updater.js` の `CONFIG` オブジェクトを編集してください。

## 実行方法

```bash
node timetree-weather-updater.js
```

## 定期実行の設定

### Windows（タスクスケジューラ）

1. タスクスケジューラを開く
2. 「基本タスクの作成」を選択
3. 名前: "TimeTree天気情報更新"
4. トリガー: 毎日、21:00
5. 操作: プログラムの開始
   - プログラム: `node`
   - 引数: `C:\path\to\timetree-weather-updater.js`
   - 開始場所: `C:\path\to\`

### Linux/Mac（cron）

```bash
# crontabを編集
crontab -e

# 毎日21時に実行
0 21 * * * cd /path/to/project && /usr/bin/node timetree-weather-updater.js >> /path/to/log.txt 2>&1
```

### GitHub Actions（クラウド実行）

`.github/workflows/weather-update.yml` を作成：

```yaml
name: Update TimeTree Weather

on:
  schedule:
    - cron: '0 12 * * *'  # 毎日21時（JST）に実行
  workflow_dispatch:  # 手動実行も可能

jobs:
  update-weather:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
        with:
          node-version: '18'
      - run: node timetree-weather-updater.js
        env:
          OPENWEATHER_API_KEY: ${{ secrets.OPENWEATHER_API_KEY }}
          TIMETREE_ACCESS_TOKEN: ${{ secrets.TIMETREE_ACCESS_TOKEN }}
          TIMETREE_CALENDAR_ID: ${{ secrets.TIMETREE_CALENDAR_ID }}
          DEFAULT_LOCATION: ${{ secrets.DEFAULT_LOCATION }}
```

GitHubのリポジトリ設定 > Secrets で環境変数を設定してください。

## カスタマイズ

### 場所の自動検出

予定のメモやタイトルから場所を抽出して、その場所の天気を取得する機能を追加できます。

例：
```javascript
function extractLocationFromEvent(event) {
    // 予定のメモから場所を抽出
    const notes = event.attributes.notes || '';
    const locationMatch = notes.match(/場所[：:]\s*(.+)/);
    if (locationMatch) {
        return locationMatch[1];
    }
    return CONFIG.DEFAULT_LOCATION;
}
```

### プランBの自動追加

雨が予想される場合に、プランBを自動で追記する機能：

```javascript
if (weather.rain > 0 || weather.description.includes('雨')) {
    const planB = '\n\n☔ 雨天プラン:\n- 屋内カフェ\n- 映画館\n- ショッピングモール';
    newNotes += planB;
}
```

## トラブルシューティング

### TimeTree APIが予定の更新をサポートしていない場合

TimeTree APIが予定の更新（PATCH）をサポートしていない可能性があります。
その場合は、**Googleカレンダー経由**での実装に切り替えてください。

`google-calendar-weather-updater.js` を参照してください。

### APIレート制限

- OpenWeatherMap無料プラン: 1分間に60リクエスト
- TimeTree API: 制限は公式ドキュメントを確認

大量の予定がある場合は、`setTimeout`で待機時間を調整してください。

## 注意事項

- TimeTree APIの仕様変更により、動作しなくなる可能性があります
- APIキーは環境変数で管理し、コードに直接書かないでください
- 無料APIプランにはレート制限があります

