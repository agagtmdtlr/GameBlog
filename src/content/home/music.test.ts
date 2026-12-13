import { describe, expect, it } from 'vitest';
import { assetEntryOf } from '../../lib/assets/assetUrl';
import { CREDITS } from './credits';
import { CROSSFADE_S, audible, crossfadeDue } from './music';

describe('메인 페이지 배경 음악 (music.ts)', () => {
  it('켰고, 덮이지 않았고, 탭이 보일 때만 들린다', () => {
    expect(audible({ wanted: true, covered: false, hidden: false })).toBe(true);
    expect(audible({ wanted: false, covered: false, hidden: false })).toBe(false);
    expect(audible({ wanted: true, covered: true, hidden: false })).toBe(false);
    expect(audible({ wanted: true, covered: false, hidden: true })).toBe(false);
  });

  it('곡 끝 CROSSFADE_S 전부터 다음 반복으로 넘긴다', () => {
    const duration = 170;
    expect(crossfadeDue(0, duration)).toBe(false);
    expect(crossfadeDue(duration - CROSSFADE_S - 0.1, duration)).toBe(false);
    expect(crossfadeDue(duration - CROSSFADE_S, duration)).toBe(true);
    // 길이를 아직 모르거나 너무 짧으면 넘기지 않는다
    expect(crossfadeDue(10, Number.NaN)).toBe(false);
    expect(crossfadeDue(10, Number.POSITIVE_INFINITY)).toBe(false);
    expect(crossfadeDue(5, CROSSFADE_S * 1.5)).toBe(false);
  });

  it('곡은 소리 리소스이고 저작물 목록에 출처가 있다', () => {
    expect(assetEntryOf('handheld/lofi')).toBeTruthy();
    expect(CREDITS.some((credit) => credit.usedAs === 'handheld/lofi')).toBe(true);
  });
});
