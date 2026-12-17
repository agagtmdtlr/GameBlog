import { DataTexture, DepthTexture, HalfFloatType, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, Matrix4, Vector3, type CubeTexture, type Texture } from 'three';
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
  fwidth,
  length,
  int,
  modelScale,
  normalGeometry,
  positionGeometry,
  attribute,
} from 'three/tsl';
import type { Material } from 'three';
import { CubeRenderTarget, FrontSide, MeshBasicNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import { acesFilm, agxFilm, linearToSrgb, luminance, srgbToLinear } from '../../node/color';
import { grazing, pbrAmbient, pbrAmbientLit, pbrDirect, pbrSheen, pbrSheenAmbient } from '../../node/pbr';
import { surfaceBump, surfacePattern } from '../../node/surface';
import { floatNode, objectFloat, objectTexture, objectVec3, objectVec4, vec3Node } from '../../node/uniforms';
import type { FloatInput, Vec3Input } from '../../uniforms';
import { pbrShareKey } from './pbrShareKey';
import { resolveSceneLights } from '../../sceneLights';
import { pbrUber } from './uber';
import type { SharedUniform } from '../../uniforms';
import { BAKED_LOCAL_NORMAL, BAKED_LOCAL_POSITION } from '../../batching/bakedLocal';
import type { PbrLook } from '../../materialPresets';
import type { UniformNode } from 'three/webgpu';
import { PBR_DEFAULTS, PBR_OCCLUSION_VIEWS, PBR_SCREEN_LIGHTS, PBR_SCREEN_SHADOWS, PBR_CLAY, PBR_TONE, PBR_TONE_CONTRAST, type PbrOptions, type PbrScreenShadow } from './pbrMaterial';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/**
 * 공용 PBR 재질의 TSL판 (WebGPU 길, docs/engine/rendering.md). `createPbrMaterial`과 같은 옵션, 같은 식이다.
 * 톤 매핑(`PBR_TONE`: ACES 근사식, AgX, 없음)과 노출은 셰이더에서 하고 선형 값을 낸다: 렌더러는 톤 매핑 없이(`NoToneMapping`)
 * sRGB 변환만 하므로 GLSL판과 같은 색이 나온다 (결정 W2 고침, 2026-12-14).
 *
 * 표면 무늬(`surface`)와 해진 느낌(`wear`)도 받는다 (3c). 둘 다 물체 자체 좌표(미터)로 읽으므로 묶음 메시(`bakedLocal`)는
 * 정점에 구운 좌표(`aLocalPos`·`aLocalNormal`)를 읽는다. 공유 uniform 텍스처(환경 맵·그림자·하늘 가림·해진 느낌 그림)는
 * 만들 때 값이 없어도 된다: 빈 대역 텍스처를 두고 그리기마다 값이 생겼는지 본다.
 */
export interface PbrNodeBuild {
  /** 정점에 구운 물체 자체 좌표를 읽는다 (정적 묶음, `lib/shading/batching`) */
  readonly bakedLocal?: boolean;
  /** 슬롯(`pbrNodeLookSlot`)이 나중에 표면 무늬를 켤 수 있게 무늬 코드를 항상 넣는다 */
  readonly switchableSurface?: boolean;
  /** 묶음 쌍둥이가 원래 재질의 슬롯 값을 함께 따르게 같은 값 uniform을 넘긴다 (안에서만 쓴다) */
  readonly look?: PbrNodeInfo['look'];
}

/** 재질에 붙여 두는 만든 틀 (`pbrNodeLookSlot`·묶음 쌍둥이가 읽는다) */
export interface PbrNodeInfo {
  readonly options: PbrOptions;
  readonly build: PbrNodeBuild;
  /** 슬롯이 넣는 보이는 값. `on`이 0이면 원래 값을 쓴다 */
  readonly look: { readonly on: UniformNode<'float'>; readonly baseColor: UniformNode<'vec3'>; readonly roughness: UniformNode<'float'>; readonly metallic: UniformNode<'float'>; readonly surface: UniformNode<'float'> };
}

export function createPbrNodeMaterial(input: PbrOptions, build: PbrNodeBuild = {}): MeshBasicNodeMaterial {
  // 장면 광원 묶음(`lights`)을 낱낱의 빛 옵션으로 편다. 아래(공유 키·쌍둥이 재질 포함)는 편 옵션만 본다
  const options = resolveSceneLights(input);
  const d = PBR_DEFAULTS;
  const opacity = options.opacity ?? d.opacity;
  const material = new MeshBasicNodeMaterial();
  material.side = options.side ?? FrontSide;
  material.transparent = opacity < 1;
  // 반투명하면 미리 곱한 알파로 내서 반사가 흐려지지 않는다.
  material.premultipliedAlpha = opacity < 1;
  material.depthWrite = opacity >= 1;
  if (options.position) material.positionNode = options.position;

  const look = build.look ?? { on: uniform(0), baseColor: uniform(new Vector3()), roughness: uniform(0), metallic: uniform(0), surface: uniform(-1) };
  const surfaceStatic = options.surface ?? d.surface;
  // 같은 구조의 재질은 노드 빌드를 나눠 쓴다: 재질마다 다른 값은 그리기 직전에 그 물체의 재질에서 읽는다.
  const params: PbrParams = {
    baseColor: options.baseColor ?? d.baseColor,
    metallic: options.metallic ?? d.metallic,
    roughness: options.roughness ?? d.roughness,
    emissive: options.emissive ?? d.emissive,
    envIntensity: options.envIntensity ?? d.envIntensity,
    lightColor: options.lightColor ?? d.lightColor,
    surface: surfaceStatic,
    mapBump: options.mapBump ?? d.mapBump,
    opacity,
    exposure: options.exposure ?? d.exposure,
    wearWeights: options.wear?.weights ?? [0, 0, 0, 0],
    wearEdge: options.wear?.edge ?? 0,
    wearStrength: options.wear?.strength ?? d.wearStrength,
    wearTile: options.wear?.tile ?? d.wearTile,
    map: options.map ?? undefined,
    metalRoughMap: options.metalRoughMap ?? undefined,
    normalMap: options.normalMap ?? undefined,
  };
  const paramsOf = (m: Material) => (m.userData as { pbrParams?: PbrParams }).pbrParams ?? params;
  const lookOf = (m: Material) => (m.userData as { pbrNode?: PbrNodeInfo }).pbrNode?.look ?? look;
  const lookOn = objectFloat(material, (m) => lookOf(m).on.value).greaterThan(0.5);
  const baseColor = select(lookOn, objectVec3(material, (m) => lookOf(m).baseColor.value), objectVec3(material, (m) => paramsOf(m).baseColor)) as V3;
  const metallicU = select(lookOn, objectFloat(material, (m) => lookOf(m).metallic.value), objectFloat(material, (m) => paramsOf(m).metallic)) as F;
  const roughnessU = select(lookOn, objectFloat(material, (m) => lookOf(m).roughness.value), objectFloat(material, (m) => paramsOf(m).roughness)) as F;
  // 우버: 표면 무늬 코드를 모든 재질에 넣고 번호(-1이면 끔)로 켠다. 구운 좌표 쌍둥이는 무늬나 해진 느낌이 필요한 재질만 만든다.
  const needsLocal = surfaceStatic >= 0 || build.switchableSurface === true;
  const hasSurface = needsLocal || pbrUber();
  const surfaceU = select(lookOn, objectFloat(material, (m) => lookOf(m).surface.value), objectFloat(material, (m) => paramsOf(m).surface)) as F;
  (material.userData as { pbrNode?: PbrNodeInfo; batchTwin?: () => Material; pbrParams?: PbrParams }).pbrNode = { options, build, look };
  (material.userData as { pbrParams?: PbrParams }).pbrParams = params;
  shareProgram(material, pbrShareKey(options, build));
  // 정적 묶음(`lib/shading/batching`)이 물체 자체 좌표를 쓰는 재질에만 구운 좌표를 읽는 쌍둥이를 만든다
  if (needsLocal || options.wear) (material.userData as { batchTwin?: () => Material }).batchTwin = () => createPbrNodeMaterial(options, { ...build, bakedLocal: true, look });
  const emissive = objectVec3(material, (m) => paramsOf(m).emissive);
  const lightDir = vec3Node(options.lightDir);
  const lightColorU = objectVec3(material, (m) => paramsOf(m).lightColor);
  const skyColor = vec3Node(options.skyColor ?? d.skyColor);
  const groundColor = vec3Node(options.groundColor ?? d.groundColor);
  const up = vec3Node(options.up ?? d.up);
  const exposure = objectFloat(material, (m) => paramsOf(m).exposure);
  const tone = vec3Node(PBR_TONE);
  const toneContrast = floatNode(PBR_TONE_CONTRAST);
  const metersPerUnit = floatNode(options.metersPerUnit ?? d.metersPerUnit);
  const opacityU = objectFloat(material, (m) => paramsOf(m).opacity);
  const envIntensity = objectFloat(material, (m) => paramsOf(m).envIntensity);
  const envMaxLod = floatNode(options.envMaxLod ?? d.envMaxLod);
  const sheen = vec3Node(options.sheen ?? d.sheen);
  const sheenRoughness = floatNode(options.sheenRoughness ?? d.sheenRoughness);
  const translucency = vec3Node(options.translucency ?? d.translucency);
  const hasSheen = options.sheen !== undefined;
  const hasTranslucency = options.translucency !== undefined;

  // 텍스처 노드는 첫 그리기 때 짓는다: 그때 공유 uniform에 값이 있으면 빈 텍스처 없이 처음부터 진짜 텍스처로 짜인다.
  // 값이 늦게 생기면 그 프레임에 재질을 다시 짓게 한다 (그리기 틀이 빈 텍스처로 짜인 채 남으면 밉맵 단계가 검게 읽힌다).
  let built: ReturnType<typeof buildInputs> | null = null;
  const buildInputs = () => {
    const ready = () => {
      built = null;
      rebuildShared();
    };
    return {
      envMap: cubeInput(options.envMap, ready),
      shadowMap: textureInput(options.shadow?.texture, 'depth', ready),
      screenShadowMap: textureInput(options.screenLights?.shadow?.texture, 'depth', ready),
      occlusionMap: textureInput(options.occlusion?.texture, 'depth', ready),
      wearMap: textureInput(options.wear?.map, 'color', ready),
    };
  };
  const inputs = () => (built ??= buildInputs());
  const screen = options.screenLights;
  const screenCount = screen ? floatNode(screen.count) : null;
  const screenPos = screen ? uniformArray(fixed(screen.positions, () => new Vector3(), PBR_SCREEN_LIGHTS), 'vec3') : null;
  const screenNormal = screen ? uniformArray(fixed(screen.normals, () => new Vector3(0, 0, 1), PBR_SCREEN_LIGHTS), 'vec3') : null;
  const screenColor = screen ? uniformArray(fixed(screen.colors, () => new Vector3(), PBR_SCREEN_LIGHTS), 'vec3') : null;
  const screenSize = screen ? floatNode(screen.size) : null;

  /**
   * 화면 빛을 모두 더한 직사광. base를 검게 주면 반사만 남는다 (보풀 광택도 빠진다).
   * `shade`는 앞쪽 화면 빛들의 그림자 몫(`screenShadowFactors`, 1 = 다 받음)이다. 없으면 그림자 없이 비춘다.
   */
  const screenLights = (n: V3, v: V3, worldPos: V3, base: V3, metallic: F, roughness: F, withSheen: boolean, shade: readonly F[] | null): V3 => {
    const sum = vec3(0).toVar();
    Loop(PBR_SCREEN_LIGHTS, ({ i }: { i: Node<'int'> }) => {
      If(float(i).greaterThanEqual(screenCount!), () => {
        Break();
      });
      const toLight = (screenPos!.element(i) as unknown as V3).sub(worldPos);
      const d2 = dot(toLight, toLight);
      const l = toLight.mul(inverseSqrt(max(d2, 1e-6)));
      const facing = max(dot(l.negate(), normalize(screenNormal!.element(i) as unknown as V3)), 0);
      // i번째 그림자 몫 (그림자 없는 빛은 1). 반복 번호로 고르므로 앞에서부터 select를 겹친다
      const lit = shade ? shade.reduceRight<F>((rest, s, k) => select(float(i).equal(k), s, rest), float(1)) : float(1);
      const color = (screenColor!.element(i) as unknown as V3).mul(facing.mul(lit)).div(d2.add(screenSize!.mul(screenSize!)));
      sum.addAssign(pbrDirect(n, v, l, base, metallic, roughness, color));
      if (withSheen && hasSheen) sum.addAssign(pbrSheen(n, v, l, sheen, sheenRoughness, color));
    });
    return sum;
  };

  material.fragmentNode = Fn((_inputs: [], builder: NodeBuilder) => {
    const { envMap, shadowMap, screenShadowMap, occlusionMap, wearMap } = inputs();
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
      const mapTexel = objectTexture(material, (m) => paramsOf(m).map!).sample(vUv);
      const alphaTest = options.alphaTest ?? d.alphaTest;
      if (alphaTest > 0) Discard(mapTexel.a.lessThan(alphaTest));
      const texel = srgbToLinear(mapTexel.rgb);
      base.mulAssign(texel);
      const mapBump = options.mapBump ?? d.mapBump;
      if (mapBump > 0) {
        const mapBumpU = objectFloat(material, (m) => paramsOf(m).mapBump);
        // 밝기는 선형이라 어두운 쪽이 몰리므로 제곱근으로 펴서 높이로 쓴다 (월드 단위).
        const lum = luminance(texel);
        n.assign(surfaceBump(n, worldPos, sqrt(lum), mapBumpU.div(metersPerUnit)));
      }
    }
    if (options.metalRoughMap) {
      const mr = objectTexture(material, (m) => paramsOf(m).metalRoughMap!).sample(vUv);
      roughness.mulAssign(mr.g);
      metallic.mulAssign(mr.b);
    }
    if (options.normalMap) {
      const scale = floatNode(options.normalScale ?? d.normalScale);
      // 화면 미분 접선 틀은 v가 그림 위쪽을 향하므로 glTF 그림의 초록을 뒤집는다 (three.js GLTFLoader와 같음).
      const raw = objectTexture(material, (m) => paramsOf(m).normalMap!).sample(vUv).xyz.mul(2).sub(1);
      const mapN = vec3(raw.xy.mul(vec2(scale, scale.negate())), raw.z);
      n.assign(perturbNormal(n, worldPos, vUv, mapN));
    }

    if (hasSurface) {
      const localPos = (build.bakedLocal ? attribute(BAKED_LOCAL_POSITION, 'vec3') : positionGeometry.mul(modelScale.x)) as V3;
      const localNormal = (build.bakedLocal ? attribute(BAKED_LOCAL_NORMAL, 'vec3') : normalGeometry) as V3;
      const tone = float(1).toVar();
      const height = float(0).toVar();
      const bump = float(0).toVar();
      // 무늬를 끈 슬롯(-1)은 값을 그대로 둔다. 무늬의 요철 높이는 미터라서 월드 단위로 바꿔 넘긴다.
      If(surfaceU.greaterThanEqual(0), () => {
        const pattern = surfacePattern(int(surfaceU.add(0.5)), localPos.mul(metersPerUnit), normalize(localNormal), vec3(1, 0, 0));
        tone.assign(pattern.tone);
        height.assign(pattern.height);
        bump.assign(pattern.bump);
        roughness.assign(pattern.roughness);
        metallic.assign(pattern.metallic);
      });
      base.mulAssign(tone);
      n.assign(surfaceBump(n, worldPos, height, bump.div(metersPerUnit)));
    }
    if (options.wear) {
      const wear = options.wear;
      const weights = objectVec4(material, (m) => paramsOf(m).wearWeights);
      const edgeAmount = objectFloat(material, (m) => paramsOf(m).wearEdge);
      const strength = objectFloat(material, (m) => paramsOf(m).wearStrength);
      const localPos = (build.bakedLocal ? attribute(BAKED_LOCAL_POSITION, 'vec3') : positionGeometry.mul(modelScale.x)) as V3;
      const localNormal = (build.bakedLocal ? attribute(BAKED_LOCAL_NORMAL, 'vec3') : normalGeometry) as V3;
      let sample: Node<'vec4'>;
      if ((wear.uvScale ?? 0) > 0) {
        // 움직이는 천처럼 정점이 옮겨 다니는 메시는 uv로 읽어 흔적이 천에 붙어 다니게 한다.
        sample = wearMap!(vUv.mul(wear.uvScale!)) as unknown as Node<'vec4'>;
      } else {
        // 세 축으로 깔아 법선 쪽 무게로 섞는다. 축마다 자리를 어긋나게 해 같은 흔적이 겹쳐 보이지 않게 한다.
        const wn = normalize(localNormal);
        const w3 = pow(wn.abs(), vec3(4)).toVar();
        w3.divAssign(max(w3.x.add(w3.y).add(w3.z), 1e-5));
        const q = localPos.mul(metersPerUnit).div(objectFloat(material, (m) => paramsOf(m).wearTile));
        sample = (wearMap!(q.zy.add(vec2(0.37, 0.11))) as unknown as Node<'vec4'>)
          .mul(w3.x)
          .add((wearMap!(q.xz.add(vec2(0.73, 0.59))) as unknown as Node<'vec4'>).mul(w3.y))
          .add((wearMap!(q.xy) as unknown as Node<'vec4'>).mul(w3.z));
      }
      // 모서리 몫: 화면에서 법선이 도는 빠르기 / 자리가 옮는 빠르기 = 굽은 정도 (1/반지름, 미터)
      const turn = length(fwidth(geometryNormal));
      const move = length(fwidth(worldPos)).mul(metersPerUnit);
      const edge = smoothstep(120, 600, turn.div(max(move, 1e-7))).mul(clamp(sample.a.add(sample.r).add(0.45), 0, 1));
      roughness.assign(clamp(roughness.add(dot(weights, sample).add(edgeAmount.mul(edge)).mul(strength)), 0.04, 1));
    }

    options.coat?.({ base, roughness, metallic, worldPos, normal: geometryNormal });

    // 편집기의 광원 보기: 받은 빛만 보이게 같은 회색 흙으로 바꾼다 (개발 서버에서만 셰이더에 넣는다)
    if (import.meta.env.DEV) {
      If(floatNode(PBR_CLAY).greaterThan(0.5), () => {
        base.assign(vec3(0.6));
        metallic.assign(float(0));
        roughness.assign(float(0.85));
      });
    }
    const l = normalize(lightDir);
    const lightColor = vec3(lightColorU).toVar();
    if (options.lightMask) {
      const maskMatrix = uniform(options.lightMask.matrix);
      const maskUv = maskMatrix.mul(vec4(worldPos, 1)).xy;
      const inside = step(0, maskUv.x).mul(step(maskUv.x, 1)).mul(step(0, maskUv.y)).mul(step(maskUv.y, 1));
      lightColor.mulAssign(texture(options.lightMask.texture, maskUv).r.mul(inside));
    }
    if (options.shadow) lightColor.mulAssign(shadowFactor(options.shadow, shadowMap!, worldPos, geometryNormal));
    const direct = pbrDirect(n, v, l, base, metallic, roughness, lightColor).toVar();
    if (hasSheen) direct.addAssign(pbrSheen(n, v, l, sheen, sheenRoughness, lightColor));
    // 비침: 요철을 넣지 않은 면 법선으로 뒤에서 든 몫을 잰다.
    if (hasTranslucency) direct.addAssign(base.mul(translucency).mul(lightColor).mul(max(dot(geometryNormal.negate(), l), 0)));
    // 화면 빛 그림자는 한 번만 읽어 퍼지는 빛과 반사(반투명)가 함께 쓴다
    const screenShade = screen?.shadow ? screenShadowFactors(screen.shadow, screenShadowMap!, worldPos, geometryNormal) : null;
    if (screen) direct.addAssign(screenLights(n, v, worldPos, base, metallic, roughness, true, screenShade));

    // 하늘 가림: 하늘 빛은 보이는 몫만큼, 땅에서 되비친 빛은 그 절반만큼만 줄인다.
    const sky = options.occlusion ? mix(float(1), skyVisibility(options.occlusion, occlusionMap!, worldPos, geometryNormal), floatNode(options.occlusion.strength ?? d.occlusionStrength)) : float(1);
    const diffuseLight = vec3(0).toVar();
    const specularLight = vec3(0).toVar();
    const ambient = vec3(0).toVar();
    if (envMap) {
      If(envIntensity.greaterThan(0), () => {
        const rough = clamp(roughness, 0.04, 1);
        const r = reflect(v.negate(), n);
        specularLight.assign(envMap(r, sqrt(rough).mul(envMaxLod)).rgb.mul(envIntensity).mul(sky));
        diffuseLight.assign(envMap(n, max(envMaxLod.sub(2), 0)).rgb.mul(envIntensity).mul(sky));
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
      if (screen) reflection.addAssign(screenLights(n, v, worldPos, black, zero, roughness, false, screenShade));
      const hemiReflection = pbrAmbient(n, v, up, black, zero, roughness, skyColor, groundColor);
      reflection.addAssign(envMap ? select(envIntensity.greaterThan(0), pbrAmbientLit(n, v, black, zero, roughness, diffuseLight, specularLight), hemiReflection) : hemiReflection);
      reflection.mulAssign(exposure);
      const fresnel = grazing(max(dot(n, v), 0), 5);
      alpha.assign(mix(opacityU, float(1), fresnel));
      // 미리 곱한 알파: 퍼지는 빛은 alpha만큼, 반사는 그대로 더한다.
      color.assign(color.sub(reflection).mul(alpha).add(reflection));
    }
    // 없음(2): 톤 매핑 전 밝기를 그대로 낸다 (HDR 타깃에 그리고 스크린 패스 `hdrCamera`가 노출·톤을 맡는다)
    const mapped = select(tone.x.greaterThan(1.5), color, select(tone.x.greaterThan(0.5), agxFilm(color.mul(tone.y), tone.z, toneContrast), acesFilm(color)));
    // 렌더러가 sRGB로 바꾸므로 톤 매핑한 선형 값을 그대로 낸다.
    // 반투명은 예외: GLSL판은 sRGB로 바꾼 미리 곱한 색을 sRGB 값 위에 더해(반사가 크게 보인다) 유리 테두리·반사가 또렷하다.
    // 선형 프레임 버퍼에서 이를 비슷하게 맞추려고 sRGB로 바꾼 값을 선형 값처럼 낸다 (유리잔 테두리가 사라지지 않게).
    return vec4(opacity < 1 ? linearToSrgb(mapped) : mapped, alpha);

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
function shadowFactor(shadow: NonNullable<PbrOptions['shadow']>, map: NonNullable<ReturnType<typeof textureInput>>, worldPos: V3, geometryNormal: V3): F {
  const d = PBR_DEFAULTS;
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
          sum.addAssign(map(p.xy.add(vec2(x, y).mul(texel).mul(1.5)), (t) => t.compare(depth)) as unknown as F);
        }
      }
      result.assign(sum.div(9));
    });
    return result;
  })();
}

