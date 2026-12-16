import { Vector3 } from 'three';
import { dot, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { CameraView, Environment } from '../../../runtime/frame';
import { DistanceFogFrame } from '../../../lib/shading/node';
import { PI, toonDiffuse } from './toon';

/**
 * 초원 층들이 프레임마다 받는 값: 카메라 자리·거리 안개·마감(공용 `DistanceFogFrame`)에 해·하늘·땅 빛을 더한다
 * (GLSL 길의 `uCameraPos`·`uLightDir`·`uFogColor` …). 층마다 하나씩 가지고 `update`로 채운다.
 */
export class MeadowFrame extends DistanceFogFrame {
  readonly lightDir = uniform(new Vector3());
  readonly lightColor = uniform(new Vector3());
  readonly skyColor = uniform(new Vector3());
  readonly groundColor = uniform(new Vector3());

  override update(camera: CameraView, environment: Environment): void {
    super.update(camera, environment);
    this.lightDir.value.fromArray(environment.lightDirection);
    this.lightColor.value.fromArray(environment.lightColor);
    this.skyColor.value.fromArray(environment.skyColor);
    this.groundColor.value.fromArray(environment.groundColor);
  }

  /** 흐린 날 빛을 받는 툰 음영 (선형): 해 빛의 툰 단계 + 땅 0.4·하늘 0.6 둘레 빛. 땅·거인이 함께 쓴다. `n`은 정규화한 법선 */
  toonLit(albedo: Node<'vec3'>, n: Node<'vec3'>): Node<'vec3'> {
    const NoL = dot(n, this.lightDir).max(0);
    const ambient = this.groundColor.mul(0.4).add(this.skyColor.mul(0.6));
    return albedo.mul(this.lightColor.div(PI).mul(toonDiffuse(NoL)).add(ambient));
  }
}
