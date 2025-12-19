// WebRTC シグナリングサーバー (HTTP + WebSocket)

const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const HTTP_PORT = 8080;

// HTTPサーバーの作成（HTMLファイルを配信）
const server = http.createServer((req, res) => {
    let filePath = '.' + req.url;
    if (filePath === './') {
        filePath = './index.html';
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
        '.wasm': 'application/wasm'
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

// WebSocketサーバーの作成（HTTPサーバーにアタッチ - ngrok対応のため）
const wss = new WebSocket.Server({ server: server });

server.listen(HTTP_PORT, () => {
    console.log(`HTTPサーバーがポート ${HTTP_PORT} で起動しました`);
    console.log(`ブラウザで http://localhost:${HTTP_PORT} にアクセスしてください`);
    console.log(`\n📱 ngrokを使用する場合:`);
    console.log(`   ngrok http ${HTTP_PORT}`);
    console.log(`   表示されたHTTPS URLを使用（証明書不要）`);
});

// ルーム管理
const rooms = new Map();

console.log(`WebSocketサーバーがHTTPサーバーにアタッチされました`);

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
        // 既存のルームから退出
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

        // 参加確認を送信
        ws.send(JSON.stringify({
            type: 'room-joined',
            isInitiator: isInitiator,
            room: roomId
        }));

        // 既存の参加者に通知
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

        // 他の参加者に通知
        room.forEach(client => {
            if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                    type: 'user-left',
                    room: roomId
                }));
            }
        });

        // ルームが空になったら削除
        if (room.length === 0) {
            rooms.delete(roomId);
        }

        console.log(`ユーザーがルーム "${roomId}" から退出しました (残り${room.length}人)`);
    }
});

// エラーハンドリング
wss.on('error', (error) => {
    console.error('WebSocketサーバーエラー:', error);
});