/**
 * 화면 빛 그림자 몫 (`PbrScreenLights.shadow`, 2026-12-17): 앞쪽 화면 빛 i마다 원근 깊이 그림(가로 i번째 칸)으로 본 받는 몫 (1 = 다 받음).
 * 칸 밖(카메라 시야 밖)과 그림자를 쓰지 않는 빛(`count` 넘는 것)은 1이다. 화면 빛은 넓은 판이라 네 점을 1.5칸 간격으로 읽어 무르게 한다.
 */
function screenShadowFactors(shadow: NonNullable<PbrScreenShadow>, map: NonNullable<ReturnType<typeof textureInput>>, worldPos: V3, n: V3): F[] {
  const matrices = uniformArray(fixed(shadow.matrices, () => new Matrix4(), PBR_SCREEN_SHADOWS), 'mat4');
  const count = floatNode(shadow.count);
  const bias = floatNode(shadow.bias);
  const normalBias = floatNode(shadow.normalBias);
  const texel = floatNode(shadow.texel);
  const tiles = PBR_SCREEN_SHADOWS;
  return Array.from({ length: tiles }, (_, i) =>
    Fn(() => {
      const result = float(1).toVar();
      If(float(i).lessThan(count), () => {
        const clip = (matrices.element(i) as unknown as Node<'mat4'>).mul(vec4(worldPos.add(n.mul(normalBias)), 1)).toVar();
        If(clip.w.greaterThan(1e-4), () => {
          const p = clip.xyz.div(clip.w).toVar();
          // 칸 하나의 픽셀 크기 (그림 자리): 가로는 칸 수로 나눈다
          const step = vec2(texel.div(tiles), texel).mul(1.5);
          const lo = vec2(i / tiles, 0).add(step);
          const hi = vec2((i + 1) / tiles, 1).sub(step);
          const inside = p.x.greaterThan(lo.x).and(p.x.lessThan(hi.x)).and(p.y.greaterThan(lo.y)).and(p.y.lessThan(hi.y)).and(p.z.lessThan(1));
          If(inside, () => {
            const depth = p.z.sub(bias);
            const sum = float(0).toVar();
            for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
              sum.addAssign(map(p.xy.add(vec2(x, y).mul(step)), (t) => t.compare(depth)) as unknown as F);
            }
            result.assign(sum.div(4));
          });
        });
      });
      return result;
    })(),
  );
}

