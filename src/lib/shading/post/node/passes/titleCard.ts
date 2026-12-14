import type { Texture } from 'three';
import { clamp, dot, If, mix, texture, uniform, vec3, vec4, Fn } from 'three/tsl';
import { Vector4 } from 'three';
import { srgbToLinear } from '../../../node/color';
import { titleCardRect, type TitleCardValues } from '../../passes/titleCard/params';
import { flipUv, NodePassQuad, vUv } from '../quad';
import type { NodeScreenPass } from '../types';

/** 콘텐츠가 먹이는 것 (WebGL판 `TitleCardSource`와 같다): 제목 그림과, 제목을 앞에서 가리는 물건의 가림 그림 */
export interface TitleCardNodeSource {
  readonly texture: Texture;
  /** 화면과 같은 자리의 가림 그림 (r 1이 가림). `null`이면 가리지 않는다 */
  readonly mask?: () => Texture | null;
}

/** 제목 카드 모듈의 TSL판 (linear, 식은 `titleCard.frag`와 같다) */
export function createTitleCardNode(values: TitleCardValues, source: TitleCardNodeSource): NodeScreenPass {
  const quad = new NodePassQuad();
  const title = texture(source.texture);
  const rect = uniform(new Vector4(0, 0, 1, 1));
  const opacity = uniform(1);
  const sceneLight = uniform(0);
  const mask = texture(source.texture);
  const hasMask = uniform(0);

  quad.material.fragmentNode = Fn(() => {
    const scene = quad.read(vUv);
    const local = vUv.sub(rect.xy).div(rect.zw);
    const out = vec4(scene).toVar();
    const inside = local.x.greaterThanEqual(0).and(local.x.lessThanEqual(1)).and(local.y.greaterThanEqual(0)).and(local.y.lessThanEqual(1));
    If(inside, () => {
      const t = title.sample(local);
      const color = srgbToLinear(t.rgb).toVar();
      // 뒤 장면 밝기를 조금 따라 글자가 빛에 물든다 (밝기 0.18을 기준 1로 본다)
      const luma = dot(scene.rgb, vec3(0.2126, 0.7152, 0.0722));
      color.mulAssign(mix(1, clamp(luma.div(0.18).mul(0.45).add(0.55), 0.55, 1.6), sceneLight));
      // 장면 속 물건이 제목 글자를 앞에서 가린다
      const a = t.a.mul(opacity).mul(mask.sample(flipUv(vUv)).r.mul(hasMask).oneMinus());
      out.assign(vec4(mix(scene.rgb, color, a), scene.a));
    });
    return out;
  })();

  return {
    name: 'titleCard',
    tsl: true,
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      quad.bind(io);
      const image = source.texture.image as { width?: number; height?: number } | null;
      const imageAspect = image?.width && image.height ? image.width / image.height : 3;
      (rect.value as Vector4).set(...titleCardRect(values, ctx.size.x / ctx.size.y, imageAspect));
      opacity.value = values.opacity;
      sceneLight.value = values.sceneLight;
      const m = source.mask?.() ?? null;
      mask.value = m ?? source.texture;
      hasMask.value = m ? 1 : 0;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
