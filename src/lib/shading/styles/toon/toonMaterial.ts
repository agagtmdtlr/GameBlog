import type { FloatInput, Vec2Input, Vec3Input } from '../../uniforms';
import type { Side } from 'three';
import type { SceneLights } from '../../sceneLights';

/** 기본 음영: N·L이 0.35 넘으면 밝음, -0.15 넘으면 중간, 아니면 어두움 */
export const TOON_DEFAULTS = {
  shadeEdges: [0.35, -0.15] as const,
  shadeLevels: [1, 0.86, 0.72] as const,
  rim: 0.35,
  paper: [1, 1, 1] as const,
};

export interface ToonOptions {
  /** 바탕색 (sRGB). `InstancedMesh`에 `instanceColor`가 있으면 그 색을 쓴다. */
  color?: Vec3Input;
  /** 장면 광원 묶음 (`SceneLights`). 툰은 해 방향(`sun.direction`)만 쓴다. `lightDir`을 주면 그것이 이긴다 */
  lights?: SceneLights;
  /** 표면에서 빛 쪽을 가리키는 단위 방향 (월드 공간). `lights`가 없으면 꼭 준다 */
  lightDir?: Vec3Input;
  /** 음영이 바뀌는 N·L 경계 두 개 (밝음/중간, 중간/어두움) */
  shadeEdges?: Vec2Input;
  /** 단계마다 바탕색에 곱하는 밝기 (밝음, 중간, 어두움) */
  shadeLevels?: Vec3Input;
  /** 빛 쪽 가장자리 밝은 띠의 세기 (0이면 없음) */
  rim?: FloatInput;
  /** `fade`가 다가가는 종이색 (sRGB) */
  paper?: Vec3Input;
  /** 0~1. 종이색 쪽으로 바랜다. */
  fade?: FloatInput;
  /** 0~1. 흰빛으로 번쩍인다. */
  flash?: FloatInput;
  side?: Side;
}