/** 하늘 여러 방향의 깊이 그림 묶음으로 본 하늘이 보이는 몫 */
function skyVisibility(occlusion: NonNullable<PbrOptions['occlusion']>, map: NonNullable<ReturnType<typeof textureInput>>, worldPos: V3, n: V3): F {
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
      const seen = map(p.xy, (t) => t.compare(p.z.sub(0.002))) as unknown as F;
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

type TextureKind = 'color' | 'depth';

/**
 * 값이 아직 없는 공유 텍스처 자리에 두는 빈 텍스처. 샘플러(필터·반복)는 처음 본 텍스처로 정해지므로 진짜 텍스처와 같은 설정을 준다
 * (밉맵 필터가 없으면 샘플러가 가장 큰 단계만 읽어 흐린 반사가 검게 나온다).
 */
const PLACEHOLDERS: { color?: Texture; depth?: Texture; cube?: CubeTexture } = {};
function placeholder(kind: TextureKind): Texture {
  if (kind === 'color') {
    if (!PLACEHOLDERS.color) {
      const color = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      color.wrapS = color.wrapT = RepeatWrapping;
      color.magFilter = LinearFilter;
      color.minFilter = LinearMipmapLinearFilter;
      color.generateMipmaps = true;
      color.needsUpdate = true;
      PLACEHOLDERS.color = color;
    }
    return PLACEHOLDERS.color;
  }
  if (!PLACEHOLDERS.depth) {
    const depth = new DepthTexture(1, 1);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    PLACEHOLDERS.depth = depth;
  }
  return PLACEHOLDERS.depth;
}
function placeholderCube(): CubeTexture {
  return (PLACEHOLDERS.cube ??= new CubeRenderTarget(1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }).texture);
}

