import { Matrix4, Vector3, type CubeTexture, type Texture } from 'three';
import {
  Break,
  clamp,
  cameraPosition,
  cubeTexture,
  Discard,
  dot,
  float,
  frontFacing,
  Fn,
  If,
  instanceColor as instanceColorNode,
  inverseSqrt,
  Loop,
  max,
  mix,
  normalize,
  normalWorldGeometry,
  positionWorld,
  pow,
  reflect,
  select,
  smoothstep,
  sqrt,
  step,
  texture,
  uniform,
  uniformArray,
  uv,
  vec2,
  vec3,
  vec4,
  dFdx,
  dFdy,
  cross,
  mat3,
} from 'three/tsl';
import { FrontSide, MeshBasicNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import { acesFilm, agxFilm, srgbToLinear } from '../../node/color';
import { pbrAmbient, pbrAmbientLit, pbrDirect, pbrSheen, pbrSheenAmbient } from '../../node/pbr';
import { surfaceBump } from '../../node/surface';
import { floatNode, vec3Node } from '../../node/uniforms';
import type { SharedUniform } from '../../uniforms';
import { PBR_DEFAULTS, PBR_OCCLUSION_VIEWS, PBR_SCREEN_LIGHTS, PBR_TONE, type PbrOptions } from './pbrMaterial';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/**
 * 공용 PBR 재질의 TSL판 (WebGPU 길, docs/plans/webgpu.md 단계 3b). `createPbrMaterial`과 같은 옵션, 같은 식이다.
 * 톤 매핑(`PBR_TONE`: ACES 근사식이나 AgX)과 노출은 셰이더에서 하고 선형 값을 낸다: 렌더러는 톤 매핑 없이(`NoToneMapping`)
 * sRGB 변환만 하므로 GLSL판과 같은 색이 나온다 (결정 W2 고침, 2026-12-14).
 *
 * 아직 없는 옵션 (단계 3c): 표면 무늬(`surface` 0 이상), 해진 느낌(`wear`). 주면 예외를 던진다.
 * 텍스처 옵션(환경 맵·그림자·하늘 가림)은 만들 때 값이 있어야 한다 (공유 uniform이면 나중에 바꿔 넣을 수 있다).
 */
export function createPbrNodeMaterial(options: PbrOptions): MeshBasicNodeMaterial {
  if ((options.surface ?? PBR_DEFAULTS.surface) >= 0) throw new Error('PBR TSL판은 아직 표면 무늬(surface)를 받지 않는다 (docs/plans/webgpu.md 단계 3c)');
  if (options.wear) throw new Error('PBR TSL판은 아직 해진 느낌(wear)을 받지 않는다 (docs/plans/webgpu.md 단계 3c)');
  const d = PBR_DEFAULTS;
  const opacity = options.opacity ?? d.opacity;
  const material = new MeshBasicNodeMaterial();
  material.side = options.side ?? FrontSide;
  material.transparent = opacity < 1;
  // 반투명하면 미리 곱한 알파로 내서 반사가 흐려지지 않는다.
  material.premultipliedAlpha = opacity < 1;
  material.depthWrite = opacity >= 1;

  const baseColor = vec3Node(options.baseColor ?? d.baseColor);
  const metallicU = floatNode(options.metallic ?? d.metallic);
  const roughnessU = floatNode(options.roughness ?? d.roughness);
  const emissive = vec3Node(options.emissive ?? d.emissive);
  const lightDir = vec3Node(options.lightDir);
  const lightColorU = vec3Node(options.lightColor ?? d.lightColor);
  const skyColor = vec3Node(options.skyColor ?? d.skyColor);
  const groundColor = vec3Node(options.groundColor ?? d.groundColor);
  const up = vec3Node(options.up ?? d.up);
  const exposure = floatNode(options.exposure ?? d.exposure);
  const tone = vec3Node(PBR_TONE);
  const metersPerUnit = floatNode(options.metersPerUnit ?? d.metersPerUnit);
  const opacityU = uniform(opacity);
  const envIntensity = floatNode(options.envIntensity ?? d.envIntensity);
  const envMaxLod = floatNode(options.envMaxLod ?? d.envMaxLod);
  const sheen = vec3Node(options.sheen ?? d.sheen);
  const sheenRoughness = floatNode(options.sheenRoughness ?? d.sheenRoughness);
  const translucency = vec3Node(options.translucency ?? d.translucency);
  const hasSheen = options.sheen !== undefined;
  const hasTranslucency = options.translucency !== undefined;

  const envMap = cubeInput(options.envMap);
  const screen = options.screenLights;
  const screenCount = screen ? floatNode(screen.count) : null;
  const screenPos = screen ? uniformArray(fixed(screen.positions, () => new Vector3(), PBR_SCREEN_LIGHTS), 'vec3') : null;
  const screenNormal = screen ? uniformArray(fixed(screen.normals, () => new Vector3(0, 0, 1), PBR_SCREEN_LIGHTS), 'vec3') : null;
  const screenColor = screen ? uniformArray(fixed(screen.colors, () => new Vector3(), PBR_SCREEN_LIGHTS), 'vec3') : null;
  const screenSize = screen ? floatNode(screen.size) : null;

  /** 화면 빛을 모두 더한 직사광. base를 검게 주면 반사만 남는다 (보풀 광택도 빠진다) */
  const screenLights = (n: V3, v: V3, worldPos: V3, base: V3, metallic: F, roughness: F, withSheen: boolean): V3 => {
    const sum = vec3(0).toVar();
    Loop(PBR_SCREEN_LIGHTS, ({ i }: { i: Node<'int'> }) => {
      If(float(i).greaterThanEqual(screenCount!), () => {
        Break();
      });
      const toLight = (screenPos!.element(i) as unknown as V3).sub(worldPos);
      const d2 = dot(toLight, toLight);
      const l = toLight.mul(inverseSqrt(max(d2, 1e-6)));
      const facing = max(dot(l.negate(), normalize(screenNormal!.element(i) as unknown as V3)), 0);
      const color = (screenColor!.element(i) as unknown as V3).mul(facing).div(d2.add(screenSize!.mul(screenSize!)));
      sum.addAssign(pbrDirect(n, v, l, base, metallic, roughness, color));
      if (withSheen && hasSheen) sum.addAssign(pbrSheen(n, v, l, sheen, sheenRoughness, color));
    });
    return sum;
  };

  material.fragmentNode = Fn((_inputs: [], builder: NodeBuilder) => {
    const worldPos = positionWorld;
    const geometryNormal = select(frontFacing, normalWorldGeometry, normalWorldGeometry.negate()).toVar();
    const n = vec3(geometryNormal).toVar();
    const v = normalize(cameraPosition.sub(worldPos));
    const instanced = (builder.object as { instanceColor?: unknown } | null)?.instanceColor;
    const base = vec3(instanced ? instanceColorNode : baseColor).toVar();
    const metallic = float(metallicU).toVar();
    const roughness = float(roughnessU).toVar();
    const vUv = uv();

    if (options.map) {
      const mapTexel = texture(options.map, vUv);
      const alphaTest = options.alphaTest ?? d.alphaTest;
      if (alphaTest > 0) Discard(mapTexel.a.lessThan(alphaTest));
      const texel = srgbToLinear(mapTexel.rgb);
      base.mulAssign(texel);
      const mapBump = options.mapBump ?? d.mapBump;
      if (mapBump > 0) {
        // 밝기는 선형이라 어두운 쪽이 몰리므로 제곱근으로 펴서 높이로 쓴다 (월드 단위).
        const lum = dot(texel, vec3(0.2126, 0.7152, 0.0722));
        n.assign(surfaceBump(n, worldPos, sqrt(lum), float(mapBump).div(metersPerUnit)));
      }
    }
    if (options.metalRoughMap) {
      const mr = texture(options.metalRoughMap, vUv);
      roughness.mulAssign(mr.g);
      metallic.mulAssign(mr.b);
    }
    if (options.normalMap) {
      const scale = floatNode(options.normalScale ?? d.normalScale);
      // 화면 미분 접선 틀은 v가 그림 위쪽을 향하므로 glTF 그림의 초록을 뒤집는다 (three.js GLTFLoader와 같음).
      const raw = texture(options.normalMap, vUv).xyz.mul(2).sub(1);
      const mapN = vec3(raw.xy.mul(vec2(scale, scale.negate())), raw.z);
      n.assign(perturbNormal(n, worldPos, vUv, mapN));
    }

    const l = normalize(lightDir);
    const lightColor = vec3(lightColorU).toVar();
    if (options.lightMask) {
      const maskMatrix = uniform(options.lightMask.matrix);
      const maskUv = maskMatrix.mul(vec4(worldPos, 1)).xy;
      const inside = step(0, maskUv.x).mul(step(maskUv.x, 1)).mul(step(0, maskUv.y)).mul(step(maskUv.y, 1));
      lightColor.mulAssign(texture(options.lightMask.texture, maskUv).r.mul(inside));
    }
    if (options.shadow) lightColor.mulAssign(shadowFactor(options.shadow, worldPos, geometryNormal));
    const direct = pbrDirect(n, v, l, base, metallic, roughness, lightColor).toVar();
    if (hasSheen) direct.addAssign(pbrSheen(n, v, l, sheen, sheenRoughness, lightColor));
    // 비침: 요철을 넣지 않은 면 법선으로 뒤에서 든 몫을 잰다.
    if (hasTranslucency) direct.addAssign(base.mul(translucency).mul(lightColor).mul(max(dot(geometryNormal.negate(), l), 0)));
    if (screen) direct.addAssign(screenLights(n, v, worldPos, base, metallic, roughness, true));

    // 하늘 가림: 하늘 빛은 보이는 몫만큼, 땅에서 되비친 빛은 그 절반만큼만 줄인다.
    const sky = options.occlusion ? mix(float(1), skyVisibility(options.occlusion, worldPos, geometryNormal), floatNode(options.occlusion.strength ?? d.occlusionStrength)) : float(1);
    const diffuseLight = vec3(0).toVar();
    const specularLight = vec3(0).toVar();
    const ambient = vec3(0).toVar();
    if (envMap) {
      If(envIntensity.greaterThan(0), () => {
        const rough = clamp(roughness, 0.04, 1);
        const r = reflect(v.negate(), n);
        specularLight.assign(envMap(r).level(sqrt(rough).mul(envMaxLod)).rgb.mul(envIntensity).mul(sky));
        diffuseLight.assign(envMap(n).level(max(envMaxLod.sub(2), 0)).rgb.mul(envIntensity).mul(sky));
        ambient.assign(pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight));
        if (hasSheen) ambient.addAssign(pbrSheenAmbient(n, v, sheen, diffuseLight));
      }).Else(() => {
        ambient.assign(hemisphere(n, v, base, metallic, roughness, sky));
      });
    } else {
      ambient.assign(hemisphere(n, v, base, metallic, roughness, sky));
    }
    const color = direct.add(ambient).add(emissive).mul(exposure).toVar();
    const alpha = float(1).toVar();
    if (opacity < 1) {
      // 반사만 따로 구한다: 바탕색이 검으면 유전체는 반사(F0 4%)만 남는다.
      const black = vec3(0);
      const zero = float(0);
      const reflection = pbrDirect(n, v, l, black, zero, roughness, lightColor).toVar();
      if (screen) reflection.addAssign(screenLights(n, v, worldPos, black, zero, roughness, false));
      const hemiReflection = pbrAmbient(n, v, up, black, zero, roughness, skyColor, groundColor);
      reflection.addAssign(envMap ? select(envIntensity.greaterThan(0), pbrAmbientLit(n, v, black, zero, roughness, diffuseLight, specularLight), hemiReflection) : hemiReflection);
      reflection.mulAssign(exposure);
      const fresnel = pow(max(dot(n, v), 0).oneMinus(), 5);
      alpha.assign(mix(opacityU, float(1), fresnel));
      // 미리 곱한 알파: 퍼지는 빛은 alpha만큼, 반사는 그대로 더한다.
      color.assign(color.sub(reflection).mul(alpha).add(reflection));
    }
    const mapped = select(tone.x.greaterThan(0.5), agxFilm(color.mul(tone.y), tone.z), acesFilm(color));
    // 렌더러가 sRGB로 바꾸므로 톤 매핑한 선형 값을 그대로 낸다.
    return vec4(mapped, alpha);

    function hemisphere(n: V3, v: V3, base: V3, metallic: F, roughness: F, sky: F): V3 {
      const ground = groundColor.mul(mix(float(1), sky, 0.5));
      const lit = pbrAmbient(n, v, up, base, metallic, roughness, skyColor.mul(sky), ground).toVar();
      if (hasSheen) lit.addAssign(pbrSheenAmbient(n, v, sheen, mix(ground, skyColor.mul(sky), dot(n, normalize(up)).mul(0.5).add(0.5))));
      return lit;
    }
  })();
  return material;
}

