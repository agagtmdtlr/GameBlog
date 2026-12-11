/**
 * 휴대용 게임기 화면(액정)에 맞춘 미리 보기 후처리. DOM 없이 계산하므로 테스트할 수 있다.
 *
 * 그림을 화면 해상도로 줄인 RGBA를 받아 밝기만 남기고, 밝기 폭을 넓힌 뒤(자동 레벨)
 * 앳킨슨 오차 확산으로 **어두운 픽셀(1)과 빈 픽셀(0)** 두 가지로만 나눈다. 빈 픽셀은 액정 바탕색이 비친다.
 */

/** 액정 해상도 (가로 × 세로 = 10 : 9) */
export const LCD_WIDTH = 160;
export const LCD_HEIGHT = 144;

/** 0~255 sRGB를 사람 눈에 맞춘 밝기(0~1)로 */
function luminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** 정렬된 값에서 비율 `p`(0~1) 자리 값 */
function percentile(sorted: Float32Array, p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
}

export interface DitherOptions {
  /** 밝기 폭을 정할 때 버리는 어두운 쪽·밝은 쪽 비율. 기본 0.02 */
  readonly clip?: number;
  /** 레벨을 맞춘 밝기에 거는 감마. 1보다 크면 어두운 픽셀이 늘어난다. 기본 1.1 */
  readonly gamma?: number;
}

/**
 * RGBA(`width × height × 4`)를 어두운 픽셀 1, 빈 픽셀 0인 마스크(`width × height`)로 바꾼다.
 * 투명한 픽셀은 빈 픽셀로 본다.
 */
export function ditherToLcd(rgba: ArrayLike<number>, width: number, height: number, options: DitherOptions = {}): Uint8Array {
  const count = width * height;
  const clip = options.clip ?? 0.02;
  const gamma = options.gamma ?? 1.1;

  const light = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const alpha = rgba[i * 4 + 3] / 255;
    light[i] = 1 - alpha + alpha * luminance(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  }

  // 자동 레벨: 흐릿한 그림도 화면 위에서 어두운 곳과 밝은 곳이 갈리게 한다.
  const sorted = Float32Array.from(light).sort();
  const low = percentile(sorted, clip);
  const high = percentile(sorted, 1 - clip);
  const span = high - low;
  for (let i = 0; i < count; i++) {
    const level = span > 1e-3 ? Math.min(1, Math.max(0, (light[i] - low) / span)) : light[i];
    light[i] = level ** gamma;
  }

  // 앳킨슨 오차 확산: 오차의 6/8만 이웃 여섯 칸에 나눠 대비가 또렷하다.
  const mask = new Uint8Array(count);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const value = light[i];
      const dark = value < 0.5;
      mask[i] = dark ? 1 : 0;
      const share = (value - (dark ? 0 : 1)) / 8;
      if (share === 0) continue;
      const spread = (dx: number, dy: number) => {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < width && ny < height) light[ny * width + nx] += share;
      };
      spread(1, 0);
      spread(2, 0);
      spread(-1, 1);
      spread(0, 1);
      spread(1, 1);
      spread(0, 2);
    }
  }
  return mask;
}

/**
 * 그림을 화면에 꽉 차게(`cover`) 놓을 때 그림에서 잘라 낼 영역.
 * 그림 가운데를 기준으로 자른다.
 */
export function coverCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = targetWidth / scale;
  const height = targetHeight / scale;
  return { x: (sourceWidth - width) / 2, y: (sourceHeight - height) / 2, width, height };
}
