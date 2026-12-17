/** 액정 그림: 네 단계 초록으로 그린 새싹. 풀밭과 같은 색이라 화면이 풀밭의 조각처럼 보인다 */
const TONES = ['#b7e36a', '#7fc241', '#3f8a3c', '#1e4a33'] as const;

/** 한 글자가 액정 칸 하나 (0~3: 밝음~어두움) */
const SPROUT = [
  '....................',
  '....................',
  '.....33.......33....',
  '....3223.....3223...',
  '...322223...322223..',
  '...322113...311223..',
  '...322113...311223..',
  '....32213..31223....',
  '.....3323..3233.....',
  '.......33333........',
  '.........33.........',
  '.........33.........',
  '.........33.........',
  '........3333........',
  '..33333333333333333.',
  '..32222222222222223.',
  '...322122221222223..',
  '....3333333333333...',
] as const;

export function createLcdCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const cell = 24;
  canvas.width = 20 * cell;
  canvas.height = 18 * cell;
  const g = canvas.getContext('2d')!;
  g.fillStyle = TONES[0];
  g.fillRect(0, 0, canvas.width, canvas.height);
  SPROUT.forEach((row, y) => {
    for (let x = 0; x < 20; x++) {
      if (row[x] === '.') continue;
      g.fillStyle = TONES[Number(row[x])];
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  });
  // 액정 칸 사이 옅은 줄
  g.fillStyle = 'rgba(30, 74, 51, 0.1)';
  for (let x = 0; x < canvas.width; x += cell) g.fillRect(x, 0, 2, canvas.height);
  for (let y = 0; y < canvas.height; y += cell) g.fillRect(0, y, canvas.width, 2);
  return canvas;
}
