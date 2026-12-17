import { cameraPosition, dot, Fn, instanceColor as instanceColorNode, mix, normalize, normalWorldGeometry, positionWorld, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type NodeBuilder } from 'three/webgpu';
import { srgbToLinear } from '../../node/color';
import { toonRim, toonShade } from '../../node/toon';
import { floatNode, vec2Node, vec3Node } from '../../node/uniforms';
import { TOON_DEFAULTS, type ToonOptions } from './toonMaterial';

/**
 * 공용 툰 재질의 TSL판 (WebGPU 길, docs/engine/rendering.md). `createToonMaterial`과 같은 옵션, 같은 식이다.
 * 색은 sRGB 값으로 계산하고 마지막에 선형으로 되돌려 낸다: 렌더러가 톤 매핑 없이(`NoToneMapping`) sRGB로 내면 GLSL판과 같은 값이 화면에 나온다.
 * `InstancedMesh`에 `instanceColor`가 있으면 `color` 대신 그 색을 쓴다. 공유 uniform은 그리기마다 읽는다.
 */
export function createToonNodeMaterial(options: ToonOptions): MeshBasicNodeMaterial {
  const color = vec3Node(options.color ?? [1, 1, 1]);
  const direction = options.lightDir ?? options.lights?.sun.direction;
  if (direction === undefined) throw new Error('툰 재질에는 lightDir나 lights가 있어야 한다');
  const lightDir = vec3Node(direction);
  const shadeEdges = vec2Node(options.shadeEdges ?? TOON_DEFAULTS.shadeEdges);
  const shadeLevels = vec3Node(options.shadeLevels ?? TOON_DEFAULTS.shadeLevels);
  const rim = floatNode(options.rim ?? TOON_DEFAULTS.rim);
  const paper = vec3Node(options.paper ?? TOON_DEFAULTS.paper);
  const fade = floatNode(options.fade ?? 0);
  const flash = floatNode(options.flash ?? 0);

  const material = new MeshBasicNodeMaterial();
  if (options.side !== undefined) material.side = options.side;
  material.fragmentNode = Fn((_inputs: [], builder: NodeBuilder) => {
    // 바탕색: 인스턴스 색이 있으면 그것 (GLSL `shadingInstanceColor`)
    const base = (builder.object as { instanceColor?: unknown } | null)?.instanceColor ? vec3(instanceColorNode) : color;
    const n = normalize(normalWorldGeometry);
    const ndl = dot(n, lightDir);
    const shaded = base.mul(toonShade(ndl, shadeEdges, shadeLevels)).toVar();
    shaded.assign(mix(shaded, vec3(1), toonRim(n, normalize(cameraPosition.sub(positionWorld)), ndl, 0.72, 0.2).mul(rim)));
    shaded.assign(mix(shaded, mix(paper, vec3(dot(shaded, vec3(0.33))), 0.35), fade));
    shaded.assign(mix(shaded, vec3(1), flash));
    return vec4(srgbToLinear(shaded), 1);
  })();
  return material;
}