/**
 * 텍스처 옵션을 읽는 함수로. 만들 때 기준 텍스처 노드를 하나 두고 공유 uniform에 이으며(그리기마다 값을 읽는다, 값이 없을 땐 빈 텍스처),
 * 부르면 그 노드의 `sample(uv)` 복제(기준 노드의 값을 따른다)를 `shape`로 변형해 돌려준다. 옵션이 없으면 `null`.
 * 셰이더 함수 안이 아니라 재질을 만들 때 불러야 한다 (기준 노드가 재질마다 하나라야 값이 갈아 끼워진다).
 */
function textureInput(input: Texture | SharedUniform<Texture | null> | null | undefined, kind: TextureKind, ready: () => void) {
  if (!input) return null;
  const shared = 'value' in input && !(input as unknown as Texture).isTexture ? (input as SharedUniform<Texture | null>) : null;
  const empty = placeholder(kind);
  const base = texture((shared ? (shared.value ?? empty) : input) as Texture);
  if (shared) base.onRenderUpdate(followShared(shared, empty, ready));
  return (uvNode: Node<'vec2'>, shape: (node: ReturnType<typeof texture>) => ReturnType<typeof texture> = (node) => node): Node<'vec4'> =>
    shape(base.sample(uvNode)) as unknown as Node<'vec4'>;
}

