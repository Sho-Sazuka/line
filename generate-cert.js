// 自己署名証明書を生成するスクリプト

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const KEY_PATH = './key.pem';
const CERT_PATH = './cert.pem';

console.log('🔐 自己署名証明書を生成します...\n');

// 既存の証明書があるか確認
if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
    console.log('⚠️  既に証明書が存在します:');
    console.log(`   ${KEY_PATH}`);
    console.log(`   ${CERT_PATH}`);
    console.log('\n上書きしますか？ (y/n)');
    // 自動で上書き（対話なし）
    console.log('自動で上書きします...\n');
}

try {
    // OpenSSLコマンドを実行
    const opensslCommand = `openssl req -x509 -newkey rsa:4096 -keyout "${KEY_PATH}" -out "${CERT_PATH}" -days 365 -nodes -subj "/C=JP/ST=Tokyo/L=Tokyo/O=Development/CN=localhost"`;
    
    console.log('OpenSSLで証明書を生成中...');
    execSync(opensslCommand, { stdio: 'inherit' });
    
    if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
        console.log('\n✅ 証明書の生成が完了しました！');
        console.log(`   キーファイル: ${KEY_PATH}`);
        console.log(`   証明書ファイル: ${CERT_PATH}`);
        console.log('\n次のコマンドでHTTPSサーバーを起動できます:');
        console.log('   npm run start:https');
    } else {
        throw new Error('証明書ファイルが生成されませんでした');
    }
} catch (error) {
    console.error('\n❌ エラー: OpenSSLが見つかりませんでした。');
    console.error('\n以下のいずれかの方法で証明書を生成してください:\n');
    
    console.log('方法1: OpenSSLをインストール');
    console.log('   Windows: https://slproweb.com/products/Win32OpenSSL.html');
    console.log('   または Chocolatey: choco install openssl\n');
    
    console.log('方法2: Node.jsパッケージを使用（推奨）');
    console.log('   npm install -g selfsigned');
    console.log('   その後、このスクリプトを再実行してください\n');
    
    console.log('方法3: 手動でOpenSSLコマンドを実行');
    console.log(`   openssl req -x509 -newkey rsa:4096 -keyout "${KEY_PATH}" -out "${CERT_PATH}" -days 365 -nodes`);
    console.log('   プロンプトが表示されたら、Enterキーを押してデフォルト値を使用\n');
    
    process.exit(1);
}



