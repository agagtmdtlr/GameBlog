/**
 * 창빛 가림 그림을 GPU에서 그린다 (`windowLight.ts`, 그리기는 `../../shaders/windowMask.ts`, 2026-12-14 사용자 요청: 휴대폰에서 가지·천을 함께 꺼야 프레임이 돌아왔다.
 * 둘 다 이 그림을 다시 그리게 하는데, 캔버스 2D로 1024² 흐림 필터를 돌리고 4MB를 GPU로 다시 올리던 것을 렌더 타깃에서 바로 그린다).
 *
 * 1. 그늘 층: 흰 바탕에 커튼 띠(덮어 칠하기)와 잎·가지(곱하기)를 삼각형으로 그린다 (`ShadowTriangles`, 자리는 클립 좌표 xy).
 * 2. 가로 가우스 흐림 → 3. 세로 가우스 흐림에 창 구멍 그림(`hole`, 처음 한 번만 올린 캔버스)을 곱해 결과 타깃에 낸다.
 * 결과 타깃의 텍스처가 책상 재질·먼지·빛줄기가 읽는 가림 그림이다. v는 위가 1이라 뒤집힌 캔버스 텍스처(`flipY`)와 같은 자리다.
 */

/** 그늘 층 삼각형: 정점마다 클립 xy와 칠(0 어두움 ~ 1 밝음). 앞 `curtain`개 정점은 덮어 칠하고, 나머지는 곱해 칠한다 */
export interface ShadowTriangles {
  readonly positions: Float32Array;
  readonly shades: Float32Array;
  readonly curtain: number;
  readonly count: number;
}

/** 표준편차 `sigma`(픽셀) 가우스 무게: 가운데부터 한쪽 몫 (합이 1이 되게 양쪽을 센다) */
export function gaussianWeights(sigma: number): number[] {
  const taps = Math.max(1, Math.ceil(sigma * 3)) + 1;
  const raw = Array.from({ length: taps }, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  const total = raw.reduce((sum, w, i) => sum + (i === 0 ? w : 2 * w), 0);
  return raw.map((w) => w / total);
}
