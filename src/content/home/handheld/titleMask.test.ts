import { describe, expect, it } from 'vitest';
import { scissorBox } from './graphics/titleMask';

describe('제목 가림 그림의 가위 상자', () => {
  it('화면 uv 상자를 한 픽셀씩 넓힌 픽셀 상자로 바꾼다', () => {
    expect(scissorBox([0.25, 0.5, 0.5, 0.25], 100, 200)).toEqual([24, 99, 52, 52]);
  });

  it('버퍼 밖으로 나간 부분은 자른다', () => {
    expect(scissorBox([-0.1, 0.9, 1.2, 0.3], 100, 100)).toEqual([0, 89, 100, 11]);
  });

  it('버퍼 밖에만 있으면 빈 상자다', () => {
    expect(scissorBox([1.5, 0.2, 0.2, 0.2], 100, 100)[2]).toBe(0);
  });
});
