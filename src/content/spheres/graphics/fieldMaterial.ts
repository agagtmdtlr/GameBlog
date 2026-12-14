import { Vector2, Vector3 } from 'three';
import { uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Environment } from '../../../runtime/frame';
import { normalize } from '../../../lib/math/math';
import { TUNED } from '../tuning';

/** 음영 한 점의 입력 (노드). 구는 개체 좌표가 가운데에서 본 자리이고, 도형은 돌기 전 자리다. */
export interface FieldShadeInput {
  /** 재질 번호 (objects/materials.ts의 FIELD_MATERIALS 순서) */
  id: Node<'int'>;
  /** 무리 색 (sRGB) */
  cluster: Node<'vec3'>;
  /** 월드 법선(단위)과 표면→카메라 방향(단위) */
  n: Node<'vec3'>;
  v: Node<'vec3'>;
  worldPos: Node<'vec3'>;
  /** 개체 자신의 좌표(월드 단위, 개체와 함께 돈다)의 자리와 법선. 무늬가 개체에 붙어 돈다. */
  localPos: Node<'vec3'>;
  localNormal: Node<'vec3'>;
}

/**
 * 구·도형 층의 음영 갈래 (docs/content/spheres.md). `shade`는 층의 조각 셰이더(`Fn`) 안에서 불러 선형 색 노드를 얻는다.
 * 구체 들판은 개체별 재질(`FieldMaterialLook`, shaders/material.ts), 홀로그램 들판은 무지개빛 호일(`holo/`)이다.
 */
export interface FieldLook {
  shade(input: FieldShadeInput): Node<'vec3'>;
  /** 프레임마다 빛과 튜닝 값을 넣는다. 두 층이 같은 갈래를 함께 쓰므로 여러 번 불려도 같다. */
  update(environment: Environment): void;
}

/** 재질 갈래의 빛·툰 값 (uniform 노드). 프레임마다 `update`가 채운다. */
export class FieldLightUniforms {
  readonly lightDir = uniform(new Vector3());
  readonly lightColor = uniform(new Vector3());
  readonly skyColor = uniform(new Vector3());
  readonly groundColor = uniform(new Vector3());
  readonly toonEdges = uniform(new Vector2());
  readonly toonLevels = uniform(new Vector3());
  readonly rim = uniform(0);
  readonly rimEdge = uniform(0);
  /** 무늬 자리: 월드 한 단위를 몇 미터로 볼지. 클수록 무늬가 잘다. */
  readonly patternScale = uniform(1);

  update(environment: Environment): void {
    this.lightDir.value.fromArray(normalize(environment.lightDirection));
    this.lightColor.value.fromArray(environment.lightColor);
    this.skyColor.value.fromArray(environment.skyColor);
    this.groundColor.value.fromArray(environment.groundColor);
    const look = TUNED.sphere;
    this.toonEdges.value.fromArray(look.toonEdges);
    this.toonLevels.value.fromArray(look.toonLevels);
    this.rim.value = look.rim;
    this.rimEdge.value = look.rimEdge;
    this.patternScale.value = look.patternScale;
  }
}
