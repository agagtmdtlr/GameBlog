/**
 * 오른쪽 모니터 화면 오른쪽 아래의 플레이 버튼 (docs/content/home/crtMonitor.md "플레이 버튼",
 * 2026-12-14 사용자 요청: "오른쪽 모니터 스크린 내 오른쪽 하단에 플레이 버튼을 만들고 이를 클릭시 콘텐츠로 진입하게 하자").
 * 미리 보기 위에 화면 그림의 한 부분으로 그려 CRT 무늬가 함께 입혀지고, 누르면 지금 콘텐츠로 들어간다.
 * 자리는 화면 비율(0~1)이라 화면 타깃 크기와 상관없다. three.js를 쓰지 않는다.
 */

/** 화면 비율로 잰 버튼 자리: 왼쪽 위 기준 (캔버스와 같은 방향) */
export const PLAY_BUTTON = {
  /** 오른쪽·아래 가장자리에서 띄운 몫 (CRT 가장자리 어둡기를 비킨다) */
  margin: 0.055,
  width: 0.22,
  height: 0.105,
};

/** 화면 비율 네모 (왼쪽 위 x·y, 캔버스 방향) */
export function playButtonRect(): { x: number; y: number; width: number; height: number } {
  const { margin, width, height } = PLAY_BUTTON;
  // 화면은 4:3이라 가로 여백을 세로 여백과 같은 픽셀이 되게 3/4을 곱한다
  return { x: 1 - margin * 0.75 - width, y: 1 - margin - height, width, height };
}

/** 화면 메시의 uv(u 왼쪽 → 오른쪽, v 아래 → 위)가 버튼 안인지. 누르기 쉽게 둘레를 `slack`만큼 넉넉히 본다 */
export function playButtonAt(u: number, v: number, slack = 0.012): boolean {
  const rect = playButtonRect();
  const y = 1 - v;
  return u >= rect.x - slack && u <= rect.x + rect.width + slack && y >= rect.y - slack && y <= rect.y + rect.height + slack;
}

/** 화면 캔버스에 버튼을 그린다: 어두운 반투명 알약, 크림색 테두리, 노란 세모와 PLAY 글자 */
export function drawPlayButton(context: CanvasRenderingContext2D, width: number, height: number): void {
  const rect = playButtonRect();
  const x = rect.x * width;
  const y = rect.y * height;
  const w = rect.width * width;
  const h = rect.height * height;
  const r = h / 2;
  context.save();
  context.beginPath();
  context.roundRect(x, y, w, h, r);
  context.fillStyle = 'rgb(18 16 24 / 0.72)';
  context.fill();
  context.lineWidth = Math.max(2, h * 0.07);
  context.strokeStyle = 'rgb(255 238 200 / 0.9)';
  context.stroke();
  // 세모
  const size = h * 0.42;
  const cx = x + r * 1.05;
  const cy = y + h / 2;
  context.beginPath();
  context.moveTo(cx - size * 0.4, cy - size / 2);
  context.lineTo(cx + size * 0.55, cy);
  context.lineTo(cx - size * 0.4, cy + size / 2);
  context.closePath();
  context.fillStyle = 'rgb(255 210 90)';
  context.fill();
  // 글자
  context.fillStyle = 'rgb(255 244 220)';
  context.font = `bold ${Math.round(h * 0.46)}px ui-monospace, "Courier New", monospace`;
  context.textBaseline = 'middle';
  context.textAlign = 'center';
  context.fillText('PLAY', x + r * 1.7 + (w - r * 1.7) / 2 - r * 0.15, cy + h * 0.03);
  context.restore();
}
