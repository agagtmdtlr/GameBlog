import { Vector2, Vector3 } from 'three';
import { float, mix, select, smoothstep, uniform, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { CameraView, Environment } from '../../../runtime/frame';
import { acesFilm, linearToSrgb, srgbToLinear } from '../../../lib/shading/node';

type V3 = Node<'vec3'>;

/**
 * 초원 층들이 프레임마다 받는 값: 카메라 자리, 해·하늘·땅 빛, 거리 안개 (GLSL 길의 `uCameraPos`·`uLightDir`·`uFogColor` …).
 * 층마다 하나씩 가지고 `update`로 채운다.
 */
export class MeadowFrame {
  readonly cameraPos = uniform(new Vector3());
  readonly lightDir = uniform(new Vector3());
  readonly lightColor = uniform(new Vector3());
  readonly skyColor = uniform(new Vector3());
  readonly groundColor = uniform(new Vector3());
  /** 배경색 (sRGB 출력값) */
  readonly fogColor = uniform(new Vector3());
  readonly fogRange = uniform(new Vector2());

  update(camera: CameraView, environment: Environment): void {
    this.cameraPos.value.fromArray(camera.position);
    this.lightDir.value.fromArray(environment.lightDirection);
    this.lightColor.value.fromArray(environment.lightColor);
    this.skyColor.value.fromArray(environment.skyColor);
    this.groundColor.value.fromArray(environment.groundColor);
    this.fogColor.value.fromArray(environment.background);
    this.fogRange.value.set(environment.fog?.near ?? 0, environment.fog?.far ?? 0);
  }

  /** 안개 몫 0~1 (`distance`에서). 안개를 안 쓰면 0 */
  fog(distance: Node<'float'>): Node<'float'> {
    const range = this.fogRange;
    return select(range.y.greaterThan(range.x), smoothstep(range.x, range.y, distance), float(0));
  }

  /** 선형 색을 톤 매핑해 화면 출력값(sRGB)으로 */
  display(color: V3): V3 {
    return linearToSrgb(acesFilm(color));
  }

  /** 화면 출력값(sRGB)을 렌더러에 줄 선형 색으로 (결정 W2: 렌더러가 sRGB로 바꾼다) */
  emit(srgb: V3, alpha: Node<'float'> | number = 1): Node<'vec4'> {
    return vec4(srgbToLinear(srgb), alpha);
  }

  /**
   * 선형 색을 톤 매핑해 sRGB로 만들고 거리 안개와 섞어 렌더러에 줄 선형 색으로 돌려준다 (결정 W2: 렌더러가 sRGB로 바꾼다).
   * `fogScale`은 안개를 덜 받는 정도(1이면 그대로).
   */
  finish(color: V3, distance: Node<'float'>, fogScale: Node<'float'> | number = 1): Node<'vec4'> {
    const srgb = linearToSrgb(acesFilm(color));
    return vec4(srgbToLinear(mix(srgb, this.fogColor, this.fog(distance).mul(fogScale))), 1);
  }
}
