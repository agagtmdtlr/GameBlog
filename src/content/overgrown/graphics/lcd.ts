import { COLUMNS, ROWS, type PlantToy } from '../objects/plantToy';

/** 액정 네 단계 초록 (밝음~어두움). 풀밭과 같은 색이라 화면이 풀밭의 조각처럼 보인다 */
const TONES = ['#b7e36a', '#7fc241', '#3f8a3c', '#1e4a33'] as const;
const CELL = 24;

export function createLcdCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * CELL;
  canvas.height = ROWS * CELL;
  return canvas;
}

/** 화분 놀이의 지금 그림을 액정에 그린다. 밤이면 밝기가 뒤집힌다 */
export function paintLcd(canvas: HTMLCanvasElement, toy: PlantToy): void {
  const g = canvas.getContext('2d')!;
  toy.cells().forEach((tone, i) => {
    g.fillStyle = TONES[toy.night ? 3 - tone : tone];
    g.fillRect((i % COLUMNS) * CELL, Math.floor(i / COLUMNS) * CELL, CELL, CELL);
  });
  // 액정 칸 사이 옅은 줄
  g.fillStyle = 'rgba(30, 74, 51, 0.1)';
  for (let x = 0; x < canvas.width; x += CELL) g.fillRect(x, 0, 2, canvas.height);
  for (let y = 0; y < canvas.height; y += CELL) g.fillRect(0, y, canvas.width, 2);
}
