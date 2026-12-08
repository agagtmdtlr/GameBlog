// 문서 색인(docs/README.md) 검사 (테스트 프로젝트 `repo`). 색인은 세션마다 읽히므로 짧게 두고,
// 세부 요소는 분석 문서에 둔다. 큰 문서는 주제별로 나눠 필요한 부분만 읽히게 한다 (docs/README.md의 "색인 관리").
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const docs = fileURLToPath(new URL('../../docs/', import.meta.url));
const index = readFileSync(join(docs, 'README.md'), 'utf8');

/** 키워드 칸 길이 한도 (글자 수) */
const KEYWORD_LIMIT = 120;
/** 색인 파일 전체 크기 한도 (바이트). 지금 약 8KB */
const INDEX_BYTES_LIMIT = 14_000;
/** 문서 하나의 크기 한도 (바이트). 넘으면 주제별로 나눈다 (docs/README.md의 "색인 관리") */
const DOC_BYTES_LIMIT = 24_000;

/** 기능 표의 행: 머리가 `| 기능 | 키워드 |`인 표만 */
function featureRows(text) {
  const rows = [];
  let inTable = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('| 기능 | 키워드 |')) inTable = true;
    else if (!line.startsWith('|')) inTable = false;
    else if (inTable && !line.startsWith('|---')) {
      const [name, keywords] = line.split('|').slice(1, 3).map((cell) => cell.trim());
      rows.push({ name, keywords });
    }
  }
  return rows;
}

function linkTargets(text) {
  return [...text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map((match) => match[1]).filter((href) => !/^[a-z]+:/.test(href));
}

function markdownFiles(folder) {
  const path = join(docs, folder);
  return existsSync(path) ? readdirSync(path).filter((name) => name.endsWith('.md')).map((name) => `${folder}/${name}`) : [];
}

describe('문서 색인', () => {
  it(`색인 파일이 ${INDEX_BYTES_LIMIT}바이트를 넘지 않는다`, () => {
    expect(Buffer.byteLength(index)).toBeLessThanOrEqual(INDEX_BYTES_LIMIT);
  });

  it(`키워드 칸이 ${KEYWORD_LIMIT}자를 넘지 않는다 (세부 요소는 분석 문서에)`, () => {
    const rows = featureRows(index);
    expect(rows.length).toBeGreaterThan(0);
    const long = rows.filter(({ keywords }) => [...keywords].length > KEYWORD_LIMIT).map(({ name, keywords }) => `${name}: ${[...keywords].length}자`);
    expect(long).toEqual([]);
  });

  it('링크한 파일이 있다', () => {
    const missing = linkTargets(index).filter((href) => !existsSync(join(docs, href)));
    expect(missing).toEqual([]);
  });

  it('rules·analysis·plans의 모든 문서가 색인에 걸려 있다', () => {
    const linked = new Set(linkTargets(index).map((href) => relative(docs, join(docs, href)).replaceAll('\\', '/')));
    const files = ['rules', 'analysis', 'plans'].flatMap(markdownFiles);
    expect(files.filter((file) => !linked.has(file))).toEqual([]);
  });
});

/** docs 아래 모든 .md (docs 기준 경로). 랜딩 기록은 에이전트가 덧붙이는 표라 뺀다 */
function allDocs(folder = '') {
  return readdirSync(join(docs, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return allDocs(path);
    return entry.name.endsWith('.md') && path !== 'landing-log.md' ? [path] : [];
  });
}

describe('문서 크기와 나눈 문서', () => {
  it(`문서 하나가 ${DOC_BYTES_LIMIT}바이트를 넘지 않는다 (넘으면 analysis/<기능>/<주제>.md로 나눈다)`, () => {
    const big = allDocs()
      .map((file) => [file, Buffer.byteLength(readFileSync(join(docs, file), 'utf8'))])
      .filter(([, bytes]) => bytes > DOC_BYTES_LIMIT)
      .map(([file, bytes]) => `${file}: ${bytes}`);
    expect(big).toEqual([]);
  });

  it('나눈 문서(analysis/<기능>/)가 상위 문서 analysis/<기능>.md에 걸려 있다', () => {
    const orphans = allDocs()
      .filter((file) => /^analysis\/[^/]+\/[^/]+\.md$/.test(file))
      .filter((file) => {
        const [, feature, name] = file.split('/');
        const hub = join(docs, 'analysis', `${feature}.md`);
        return !existsSync(hub) || !linkTargets(readFileSync(hub, 'utf8')).includes(`${feature}/${name}`);
      });
    expect(orphans).toEqual([]);
  });

  it('모든 문서의 상대 링크 대상이 있다', () => {
    const missing = allDocs().flatMap((file) =>
      linkTargets(readFileSync(join(docs, file), 'utf8'))
        .filter((href) => !existsSync(join(docs, dirname(file), decodeURI(href))))
        .map((href) => `${file} → ${href}`),
    );
    expect(missing).toEqual([]);
  });
});
