// 리소스 목록(assets/manifest.json)의 형식과 해시 이름. cli.mjs, vitePlugin.mjs, src/lib/assets/가 함께 따른다.
// 구조는 docs/analysis/assets.md, 편집 과정은 docs/plans/assetEditing.md에 있다.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

export const MANIFEST_VERSION = 1;
export const MANIFEST_URL = new URL('../../assets/manifest.json', import.meta.url);
/** 개발 서버가 리소스를 내주는 경로 `/__assets/<이름>.<확장자>` (src/lib/assets/assetUrl.ts와 같아야 한다) */
export const DEV_PREFIX = '/__assets/';

/** 리소스 이름: 영문 소문자·숫자·`-`, `/`로 묶을 수 있다. 예: `character`, `preview/meadow` */
export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
/** 저장소의 파일 이름: `<SHA-256 16진수 64자>.<확장자>` */
export const FILE_PATTERN = /^[0-9a-f]{64}\.[a-z0-9]+$/;

/** 확장자 → [종류, Content-Type]. 목록에 없는 확장자는 실행 리소스로 올리지 않는다. */
export const FILE_TYPES = {
  png: ['texture', 'image/png'],
  jpg: ['texture', 'image/jpeg'],
  jpeg: ['texture', 'image/jpeg'],
  webp: ['texture', 'image/webp'],
  avif: ['texture', 'image/avif'],
  gif: ['texture', 'image/gif'],
  svg: ['texture', 'image/svg+xml'],
  ktx2: ['texture', 'image/ktx2'],
  hdr: ['texture', 'image/vnd.radiance'],
  exr: ['texture', 'image/x-exr'],
  glb: ['model', 'model/gltf-binary'],
  gltf: ['model', 'model/gltf+json'],
  bin: ['model', 'application/octet-stream'],
  mp4: ['video', 'video/mp4'],
  webm: ['video', 'video/webm'],
  mp3: ['audio', 'audio/mpeg'],
  ogg: ['audio', 'audio/ogg'],
  wav: ['audio', 'audio/wav'],
};

/** 원본 파일(공개하지 않는 버킷)은 확장자를 가리지 않는다. */
export const SOURCE_CONTENT_TYPE = 'application/octet-stream';

/** 공개 리소스에 붙이는 캐시 헤더. 해시 이름이라 내용이 바뀌지 않는다. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

export function extensionOf(path) {
  const match = /\.([A-Za-z0-9]+)$/.exec(path);
  return match ? match[1].toLowerCase() : '';
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 파일 내용과 원래 이름으로 저장소 파일 이름을 만든다. */
export function hashedFileName(bytes, originalName) {
  const ext = extensionOf(originalName);
  if (!ext) throw new Error(`${originalName}: 확장자가 없습니다`);
  return `${sha256(bytes)}.${ext}`;
}

/** 실행 리소스 하나의 목록 항목을 만든다. */
export function assetEntry(bytes, originalName) {
  const ext = extensionOf(originalName);
  const type = FILE_TYPES[ext];
  if (!type) throw new Error(`${originalName}: 실행 리소스로 쓸 수 없는 확장자입니다 (${Object.keys(FILE_TYPES).join(', ')})`);
  return { file: hashedFileName(bytes, originalName), bytes: bytes.length, kind: type[0] };
}

/** 원본 파일 하나의 목록 항목을 만든다. 원래 이름을 남겨 내려받을 때 되살린다. */
export function sourceEntry(bytes, originalName) {
  return { file: hashedFileName(bytes, originalName), bytes: bytes.length, name: originalName.split(/[\\/]/).pop() };
}

/**
 * 초안 항목: 아직 올리지 않은 새 리소스. 로컬 시험 자리(`.assets/local/`)의 파일로만 개발 서버에서 보인다.
 * 테스트(`repo`)와 `assets:check`가 남은 초안을 막아 확정 전에는 병합·배포되지 않는다 (docs/plans/assetEditing.md E2).
 */
