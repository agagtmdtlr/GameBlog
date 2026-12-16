import { DistanceFogFrame } from '../../../lib/shading/node';

/**
 * 구·도형 층이 프레임마다 넣는 값: 카메라 자리와 거리 안개. 두 층이 같은 모양으로 쓴다.
 * 마감(`finish`: 톤 매핑 → sRGB에서 배경색 안개 → 선형)은 공용 `DistanceFogFrame` 그대로다.
 */
export class FieldFrame extends DistanceFogFrame {}
