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

const root = fileURLToPath(new URL('../../', import.meta.url));

/** docs 밖에서 문서를 거는 파일 (저장소 기준 경로): 소개, 작업 지침, 리소스 안내, 프로젝트 스킬 */
function outsideDocs() {
  const skills = join(root, '.claude/skills');
  const skillFiles = existsSync(skills)
    ? readdirSync(skills).map((name) => `.claude/skills/${name}/SKILL.md`).filter((file) => existsSync(join(root, file)))
    : [];
  return ['README.md', 'README.en.md', 'CLAUDE.md', 'assets/README.md', ...skillFiles].filter((file) => existsSync(join(root, file)));
}

/** 코드 주석이 문서 절을 가리키는 파일 (저장소 기준 경로) */
function codeFiles(folder) {
  return readdirSync(join(root, folder), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.(ts|mjs|js|glsl)$/.test(entry.name))
    .map((entry) => relative(root, join(entry.parentPath ?? entry.path, entry.name)).replaceAll('\\', '/'));
}

/** 문서 안 절의 이름들: 제목과 굵은 글씨로 시작하는 문단 (`**이름**`, `- **이름:**`) */
function sectionNames(file) {
  const text = readFileSync(file, 'utf8');
  const headings = [...text.matchAll(/^#+\s+(.+)$/gm)].map((match) => match[1]);
  const bold = [...text.matchAll(/\*\*([^*\n]+)\*\*/g)].map((match) => match[1]);
  return [...headings, ...bold];
}

/** 나눈 문서까지 합친 절 이름 (analysis/<기능>.md면 analysis/<기능>/*.md도) */
function sectionsWithSplits(file) {
  const split = file.replace(/\.md$/, '');
  const parts = existsSync(split) && !split.endsWith('docs') ? readdirSync(split).filter((name) => name.endsWith('.md')).map((name) => join(split, name)) : [];
  return [file, ...parts].flatMap(sectionNames);
}

/** 문서의 `[이름.md](경로)의 "절"`과 주석의 `docs/` 경로 뒤 큰따옴표 절 이름을 찾아 [가리키는 파일 절대 경로, 절 이름] */
function sectionRefs(file, text) {
  const refs = [];
  for (const match of text.matchAll(/\]\(([^)#\s]+\.md)\)의 "([^"\n]+)"/g)) refs.push([join(dirname(file), decodeURI(match[1])), match[2]]);
  for (const match of text.matchAll(/(?<![\w/.])((?:docs\/)[\w/.-]+\.md|CLAUDE\.md) "([^"\n]+)"/g)) refs.push([join(root, match[1]), match[2]]);
  return refs;
}

describe('docs 밖 문서와 절 참조', () => {
  it('docs 밖 문서(README·CLAUDE.md·assets/README·스킬)의 상대 링크 대상이 있다', () => {
    const missing = outsideDocs().flatMap((file) =>
      linkTargets(readFileSync(join(root, file), 'utf8'))
        .filter((href) => !existsSync(join(root, dirname(file), decodeURI(href))))
        .map((href) => `${file} → ${href}`),
    );
    expect(missing).toEqual([]);
  });

  it('프로젝트 스킬이 분석 문서에 링크로 걸려 있다', () => {
    const linked = allDocs()
      .flatMap((file) => linkTargets(readFileSync(join(docs, file), 'utf8')).map((href) => join(docs, dirname(file), decodeURI(href))))
      .map((path) => relative(root, path).replaceAll('\\', '/'));
    const skills = outsideDocs().filter((file) => file.startsWith('.claude/skills/'));
    expect(skills.filter((file) => !linked.includes(file))).toEqual([]);
  });

  it('`문서.md "절 이름"` 참조가 가리키는 절이 있다 (제목이나 굵은 글씨 문단, 나눈 문서 포함)', () => {
    const sources = [
      ...allDocs().map((file) => join(docs, file)),
      ...outsideDocs().map((file) => join(root, file)),
      ...['src', 'tools'].flatMap(codeFiles).map((file) => join(root, file)),
    ];
    const missing = sources.flatMap((source) =>
      sectionRefs(source, readFileSync(source, 'utf8'))
        .filter(([target, name]) => {
          if (!existsSync(target)) return true;
          const wanted = name.replace(/\s*\(.*\)$/, '').trim();
          return !sectionsWithSplits(target).some((section) => section.includes(wanted));
        })
        .map(([target, name]) => `${relative(root, source)} → ${relative(root, target)} "${name}"`),
    );
    expect(missing).toEqual([]);
  });
});