export function draftEntry(originalName) {
  const ext = extensionOf(originalName);
  const type = FILE_TYPES[ext];
  if (!type) throw new Error(`${originalName}: 실행 리소스로 쓸 수 없는 확장자입니다 (${Object.keys(FILE_TYPES).join(', ')})`);
  return { draft: true, kind: type[0], ext };
}

export const isDraft = (entry) => entry?.draft === true;

/** 실행 리소스 항목의 확장자 (초안은 `ext`, 아니면 파일 이름의 확장자) */
export const entryExtension = (entry) => (isDraft(entry) ? entry.ext : extensionOf(entry.file));

export function contentTypeOf(file) {
  return FILE_TYPES[extensionOf(file)]?.[1] ?? SOURCE_CONTENT_TYPE;
}

/** 목록 형식을 검사한다. 틀린 곳을 모두 모아 던진다. */
export function validateManifest(manifest) {
  const problems = [];
  if (manifest?.version !== MANIFEST_VERSION) problems.push(`version이 ${MANIFEST_VERSION}이 아닙니다`);
  if (typeof manifest?.baseUrl !== 'string' || (manifest.baseUrl !== '' && !/^https:\/\/[^/]+\/(?:.*\/)?$/.test(manifest.baseUrl))) {
    problems.push('baseUrl은 빈 문자열이거나 `/`로 끝나는 https 주소여야 합니다');
  }
  for (const section of ['assets', 'sources']) {
    const entries = manifest?.[section];
    if (typeof entries !== 'object' || entries === null || Array.isArray(entries)) {
      problems.push(`${section}가 객체가 아닙니다`);
      continue;
    }
    for (const [id, entry] of Object.entries(entries)) {
      const where = `${section}.${id}`;
      if (!ID_PATTERN.test(id)) problems.push(`${where}: 이름은 영문 소문자·숫자·-·/만 씁니다`);
      if (section === 'assets' && isDraft(entry)) {
        const type = FILE_TYPES[entry.ext];
        if (!type) problems.push(`${where}: 초안의 ext가 실행 리소스 확장자가 아닙니다`);
        else if (entry.kind !== type[0]) problems.push(`${where}: kind가 ${type[0]}이어야 합니다`);
        continue;
      }
      if (!FILE_PATTERN.test(entry?.file ?? '')) problems.push(`${where}: file이 <해시>.<확장자>가 아닙니다`);
      if (!Number.isInteger(entry?.bytes) || entry.bytes < 0) problems.push(`${where}: bytes가 0 이상의 정수가 아닙니다`);
      if (section === 'assets') {
        const type = FILE_TYPES[extensionOf(entry?.file ?? '')];
        if (!type) problems.push(`${where}: 실행 리소스로 쓸 수 없는 확장자입니다`);
        else if (entry.kind !== type[0]) problems.push(`${where}: kind가 ${type[0]}이어야 합니다`);
      } else if (typeof entry?.name !== 'string' || entry.name === '') {
        problems.push(`${where}: name(원래 파일 이름)이 없습니다`);
      }
    }
  }
  if (problems.length > 0) throw new Error(`assets/manifest.json:\n- ${problems.join('\n- ')}`);
  return manifest;
}

export function readManifest(url = MANIFEST_URL) {
  return validateManifest(JSON.parse(readFileSync(url, 'utf8')));
}

/** 초안 이름들 */
export const draftIds = (manifest) => Object.entries(manifest.assets).filter(([, entry]) => isDraft(entry)).map(([id]) => id);

/** 목록 글. 이름 순으로 정렬한다 (병합할 때 충돌이 덜 나게). */
export function formatManifest(manifest) {
  const sorted = (entries) => Object.fromEntries(Object.entries(entries).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const out = { ...manifest, assets: sorted(manifest.assets), sources: sorted(manifest.sources) };
  return `${JSON.stringify(out, null, 2)}\n`;
}

export function writeManifest(manifest, url = MANIFEST_URL) {
  validateManifest(manifest);
  writeFileSync(url, formatManifest(manifest));
}
