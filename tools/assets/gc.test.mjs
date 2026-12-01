import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectReferences, gcCandidates, referencedFiles } from './gc.mjs';
import { parseListObjects } from './r2.mjs';

const DAY = 24 * 60 * 60 * 1000;
const manifestText = (files) =>
  JSON.stringify({ version: 1, baseUrl: '', assets: Object.fromEntries(files.map((file, i) => [`a${i}`, { file, bytes: 1, kind: 'texture' }])), sources: {} });

// git을 여러 번 띄우므로 전체 테스트가 함께 돌 때 기본 5초를 넘을 수 있다.
describe('버린 파일 정리', { timeout: 30_000 }, () => {
  it('목록들이 가리키는 파일을 모은다 (초안과 깨진 글은 건너뛴다)', () => {
    const files = referencedFiles([
      manifestText(['a.png']),
      JSON.stringify({ assets: { d: { draft: true, kind: 'texture', ext: 'png' } }, sources: { s: { file: 's.blend', bytes: 1, name: 's.blend' } } }),
      '{ 깨진 글',
    ]);
    expect([...files].sort()).toEqual(['a.png', 's.blend']);
  });

  it('가리키는 목록이 없고 오래된 객체만 후보다', () => {
    const now = 100 * DAY;
    const objects = [
      { key: 'kept.png', size: 1, lastModified: 0 },
      { key: 'old.png', size: 2, lastModified: now - 31 * DAY },
      { key: 'new.png', size: 3, lastModified: now - 2 * DAY },
    ];
    expect(gcCandidates(objects, new Set(['kept.png']), { now, maxAgeMs: 30 * DAY }).map((o) => o.key)).toEqual(['old.png']);
  });

  it('모든 브랜치의 옛 목록과 워크트리의 커밋 안 한 목록을 남긴다', () => {
    const root = mkdtempSync(join(tmpdir(), 'gameblog-gc-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, stdio: 'ignore' });
    const write = (dir, files) => {
      mkdirSync(join(dir, 'assets'), { recursive: true });
      writeFileSync(join(dir, 'assets', 'manifest.json'), manifestText(files));
    };
    git('init', '-q', '-b', 'main');
    write(root, ['v1.png']);
    git('add', '.');
    git('commit', '-q', '-m', 'v1');
    write(root, ['v2.png']);
    git('commit', '-q', '-am', 'v2');
    git('checkout', '-q', '-b', 'side');
    write(root, ['side.png']);
    git('commit', '-q', '-am', 'side');
    git('checkout', '-q', 'main');
    const tree = join(mkdtempSync(join(tmpdir(), 'gameblog-gc-wt-')), 'wt');
    git('worktree', 'add', '-q', tree, '-b', 'wip');
    write(tree, ['uncommitted.png']);
    expect([...collectReferences(root)].sort()).toEqual(['side.png', 'uncommitted.png', 'v1.png', 'v2.png']);
  });

  it('ListObjectsV2 응답을 읽는다', () => {
    const xml = `<?xml version="1.0"?><ListBucketResult><IsTruncated>true</IsTruncated>
      <Contents><Key>a&amp;b.png</Key><LastModified>2026-12-01T00:00:00.000Z</LastModified><Size>12</Size></Contents>
      <Contents><Key>c.glb</Key><LastModified>2026-11-01T00:00:00.000Z</LastModified><Size>3</Size></Contents>
      <NextContinuationToken>next==</NextContinuationToken></ListBucketResult>`;
    expect(parseListObjects(xml)).toEqual({
      objects: [
        { key: 'a&b.png', size: 12, lastModified: Date.parse('2026-12-01T00:00:00.000Z') },
        { key: 'c.glb', size: 3, lastModified: Date.parse('2026-11-01T00:00:00.000Z') },
      ],
      nextToken: 'next==',
    });
    expect(parseListObjects('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>').nextToken).toBe('');
  });
});
