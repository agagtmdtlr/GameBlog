import { cameraProjectionMatrix, Fn, modelViewMatrix, normalViewGeometry, positionLocal, select, vec2, vec4 } from 'three/tsl';
import { BackSide, MeshBasicNodeMaterial } from 'three/webgpu';
import { srgbToLinear } from '../../node/color';
import { floatNode, vec2Node, vec3Node } from '../../node/uniforms';
import type { OutlineOptions } from './outlineMaterial';

/**
 * 공용 외곽선 재질의 TSL판 (WebGPU 길). `createOutlineMaterial`과 같은 옵션, 같은 식이다: 뒷면 껍데기를 화면에서
 * 법선 쪽으로 `thickness` 픽셀만큼 밀어낸다. 인스턴싱은 three.js가 `positionLocal`·법선에 이미 곱해 둔다.
 */
export function createOutlineNodeMaterial(options: OutlineOptions): MeshBasicNodeMaterial {
  const thickness = floatNode(options.thickness);
  const resolution = vec2Node(options.resolution);
  const ink = vec3Node(options.ink);

  const material = new MeshBasicNodeMaterial({ side: BackSide });
  material.vertexNode = Fn(() => {
    const clip = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1)).toVar();
    const dir = normalViewGeometry.xy;
    const len = dir.length();
    const offset = select(len.greaterThan(1e-4), dir.div(len), vec2(0));
    clip.assign(vec4(clip.xy.add(offset.mul(thickness).mul(2).div(resolution).mul(clip.w)), clip.zw));
    return clip;
  })();
  material.fragmentNode = vec4(srgbToLinear(ink), 1);
  return material;
}
