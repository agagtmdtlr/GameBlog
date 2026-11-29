/**
 * 카드 목록 보기의 부채꼴 배치. 카드는 손에 쥔 패처럼 화면 아래쪽의 한 점(쥔 곳, `pivot`)을 중심으로 펼쳐지고,
 * 가운데(맨 위) 카드가 포커스된 카드다. 양옆으로 갈수록 쥔 곳을 축으로 돌아 기울고, 작아지고, 어두워진다.
 * 쥔 곳에는 일러스트 손(`cardHand.ts`)을 그린다.
 * DOM 없이 계산하므로 테스트할 수 있다. 그리기는 `cardListPage.ts`가 한다.
 */

/** 카드의 가로 ÷ 세로 (타로 카드 비율) */
export const CARD_ASPECT = 0.7;

export interface ArcLayout {
  /** 카드 크기 (px) */
  readonly cardWidth: number;
  readonly cardHeight: number;
  /** 쥔 곳에서 카드 중심까지 (px). 쥔 곳은 포커스 카드 중심에서 이만큼 아래에 있다. */
  readonly radius: number;
  /** 이웃한 카드 사이의 각 (라디안) */
  readonly step: number;
  /** 포커스 카드 중심 (px) */
  readonly centerX: number;
  readonly centerY: number;
  /** 카드가 모이는 쥔 곳 (px). 손의 엄지가 이 위를 누른다. */
  readonly pivotX: number;
  readonly pivotY: number;
}

/** 쥔 곳에서 카드 중심까지의 거리 ÷ 카드 높이. 카드 아래 끝에서 카드 높이의 25% 아래가 쥔 곳이다. */
export const FAN_RADIUS = 0.75;

/** 이웃한 카드 사이의 각 (라디안, 15°) */
export const FAN_STEP = (15 * Math.PI) / 180;

/**
 * 화면 크기(px)에 맞춘 부채꼴 배치. 카드는 화면 높이의 52%, 좁은 화면에서는 너비의 62%를 넘지 않는다.
 * 포커스 카드의 아래 끝은 화면 높이의 80%에 오고, 손은 그 아래로 화면 밖까지 이어진다.
 */
export function arcLayout(width: number, height: number): ArcLayout {
  const cardHeight = Math.max(1, Math.min(height * 0.52, (width * 0.62) / CARD_ASPECT));
  const cardWidth = cardHeight * CARD_ASPECT;
  const radius = cardHeight * FAN_RADIUS;
  const pivotX = width / 2;
  const pivotY = height * 0.8 + cardHeight * (FAN_RADIUS - 0.5);
  return { cardWidth, cardHeight, radius, step: FAN_STEP, centerX: pivotX, centerY: pivotY - radius, pivotX, pivotY };
}

/** 한 카드의 자리와 모양 */
export interface CardPose {
  /** 카드 중심 (px) */
  readonly x: number;
  readonly y: number;
  /** 기울기 (라디안, 시계 방향이 +) */
  readonly angle: number;
  readonly scale: number;
  /** 어둡게 덮는 정도 0(포커스) ~ 1 */
  readonly dim: number;
  /** 겹칠 때 앞에 그릴 순서. 포커스에 가까울수록 크다. */
  readonly z: number;
  /** 호의 옆으로 넘어가 화면 아래로 사라졌는지 */
  readonly visible: boolean;
}

/** 포커스에서 `offset`(카드 수, 오른쪽이 +)만큼 떨어진 카드의 자리. `offset`은 끌기 도중의 소수도 된다. */
export function cardPose(offset: number, layout: ArcLayout): CardPose {
  const angle = offset * layout.step;
  const distance = Math.abs(offset);
  const near = Math.min(distance, 1);
  return {
    x: layout.centerX + layout.radius * Math.sin(angle),
    y: layout.centerY + layout.radius * (1 - Math.cos(angle)),
    angle,
    scale: 1 - 0.14 * near,
    dim: Math.min(0.7, 0.5 * near + 0.08 * Math.max(0, distance - 1)),
    z: Math.round(1000 - distance * 10),
    visible: Math.abs(angle) < Math.PI / 2,
  };
}

/** 카드 번호를 목록 안으로 자른다. */
export function clampIndex(value: number, count: number): number {
  return Math.min(Math.max(value, 0), Math.max(count - 1, 0));
}

/** 목록 끝을 넘겨 끌면 넘친 만큼의 30%만 따라가게 한다 (고무줄 느낌). */
export function rubberBand(position: number, count: number): number {
  const last = Math.max(count - 1, 0);
  if (position < 0) return position * 0.3;
  if (position > last) return last + (position - last) * 0.3;
  return position;
}

/** 끌기를 놓았을 때 멈출 카드. 빠르게 튕기면(`velocity`, 카드/초) 그 방향으로 두 장까지 더 간다. */
export function snapIndex(position: number, velocity: number, count: number): number {
  const fling = Math.min(Math.max(velocity * 0.18, -2), 2);
  return clampIndex(Math.round(position + fling), count);
}