/** 접선 공간 법선(mapN)을 화면 미분으로 만든 접선 틀로 돌린다 (Schüler의 cotangent frame) */
const perturbNormal = Fn(([n, pos, vUv, mapN]: [V3, V3, Node<'vec2'>, V3]) => {
  const dp1 = dFdx(pos);
  const dp2 = dFdy(pos);
  const duv1 = dFdx(vUv);
  const duv2 = dFdy(vUv);
  const dp2perp = cross(dp2, n);
  const dp1perp = cross(n, dp1);
  const t = dp2perp.mul(duv1.x).add(dp1perp.mul(duv2.x));
  const b = dp2perp.mul(duv1.y).add(dp1perp.mul(duv2.y));
  const scale = inverseSqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
  return normalize(mat3(t.mul(scale), b.mul(scale), n).mul(mapN));
});

/** 빛 쪽 깊이 그림으로 본 직사광이 닿는 몫 (0 가림 ~ 1 받음). 3×3 하드웨어 비교 샘플 */
function shadowFactor(shadow: NonNullable<PbrOptions['shadow']>, worldPos: V3, geometryNormal: V3): F {
  const d = PBR_DEFAULTS;
  const map = textureInput(shadow.texture)!;
  const matrix = uniform(shadow.matrix);
  const bias = floatNode(shadow.bias ?? d.shadowBias);
  const normalBias = floatNode(shadow.normalBias ?? d.shadowNormalBias);
  const texel = floatNode(shadow.texel);
  return Fn(() => {
    const p = matrix.mul(vec4(worldPos.add(geometryNormal.mul(normalBias)), 1)).xyz;
    const result = float(1).toVar();
    const outside = p.x.lessThanEqual(0).or(p.x.greaterThanEqual(1)).or(p.y.lessThanEqual(0)).or(p.y.greaterThanEqual(1)).or(p.z.greaterThanEqual(1));
    If(outside.not(), () => {
      const depth = p.z.sub(bias);
      const sum = float(0).toVar();
      for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
          sum.addAssign(texture(map, p.xy.add(vec2(x, y).mul(texel).mul(1.5))).compare(depth));
        }
      }
      result.assign(sum.div(9));
    });
    return result;
  })();
}

