import { describe, expect, it } from 'vitest';
import { HOME_TUNING } from './handheld/tuning';
import { SOUND_PAGES } from './soundTuning';

describe('소리 튜닝 페이지 (soundTuning.ts)', () => {
  it('모두 소리 탭의 페이지이고, 저장 파일에 값이 있다', () => {
    for (const id of Object.keys(SOUND_PAGES)) expect(HOME_TUNING.page(id).kind).toBe('sound');
    expect(HOME_TUNING.problems).toEqual([]);
  });

  it('길이·높이·빠르기의 아래쪽 범위는 0보다 크다 (Web Audio가 0초·0Hz를 받지 않는다)', () => {
    for (const [id, page] of Object.entries(SOUND_PAGES)) {
      for (const [key, param] of Object.entries(page.params)) {
        // 오르내리는 폭·셀 때 밝아짐은 0이어도 된다 (음높이·밝기가 그대로일 뿐이다)
        if (/Hz|초/.test(param.label ?? '') && key !== 'depth' && key !== 'windSwell') expect(param.min, `${id}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('의자는 어떤 값을 골라도 나기 시작하는 빠르기가 가장 큰 빠르기보다 느리다', () => {
    const { minSpeed, fullSpeed } = SOUND_PAGES.soundChair.params;
    expect(minSpeed.max).toBeLessThan(fullSpeed.min);
  });
});
