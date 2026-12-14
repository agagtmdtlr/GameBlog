import { dot, clamp, float, fract, Fn, If, Loop, max, min, mix, normalize, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { HalfFloatType, LinearFilter, Matrix4, type Object3D, type Texture, Vector3 } from 'three';
import { RenderTarget } from 'three/webgpu';
import type { LightShaftsValues } from '../../passes/lightShafts/params';
import { flipUv, fragCoord, NodePassQuad, vUv } from '../quad';
import type { NodeScreenPass } from '../types';
import { createDepthReader } from './depth';

/** 빛줄기가 생기는 공간과 빛 (콘텐츠가 넣는다. WebGL판 `LightShaftsSource`와 같다) */
export interface LightShaftsNodeSource {
  box: Object3D;
  min: Vector3;
  max: Vector3;
  /** 빛 가림 그림(빨강 채널이 빛)과 월드 → 그림 좌표(xy) 행렬. 그림은 렌더 타깃이라 위에서 읽는 좌표다 */
  mask: { texture: Texture; matrix: Matrix4 };
  /** 빛 색 (선형 RGB). `density`를 곱한다. */
  color: readonly [number, number, number];
}

/**
 * 부피 빛줄기 모듈의 TSL판 (식은 `lightShafts.frag`와 같다): 메인 패스 깊이를 읽어 작은 Half-float 타깃에 빛 그림을
 * 레이마칭하고 입력 위에 더한다. 걸음 수는 만들 때 한 번 읽는다.
 */
export function createLightShaftsNode(values: LightShaftsValues, source: LightShaftsNodeSource): NodeScreenPass {
  const steps = Math.max(1, Math.round(values.steps));
  const light = new RenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const depth = createDepthReader();
  const mask = texture(source.mask.texture);
  const maskFromBox = uniform(new Matrix4());
  const projectionInverse = uniform(new Matrix4());
  const cameraWorld = uniform(new Matrix4());
  const toBox = uniform(new Matrix4());
  const boxMin = uniform(source.min.clone());
  const boxMax = uniform(source.max.clone());
  const edgeFade = uniform(0);
  const floorBoost = uniform(0);
  const color = uniform(new Vector3());

  const lightQuad = new NodePassQuad();
  lightQuad.material.fragmentNode = Fn(() => {
    const view = projectionInverse.mul(vec4(vUv.mul(2).sub(1), 1, 1));
    const dirView = normalize(view.xyz.div(view.w));
    // 장면 깊이(시선 축 거리)를 시선 길이로 바꾼다.
    const sceneLength = depth.viewDistance(vUv).div(dirView.z.negate());

    const origin = toBox.mul(vec4(cameraWorld.mul(vec4(0, 0, 0, 1)).xyz, 1)).xyz;
    const dir = toBox.mul(vec4(cameraWorld.mul(vec4(dirView, 0)).xyz, 0)).xyz;
    const inv = vec3(1).div(dir);
    const t0 = boxMin.sub(origin).mul(inv);
    const t1 = boxMax.sub(origin).mul(inv);
    const tMin = min(t0, t1);
    const tMax = max(t0, t1);
    const enter = max(max(max(tMin.x, tMin.y), tMin.z), 0);
    const exit = min(min(min(tMax.x, tMax.y), tMax.z), sceneLength);

    const out = vec4(0).toVar();
    If(exit.greaterThan(enter), () => {
      const stepLength = exit.sub(enter).div(steps);
      // 걸음 시작을 픽셀마다 어긋나게 해 띠 무늬 대신 고운 잡음이 지게 한다 (interleaved gradient noise).
      const jitter = fract(fract(dot(fragCoord, vec2(0.06711056, 0.00583715))).mul(52.9829189));
      const t = enter.add(stepLength.mul(jitter));
      const boxSize = boxMax.sub(boxMin);
      const inBox = origin.add(dir.mul(t)).sub(boxMin).div(boxSize).toVar();
      const inBoxStep = dir.mul(stepLength).div(boxSize);
      const maskUv = maskFromBox.mul(vec4(origin.add(dir.mul(t)), 1)).xy.toVar();
      const maskStep = maskFromBox.mul(vec4(dir.mul(stepLength), 0)).xy;
      const lit = float(0).toVar();
      Loop(steps, () => {
        const edge = min(inBox, vec3(1).sub(inBox)).div(edgeFade);
        const fade = clamp(min(min(edge.x, edge.y), edge.z), 0, 1).toVar();
        fade.mulAssign(mix(floorBoost, 1, inBox.z));
        const inside = step(0, maskUv.x).mul(step(maskUv.x, 1)).mul(step(0, maskUv.y)).mul(step(maskUv.y, 1));
        lit.addAssign(mask.sample(flipUv(clamp(maskUv, 0, 1))).level(float(0)).r.mul(inside).mul(fade));
        inBox.addAssign(inBoxStep);
        maskUv.addAssign(maskStep);
      });
      out.assign(vec4(color.mul(lit).mul(stepLength), 1));
    });
    return out;
  })();

  const composite = new NodePassQuad();
  const lightTex = texture(light.texture);
  composite.material.fragmentNode = Fn(() => {
    const scene = composite.read(vUv);
    return vec4(scene.rgb.add(lightTex.sample(flipUv(vUv)).rgb), scene.a);
  })();

  return {
    tsl: true,
    name: 'lightShafts',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      const width = Math.max(1, Math.round(ctx.size.x * values.resolution));
      const height = Math.max(1, Math.round(ctx.size.y * values.resolution));
      if (light.width !== width || light.height !== height) light.setSize(width, height);
      const camera = ctx.camera;
      depth.bind(ctx);
      (projectionInverse.value as Matrix4).copy(camera.projectionMatrixInverse);
      (cameraWorld.value as Matrix4).copy(camera.matrixWorld);
      source.box.updateWorldMatrix(true, false);
      (maskFromBox.value as Matrix4).multiplyMatrices(source.mask.matrix, source.box.matrixWorld);
      (toBox.value as Matrix4).copy(source.box.matrixWorld).invert();
      edgeFade.value = values.edgeFade;
      floorBoost.value = values.floorBoost;
      (color.value as Vector3).set(...source.color).multiplyScalar(values.density);
      lightQuad.draw(ctx.renderer, light);

      composite.bind(io);
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      light.dispose();
      lightQuad.dispose();
      composite.dispose();
    },
  };
}
