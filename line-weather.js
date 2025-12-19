// LINE Messaging APIで天気をプッシュ通知するシンプルスクリプト
// 依存パッケージ不要（httpsのみ使用）
// 実行例:
//   $env:WEATHER_API_KEY="your_weatherapi_key"
//   $env:LINE_CHANNEL_TOKEN="your_line_channel_access_token"  // ロングターム
//   $env:LINE_USER_ID="Uxxxxxxxxxxxxxxxxxxxxxxx"             // 送信先userId
//   $env:DEFAULT_LOCATION="Tokyo"                            // 任意、デフォルトはTokyo
//   node line-weather.js

const https = require('https');

const CONFIG = {
  WEATHER_API_KEY: process.env.WEATHER_API_KEY || process.env.OPENWEATHER_API_KEY, // どちらでも
  LINE_CHANNEL_TOKEN: process.env.LINE_CHANNEL_TOKEN,
  LINE_USER_ID: process.env.LINE_USER_ID,
  DEFAULT_LOCATION: process.env.DEFAULT_LOCATION || 'Tokyo',
};

function fetchWeather(location) {
  return new Promise((resolve, reject) => {
    // WeatherAPI.com の 3日予報から明日(1日後)のデータを取得
    const url =
      `https://api.weatherapi.com/v1/forecast.json?key=${encodeURIComponent(CONFIG.WEATHER_API_KEY)}` +
      `&q=${encodeURIComponent(location)}&days=2&aqi=no&alerts=no&lang=ja`;

    https.get(url, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`Weather API error ${res.statusCode}: ${data}`));
        }
        try {
          const json = JSON.parse(data);
          if (!json.forecast || !json.forecast.forecastday || json.forecast.forecastday.length < 2) {
            return reject(new Error('予報データが不足しています'));
          }
          const tomorrow = json.forecast.forecastday[1];
          const day = tomorrow.day;
          resolve({
            date: tomorrow.date,
            condition: day.condition.text,
            max: Math.round(day.maxtemp_c),
            min: Math.round(day.mintemp_c),
            avg: Math.round(day.avgtemp_c),
            rainChance: day.daily_chance_of_rain,
            willRain: day.daily_will_it_rain === 1,
          });
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

function pushLineMessage(text) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      to: CONFIG.LINE_USER_ID,
      messages: [{ type: 'text', text }],
    });

    const req = https.request(
      'https://api.line.me/v2/bot/message/push',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${CONFIG.LINE_CHANNEL_TOKEN}`,
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          if (res.statusCode === 200) {
            return resolve();
          }
          reject(new Error(`LINE error ${res.statusCode}: ${data}`));
        });
      }
    );

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function formatMessage(location, w) {
  const icon = w.willRain ? '☔' : (w.max >= 30 ? '☀️' : (w.min <= 5 ? '❄️' : '⛅'));
  return [
    `明日の天気 (${location})`,
    `${icon} ${w.condition}`,
    `気温: ${w.avg}°C (最高 ${w.max}°C / 最低 ${w.min}°C)`,
    `降水確率: ${w.rainChance}%`,
  ].join('\n');
}

async function main() {
  if (!CONFIG.WEATHER_API_KEY) {
    console.error('WEATHER_API_KEY (または OPENWEATHER_API_KEY) を設定してください');
    process.exit(1);
  }
  if (!CONFIG.LINE_CHANNEL_TOKEN) {
    console.error('LINE_CHANNEL_TOKEN (ロングタームアクセストークン) を設定してください');
    process.exit(1);
  }
  if (!CONFIG.LINE_USER_ID) {
    console.error('LINE_USER_ID (送信先userId) を設定してください');
    process.exit(1);
  }

  const location = CONFIG.DEFAULT_LOCATION;
  console.log(`📡 取得中: ${location}`);
  const weather = await fetchWeather(location);
  const message = formatMessage(location, weather);
  await pushLineMessage(message);
  console.log('✅ 送信完了');
}

if (require.main === module) {
  main().catch((e) => {
    console.error('❌ エラー:', e.message);
    process.exit(1);
  });
}

module.exports = { fetchWeather, pushLineMessage, formatMessage };


