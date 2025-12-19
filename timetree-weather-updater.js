// TimeTree予定に天気情報を自動追記するスクリプト
// 使用方法: node timetree-weather-updater.js

const https = require('https');
const http = require('http');

// ==================== 設定 ====================
const CONFIG = {
    // OpenWeatherMap APIキー（無料で取得可能）
    // https://openweathermap.org/api で取得
    OPENWEATHER_API_KEY: process.env.OPENWEATHER_API_KEY || 'YOUR_API_KEY_HERE',
    
    // TimeTree API設定
    // TimeTreeの設定 > アプリ連携 > API から取得
    TIMETREE_ACCESS_TOKEN: process.env.TIMETREE_ACCESS_TOKEN || 'YOUR_ACCESS_TOKEN_HERE',
    TIMETREE_CALENDAR_ID: process.env.TIMETREE_CALENDAR_ID || 'YOUR_CALENDAR_ID_HERE',
    
    // デフォルトの場所（緯度・経度または都市名）
    DEFAULT_LOCATION: process.env.DEFAULT_LOCATION || 'Tokyo,JP',
    
    // チェックする日数（今日から何日先まで）
    DAYS_AHEAD: parseInt(process.env.DAYS_AHEAD || '7'),
    
    // 天気を追記する時刻（前日の何時に実行するか）
    UPDATE_TIME_HOUR: parseInt(process.env.UPDATE_TIME_HOUR || '21'),
};

// ==================== 天気API ====================
async function getWeatherForecast(location, date) {
    return new Promise((resolve, reject) => {
        // OpenWeatherMap API（無料プラン）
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
                    
                    // 指定日の天気を取得（最も近い時刻）
                    const targetDate = new Date(date);
                    targetDate.setHours(12, 0, 0, 0); // 正午の天気を取得
                    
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

// ==================== TimeTree API ====================
async function getTimeTreeEvents(calendarId, accessToken, startDate, endDate) {
    return new Promise((resolve, reject) => {
        const start = startDate.toISOString().split('T')[0];
        const end = endDate.toISOString().split('T')[0];
        
        const url = `https://timetreeapis.com/calendars/${calendarId}/upcoming_events?timezone=Asia/Tokyo&days=${CONFIG.DAYS_AHEAD}`;
        
        const options = {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Accept': 'application/vnd.timetree.v1+json',
            }
        };
        
        https.get(url, options, (res) => {
            let data = '';
            
            res.on('data', (chunk) => {
                data += chunk;
            });
            
            res.on('end', () => {
                try {
                    if (res.statusCode !== 200) {
                        reject(new Error(`TimeTree APIエラー: ${res.statusCode} - ${data}`));
                        return;
                    }
                    
                    const response = JSON.parse(data);
                    resolve(response.data || []);
                } catch (error) {
                    reject(error);
                }
            });
        }).on('error', (error) => {
            reject(error);
        });
    });
}

async function updateTimeTreeEvent(calendarId, eventId, accessToken, notes) {
    return new Promise((resolve, reject) => {
        const url = `https://timetreeapis.com/calendars/${calendarId}/events/${eventId}`;
        
        const postData = JSON.stringify({
            data: {
                attributes: {
                    notes: notes
                }
            }
        });
        
        const options = {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Accept': 'application/vnd.timetree.v1+json',
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            }
        };
        
        const req = https.request(url, options, (res) => {
            let data = '';
            
            res.on('data', (chunk) => {
                data += chunk;
            });
            
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(data));
                } else {
                    reject(new Error(`TimeTree更新エラー: ${res.statusCode} - ${data}`));
                }
            });
        });
        
        req.on('error', (error) => {
            reject(error);
        });
        
        req.write(postData);
        req.end();
    });
}

// ==================== メイン処理 ====================
function formatWeatherMessage(weather) {
    const emoji = weather.rain > 0 ? '☔' : weather.temp > 25 ? '☀️' : weather.temp < 10 ? '❄️' : '⛅';
    const dateStr = weather.date.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' });
    
    return `\n\n--- 天気予報 (${dateStr}) ---\n${emoji} ${weather.description}\n🌡️ 気温: ${weather.temp}°C (${weather.tempMin}°C〜${weather.tempMax}°C)\n💧 湿度: ${weather.humidity}%\n${weather.rain > 0 ? `☔ 降水量: ${weather.rain}mm\n` : ''}`;
}

async function main() {
    console.log('🌤️  TimeTree天気情報自動追記スクリプト開始\n');
    
    // 設定チェック
    if (CONFIG.OPENWEATHER_API_KEY === 'YOUR_API_KEY_HERE') {
        console.error('❌ エラー: OpenWeatherMap APIキーを設定してください');
        console.error('  環境変数 OPENWEATHER_API_KEY を設定するか、コード内で設定してください');
        process.exit(1);
    }
    
    if (CONFIG.TIMETREE_ACCESS_TOKEN === 'YOUR_ACCESS_TOKEN_HERE') {
        console.error('❌ エラー: TimeTreeアクセストークンを設定してください');
        console.error('  環境変数 TIMETREE_ACCESS_TOKEN を設定するか、コード内で設定してください');
        process.exit(1);
    }
    
    try {
        // TimeTreeから予定を取得
        console.log('📅 TimeTreeから予定を取得中...');
        const startDate = new Date();
        const endDate = new Date();
        endDate.setDate(endDate.getDate() + CONFIG.DAYS_AHEAD);
        
        const events = await getTimeTreeEvents(
            CONFIG.TIMETREE_CALENDAR_ID,
            CONFIG.TIMETREE_ACCESS_TOKEN,
            startDate,
            endDate
        );
        
        console.log(`✓ ${events.length}件の予定を取得しました\n`);
        
        // 各予定に対して天気情報を追加
        for (const event of events) {
            const eventDate = new Date(event.attributes.start_at);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            // 過去の予定はスキップ
            if (eventDate < today) {
                continue;
            }
            
            // 既に天気情報が含まれている場合はスキップ（重複防止）
            if (event.attributes.notes && event.attributes.notes.includes('--- 天気予報')) {
                console.log(`⏭️  スキップ: ${event.attributes.title} (既に天気情報あり)`);
                continue;
            }
            
            try {
                console.log(`🌤️  天気情報を取得中: ${event.attributes.title} (${eventDate.toLocaleDateString('ja-JP')})`);
                
                // 予定の場所から位置情報を取得（簡易版：デフォルトの場所を使用）
                // TODO: 予定のメモや場所から位置情報を抽出する処理を追加可能
                const location = CONFIG.DEFAULT_LOCATION;
                
                const weather = await getWeatherForecast(location, eventDate);
                
                // 既存のメモに天気情報を追記
                const existingNotes = event.attributes.notes || '';
                const weatherMessage = formatWeatherMessage(weather);
                const newNotes = existingNotes + weatherMessage;
                
                // TimeTreeの予定を更新
                console.log(`📝 予定を更新中: ${event.attributes.title}`);
                await updateTimeTreeEvent(
                    CONFIG.TIMETREE_CALENDAR_ID,
                    event.id,
                    CONFIG.TIMETREE_ACCESS_TOKEN,
                    newNotes
                );
                
                console.log(`✓ 更新完了: ${event.attributes.title}\n`);
                
                // APIレート制限対策（1秒待機）
                await new Promise(resolve => setTimeout(resolve, 1000));
                
            } catch (error) {
                console.error(`❌ エラー (${event.attributes.title}):`, error.message);
            }
        }
        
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

module.exports = { main, getWeatherForecast, getTimeTreeEvents, updateTimeTreeEvent };


