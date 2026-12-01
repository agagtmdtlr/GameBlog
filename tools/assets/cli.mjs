// 리소스 명령: npm run assets:add | assets:push | assets:pull | assets:check
// 사용법과 원리는 assets/README.md, docs/plans/assetStore.md에 있다.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  CACHE_DIR, ID_PATTERN, IMMUTABLE_CACHE, assetEntry, contentTypeOf, readManifest, sha256, sourceEntry, writeManifest,
} from './manifest.mjs';
import { createR2, r2Config } from './r2.mjs';

/** check가 CORS를 확인할 때 쓰는 출처 (배포 페이지) */
const PAGE_ORIGIN = 'https://agagtmdtlr.github.io';

const cacheFile = (file) => new URL(file, CACHE_DIR);
const sectionOf = (source) => (source ? 'sources' : 'assets');

function bucketFor(config, source) {
  if (!source) return config.bucket;
  if (!config.sourceBucket) throw new Error('키 파일에 R2_SOURCE_BUCKET(원본 파일 버킷)이 없습니다');
  return config.sourceBucket;
}

/** 공개 리소스는 오래 캐시하고, 원본은 내려받을 때 원래 이름이 되게 한다. */
function uploadHeaders(entry, source) {
  return source
    ? { 'Content-Type': contentTypeOf(entry.file), 'Content-Disposition': `attachment; filename="${entry.name}"` }
    : { 'Content-Type': contentTypeOf(entry.file), 'Cache-Control': IMMUTABLE_CACHE };
}

async function upload(r2, bucket, entry, source) {
  if (await r2.exists(bucket, entry.file)) return false;
  await r2.put(bucket, entry.file, readFileSync(cacheFile(entry.file)), uploadHeaders(entry, source));
  return true;
}

async function add(id, path, source) {
  if (!id || !path) throw new Error('사용법: npm run assets:add -- <이름> <파일> [--source]');
  if (!ID_PATTERN.test(id)) throw new Error(`${id}: 이름은 영문 소문자·숫자·-·/만 씁니다 (예: character, preview/meadow)`);
  const bytes = readFileSync(path);
  const entry = source ? sourceEntry(bytes, path) : assetEntry(bytes, path);
  const config = r2Config();

  mkdirSync(CACHE_DIR, { recursive: true });
  copyFileSync(path, cacheFile(entry.file));

  const uploaded = await upload(createR2(config), bucketFor(config, source), entry, source);

  const manifest = readManifest();
  const previous = manifest[sectionOf(source)][id];
  manifest[sectionOf(source)][id] = entry;
  writeManifest(manifest);
  console.log(`${sectionOf(source)}.${id} → ${entry.file} (${entry.bytes} B)${uploaded ? ', 올림' : ', 이미 있음'}${previous && previous.file !== entry.file ? `, 이전 ${previous.file}` : ''}`);
}

async function push() {
  const manifest = readManifest();
  const config = r2Config();
  const r2 = createR2(config);
  let count = 0;
  for (const source of [false, true]) {
    const entries = Object.entries(manifest[sectionOf(source)]);
    if (entries.length === 0) continue;
    const bucket = bucketFor(config, source);
    for (const [id, entry] of entries) {
      if (!existsSync(cacheFile(entry.file))) {
        console.warn(`${id}: .assets/에 ${entry.file}가 없어 건너뜀`);
        continue;
      }
      if (await upload(r2, bucket, entry, source)) {
        console.log(`${id} → ${bucket}/${entry.file} 올림`);
        count++;
      }
    }
  }
  console.log(`올린 파일 ${count}개`);
}

/** 받은 바이트가 목록의 해시와 같은지 확인하고 캐시에 쓴다. */
function storeVerified(entry, bytes) {
  if (`${sha256(bytes)}.${entry.file.split('.').pop()}` !== entry.file) throw new Error(`${entry.file}: 받은 내용의 해시가 다릅니다`);
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cacheFile(entry.file), bytes);
}

/** 원본을 편집할 수 있게 원래 이름으로 꺼내 두는 곳: .assets/sources/<이름>/<원래 파일 이름> */
const sourceCopy = (id, entry) => new URL(`sources/${id}/${entry.name}`, CACHE_DIR);

async function pull(source) {
  const manifest = readManifest();
  const entries = Object.entries(manifest[sectionOf(source)]);
  const missing = entries.filter(([, entry]) => !existsSync(cacheFile(entry.file)));

  if (source) {
    // 원본은 공개 주소가 없어 키로 받는다.
    if (missing.length > 0) {
      const config = r2Config();
      const r2 = createR2(config);
      for (const [, entry] of missing) storeVerified(entry, await r2.get(bucketFor(config, true), entry.file));
    }
    for (const [id, entry] of entries) {
      const copy = sourceCopy(id, entry);
      mkdirSync(new URL('.', copy), { recursive: true });
      copyFileSync(cacheFile(entry.file), copy);
      console.log(`${id} → ${fileURLToPath(copy)}`);
    }
    return;
  }
  if (missing.length === 0) return console.log('받을 파일이 없습니다');
  if (!manifest.baseUrl) throw new Error('assets/manifest.json의 baseUrl(공개 주소)이 비어 있습니다');
  for (const [id, entry] of missing) {
    const response = await fetch(manifest.baseUrl + entry.file);
    if (!response.ok) throw new Error(`${id}: ${response.status} ${response.statusText}`);
    storeVerified(entry, new Uint8Array(await response.arrayBuffer()));
    console.log(`${id} → .assets/${entry.file}`);
  }
}

async function check() {
  const manifest = readManifest();
  if (!manifest.baseUrl) throw new Error('assets/manifest.json의 baseUrl(공개 주소)이 비어 있습니다');
  const problems = [];
  for (const [id, entry] of Object.entries(manifest.assets)) {
    const response = await fetch(manifest.baseUrl + entry.file, { method: 'HEAD', headers: { Origin: PAGE_ORIGIN } });
    const header = (name) => response.headers.get(name) ?? '';
    if (!response.ok) {
      problems.push(`${id}: ${response.status}`);
      continue;
    }
    if (header('content-length') && Number(header('content-length')) !== entry.bytes) problems.push(`${id}: 크기가 목록과 다릅니다`);
    if (!['*', PAGE_ORIGIN].includes(header('access-control-allow-origin'))) problems.push(`${id}: CORS 허용 헤더가 없습니다 (버킷 CORS 정책)`);
    if (!header('cache-control').includes('immutable')) problems.push(`${id}: Cache-Control에 immutable이 없습니다`);
    if (header('content-type') !== contentTypeOf(entry.file)) problems.push(`${id}: Content-Type이 ${header('content-type')}입니다`);
  }
  if (problems.length > 0) throw new Error(`확인 실패:\n- ${problems.join('\n- ')}`);
  console.log(`리소스 ${Object.keys(manifest.assets).length}개 확인`);
}

async function main(argv) {
  const source = argv.includes('--source');
  const [command, ...args] = argv.filter((arg) => arg !== '--source');
  switch (command) {
    case 'add': return add(args[0], args[1] && resolve(args[1]), source);
    case 'push': return push();
    case 'pull': return pull(source);
    case 'check': return check();
    default: throw new Error('명령: add <이름> <파일> [--source] | push | pull [--source] | check');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
