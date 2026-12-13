import { describe, expect, it } from 'vitest';
import { conflictRanking, hotspotNotes, hotspotOf } from './hotspots.mjs';

describe('핫스팟', () => {
  it('실제 충돌 기록의 자리를 핫스팟으로 본다', () => {
    expect(hotspotOf('docs/README.md')?.name).toBe('문서 색인·홈 문서');
    expect(hotspotOf('docs/content/home/desk.md')?.name).toBe('문서 색인·홈 문서');
    expect(hotspotOf('src/content/home/contents.json')?.name).toBe('콘텐츠 목록');
    expect(hotspotOf('src/content/home/handheld/deskLayout.ts')?.name).toBe('휴대 게임기');
    expect(hotspotOf('src/content/meadow/tuning.json')?.name).toBe('값 파일');
    expect(hotspotOf('src/content/meadow/grass.ts')).toBeNull();
    expect(hotspotOf('docs/content/meadow.md')).toBeNull();
  });

  it('덧붙이기만 해야 할 문서를 고쳤는지, 같은 곳을 고치는 진행 중 작업을 알린다', () => {
    const notes = hotspotNotes({
      files: ['docs/README.md', 'docs/rules.md', 'src/content/home/handheld/a.ts', 'src/content/pond/a.ts'],
      removedLines: (file) => (file === 'docs/rules.md' ? 2 : 0),
      others: [{ branch: 'feature/desk', files: ['src/content/home/handheld/b.ts'] }, { branch: 'feature/pond', files: ['src/content/pond/a.ts'] }],
    });
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/^핫스팟\(문서 색인·홈 문서\): docs\/README\.md, docs\/rules\.md\. .*있던 줄을 고쳤습니다: docs\/rules\.md$/);
    expect(notes[1]).toMatch(/^핫스팟\(휴대 게임기\): .*같은 곳을 고치는 진행 중 작업: feature\/desk /);
    expect(hotspotNotes({ files: ['src/content/pond/a.ts'] })).toEqual([]);
  });

  it('sync 충돌과 랜딩 충돌을 모아 순위를 낸다', () => {
    const conflictsLog = '2026-12-13T00:00:00Z feature/a sync docs/README.md src/x.ts\n2026-12-13T01:00:00Z feature/b sync docs/README.md\n';
    expect(conflictRanking({ conflictsLog, entries: [{ files: ['src/x.ts', 'src/x.ts'] }, {}] })).toEqual([['src/x.ts', 3], ['docs/README.md', 2]]);
  });
});
