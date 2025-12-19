// WebRTC クライアント実装

const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const startBtn = document.getElementById('startBtn');
const callBtn = document.getElementById('callBtn');
const hangupBtn = document.getElementById('hangupBtn');
const joinBtn = document.getElementById('joinBtn');
const roomIdInput = document.getElementById('roomId');
const statusDiv = document.getElementById('status');
const debugInfo = document.getElementById('debugInfo');
const debugText = document.getElementById('debugText');

let localStream = null;
let peerConnection = null;
let socket = null;
let isInitiator = false;

// WebSocketサーバーへの接続
// HTTPSの場合はwss://、HTTPの場合はws://を使用
// 同じホスト名とポートを使用（HTTPサーバーにアタッチされているため）
const WS_PROTOCOL = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const WS_URL = `${WS_PROTOCOL}//${window.location.hostname}${window.location.port ? ':' + window.location.port : ''}`;

// ステータス更新
function updateStatus(message, className) {
    statusDiv.textContent = message;
    statusDiv.className = `status ${className}`;
}

// デバッグ情報の更新
function updateDebugInfo(info) {
    if (debugInfo && debugText) {
        debugText.textContent = info;
        debugInfo.style.display = 'block';
    }
    console.log('デバッグ:', info);
}

// カメラとマイクの取得
async function startLocalVideo() {
    try {
        // mediaDevices APIの存在確認
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('このブラウザはgetUserMedia APIをサポートしていません');
        }

        // HTTPSチェック（Safariの場合）
        if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
            const useHTTPS = confirm(
                '⚠️ セキュリティのため、HTTPS接続が必要です。\n\n' +
                '現在HTTPで接続していますが、Safariではカメラとマイクにアクセスできません。\n\n' +
                'HTTPSサーバーを使用してください（npm run start:https）\n\n' +
                'それでも続行しますか？'
            );
            if (!useHTTPS) {
                return;
            }
        }

        updateStatus('カメラとマイクへのアクセスをリクエスト中...', 'connecting');
        updateDebugInfo('getUserMediaを呼び出し中...');

        // まず基本的な設定で試す
        let constraints = {
            video: { 
                width: { ideal: 1280 },
                height: { ideal: 720 },
                facingMode: 'user'
            },
            audio: true
        };

        try {
            updateDebugInfo('ビデオ+オーディオで取得を試行中...');
            localStream = await navigator.mediaDevices.getUserMedia(constraints);
            updateDebugInfo('✓ ビデオ+オーディオ取得成功');
        } catch (err) {
            // ビデオのみで再試行
            console.warn('ビデオ+オーディオの取得に失敗、ビデオのみで再試行:', err);
            updateDebugInfo(`ビデオ+オーディオ失敗: ${err.name}, ビデオのみで再試行...`);
            constraints = { 
                video: { 
                    width: { ideal: 640 },
                    height: { ideal: 480 },
                    facingMode: 'user'
                }, 
                audio: false 
            };
            localStream = await navigator.mediaDevices.getUserMedia(constraints);
            updateDebugInfo('✓ ビデオのみ取得成功');
        }
        
        localVideo.srcObject = localStream;
        updateStatus('カメラが有効になりました', 'connected');
        callBtn.disabled = false;
        startBtn.disabled = true;
        
        console.log('メディアストリーム取得成功:', localStream.getTracks().map(t => t.kind));
    } catch (error) {
        console.error('カメラの取得に失敗しました:', error);
        
        let errorMessage = 'カメラとマイクへのアクセスに失敗しました\n\n';
        
        if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
            errorMessage += '❌ アクセスが拒否されました\n';
            errorMessage += 'ブラウザの設定でカメラとマイクへのアクセスを許可してください。\n\n';
            errorMessage += 'Safariの場合:\n';
            errorMessage += '設定 > Safari > カメラ/マイクの許可を確認';
        } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
            errorMessage += '❌ カメラまたはマイクが見つかりません\n';
            errorMessage += 'デバイスが接続されているか確認してください';
        } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
            errorMessage += '❌ カメラまたはマイクが使用中です\n';
            errorMessage += '他のアプリケーションで使用されていないか確認してください';
        } else if (error.name === 'OverconstrainedError' || error.name === 'ConstraintNotSatisfiedError') {
            errorMessage += '❌ 要求された設定がサポートされていません\n';
            errorMessage += 'より低い解像度で再試行します';
        } else if (error.message.includes('getUserMedia')) {
            errorMessage += '❌ このブラウザはgetUserMedia APIをサポートしていません\n';
            errorMessage += '最新のブラウザ（Chrome、Firefox、Safari）を使用してください';
        } else {
            errorMessage += `❌ エラー: ${error.name}\n`;
            errorMessage += error.message || '不明なエラーが発生しました';
        }

        // HTTPSでない場合の追加メッセージ
        if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
            errorMessage += '\n\n⚠️ 重要: SafariではHTTPS接続が必要です';
            errorMessage += '\nHTTPSサーバーを使用してください（npm run start:https）';
        }

        updateStatus('カメラの取得に失敗しました', 'disconnected');
        alert(errorMessage);
        
        // ボタンの状態をリセット
        startBtn.disabled = false;
    }
}

