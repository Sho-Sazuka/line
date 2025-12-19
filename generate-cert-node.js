// Node.jsのみで自己署名証明書を生成するスクリプト（selfsignedパッケージを使用）

const fs = require('fs');
const path = require('path');

const KEY_PATH = './key.pem';
const CERT_PATH = './cert.pem';

console.log('🔐 Node.jsで自己署名証明書を生成します...\n');

// selfsignedパッケージがインストールされているか確認
let selfsigned;
try {
    selfsigned = require('selfsigned');
} catch (error) {
    console.error('❌ selfsignedパッケージが見つかりません。');
    console.error('\n以下のコマンドでインストールしてください:');
    console.error('   npm install selfsigned\n');
    process.exit(1);
}

// 既存の証明書があるか確認
if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
    console.log('⚠️  既に証明書が存在します。上書きします...\n');
}

try {
    // 証明書を生成（SANを含める - iPhone対応のため重要）
    const attrs = [{ name: 'commonName', value: 'localhost' }];
    const pems = selfsigned.generate(attrs, {
        keySize: 4096,
        days: 365,
        algorithm: 'sha256',
        extensions: [
            {
                name: 'subjectAltName',
                altNames: [
                    { type: 2, value: 'localhost' },      // DNS
                    { type: 2, value: '*.local' },        // DNS wildcard
                    { type: 7, ip: '127.0.0.1' },         // IP
                    { type: 7, ip: '::1' }                // IPv6
                ]
            }
        ]
    });

    // ファイルに保存
    fs.writeFileSync(KEY_PATH, pems.private);
    fs.writeFileSync(CERT_PATH, pems.cert);

    console.log('✅ 証明書の生成が完了しました！');
    console.log(`   キーファイル: ${KEY_PATH}`);
    console.log(`   証明書ファイル: ${CERT_PATH}`);
    console.log('\n次のコマンドでHTTPSサーバーを起動できます:');
    console.log('   npm run start:https');
    console.log('\n⚠️  自己署名証明書のため、ブラウザで警告が表示されます。');
    console.log('   「詳細」→「続行」で進んでください。');
} catch (error) {
    console.error('❌ 証明書の生成に失敗しました:', error.message);
    process.exit(1);
}

