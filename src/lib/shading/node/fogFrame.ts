import { Vector2, Vector3 } from 'three';
import { float, mix, select, smoothstep, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { CameraView, Environment } from '../../../runtime/frame';
import { emitSrgb, toDisplay } from './color';

type V3 = Node<'vec3'>;

/**
 * 거리 안개 몫 0~1. `range` = (가까운 끝, 먼 끝)이고, 먼 끝이 가까운 끝보다 크지 않으면 안개를 쓰지 않아 0이다.
 * 부르는 자리에 펼쳐진다.
 */
export const distanceFog = (range: Node<'vec2'>, distance: Node<'float'>): Node<'float'> =>
  select(range.y.greaterThan(range.x), smoothstep(range.x, range.y, distance), float(0));

/**
 * 툰·안개를 sRGB로 섞는 층들이 프레임마다 받는 값과 마감 (docs/lib/shading/modules.md "조립 모듈"): 카메라 자리와 거리 안개.
 * 층마다 하나씩 가지고 `update`로 채운다. 빛 값이 더 필요한 콘텐츠는 이 틀을 물려받아 uniform을 더한다 (초원 `MeadowFrame`).
 * 색 흐름은 선형 → ACES 근사식 → sRGB에서 안개(배경색)와 섞기 → 렌더러에 줄 선형 값이다 (결정 W2).
 */
export class DistanceFogFrame {
  readonly cameraPos = uniform(new Vector3());
  /** 배경색 (sRGB 출력값) */
  readonly fogColor = uniform(new Vector3());
  readonly fogRange = uniform(new Vector2());

  update(camera: CameraView, environment: Environment): void {
    this.cameraPos.value.fromArray(camera.position);
    this.fogColor.value.fromArray(environment.background);
    this.fogRange.value.set(environment.fog?.near ?? 0, environment.fog?.far ?? 0);
  }

  /** 안개 몫 0~1 (`distance`에서). 안개를 안 쓰면 0 */
  fog(distance: Node<'float'>): Node<'float'> {
    return distanceFog(this.fogRange, distance);
  }

  /** 선형 색을 톤 매핑해 화면 출력값(sRGB)으로 */
  display(color: V3): V3 {
    return toDisplay(color);
  }

  /** 화면 출력값(sRGB)을 렌더러에 줄 선형 색으로 (결정 W2: 렌더러가 sRGB로 바꾼다) */
  emit(srgb: V3, alpha: Node<'float'> | number = 1): Node<'vec4'> {
    return emitSrgb(srgb, alpha);
  }

  /**
   * 선형 색을 톤 매핑해 sRGB로 만들고 거리 안개와 섞어 렌더러에 줄 선형 색으로 돌려준다. 안개는 sRGB 값끼리 섞는다.
   * `fogScale`은 안개를 덜 받는 정도(1이면 그대로).
   */
  finish(color: V3, distance: Node<'float'>, fogScale: Node<'float'> | number = 1): Node<'vec4'> {
    const fog = fogScale === 1 ? this.fog(distance) : this.fog(distance).mul(fogScale);
    return emitSrgb(mix(toDisplay(color), this.fogColor, fog));
  }
}