/** 환경 큐브 맵 옵션을 `(방향, 밉 단계)`로 읽는 함수로 (`textureInput`과 같은 방식). 값이 없을 땐 빈 큐브. 옵션이 없으면 `null` */
function cubeInput(input: PbrOptions['envMap'], ready: () => void) {
  if (!input) return null;
  const shared = 'value' in input && !(input as unknown as Texture).isTexture ? (input as SharedUniform<Texture | null>) : null;
  const empty = placeholderCube();
  const base = cubeTexture(((shared ? shared.value : input) ?? empty) as CubeTexture);
  if (shared) base.onRenderUpdate(followShared(shared, empty, ready));
  return (dir: V3, level: F): Node<'vec4'> => base.sample(dir).level(level) as unknown as Node<'vec4'>;
}

/** 공유 uniform의 텍스처를 그리기마다 넘긴다 (값이 없으면 빈 텍스처). 빈 텍스처로 짜인 뒤 처음 값이 생기면 `ready`를 부른다 */
function followShared(shared: SharedUniform<Texture | null>, empty: Texture, ready: () => void) {
  let waiting = shared.value === null;
  return () => {
    if (waiting && shared.value) {
      waiting = false;
      ready();
    }
    return shared.value ?? empty;
  };
}

/** 배열 uniform은 정한 길이라야 한다. 받은 배열이 그 길이면 그 배열을 함께 참조한다 */
function fixed<T>(given: readonly T[] | undefined, fill: () => T, length = PBR_OCCLUSION_VIEWS): T[] {
  if (given?.length === length) return given as T[];
  return Array.from({ length }, (_, i) => given?.[i] ?? fill());
}

