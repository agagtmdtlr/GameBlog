/**
 * 카드 목록의 부채꼴 패를 쥔 일러스트 손. 카드와 같은 화풍(굵은 잉크 선, 평평한 색)의 SVG다.
 * 손바닥·접힌 손가락·소매는 카드 뒤(`back`), 엄지는 카드 앞(`front`)에 그려 카드를 쥔 것처럼 보이게 한다.
 *
 * 좌표의 단위는 카드 높이의 1/100이고, 원점은 카드가 모이는 쥔 곳(`ArcLayout.pivotX/Y`)이다. y는 아래가 +다.
 * 포커스 카드의 아래 끝은 y = -25 (`FAN_RADIUS` 0.75 − 카드 높이의 절반)에 있다.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 손 그림이 차지하는 범위 (단위). 소매는 아래로 화면 밖까지 이어진다. */
export const HAND_VIEW = { left: -60, top: -60, width: 120, height: 230 } as const;

interface Shape {
  readonly d: string;
  readonly fill: string;
  /** 잉크 선을 그을지. 선만 그을 때는 `fill`을 `none`으로 둔다. */
  readonly stroke?: boolean;
  /** 선 굵기 (px, 화면 크기와 상관없이 같다) */
  readonly width?: number;
}

const SKIN = '#f3b98f';
const SKIN_SHADE = '#e0976c';
const NAIL = '#fbe0cf';
const SLEEVE = '#4f6fa8';
const SLEEVE_SHADE = '#3e5788';

/**
 * 손바닥 위로 오른쪽에 삐져나온 감아쥔 손가락 하나. 왼쪽 끝은 손바닥에 이어지므로 선을 긋지 않는다.
 * `top`은 손가락 위 끝 y, `reach`는 손가락 끝 x, `thick`는 굵기다.
 */
function finger(top: number, reach: number, thick: number): Shape[] {
  const bottom = top + thick;
  const outline =
    `M 0 ${top + 1} C 10 ${top - 1} ${reach - 10} ${top - 1} ${reach} ${top} ` +
    `C ${reach + 8} ${top + 1} ${reach + 9} ${bottom - 1} ${reach} ${bottom} ` +
    `C ${reach - 10} ${bottom + 1} 10 ${bottom + 1} 0 ${bottom}`;
  return [
    { d: `${outline} Z`, fill: SKIN },
    { d: outline, fill: 'none', stroke: true },
  ];
}

/** 카드 뒤: 손바닥, 카드 뒤로 감아쥔 네 손가락의 마디, 소매 */
const BACK: readonly Shape[] = [
  // 손바닥과 손목. 왼쪽 위는 엄지가, 위쪽은 카드가 가린다.
  {
    d: 'M -30 170 L -31 86 C -40 64 -44 40 -38 18 C -34 0 -22 -16 -4 -20 C 12 -23 24 -18 28 -8 C 33 14 31 44 25 66 L 24 170 Z',
    fill: SKIN,
    stroke: true,
  },
  // 손바닥 그늘
  { d: 'M 22 30 C 20 46 14 60 6 70 C 14 70 22 66 25 60 C 27 50 26 40 22 30 Z', fill: SKIN_SHADE },
  // 감아쥔 손가락 마디 (위에서부터 검지·중지·약지·새끼). 아래 손가락이 위 손가락을 살짝 덮는다.
  ...finger(-22, 32, 13),
  ...finger(-10, 35, 14),
  ...finger(3, 33, 14),
  ...finger(16, 28, 12),
  // 손가락 끝 그늘
  { d: 'M 31 -12 C 34 -13 36 -12 37 -10 M 34 1 C 37 0 39 1 40 3 M 32 14 C 35 13 37 14 38 16', fill: 'none', stroke: true, width: 2 },
  // 소매와 소맷부리
  { d: 'M -40 92 L 34 92 L 40 170 L -46 170 Z', fill: SLEEVE, stroke: true },
  { d: 'M -40 92 L 34 92 L 35 104 L -41 104 Z', fill: SLEEVE_SHADE, stroke: true },
];

/** 카드 앞: 쥔 곳 위로 카드 아래쪽을 누르는 엄지 */
const FRONT: readonly Shape[] = [
  // 엄지 (밑동은 손바닥 안으로 들어가 선을 긋지 않는다)
  {
    d: 'M -44 52 C -46 30 -40 8 -32 -8 C -28 -20 -24 -32 -17 -36 C -10 -40 -4 -36 -5 -29 C -7 -18 -12 -4 -16 8 C -19 20 -18 36 -12 52 Z',
    fill: SKIN,
  },
  { d: 'M -16 10 C -19 22 -18 36 -12 52 L -20 52 C -22 38 -21 24 -16 10 Z', fill: SKIN_SHADE },
  { d: 'M -44 52 C -46 30 -40 8 -32 -8 C -28 -20 -24 -32 -17 -36 C -10 -40 -4 -36 -5 -29 C -7 -18 -12 -4 -16 8 C -19 20 -18 36 -12 52', fill: 'none', stroke: true },
  // 손톱과 마디 주름
  { d: 'M -16 -33 C -12 -36 -8 -34 -8 -30 C -9 -25 -13 -24 -16 -26 C -18 -28 -18 -31 -16 -33 Z', fill: NAIL, stroke: true, width: 2 },
  { d: 'M -31 0 C -28 2 -24 2 -21 0 M -30 5 C -27 6 -25 6 -23 5', fill: 'none', stroke: true, width: 2 },
];

function handLayer(shapes: readonly Shape[], layer: 'back' | 'front'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.classList.add('card-hand', `is-${layer}`);
  svg.setAttribute('viewBox', `${HAND_VIEW.left} ${HAND_VIEW.top} ${HAND_VIEW.width} ${HAND_VIEW.height}`);
  svg.setAttribute('aria-hidden', 'true');
  for (const shape of shapes) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', shape.d);
    path.setAttribute('fill', shape.fill);
    if (shape.stroke) {
      path.classList.add('is-inked');
      if (shape.width) path.style.strokeWidth = `${shape.width}px`;
    }
    svg.append(path);
  }
  return svg;
}

/** 카드 뒤층과 앞층 SVG를 만든다. 자리는 `placeHand`로 정한다. */
export function createHand(): { back: SVGSVGElement; front: SVGSVGElement } {
  return { back: handLayer(BACK, 'back'), front: handLayer(FRONT, 'front') };
}

/** 손 두 층을 쥔 곳(px)에 맞춰 카드 높이(px)에 비례한 크기로 놓는다. */
export function placeHand(layers: { back: SVGSVGElement; front: SVGSVGElement }, pivotX: number, pivotY: number, cardHeight: number): void {
  const unit = cardHeight / 100;
  for (const svg of [layers.back, layers.front]) {
    Object.assign(svg.style, {
      left: `${pivotX + HAND_VIEW.left * unit}px`,
      top: `${pivotY + HAND_VIEW.top * unit}px`,
      width: `${HAND_VIEW.width * unit}px`,
      height: `${HAND_VIEW.height * unit}px`,
    });
  }
}
