// LINE公式アカウント用 AI ボットサーバー
// - ExpressでWebhookを受信
// - 署名検証あり
// - メッセージをOpenAIに投げて回答
// - "天気 xxx" でWeatherAPIから明日の天気を返す（location省略時はDEFAULT_LOCATION）

const express = require('express');
const crypto = require('crypto');
const https = require('https');
const { OpenAI } = require('openai');
const { fetchWeather, formatMessage: formatWeatherMessage } = require('./line-weather');

const PORT = process.env.PORT || 3000;
const LINE_CHANNEL_SECRET = process.env.LINE_CHANNEL_SECRET;
const LINE_CHANNEL_TOKEN = process.env.LINE_CHANNEL_TOKEN;
const DEFAULT_LOCATION = process.env.DEFAULT_LOCATION || 'Tokyo';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

if (!LINE_CHANNEL_SECRET || !LINE_CHANNEL_TOKEN) {
  console.error('環境変数 LINE_CHANNEL_SECRET と LINE_CHANNEL_TOKEN を設定してください');
  process.exit(1);
}
if (!OPENAI_API_KEY) {
  console.error('環境変数 OPENAI_API_KEY を設定してください');
  process.exit(1);
}

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });
const app = express();

// 署名検証のため raw body を受け取る
app.use('/line/webhook', express.raw({ type: 'application/json' }));

function validateSignature(body, signature) {
  const hmac = crypto.createHmac('sha256', LINE_CHANNEL_SECRET);
  hmac.update(body);
  const expected = hmac.digest('base64');
  return expected === signature;
}

async function replyToLine(replyToken, messages) {
  const body = JSON.stringify({ replyToken, messages });

  return new Promise((resolve, reject) => {
    const req = https.request(
      'https://api.line.me/v2/bot/message/reply',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${LINE_CHANNEL_TOKEN}`,
          'Content-Length': Buffer.byteLength(body)
        }
      },
      (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          if (res.statusCode === 200) return resolve();
          reject(new Error(`LINE reply error ${res.statusCode}: ${data}`));
        });
      }
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function handleWeather(text) {
  // "天気 東京" のような入力を想定。場所が無ければデフォルト。
  const parts = text.split(/\s+/);
  const location = parts.length >= 2 ? parts.slice(1).join(' ') : DEFAULT_LOCATION;
  const weather = await fetchWeather(location);
  return formatWeatherMessage(location, weather);
}

async function handleAI(userText) {
  const res = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: 'あなたは旅行・デート・日常相談に親身に答えるアシスタントです。' },
      { role: 'user', content: userText }
    ],
    temperature: 0.7,
    max_tokens: 300
  });
  return res.choices[0].message.content.trim();
}

app.post('/line/webhook', async (req, res) => {
  const signature = req.headers['x-line-signature'];
  const body = req.body;

  if (!validateSignature(body, signature)) {
    console.warn('署名検証に失敗しました');
    return res.status(400).send('Bad signature');
  }

  let events;
  try {
    events = JSON.parse(body.toString()).events || [];
  } catch (e) {
    console.error('JSON parse error', e);
    return res.status(400).send('Bad request');
  }

  // 非同期で処理し、LINEには先に200を返す
  res.status(200).send('OK');

  for (const event of events) {
    if (event.type !== 'message' || event.message.type !== 'text') {
      continue;
    }
    const text = (event.message.text || '').trim();
    const replyToken = event.replyToken;

    try {
      let replyText;
      if (text.startsWith('天気')) {
        replyText = await handleWeather(text);
      } else {
        replyText = await handleAI(text);
      }
      await replyToLine(replyToken, [{ type: 'text', text: replyText }]);
    } catch (err) {
      console.error('処理エラー', err);
      const fallback = 'ごめん、処理中にエラーが起きました。少し待ってからもう一度試してみてください。';
      try {
        await replyToLine(replyToken, [{ type: 'text', text: fallback }]);
      } catch (e2) {
        console.error('フォールバック返信も失敗', e2);
      }
    }
  }
});

app.get('/healthz', (_req, res) => res.status(200).send('ok'));

app.listen(PORT, () => {
  console.log(`LINE bot server running on port ${PORT}`);
});