/** 만든 재질의 틀 (`createPbrNodeMaterial`이 붙여 둔 것). PBR 노드 재질이 아니면 `null` */
export function pbrNodeInfo(material: unknown): PbrNodeInfo | null {
  return (material as { userData?: { pbrNode?: PbrNodeInfo } } | null)?.userData?.pbrNode ?? null;
}

/**
 * 재질 슬롯 (편집기의 재질 바꾸기, 결정 C6)의 TSL판. `pbrLookSlot`과 같은 일을 한다: 프리셋의 보이는 값을 넣거나(`apply(look)`)
 * `null`이면 만든 때의 값으로 되돌린다. 표면 무늬를 슬롯으로 켜려면 재질을 `switchableSurface`로 만들어야 한다.
 */
export function pbrNodeLookSlot(...materials: MeshBasicNodeMaterial[]): { apply(look: PbrLook | null): void } {
  return {
    apply(look) {
      for (const material of materials) {
        const info = pbrNodeInfo(material);
        if (!info) throw new Error('PBR 노드 재질이 아니다');
        if (!look) {
          info.look.on.value = 0;
        } else {
          info.look.on.value = 1;
          info.look.baseColor.value.set(...look.baseColor);
          info.look.roughness.value = look.roughness;
          info.look.metallic.value = look.metallic;
          info.look.surface.value = look.surface;
        }
      }
    },
  };
}

