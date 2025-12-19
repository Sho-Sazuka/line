# Route53でドメインを設定する方法

## 概要

Route53で管理しているドメインのサブドメインを作成し、プライベートIPアドレス（172.20.10.14）にAレコードで紐づける方法です。

## DNS解決について

**質問**: プライベートIPアドレスでも同じネットワーク内のノード同士ならRoute53のDNS（インターネット上のDNS）でも解決できる？

**答え**: **はい、解決できます！**

### 動作の仕組み

1. **DNSクエリ**: iPhoneがRoute53のDNSサーバー（インターネット上）に問い合わせ
   - iPhone → インターネット → Route53 DNSサーバー
2. **DNS応答**: Route53がプライベートIPアドレス（172.20.10.14）を返す
   - Route53 → インターネット → iPhone
3. **直接接続**: iPhoneは同じネットワーク内なので、172.20.10.14に直接接続
   - iPhone → ローカルネットワーク → 172.20.10.14（このPC）
4. **通信**: すべての通信はローカルネットワーク内で完結

### 重要なポイント

- ✅ **DNSクエリ**: インターネット経由（Route53に問い合わせ）
- ✅ **実際の通信**: ローカルネットワーク内（プライベートIPに直接接続）
- ✅ **同じネットワーク内のデバイス同士なら正常に動作**
- ✅ **Route53はプライベートIPアドレスをAレコードに設定可能**

### 注意事項

- プライベートIPアドレス（172.20.10.14）は同じネットワーク内からのみアクセス可能
- インターネット経由ではアクセスできません（これは正常な動作です）
- 同じWi-Fiネットワーク内のiPhone同士なら問題なく動作します

## Route53での設定手順

### 1. Route53でAレコードを作成

1. **AWSコンソール**にログイン
2. **Route53** → **ホストゾーン**を選択
3. ドメインを選択
4. **レコードを作成**をクリック
5. 以下の設定:
   - **レコード名**: `webrtc` または任意のサブドメイン名
   - **レコードタイプ**: `A`
   - **値**: `172.20.10.14`
   - **TTL**: `300`（5分）
6. **レコードを作成**をクリック

### 2. ドメインの確認

設定後、以下のコマンドで確認できます：

```bash
# DNS解決の確認
nslookup webrtc.yourdomain.com
# または
dig webrtc.yourdomain.com
```

`172.20.10.14` が返されれば成功です。

## HTTPS証明書の取得

Route53のドメインを使用する場合、**正式なSSL証明書**が必要です。

### 方法1: Let's Encrypt（無料・推奨）

Let's Encryptで無料のSSL証明書を取得できます。

#### 前提条件

- ドメインがRoute53で管理されている
- このPCがインターネットに接続されている
- ポート80と443が開いている（証明書の検証用）

#### セットアップ手順

1. **Certbotをインストール**:
   ```bash
   # Windowsの場合、WSLまたはLinux環境が必要
   # または、certbotをNode.jsで実装
   ```

2. **証明書を取得**:
   ```bash
   certbot certonly --standalone -d webrtc.yourdomain.com
   ```

3. **証明書ファイルの場所**:
   - `/etc/letsencrypt/live/webrtc.yourdomain.com/fullchain.pem`
   - `/etc/letsencrypt/live/webrtc.yourdomain.com/privkey.pem`

### 方法2: AWS Certificate Manager (ACM)

AWS Certificate Managerで証明書を取得し、ロードバランサー経由で使用することもできますが、この場合は直接このPCには適用できません。

### 方法3: 自己署名証明書（開発用）

開発環境では、自己署名証明書でも動作しますが、iPhoneで手動で信頼する必要があります。

## サーバーの設定

### HTTPSサーバーで正式な証明書を使用

`server-https.js`を修正して、Let's Encryptの証明書を使用します：

```javascript
const sslOptions = {
    key: fs.readFileSync('/etc/letsencrypt/live/webrtc.yourdomain.com/privkey.pem'),
    cert: fs.readFileSync('/etc/letsencrypt/live/webrtc.yourdomain.com/fullchain.pem')
};
```

### ポートの設定

- **HTTP**: ポート80（Let's Encryptの検証用）
- **HTTPS**: ポート443（標準ポート）

## ファイアウォールの設定

以下のポートを開く必要があります：

- **ポート80**: HTTP（Let's Encryptの検証用）
- **ポート443**: HTTPS
- **ポート8080**: HTTP（開発用、オプション）
- **ポート8443**: HTTPS（開発用、オプション）

## テスト手順

1. **DNS解決の確認**:
   ```bash
   nslookup webrtc.yourdomain.com
   ```

2. **ブラウザでアクセス**:
   - `https://webrtc.yourdomain.com`
   - 証明書の警告が表示されないことを確認

3. **iPhoneからアクセス**:
   - Safariで `https://webrtc.yourdomain.com` にアクセス
   - 証明書の警告が表示されないことを確認

## トラブルシューティング

### DNSが解決しない

- Route53の設定が反映されるまで数分かかる場合があります
- TTLを短く設定すると、変更が早く反映されます

### 証明書のエラー

- Let's Encryptの証明書が正しくインストールされているか確認
- 証明書のパスが正しいか確認
- 証明書の有効期限を確認

### 接続できない

- ファイアウォールの設定を確認
- プライベートIPアドレス（172.20.10.14）にアクセスできるか確認
- 同じネットワーク内にいるか確認

