// WebRTC シグナリングサーバー (HTTPS + WebSocket Secure)

const https = require('https');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const HTTPS_PORT = 8443;

// 証明書ファイルのパス（自己署名証明書を使用する場合）
const SSL_KEY_PATH = './key.pem';
const SSL_CERT_PATH = './cert.pem';

// 証明書の存在確認
if (!fs.existsSync(SSL_KEY_PATH) || !fs.existsSync(SSL_CERT_PATH)) {
    console.error('❌ エラー: SSL証明書が見つかりません');
    console.error('\n以下のコマンドで証明書を生成してください:');
    console.error('   npm run generate-cert:node  （推奨：Node.jsのみで生成）');
    console.error('   または');
    console.error('   npm run generate-cert       （OpenSSLが必要）');
    console.error('\n証明書を生成した後、再度このコマンドを実行してください。');
    process.exit(1);
}

const sslOptions = {
    key: fs.readFileSync(SSL_KEY_PATH),
    cert: fs.readFileSync(SSL_CERT_PATH)
};

// HTTPSサーバーの作成（HTMLファイルを配信）
const server = https.createServer(sslOptions, (req, res) => {
    let filePath = '.' + req.url;
    if (filePath === './') {
        filePath = './index.html';
    }

    // 証明書ファイルの配信（iPhoneでインストール用）
    if (req.url === '/cert.pem' || req.url === '/cert.crt') {
        if (fs.existsSync(CERT_PATH)) {
            res.writeHead(200, { 
                'Content-Type': 'application/x-x509-ca-cert',
                'Content-Disposition': 'attachment; filename="cert.crt"'
            });
            res.end(fs.readFileSync(CERT_PATH));
            return;
        }
    }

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
});

server.listen(HTTPS_PORT, () => {
    console.log(`HTTPSサーバーがポート ${HTTPS_PORT} で起動しました`);
    console.log(`ブラウザで https://localhost:${HTTPS_PORT} にアクセスしてください`);
    console.log('\n📱 iPhoneで証明書をインストールする場合:');
    console.log(`   https://[このPCのIPアドレス]:${HTTPS_PORT}/cert.pem にアクセス`);
    console.log('   証明書をダウンロードして、設定 > 一般 > VPNとデバイス管理 で信頼してください');
    console.log('\n⚠️  自己署名証明書のため、ブラウザで警告が表示されます。');
    console.log('   iPhoneでは証明書を手動で信頼する必要があります。');
});

// WebSocket Secureサーバーの作成（HTTPSサーバーにアタッチ）
const wss = new WebSocket.Server({ server: server });

// ルーム管理
const rooms = new Map();

console.log(`WebSocket SecureサーバーがHTTPSサーバーにアタッチされました`);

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