type PbrParams = {
  baseColor: Vec3Input;
  metallic: FloatInput;
  roughness: FloatInput;
  emissive: Vec3Input;
  envIntensity: FloatInput;
  lightColor: Vec3Input;
  surface: number;
  mapBump: number;
  opacity: number;
  exposure: FloatInput;
  wearWeights: readonly number[];
  wearEdge: number;
  wearStrength: FloatInput;
  wearTile: FloatInput;
  map?: Texture;
  metalRoughMap?: Texture;
  normalMap?: Texture;
};

/**
 * 노드 빌드 공유: 구조 키가 같은 재질은 three의 노드 빌더 캐시(재질 키 + 물체 틀)가 같아 첫 재질의 빌드를 함께 쓴다.
 * 늦게 생긴 공유 텍스처로 다시 지을 때는 키의 `epoch`가 바뀌고, 지금까지 만든 재질을 모두 다시 짓게 한다.
 */
let epoch = 0;
const sharing = new Set<WeakRef<MeshBasicNodeMaterial>>();

function shareProgram(material: MeshBasicNodeMaterial, key: string): void {
  material.customProgramCacheKey = () => `${key}|${epoch}`;
  sharing.add(new WeakRef(material));
}

function rebuildShared(): void {
  epoch++;
  for (const ref of sharing) {
    const material = ref.deref();
    if (material) material.needsUpdate = true;
    else sharing.delete(ref);
  }
}