/** 하늘 여러 방향의 깊이 그림 묶음으로 본 하늘이 보이는 몫 */
function skyVisibility(occlusion: NonNullable<PbrOptions['occlusion']>, worldPos: V3, n: V3): F {
  const map = textureInput(occlusion.texture)!;
  const matrices = uniformArray(fixed(occlusion.matrices, () => new Matrix4()), 'mat4');
  const dirs = uniformArray(fixed(occlusion.directions, () => new Vector3(0, 1, 0)), 'vec3');
  const views = floatNode(occlusion.views);
  const bias = floatNode(occlusion.bias ?? PBR_DEFAULTS.occlusionBias);
  return Fn(() => {
    const sum = float(0).toVar();
    const weight = float(0).toVar();
    const flatSum = float(0).toVar();
    const count = float(0).toVar();
    Loop(PBR_OCCLUSION_VIEWS, ({ i }: { i: Node<'int'> }) => {
      If(float(i).greaterThanEqual(views), () => {
        Break();
      });
      const p = (matrices.element(i) as unknown as Node<'mat4'>).mul(vec4(worldPos.add(n.mul(bias)), 1)).xyz;
      const seen = texture(map, p.xy).compare(p.z.sub(0.002));
      const w = max(dot(n, dirs.element(i) as unknown as V3), 0);
      sum.addAssign(seen.mul(w));
      weight.addAssign(w);
      flatSum.addAssign(seen);
      count.addAssign(1);
    });
    const result = float(1).toVar();
    If(count.greaterThan(0), () => {
      const even = flatSum.div(count);
      result.assign(select(weight.greaterThan(0.05), mix(even, sum.div(weight), smoothstep(0.05, 0.5, weight.div(count))), even));
    });
    return result;
  })();
}

