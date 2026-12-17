import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';

/** 잎·풀 한 개의 자리. `forward`가 있으면 그쪽으로 뻗고, 없으면 `up`을 축으로 `spin`만큼 돈다 */
export interface Leaf {
  readonly position: Vector3;
  readonly up: Vector3;
  readonly forward?: Vector3;
  readonly spin?: number;
  readonly scale: readonly [number, number, number];
  /** 색 묶음에서 고르는 자리 (0 어두움 ~ 1 밝음) */
  readonly tint: number;
}

/** 잎 색 묶음 (sRGB, 어두운 것부터). 액정의 초록과 같은 계열이다 */
export const GREENS = {
  bush: [0x2f7a3d, 0x3f9440, 0x5bb044, 0x7cc44c],
  vine: [0x2c7040, 0x3b8a42, 0x55a547],
  moss: [0x4c7a32, 0x64913a, 0x86a845],
  grass: [0x2f6f38, 0x43893b, 0x5da341, 0x86bb4b],
  deep: [0x2c7a44, 0x3d9448, 0x52a94c],
  lime: [0x86b440, 0xa3c544, 0xc3d650],
} as const;

const UP = new Vector3(0, 1, 0);

/** 잎 모양 하나를 여러 자리에 한 번에 그린다 */
export function leafInstances(geometry: BufferGeometry, material: Material, leaves: readonly Leaf[], palette: readonly number[]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, leaves.length);
  const colors = palette.map((hex) => new Color(hex));
  const color = new Color();
  const matrix = new Matrix4();
  const basis = new Matrix4();
  const turn = new Quaternion();
  const spin = new Quaternion();
  const x = new Vector3();
  const y = new Vector3();
  const size = new Vector3();
  leaves.forEach((leaf, i) => {
    if (leaf.forward) {
      x.crossVectors(leaf.up, leaf.forward);
      if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
      x.normalize();
      basis.makeBasis(x, y.crossVectors(leaf.forward, x), leaf.forward);
      turn.setFromRotationMatrix(basis);
    } else {
      turn.setFromUnitVectors(UP, leaf.up).multiply(spin.setFromAxisAngle(UP, leaf.spin ?? 0));
    }
    mesh.setMatrixAt(i, matrix.compose(leaf.position, turn, size.set(...leaf.scale)));
    const at = Math.min(0.999, Math.max(0, leaf.tint)) * (colors.length - 1);
    const k = Math.floor(at);
    mesh.setColorAt(i, color.copy(colors[k]).lerp(colors[k + 1], at - k));
  });
  return mesh;
}