// RTCPeerConnectionの作成
function createPeerConnection() {
    const configuration = {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
        ]
    };

    peerConnection = new RTCPeerConnection(configuration);

    // ローカルストリームを追加
    localStream.getTracks().forEach(track => {
        peerConnection.addTrack(track, localStream);
    });

    // リモートストリームの受信
    peerConnection.ontrack = (event) => {
        remoteVideo.srcObject = event.streams[0];
        updateStatus('接続が確立されました', 'connected');
    };

    // ICE候補の処理
    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            socket.send(JSON.stringify({
                type: 'ice-candidate',
                candidate: event.candidate,
                room: roomIdInput.value
            }));
        }
    };

    // 接続状態の監視
    peerConnection.onconnectionstatechange = () => {
        console.log('接続状態:', peerConnection.connectionState);
        if (peerConnection.connectionState === 'connected') {
            updateStatus('接続が確立されました', 'connected');
        } else if (peerConnection.connectionState === 'disconnected' || 
                   peerConnection.connectionState === 'failed') {
            updateStatus('接続が切断されました', 'disconnected');
        }
    };
}

// オファーの作成と送信
async function createOffer() {
    createPeerConnection();
    
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    
    socket.send(JSON.stringify({
        type: 'offer',
        offer: offer,
        room: roomIdInput.value
    }));
    
    updateStatus('オファーを送信しました...', 'connecting');
}

// アンサーの作成と送信
async function createAnswer(offer) {
    createPeerConnection();
    
    await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    
    socket.send(JSON.stringify({
        type: 'answer',
        answer: answer,
        room: roomIdInput.value
    }));
    
    updateStatus('アンサーを送信しました...', 'connecting');
}

// WebSocketメッセージの処理
function handleSocketMessage(message) {
    const data = JSON.parse(message.data);
    
    switch (data.type) {
        case 'room-joined':
            updateStatus('ルームに参加しました', 'connected');
            if (data.isInitiator) {
                isInitiator = true;
                updateStatus('他の参加者を待っています...', 'connecting');
            }
            break;
            
        case 'user-joined':
            if (isInitiator && localStream) {
                createOffer();
            }
            break;
            
        case 'offer':
            if (!isInitiator) {
                createAnswer(data.offer);
            }
            break;
            
        case 'answer':
            if (isInitiator) {
                peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
            }
            break;
            
        case 'ice-candidate':
            if (peerConnection) {
                peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
            }
            break;
            
        case 'user-left':
            updateStatus('相手が退出しました', 'disconnected');
            if (peerConnection) {
                peerConnection.close();
                peerConnection = null;
            }
            remoteVideo.srcObject = null;
            break;
    }
}

// ルームへの参加
function joinRoom() {
    const roomId = roomIdInput.value.trim();
    if (!roomId) {
        alert('ルームIDを入力してください');
        return;
    }

    if (socket && socket.readyState === WebSocket.OPEN) {
        socket.close();
    }

    socket = new WebSocket(WS_URL);
    
    socket.onopen = () => {
        updateStatus('サーバーに接続中...', 'connecting');
        socket.send(JSON.stringify({
            type: 'join',
            room: roomId
        }));
    };

    socket.onmessage = handleSocketMessage;

    socket.onerror = (error) => {
        console.error('WebSocketエラー:', error);
        updateStatus('サーバー接続エラー', 'disconnected');
    };

    socket.onclose = () => {
        updateStatus('サーバーから切断されました', 'disconnected');
    };

    joinBtn.disabled = true;
    roomIdInput.disabled = true;
}

// 通話の開始
async function startCall() {
    if (!localStream) {
        await startLocalVideo();
    }
    
    if (isInitiator) {
        createOffer();
    }
    
    callBtn.disabled = true;
    hangupBtn.disabled = false;
}

// 通話の終了
function hangup() {
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
        localVideo.srcObject = null;
    }
    
    remoteVideo.srcObject = null;
    
    if (socket) {
        socket.send(JSON.stringify({
            type: 'leave',
            room: roomIdInput.value
        }));
    }
    
    updateStatus('通話を終了しました', 'disconnected');
    callBtn.disabled = false;
    hangupBtn.disabled = true;
    startBtn.disabled = false;
    isInitiator = false;
}

// ページ読み込み時のチェック
window.addEventListener('load', () => {
    const isHTTPS = window.location.protocol === 'https:';
    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const userAgent = navigator.userAgent;
    const isSafari = /^((?!chrome|android).)*safari/i.test(userAgent);
    
    let debugInfo = `プロトコル: ${window.location.protocol}\n`;
    debugInfo += `ホスト: ${window.location.hostname}\n`;
    debugInfo += `ブラウザ: ${isSafari ? 'Safari' : 'その他'}\n`;
    debugInfo += `getUserMedia: ${navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? '利用可能' : '利用不可'}\n`;
    
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!isHTTPS && !isLocalhost) {
            updateStatus('⚠️ HTTPS接続が必要です（Safari）', 'disconnected');
            debugInfo += '⚠️ HTTPS接続が必要です';
        } else {
            updateStatus('⚠️ このブラウザはgetUserMediaをサポートしていません', 'disconnected');
            debugInfo += '⚠️ getUserMedia APIが利用できません';
        }
    } else if (!isHTTPS && !isLocalhost && isSafari) {
        updateStatus('⚠️ SafariではHTTPS接続が必要です', 'disconnected');
        debugInfo += '⚠️ SafariではHTTPS接続が必要です';
    } else {
        debugInfo += '✓ 準備完了';
    }
    
    updateDebugInfo(debugInfo);
});

// イベントリスナーの設定
startBtn.addEventListener('click', startLocalVideo);
callBtn.addEventListener('click', startCall);
hangupBtn.addEventListener('click', hangup);
joinBtn.addEventListener('click', joinRoom);

// ページを離れる際のクリーンアップ
window.addEventListener('beforeunload', () => {
    if (peerConnection) {
        peerConnection.close();
    }
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }
    if (socket) {
        socket.close();
    }
});

