import { Vector2, Vector3 } from 'three';
import { float, mix, select, smoothstep, uniform, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { CameraView, Environment } from '../../../runtime/frame';
import { acesFilm, linearToSrgb, srgbToLinear } from '../../../lib/shading/node';

/** 구·도형 층이 프레임마다 넣는 값: 카메라 자리와 거리 안개. 두 층이 같은 모양으로 쓴다. */
export class FieldFrame {
  readonly cameraPos = uniform(new Vector3());
  /** 배경색 (sRGB 출력값) */
  readonly fogColor = uniform(new Vector3());
  readonly fogRange = uniform(new Vector2());

  update(camera: CameraView, environment: Environment): void {
    this.cameraPos.value.fromArray(camera.position);
    this.fogColor.value.fromArray(environment.background);
    this.fogRange.value.set(environment.fog?.near ?? 0, environment.fog?.far ?? 0);
  }

  /**
   * 선형 색을 톤 매핑해 sRGB로 만들고, 거리 안개(배경색)와 섞어 렌더러에 줄 선형 색으로 돌려준다 (결정 W2: 렌더러가 sRGB로 바꾼다).
   * 안개는 sRGB 값끼리 섞는다 (GLSL 길과 같다).
   */
  finish(color: Node<'vec3'>, distance: Node<'float'>): Node<'vec4'> {
    const range = this.fogRange;
    const fog = select(range.y.greaterThan(range.x), smoothstep(range.x, range.y, distance), float(0));
    return vec4(srgbToLinear(mix(linearToSrgb(acesFilm(color)), this.fogColor, fog)), 1);
  }
}