/** 텍스처 옵션을 텍스처 노드로. 공유 uniform이면 그리기마다 값을 읽는다. 값이 없으면 `null` */
function textureInput(input: Texture | SharedUniform<Texture | null> | null | undefined) {
  if (!input) return null;
  if (!('value' in input) || (input as unknown as Texture).isTexture) return texture(input as Texture);
  const shared = input as SharedUniform<Texture | null>;
  if (!shared.value) throw new Error('PBR TSL판의 공유 텍스처는 만들 때 값이 있어야 한다 (docs/plans/webgpu.md 단계 3c)');
  const node = texture(shared.value);
  node.onRenderUpdate(() => shared.value ?? node.value);
  return node;
}

/** 환경 큐브 맵 옵션을 방향을 받아 읽는 노드 함수로. 공유 uniform이면 그리기마다 값을 읽는다. 값이 없으면 `null` */
function cubeInput(input: PbrOptions['envMap']) {
  if (!input) return null;
  const shared = 'value' in input && !(input as unknown as Texture).isTexture ? (input as SharedUniform<Texture | null>) : null;
  const first = (shared ? shared.value : input) as CubeTexture | null;
  if (!first) throw new Error('PBR TSL판의 환경 맵은 만들 때 값이 있어야 한다 (docs/plans/webgpu.md 단계 3c)');
  return (dir: V3) => {
    const node = cubeTexture(first, dir);
    if (shared) node.onRenderUpdate(() => (shared.value as CubeTexture | null) ?? node.value);
    return node;
  };
}

/** 배열 uniform은 정한 길이라야 한다. 받은 배열이 그 길이면 그 배열을 함께 참조한다 */
function fixed<T>(given: readonly T[] | undefined, fill: () => T, length = PBR_OCCLUSION_VIEWS): T[] {
  if (given?.length === length) return given as T[];
  return Array.from({ length }, (_, i) => given?.[i] ?? fill());
}
