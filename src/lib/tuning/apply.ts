/**
 * 값 묶음(저장 파일 꼴)을 튜닝에 넣는다. 편집기의 프리셋 불러오기·A/B 비교가 쓴다 (`editor/tools.ts`의 `applySnapshot`).
 */
import type { Tuning } from './tuning';

/**
 * 값 묶음을 튜닝에 넣는다. 모르는 페이지·키와 맞지 않는 값은 건너뛰고 그 수를 돌려준다.
 * `only`를 주면 그 페이지만 넣는다.
 */
export function applyValues(tuning: Tuning, file: unknown, only?: string): number {
  if (!file || typeof file !== 'object' || Array.isArray(file)) return 0;
  let skipped = 0;
  for (const [pageId, raw] of Object.entries(file as Record<string, unknown>)) {
    if (only !== undefined && pageId !== only) continue;
    const entries = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    if (!tuning.pageIds().includes(pageId)) {
      skipped += Object.keys(entries).length;
      continue;
    }
    for (const [key, value] of Object.entries(entries)) {
      if (!(key in tuning.page(pageId).params)) {
        skipped++;
        continue;
      }
      try {
        tuning.set(pageId, key, value);
      } catch {
        skipped++;
      }
    }
  }
  return skipped;
}
