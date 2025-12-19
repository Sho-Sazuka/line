// 天気情報をLINE/Slack/メールで通知するスクリプト
// TimeTree APIが使えないため、通知ベースのアプローチ
// 使用方法: node weather-notifier.js

const https = require('https');

// ==================== 設定 ====================
const CONFIG = {
    // OpenWeatherMap APIキー
    OPENWEATHER_API_KEY: process.env.OPENWEATHER_API_KEY || 'YOUR_API_KEY_HERE',
    
    // LINE Notify設定（オプション）
    // https://notify-bot.line.me/ でトークンを取得
    LINE_NOTIFY_TOKEN: process.env.LINE_NOTIFY_TOKEN || '',
    
    // Slack Webhook設定（オプション）
    SLACK_WEBHOOK_URL: process.env.SLACK_WEBHOOK_URL || '',
    
    // デフォルトの場所
    DEFAULT_LOCATION: process.env.DEFAULT_LOCATION || 'Tokyo,JP',
    
    // チェックする日数
    DAYS_AHEAD: parseInt(process.env.DAYS_AHEAD || '7'),
    
    // Googleカレンダーから予定を取得する場合（オプション）
    USE_GOOGLE_CALENDAR: process.env.USE_GOOGLE_CALENDAR === 'true',
    GOOGLE_CALENDAR_ID: process.env.GOOGLE_CALENDAR_ID || 'primary',
};

// ==================== 天気API ====================
async function getWeatherForecast(location, date) {
    return new Promise((resolve, reject) => {
        const url = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(location)}&appid=${CONFIG.OPENWEATHER_API_KEY}&units=metric&lang=ja`;
        
        https.get(url, (res) => {
            let data = '';
            
            res.on('data', (chunk) => {
                data += chunk;
            });
            
            res.on('end', () => {
                try {
                    const forecast = JSON.parse(data);
                    
                    if (forecast.cod !== '200') {
                        reject(new Error(`天気APIエラー: ${forecast.message || 'Unknown error'}`));
                        return;
                    }
                    
                    const targetDate = new Date(date);
                    targetDate.setHours(12, 0, 0, 0);
                    
                    const closestForecast = forecast.list.reduce((prev, curr) => {
                        const prevTime = Math.abs(new Date(prev.dt * 1000) - targetDate);
                        const currTime = Math.abs(new Date(curr.dt * 1000) - targetDate);
                        return currTime < prevTime ? curr : prev;
                    });
                    
                    const weather = {
                        date: new Date(closestForecast.dt * 1000),
                        description: closestForecast.weather[0].description,
                        temp: Math.round(closestForecast.main.temp),
                        tempMin: Math.round(closestForecast.main.temp_min),
                        tempMax: Math.round(closestForecast.main.temp_max),
                        humidity: closestForecast.main.humidity,
                        rain: closestForecast.rain ? closestForecast.rain['3h'] : 0,
                        icon: closestForecast.weather[0].icon,
                    };
                    
                    resolve(weather);
                } catch (error) {
                    reject(error);
                }
            });
        }).on('error', (error) => {
            reject(error);
        });
    });
}

// ==================== LINE Notify ====================
async function sendLineNotify(message, token) {
    return new Promise((resolve, reject) => {
        const postData = `message=${encodeURIComponent(message)}`;
        
        const options = {
            hostname: 'notify-api.line.me',
            path: '/api/notify',
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(postData)
            }
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode === 200) {
                    resolve();
                } else {
                    reject(new Error(`LINE Notifyエラー: ${res.statusCode} - ${data}`));
                }
            });
        });
        
        req.on('error', reject);
        req.write(postData);
        req.end();
    });
}

// ==================== Slack通知 ====================
async function sendSlackMessage(message, webhookUrl) {
    return new Promise((resolve, reject) => {
        const url = new URL(webhookUrl);
        const postData = JSON.stringify({ text: message });
        
        const options = {
            hostname: url.hostname,
            path: url.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            }
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode === 200) {
                    resolve();
                } else {
                    reject(new Error(`Slackエラー: ${res.statusCode} - ${data}`));
                }
            });
        });
        
        req.on('error', reject);
        req.write(postData);
        req.end();
    });
}

// ==================== メイン処理 ====================
function formatWeatherMessage(eventTitle, eventDate, weather) {
    const emoji = weather.rain > 0 ? '☔' : weather.temp > 25 ? '☀️' : weather.temp < 10 ? '❄️' : '⛅';
    const dateStr = eventDate.toLocaleDateString('ja-JP', { 
        month: 'long', 
        day: 'numeric',
        weekday: 'long'
    });
    
    let message = `📅 ${eventTitle}\n`;
    message += `📆 ${dateStr}\n\n`;
    message += `🌤️ 天気予報\n`;
    message += `${emoji} ${weather.description}\n`;
    message += `🌡️ 気温: ${weather.temp}°C (${weather.tempMin}°C〜${weather.tempMax}°C)\n`;
    message += `💧 湿度: ${weather.humidity}%\n`;
    
    if (weather.rain > 0) {
        message += `☔ 降水量: ${weather.rain}mm\n`;
        message += `\n💡 傘をお忘れなく！`;
    }
    
    if (weather.temp < 10) {
        message += `\n💡 寒いので暖かい服装で！`;
    } else if (weather.temp > 30) {
        message += `\n💡 暑いので水分補給を忘れずに！`;
    }
    
    return message;
}

async function notifyWeatherForEvent(eventTitle, eventDate, location) {
    try {
        const weather = await getWeatherForecast(location, eventDate);
        const message = formatWeatherMessage(eventTitle, eventDate, weather);
        
        // LINE Notifyに送信
        if (CONFIG.LINE_NOTIFY_TOKEN) {
            await sendLineNotify(message, CONFIG.LINE_NOTIFY_TOKEN);
            console.log(`✓ LINE通知送信: ${eventTitle}`);
        }
        
        // Slackに送信
        if (CONFIG.SLACK_WEBHOOK_URL) {
            await sendSlackMessage(message, CONFIG.SLACK_WEBHOOK_URL);
            console.log(`✓ Slack通知送信: ${eventTitle}`);
        }
        
        // コンソールにも表示
        console.log(`\n${message}\n`);
        
        return weather;
    } catch (error) {
        console.error(`❌ エラー (${eventTitle}):`, error.message);
        throw error;
    }
}

async function main() {
    console.log('🌤️  天気情報通知スクリプト開始\n');
    
    if (CONFIG.OPENWEATHER_API_KEY === 'YOUR_API_KEY_HERE') {
        console.error('❌ エラー: OpenWeatherMap APIキーを設定してください');
        process.exit(1);
    }
    
    // サンプル: 明日の予定を想定
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(12, 0, 0, 0);
    
    const eventTitle = 'デート';
    const location = CONFIG.DEFAULT_LOCATION;
    
    try {
        await notifyWeatherForEvent(eventTitle, tomorrow, location);
        console.log('✅ 処理が完了しました！');
    } catch (error) {
        console.error('❌ エラー:', error.message);
        process.exit(1);
    }
}

// 実行
if (require.main === module) {
    main();
}

module.exports = { 
    main, 
    getWeatherForecast, 
    notifyWeatherForEvent,
    sendLineNotify,
    sendSlackMessage 
};


