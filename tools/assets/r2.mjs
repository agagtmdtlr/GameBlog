// Cloudflare R2(S3 호환 API) 올리기·확인·내려받기. 키는 저장소 폴더의 .env.local에만 둔다 (docs/plans/assetStore.md "8").
import { AwsClient } from 'aws4fetch';

const REQUIRED = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];

/** .env.local을 읽어 R2 설정을 돌려준다. 원본 버킷(`R2_SOURCE_BUCKET`)은 원본 파일을 다룰 때만 필요하다. */
export function r2Config(envFile = new URL('../../.env.local', import.meta.url)) {
  try {
    process.loadEnvFile(envFile);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`.env.local에 ${missing.join(', ')}가 없습니다. docs/plans/assetStore.md의 "8. 사용자가 준비할 것"을 봅니다.`);
  }
  return {
    accountId: process.env.R2_ACCOUNT_ID,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    bucket: process.env.R2_BUCKET,
    sourceBucket: process.env.R2_SOURCE_BUCKET ?? '',
  };
}

export function createR2(config) {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
  const endpoint = `https://${config.accountId}.r2.cloudflarestorage.com`;
  const objectUrl = (bucket, key) => `${endpoint}/${encodeURIComponent(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`;

  return {
    /** 객체가 있으면 true */
    async exists(bucket, key) {
      const response = await client.fetch(objectUrl(bucket, key), { method: 'HEAD' });
      if (response.status === 404) return false;
      if (!response.ok) throw new Error(`HEAD ${bucket}/${key}: ${response.status} ${response.statusText}`);
      return true;
    },
    async put(bucket, key, bytes, headers) {
      const response = await client.fetch(objectUrl(bucket, key), { method: 'PUT', body: bytes, headers });
      if (!response.ok) throw new Error(`PUT ${bucket}/${key}: ${response.status} ${await response.text()}`);
    },
    async get(bucket, key) {
      const response = await client.fetch(objectUrl(bucket, key));
      if (!response.ok) throw new Error(`GET ${bucket}/${key}: ${response.status} ${response.statusText}`);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}
