import { attribute, Fn, modelWorldMatrix, positionLocal, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';

/** 바람: 시간(초)과 세기(0이면 멈춤). 세기에는 버튼을 누를 때 이는 돌풍이 더해진다 */
export interface WindUniforms {
  readonly time: UniformNode<'float'>;
  readonly strength: UniformNode<'float'>;
}

/**
 * 잎과 풀을 흔드는 정점 자리 (공용 PBR의 `position`). 잎마다 밑동은 멈추고 끝이 가장 크게 흔들린다
 * (정점 속성 `sway`: 끝에서 움직이는 거리). 물결이 섬을 왼쪽에서 오른쪽으로 지나간다.
 * 인스턴스 행렬을 곱한 뒤의 자리(`positionLocal`)를 옮긴다.
 */
export const windPosition = ({ time, strength }: WindUniforms): Node<'vec3'> =>
  Fn(() => {
    const sway = attribute('sway', 'float');
    const at = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const along = at.x.mul(2.6).add(at.z.mul(1.1)).add(at.y.mul(0.8));
    const gust = smoothstep(-0.2, 1, sin(along.sub(time.mul(1.5))));
    const flutter = sin(time.mul(5.3).add(at.x.mul(23)).add(at.z.mul(31)).add(at.y.mul(17)));
    const push = gust.mul(0.9).add(flutter.mul(gust.mul(0.25).add(0.12))).mul(strength).mul(sway);
    return positionLocal.add(vec3(push, push.abs().mul(-0.3), push.mul(0.4)));
  })() as Node<'vec3'>;
