// Googleカレンダーの予定を取得して、天気情報をLINE/Slackで通知
// TimeTreeとGoogleカレンダーを連携している場合、TimeTreeにも予定が表示される
// 使用方法: node google-calendar-weather-notifier.js

const https = require('https');
const { google } = require('googleapis');

// ==================== 設定 ====================
const CONFIG = {
    OPENWEATHER_API_KEY: process.env.OPENWEATHER_API_KEY || 'YOUR_API_KEY_HERE',
    
    // Google Calendar API設定
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || 'YOUR_CLIENT_ID',
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || 'YOUR_CLIENT_SECRET',
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/oauth2callback',
    GOOGLE_REFRESH_TOKEN: process.env.GOOGLE_REFRESH_TOKEN || 'YOUR_REFRESH_TOKEN',
    GOOGLE_CALENDAR_ID: process.env.GOOGLE_CALENDAR_ID || 'primary',
    
    // LINE Notify設定
    LINE_NOTIFY_TOKEN: process.env.LINE_NOTIFY_TOKEN || '',
    
    // Slack Webhook設定
    SLACK_WEBHOOK_URL: process.env.SLACK_WEBHOOK_URL || '',
    
    // デフォルトの場所
    DEFAULT_LOCATION: process.env.DEFAULT_LOCATION || 'Tokyo,JP',
    
    // チェックする日数
    DAYS_AHEAD: parseInt(process.env.DAYS_AHEAD || '7'),
    
    // 通知するタイミング（予定の何時間前に通知するか）
    NOTIFY_HOURS_BEFORE: parseInt(process.env.NOTIFY_HOURS_BEFORE || '24'),
};

// ==================== Google Calendar認証 ====================
function getGoogleCalendarClient() {
    const oauth2Client = new google.auth.OAuth2(
        CONFIG.GOOGLE_CLIENT_ID,
        CONFIG.GOOGLE_CLIENT_SECRET,
        CONFIG.GOOGLE_REDIRECT_URI
    );
    
    oauth2Client.setCredentials({
        refresh_token: CONFIG.GOOGLE_REFRESH_TOKEN
    });
    
    return google.calendar({ version: 'v3', auth: oauth2Client });
}

// ==================== 天気API ====================
async function getWeatherForecast(location, date) {
    return new Promise((resolve, reject) => {
        const url = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(location)}&appid=${CONFIG.OPENWEATHER_API_KEY}&units=metric&lang=ja`;
        
        https.get(url, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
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
                    
                    resolve({
                        date: new Date(closestForecast.dt * 1000),
                        description: closestForecast.weather[0].description,
                        temp: Math.round(closestForecast.main.temp),
                        tempMin: Math.round(closestForecast.main.temp_min),
                        tempMax: Math.round(closestForecast.main.temp_max),
                        humidity: closestForecast.main.humidity,
                        rain: closestForecast.rain ? closestForecast.rain['3h'] : 0,
                        icon: closestForecast.weather[0].icon,
                    });
                } catch (error) {
                    reject(error);
                }
            });
        }).on('error', reject);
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
                if (res.statusCode === 200) resolve();
                else reject(new Error(`LINE Notifyエラー: ${res.statusCode}`));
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
                if (res.statusCode === 200) resolve();
                else reject(new Error(`Slackエラー: ${res.statusCode}`));
            });
        });
        req.on('error', reject);
        req.write(postData);
        req.end();
    });
}

// ==================== メイン処理 ====================
function formatWeatherMessage(eventTitle, eventDate, location, weather) {
    const emoji = weather.rain > 0 ? '☔' : weather.temp > 25 ? '☀️' : weather.temp < 10 ? '❄️' : '⛅';
    const dateStr = eventDate.toLocaleDateString('ja-JP', { 
        month: 'long', 
        day: 'numeric',
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit'
    });
    
    let message = `📅 ${eventTitle}\n`;
    message += `📆 ${dateStr}\n`;
    if (location) message += `📍 ${location}\n`;
    message += `\n🌤️ 天気予報\n`;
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

function extractLocationFromEvent(event) {
    // 予定の説明や場所から位置情報を抽出
    const description = event.description || '';
    const location = event.location || '';
    
    // 簡易的な抽出（実際にはもっと高度な処理が必要）
    const locationMatch = description.match(/場所[：:]\s*(.+?)(?:\n|$)/) || 
                         location.match(/(.+)/);
    
    if (locationMatch) {
        return locationMatch[1].trim();
    }
    
    return CONFIG.DEFAULT_LOCATION;
}

async function main() {
    console.log('🌤️  Googleカレンダー連携天気通知スクリプト開始\n');
    
    if (CONFIG.OPENWEATHER_API_KEY === 'YOUR_API_KEY_HERE') {
        console.error('❌ エラー: OpenWeatherMap APIキーを設定してください');
        process.exit(1);
    }
    
    if (!CONFIG.LINE_NOTIFY_TOKEN && !CONFIG.SLACK_WEBHOOK_URL) {
        console.error('❌ エラー: LINE NotifyトークンまたはSlack Webhook URLを設定してください');
        process.exit(1);
    }
    
    try {
        const calendar = getGoogleCalendarClient();
        
        // 通知対象の時刻範囲を計算
        const now = new Date();
        const notifyStart = new Date(now);
        notifyStart.setHours(now.getHours() + CONFIG.NOTIFY_HOURS_BEFORE);
        const notifyEnd = new Date(notifyStart);
        notifyEnd.setHours(notifyStart.getHours() + 1);
        
        console.log(`📅 ${notifyStart.toLocaleString('ja-JP')} の予定をチェック中...\n`);
        
        const events = await calendar.events.list({
            calendarId: CONFIG.GOOGLE_CALENDAR_ID,
            timeMin: notifyStart.toISOString(),
            timeMax: notifyEnd.toISOString(),
            singleEvents: true,
            orderBy: 'startTime',
        });
        
        const upcomingEvents = events.data.items || [];
        console.log(`✓ ${upcomingEvents.length}件の予定を取得しました\n`);
        
        if (upcomingEvents.length === 0) {
            console.log('通知する予定がありません');
            return;
        }
        
        // 各予定に対して天気情報を通知
        for (const event of upcomingEvents) {
            if (!event.start || !event.start.dateTime) {
                continue;
            }
            
            const eventDate = new Date(event.start.dateTime);
            const eventTitle = event.summary || '予定';
            const location = extractLocationFromEvent(event);
            
            try {
                console.log(`🌤️  天気情報を取得中: ${eventTitle}`);
                const weather = await getWeatherForecast(location, eventDate);
                
                const message = formatWeatherMessage(eventTitle, eventDate, location, weather);
                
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
                
                console.log(`\n${message}\n`);
                
                // APIレート制限対策
                await new Promise(resolve => setTimeout(resolve, 1000));
                
            } catch (error) {
                console.error(`❌ エラー (${eventTitle}):`, error.message);
            }
        }
        
        console.log('✅ 処理が完了しました！');
        
    } catch (error) {
        console.error('❌ エラー:', error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}

module.exports = { main, getWeatherForecast, sendLineNotify, sendSlackMessage };


