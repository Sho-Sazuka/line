// WebRTC シグナリングサーバー (HTTPS + WebSocket Secure) - Let's Encrypt証明書対応版

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const HTTPS_PORT = 443;  // 標準HTTPSポート
const HTTP_PORT = 80;     // Let's Encrypt検証用

// Let's Encrypt証明書のパス（環境変数で指定可能）
const SSL_KEY_PATH = process.env.SSL_KEY_PATH || '/etc/letsencrypt/live/[YOUR_DOMAIN]/privkey.pem';
const SSL_CERT_PATH = process.env.SSL_CERT_PATH || '/etc/letsencrypt/live/[YOUR_DOMAIN]/fullchain.pem';

// 証明書の存在確認
if (!fs.existsSync(SSL_KEY_PATH) || !fs.existsSync(SSL_CERT_PATH)) {
    console.error('❌ エラー: SSL証明書が見つかりません');
    console.error(`   キーファイル: ${SSL_KEY_PATH}`);
    console.error(`   証明書ファイル: ${SSL_CERT_PATH}`);
    console.error('\n環境変数でパスを指定できます:');
    console.error('   SSL_KEY_PATH=/path/to/privkey.pem SSL_CERT_PATH=/path/to/fullchain.pem npm run start:https:le');
    console.error('\nまたは、server-https-letsencrypt.js の SSL_KEY_PATH と SSL_CERT_PATH を編集してください。');
    process.exit(1);
}

const sslOptions = {
    key: fs.readFileSync(SSL_KEY_PATH),
    cert: fs.readFileSync(SSL_CERT_PATH)
};

// ファイル配信関数
function serveFile(req, res, filePath) {
    const extname = String(path.extname(filePath)).toLowerCase();
    const mimeTypes = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.wav': 'audio/wav',
        '.mp4': 'video/mp4',
        '.woff': 'application/font-woff',
        '.ttf': 'application/font-ttf',
        '.eot': 'application/vnd.ms-fontobject',
        '.otf': 'application/font-otf',
        '.wasm': 'application/wasm',
        '.pem': 'application/x-x509-ca-cert',
        '.crt': 'application/x-x509-ca-cert'
    };

    const contentType = mimeTypes[extname] || 'application/octet-stream';

    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end('<h1>404 - File Not Found</h1>', 'utf-8');
            } else {
                res.writeHead(500);
                res.end(`Server Error: ${error.code}`, 'utf-8');
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
}

// HTTPSサーバーの作成
const httpsServer = https.createServer(sslOptions, (req, res) => {
    let filePath = '.' + req.url;
    if (filePath === './') {
        filePath = './index.html';
    }

    serveFile(req, res, filePath);
});

// HTTPサーバーの作成（Let's Encrypt検証用、リダイレクト用）
const httpServer = http.createServer((req, res) => {
    // Let's Encryptの検証パス（.well-known/acme-challenge/）はそのまま通す
    if (req.url.startsWith('/.well-known/acme-challenge/')) {
        serveFile(req, res, '.' + req.url);
        return;
    }
    
    // その他はHTTPSにリダイレクト
    const host = req.headers.host || 'localhost';
    res.writeHead(301, { 'Location': `https://${host}${req.url}` });
    res.end();
});

httpsServer.listen(HTTPS_PORT, () => {
    console.log(`✅ HTTPSサーバーがポート ${HTTPS_PORT} で起動しました`);
    console.log(`   ブラウザで https://[YOUR_DOMAIN] にアクセスしてください`);
    console.log(`   証明書: ${SSL_CERT_PATH}`);
});

httpServer.listen(HTTP_PORT, () => {
    console.log(`✅ HTTPサーバーがポート ${HTTP_PORT} で起動しました（リダイレクト用）`);
});

// WebSocket Secureサーバーの作成（HTTPSサーバーにアタッチ）
const wss = new WebSocket.Server({ server: httpsServer });

// ルーム管理
const rooms = new Map();

console.log(`✅ WebSocket SecureサーバーがHTTPSサーバーにアタッチされました`);

wss.on('connection', (ws) => {
    let currentRoom = null;
    let isInitiator = false;

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message.toString());
            
            switch (data.type) {
                case 'join':
                    handleJoin(ws, data.room);
                    break;
                    
                case 'offer':
                case 'answer':
                case 'ice-candidate':
                    broadcastToOthers(ws, data, currentRoom);
                    break;
                    
                case 'leave':
                    handleLeave(ws, currentRoom);
                    break;
            }
        } catch (error) {
            console.error('メッセージ処理エラー:', error);
        }
    });

    ws.on('close', () => {
        if (currentRoom) {
            handleLeave(ws, currentRoom);
        }
    });

    function handleJoin(ws, roomId) {
        if (currentRoom) {
            handleLeave(ws, currentRoom);
        }

        currentRoom = roomId;

        if (!rooms.has(roomId)) {
            rooms.set(roomId, []);
        }

        const room = rooms.get(roomId);
        isInitiator = room.length === 0;
        room.push(ws);

        ws.send(JSON.stringify({
            type: 'room-joined',
            isInitiator: isInitiator,
            room: roomId
        }));

        if (!isInitiator && room.length > 1) {
            room.forEach(client => {
                if (client !== ws && client.readyState === WebSocket.OPEN) {
                    client.send(JSON.stringify({
                        type: 'user-joined',
                        room: roomId
                    }));
                }
            });
        }

        console.log(`ユーザーがルーム "${roomId}" に参加しました (${room.length}人)`);
    }

    function broadcastToOthers(sender, data, roomId) {
        if (!roomId || !rooms.has(roomId)) {
            return;
        }

        const room = rooms.get(roomId);
        room.forEach(client => {
            if (client !== sender && client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify(data));
            }
        });
    }

    function handleLeave(ws, roomId) {
        if (!roomId || !rooms.has(roomId)) {
            return;
        }

        const room = rooms.get(roomId);
        const index = room.indexOf(ws);
        if (index > -1) {
            room.splice(index, 1);
        }

        room.forEach(client => {
            if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                    type: 'user-left',
                    room: roomId
                }));
            }
        });

        if (room.length === 0) {
            rooms.delete(roomId);
        }

        console.log(`ユーザーがルーム "${roomId}" から退出しました (残り${room.length}人)`);
    }
});

wss.on('error', (error) => {
    console.error('WebSocketサーバーエラー:', error);
});



