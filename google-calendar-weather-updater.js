// Googleカレンダー経由でTimeTree予定に天気情報を自動追記するスクリプト
// TimeTreeとGoogleカレンダーを連携している場合に使用
// 使用方法: node google-calendar-weather-updater.js

const https = require('https');
const http = require('http');
const { google } = require('googleapis');

// ==================== 設定 ====================
const CONFIG = {
    // OpenWeatherMap APIキー
    OPENWEATHER_API_KEY: process.env.OPENWEATHER_API_KEY || 'YOUR_API_KEY_HERE',
    
    // Google Calendar API設定
    // https://console.cloud.google.com/ で作成
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || 'YOUR_CLIENT_ID',
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || 'YOUR_CLIENT_SECRET',
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/oauth2callback',
    GOOGLE_REFRESH_TOKEN: process.env.GOOGLE_REFRESH_TOKEN || 'YOUR_REFRESH_TOKEN',
    GOOGLE_CALENDAR_ID: process.env.GOOGLE_CALENDAR_ID || 'primary',
    
    // デフォルトの場所
    DEFAULT_LOCATION: process.env.DEFAULT_LOCATION || 'Tokyo,JP',
    
    // チェックする日数
    DAYS_AHEAD: parseInt(process.env.DAYS_AHEAD || '7'),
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

// ==================== Google Calendar操作 ====================
async function getGoogleCalendarEvents(calendar, startDate, endDate) {
    const response = await calendar.events.list({
        calendarId: CONFIG.GOOGLE_CALENDAR_ID,
        timeMin: startDate.toISOString(),
        timeMax: endDate.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
    });
    
    return response.data.items || [];
}

async function updateGoogleCalendarEvent(calendar, eventId, description) {
    const event = await calendar.events.get({
        calendarId: CONFIG.GOOGLE_CALENDAR_ID,
        eventId: eventId,
    });
    
    const updatedEvent = {
        ...event.data,
        description: description,
    };
    
    await calendar.events.update({
        calendarId: CONFIG.GOOGLE_CALENDAR_ID,
        eventId: eventId,
        resource: updatedEvent,
    });
}

// ==================== メイン処理 ====================
function formatWeatherMessage(weather) {
    const emoji = weather.rain > 0 ? '☔' : weather.temp > 25 ? '☀️' : weather.temp < 10 ? '❄️' : '⛅';
    const dateStr = weather.date.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' });
    
    return `\n\n--- 天気予報 (${dateStr}) ---\n${emoji} ${weather.description}\n🌡️ 気温: ${weather.temp}°C (${weather.tempMin}°C〜${weather.tempMax}°C)\n💧 湿度: ${weather.humidity}%\n${weather.rain > 0 ? `☔ 降水量: ${weather.rain}mm\n` : ''}`;
}

async function main() {
    console.log('🌤️  Googleカレンダー経由で天気情報を自動追記\n');
    
    // 設定チェック
    if (CONFIG.OPENWEATHER_API_KEY === 'YOUR_API_KEY_HERE') {
        console.error('❌ エラー: OpenWeatherMap APIキーを設定してください');
        process.exit(1);
    }
    
    try {
        // Google Calendarクライアントを取得
        const calendar = getGoogleCalendarClient();
        
        // 予定を取得
        console.log('📅 Googleカレンダーから予定を取得中...');
        const startDate = new Date();
        const endDate = new Date();
        endDate.setDate(endDate.getDate() + CONFIG.DAYS_AHEAD);
        
        const events = await getGoogleCalendarEvents(calendar, startDate, endDate);
        console.log(`✓ ${events.length}件の予定を取得しました\n`);
        
        // 各予定に対して天気情報を追加
        for (const event of events) {
            if (!event.start || !event.start.dateTime) {
                continue; // 終日イベントはスキップ（必要に応じて対応可能）
            }
            
            const eventDate = new Date(event.start.dateTime);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            if (eventDate < today) {
                continue;
            }
            
            // 既に天気情報が含まれている場合はスキップ
            if (event.description && event.description.includes('--- 天気予報')) {
                console.log(`⏭️  スキップ: ${event.summary} (既に天気情報あり)`);
                continue;
            }
            
            try {
                console.log(`🌤️  天気情報を取得中: ${event.summary} (${eventDate.toLocaleDateString('ja-JP')})`);
                
                const location = CONFIG.DEFAULT_LOCATION;
                const weather = await getWeatherForecast(location, eventDate);
                
                // 既存の説明に天気情報を追記
                const existingDescription = event.description || '';
                const weatherMessage = formatWeatherMessage(weather);
                const newDescription = existingDescription + weatherMessage;
                
                // Googleカレンダーの予定を更新
                console.log(`📝 予定を更新中: ${event.summary}`);
                await updateGoogleCalendarEvent(calendar, event.id, newDescription);
                
                console.log(`✓ 更新完了: ${event.summary}\n`);
                
                // APIレート制限対策
                await new Promise(resolve => setTimeout(resolve, 1000));
                
            } catch (error) {
                console.error(`❌ エラー (${event.summary}):`, error.message);
            }
        }
        
        console.log('✅ 処理が完了しました！');
        console.log('💡 TimeTreeとGoogleカレンダーを連携している場合、変更が自動的に同期されます');
        
    } catch (error) {
        console.error('❌ エラー:', error.message);
        process.exit(1);
    }
}

// 実行
if (require.main === module) {
    main();
}

module.exports = { main, getWeatherForecast, getGoogleCalendarEvents, updateGoogleCalendarEvent };


