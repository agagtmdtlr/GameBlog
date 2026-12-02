import { type Material, Mesh, type Object3D, ShaderMaterial } from 'three';

/**
 * `root` 아래 메시의 three.js 내장 재질(`MeshBasicMaterial`, `ShadowMaterial` 등)이 렌더 타깃에 그릴 때도
 * 화면에 그릴 때처럼 sRGB 값을 쓰게 고친다. three.js는 렌더 타깃에 그릴 때 내장 재질의 sRGB 변환을 끄지만,
 * 체인의 메인 타깃에는 화면 출력값이 담겨야 한다 (공용 재질은 늘 sRGB 값을 쓴다). `ShaderMaterial`은 건드리지 않는다.
 * 부른 뒤에 장면에 더한 재질은 고쳐지지 않으므로, 체인을 쓰기 전에 장면을 다 꾸미고 부른다.
 */
export function writeSrgbToTargets(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of [object.material].flat() as Material[]) {
      if (!(material instanceof ShaderMaterial)) writeSrgbToTarget(material);
    }
  });
}

const PATCHED = new WeakSet<Material>();

/** 재질 하나를 고친다 (색 변환 뒤, 알파 곱하기 전에 sRGB로 바꾼다). 이미 고친 재질은 그대로 둔다. */
export function writeSrgbToTarget(material: Material): void {
  if (PATCHED.has(material)) return;
  PATCHED.add(material);
  const previous = material.onBeforeCompile.bind(material);
  const previousKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <colorspace_fragment>',
      '#include <colorspace_fragment>\n\tgl_FragColor = sRGBTransferOETF( gl_FragColor );',
    );
  };
  material.customProgramCacheKey = () => `${previousKey()}|srgb-target`;
}
