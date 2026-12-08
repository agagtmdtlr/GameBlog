// 문서 색인(docs/README.md) 검사 (테스트 프로젝트 `repo`). 색인은 세션마다 읽히므로 짧게 두고,
// 세부 요소는 분석 문서에 둔다 (docs/README.md의 "색인 관리").
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const docs = fileURLToPath(new URL('../../docs/', import.meta.url));
const index = readFileSync(join(docs, 'README.md'), 'utf8');

/** 키워드 칸 길이 한도 (글자 수) */
const KEYWORD_LIMIT = 120;
/** 색인 파일 전체 크기 한도 (바이트). 지금 약 8KB */
const INDEX_BYTES_LIMIT = 14_000;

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
