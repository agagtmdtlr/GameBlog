import { type Camera, type Object3D, Raycaster, Vector2 } from 'three';
import { planPickPass, type PickTarget } from './pixelPicker';

/**
 * 편집기 고르기의 WebGPU 길 (docs/plans/webgpu.md 단계 8d). WebGPU는 한 픽셀을 동기로 읽을 수 없어 ID 그림 대신 광선을 쏜다.
 * 계획(`planPickPass`)은 `PixelPicker`와 같다: 대상 메시는 번호를, 대상이 아닌 불투명 메시는 0(가리기)을 받고 반투명·선·점은 건너뛴다.
 * 누른 점에서 나간 광선이 닿는 메시를 가까운 순서로 훑어 대상 id를 앞에서 뒤로 `limit`개까지 모으고, 가리는 메시(0)가 나오면 멈춘다.
 *
 * `PixelPicker`와 같은 한계(정점 셰이더가 모양을 바꾸거나 알파 테스트로 구멍 낸 것은 원래 지오메트리 모양대로 고른다)에, 삼각형을 하나씩 검사하므로
 * 아주 큰 장면에서는 ID 그림보다 느릴 수 있다 (편집기 누르기에서만 쓴다).
 */
export class RayPicker {
  private readonly raycaster = new Raycaster();
  private readonly point = new Vector2();

  pick(root: Object3D, camera: Camera, targets: readonly PickTarget[], ndcX: number, ndcY: number, limit = 1): string[] {
    if (limit < 1 || Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1 || targets.length === 0) return [];
    const plan = planPickPass(root, targets);
    if (!plan.meshes.some((m) => m.code > 0)) return [];
    const codes = new Map(plan.meshes.map((m) => [m.mesh, m.code]));
    this.raycaster.layers.mask = camera.layers.mask;
    this.raycaster.setFromCamera(this.point.set(ndcX, ndcY), camera);
    // `traverseVisible`로 모은 메시만 검사한다 (숨긴 것·반투명 효과는 `plan`에서 이미 빠졌다)
    const hits = this.raycaster.intersectObjects(
      plan.meshes.map((m) => m.mesh),
      false,
    );
    const found: string[] = [];
    for (const hit of hits) {
      const code = codes.get(hit.object as never) ?? 0;
      // 가리는 메시가 앞에 있으면 그 뒤는 보이지 않는다
      if (code === 0) break;
      const id = targets[code - 1]?.id;
      if (id === undefined || found.includes(id)) continue;
      found.push(id);
      if (found.length >= limit) break;
    }
    return found;
  }

  dispose(): void {}
}
