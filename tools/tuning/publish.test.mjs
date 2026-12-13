// 값 파일 바로 반영을 임시 저장소(원래 폴더 + 맨 원격 + 다른 사람 클론)에서 돌려 본다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stateDir, tryLock } from '../git/state.mjs';
import { catchUpMain } from '../git/task.mjs';
import { CONTENTS_FILE, bumpUpdated, contentIdsOf, pendingValueFiles, publishMessage, publishValues, updatedStamp } from './publish.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'publish-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const other = join(base, 'other');
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const read = (root, file) => readFileSync(join(root, file), 'utf8');
const pushFromOther = (file, text) => {
  git(['pull', '-q', '--ff-only'], other);
  write(other, file, text);
  git(['add', '--', file], other);
  git(['commit', '-q', '-m', `other ${file}`], other);
  git(['push', '-q', 'origin', 'main'], other);
};
const TUNING = 'src/content/meadow/tuning.json';
const LAYOUT = 'src/content/home/handheld/layout.json';
const values = (n) => `${JSON.stringify({ grass: { height: n } }, null, 2)}\n`;
const CONTENTS = `{
  "title": "Game Blog",
  "contents": [
    {
      "title": "초원",
      "added": "2026-11-25",
      "updated": "2026-12-02T19:15",
      "preview": { "image": "preview/meadow" },
      "open": { "content": "meadow" }
    },
    {
      "title": "구체",
      "added": "2026-12-04",
      "updated": "2026-12-05T09:45",
      "open": { "content": "spheres" }
    }
  ]
}
`;
const NOW = new Date(2026, 11, 12, 16, 5);
const layout = (x) => `${JSON.stringify({ version: 1, objects: [{ id: 'a', kind: 'k', space: 'desk', transform: [x, 0, 0, 1] }] }, null, 2)}\n`;

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  for (const root of [mainRoot]) {
    git(['config', 'user.name', 'test'], root);
    git(['config', 'user.email', 'test@example.invalid'], root);
    git(['config', 'core.autocrlf', 'false'], root);
  }
  write(mainRoot, TUNING, values(1));
  write(mainRoot, LAYOUT, layout(1));
  write(mainRoot, 'src/lib/x.ts', 'one\n');
  write(mainRoot, CONTENTS_FILE, CONTENTS);
  git(['add', '--', 'src']);
  git(['commit', '-q', '-m', 'init']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
  git(['clone', '-q', '-c', 'core.autocrlf=false', remote, other], base);
  git(['config', 'user.name', 'other'], other);
  git(['config', 'user.email', 'other@example.invalid'], other);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('값 파일 바로 반영', { timeout: 60_000 }, () => {
  it('커밋 메시지에 콘텐츠 이름과 파일을 적는다', () => {
    expect(publishMessage([TUNING, LAYOUT])).toBe(`Update meadow, home/handheld values from the editor\n\n- ${TUNING}\n- ${LAYOUT}`);
  });

  it('콘텐츠 값이면 contents.json에서 그 항목의 updated만 고친다 (메인 페이지는 목록에 없다)', () => {
    expect(contentIdsOf([TUNING, LAYOUT, 'src/content/spheres/layout.json'])).toEqual(['meadow', 'spheres']);
    // 구체 들판 안의 홀로그램 들판은 콘텐츠 id가 holo다
    expect(contentIdsOf(['src/content/spheres/holo/tuning.json'])).toEqual(['holo']);
    expect(updatedStamp(NOW)).toBe('2026-12-12T16:05');
    const out = bumpUpdated(CONTENTS, ['spheres'], '2026-12-12T16:05');
    expect(out).toBe(CONTENTS.replace('2026-12-05T09:45', '2026-12-12T16:05'));
    expect(bumpUpdated(CONTENTS, ['nothing'], 'x')).toBe(CONTENTS);
  });

  it('값 파일만 골라 origin/main 위에 커밋하고 push한다. 다른 변경은 그대로 남는다', () => {
    pushFromOther('src/lib/y.ts', 'from other\n');
    write(mainRoot, TUNING, values(2));
    write(mainRoot, 'src/lib/x.ts', 'local work\n');
    expect(pendingValueFiles(mainRoot)).toEqual([TUNING]);

    const result = publishValues(mainRoot, { now: NOW });
    expect(result.files).toEqual([TUNING, CONTENTS_FILE]);
    expect(git(['rev-parse', 'main'])).toBe(result.commit);
    expect(git(['rev-parse', 'main'], remote)).toBe(result.commit);
    expect(git(['diff', '--name-only', `${result.commit}~1`, result.commit]).split('\n')).toEqual([CONTENTS_FILE, TUNING]);
    expect(read(mainRoot, CONTENTS_FILE)).toBe(CONTENTS.replace('2026-12-02T19:15', '2026-12-12T16:05'));
    expect(git(['show', `${result.commit}:${TUNING}`])).toBe(values(2).trim());
    // 다른 사람의 커밋 위에 있고, 원래 폴더에도 그 파일이 들어왔다
    expect(read(mainRoot, 'src/lib/y.ts')).toBe('from other\n');
    expect(git(['status', '--porcelain', '--untracked-files=no'])).toBe('M src/lib/x.ts');
    expect(pendingValueFiles(mainRoot)).toEqual([]);
    write(mainRoot, 'src/lib/x.ts', 'one\n');
  });

  it('반영할 것이 없으면 아무것도 하지 않는다', () => {
    const before = git(['rev-parse', 'main']);
    expect(publishValues(mainRoot)).toEqual({ commit: null, files: [] });
    expect(git(['rev-parse', 'main'])).toBe(before);
  });

  it('편집기를 연 뒤 같은 파일이 다른 곳에서 바뀌었으면 덮지 않는다', () => {
    pushFromOther(LAYOUT, layout(5));
    write(mainRoot, LAYOUT, layout(3));
    const before = git(['rev-parse', 'origin/main'], other);
    expect(() => publishValues(mainRoot)).toThrow(expect.objectContaining({ reason: 'conflict' }));
    expect(git(['rev-parse', 'main'], remote)).toBe(before);
    expect(read(mainRoot, LAYOUT)).toBe(layout(3));
    git(['checkout', '-q', '--', LAYOUT]);
  });

  it('JSON이 깨졌으면 반영하지 않는다', () => {
    write(mainRoot, TUNING, '{ broken');
    expect(() => publishValues(mainRoot)).toThrow(expect.objectContaining({ reason: 'invalid' }));
    git(['checkout', '-q', '--', TUNING]);
  });

  it('랜딩 잠금이 잡혀 있으면 기다리라고 한다', () => {
    write(mainRoot, TUNING, values(9));
    const lock = tryLock(join(stateDir(mainRoot), 'lock'), { branch: 'feature/x' });
    try {
      expect(() => publishValues(mainRoot)).toThrow(expect.objectContaining({ reason: 'busy' }));
    } finally {
      lock.release();
    }
    expect(publishValues(mainRoot).files).toEqual([TUNING, CONTENTS_FILE]);
    expect(git(['status', '--porcelain', '--untracked-files=no'])).toBe('');
  });

  it('랜딩 에이전트의 빨리 감기는 반영 안 한 값 파일과 겹치면 덮지 않고 멈춘다', () => {
    pushFromOther(LAYOUT, layout(7));
    git(['fetch', '-q', 'origin']);
    write(mainRoot, LAYOUT, layout(8));
    expect(() => catchUpMain(mainRoot)).toThrow(/반영 안 한 변경.*layout\.json/);
    expect(read(mainRoot, LAYOUT)).toBe(layout(8));
    git(['checkout', '-q', '--', LAYOUT]);
    write(mainRoot, TUNING, values(11));
    expect(catchUpMain(mainRoot)).toBe(git(['rev-parse', 'origin/main']));
    expect(read(mainRoot, LAYOUT)).toBe(layout(7));
    expect(read(mainRoot, TUNING)).toBe(values(11));
    git(['checkout', '-q', '--', TUNING]);
  });
});
