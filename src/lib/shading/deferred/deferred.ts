import {
  AlwaysDepth,
  BufferGeometry,
  DepthTexture,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  HalfFloatType,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  NormalBlending,
  RGBAFormat,
  RGFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type IUniform,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { resolveShading } from '../chunks';
import { PBR_FRAGMENT_SHADER, PBR_VERTEX_SHADER } from '../styles/pbr/pbrMaterial';
import gbufferWriteGlsl from './gbufferWrite.glsl?raw';
import gbufferReadGlsl from './gbufferRead.glsl?raw';
import lightingVert from './lighting.vert?raw';

/** G버퍼 그리기 조각 셰이더: 공용 PBR 원문 앞에 출력 넷과 `pbrWriteGBuffer`를 붙인다 (`PBR_GBUFFER`를 켜서 쓴다) */
export const GBUFFER_FRAGMENT_SHADER: string = resolveShading(`${gbufferWriteGlsl}\n${PBR_FRAGMENT_SHADER}`);

/** 조명 패스 조각 셰이더: 공용 PBR 원문 앞에 G버퍼 uniform과 `pbrReadGBuffer`를 붙인다 (`PBR_LIGHTING_PASS`를 켜서 쓴다) */
export const LIGHTING_FRAGMENT_SHADER: string = resolveShading(`${gbufferReadGlsl}\n${PBR_FRAGMENT_SHADER}`);

export const LIGHTING_VERTEX_SHADER: string = lightingVert;

/**
 * G버퍼 칸 (색 첨부 순서). 한 값만 갖는 성분은 `material` 한 장의 채널을 나눠 쓴다 (2026-12-14 사용자 요청).
 * 픽셀마다 RGBA8 셋 + RG16F 하나 = 16바이트, 그리고 깊이.
 */
export const GBUFFER_LAYOUT = [
  { name: 'base', format: RGBAFormat, type: UnsignedByteType, channels: '바탕색 RGB (제곱근으로 편 0~2), A 1' },
  { name: 'normal', format: RGFormat, type: HalfFloatType, channels: '월드 법선 (팔면체 펼침 두 값)' },
  { name: 'material', format: RGBAFormat, type: UnsignedByteType, channels: 'R 거칠기, G 금속성, B 환경 빛 세기 (0~2), A 표시 비트 (그림자·빛 가림 그림·화면 빛)' },
  { name: 'emissive', format: RGBAFormat, type: UnsignedByteType, channels: '스스로 내는 빛 RGBM (0~8)' },
] as const;

/** G버퍼에 담을 수 있는 값의 끝 (`chunks/gbuffer.glsl`과 같게 둔다). 넘으면 그 재질은 포워드로 그린다 */
const RANGE = { base: 2, emissive: 8, envIntensity: 2 } as const;

/** 공용 PBR 재질인지 (`createPbrMaterial`이 만든 재질) */
export function isPbrMaterial(material: Material): material is ShaderMaterial {
  return material instanceof ShaderMaterial && material.fragmentShader === PBR_FRAGMENT_SHADER && material.vertexShader === PBR_VERTEX_SHADER;
}

type Uniforms = Record<string, IUniform>;

const sameVector = (a: IUniform, b: IUniform) => (a.value as Vector3).equals(b.value as Vector3);
const sameNumber = (a: IUniform, b: IUniform) => a.value === b.value;
const sameVectors = (a: IUniform, b: IUniform) => {
  const x = a.value as Vector3[];
  const y = b.value as Vector3[];
  return x === y || (x.length === y.length && x.every((v, i) => v.equals(y[i])));
};
const maxOf = (v: Vector3) => Math.max(v.x, v.y, v.z);

/**
 * 이 재질을 디퍼드로 그릴 수 있는지 (조명 패스 재질 `lighting`과 빛 값이 같은지). 아니면 포워드로 그린다.
 * - 불투명하고(`opacity` 1) 보통 섞기·깊이 쓰기인 공용 PBR 재질만
 * - 보풀 광택·비침·하늘 가림이 없어야 한다 (조명 패스는 그 계산을 하지 않는다: 커튼, 유리, 렌즈는 포워드)
 * - 빛 방향·색, 하늘·땅 색, 노출, 환경 맵은 조명 패스와 같아야 한다. 환경 빛 세기는 픽셀마다 담아 재질마다 달라도 된다
 * - 그림자·빛 가림 그림·화면 빛은 없거나 조명 패스와 같은 것이어야 한다 (있는지 없는지는 픽셀 표시로 담는다)
 * - 바탕색·스스로 내는 빛·환경 빛 세기가 G버퍼가 담는 범위 안이어야 한다
 */
export function deferrable(material: ShaderMaterial, lighting: ShaderMaterial): boolean {
  if (!material.visible || material.transparent || material.blending !== NormalBlending || !material.depthWrite || !material.depthTest || !material.colorWrite) return false;
  const u = material.uniforms as Uniforms;
  const l = lighting.uniforms as Uniforms;
  if ((u.uOpacity.value as number) < 1) return false;
  if ((u.uSheen.value as Vector3).lengthSq() > 0 || (u.uTranslucency.value as Vector3).lengthSq() > 0) return false;
  if ((u.uHasOcclusion.value as number) > 0.5) return false;
  if (maxOf(u.uBaseColor.value as Vector3) > RANGE.base || maxOf(u.uEmissive.value as Vector3) > RANGE.emissive) return false;
  if ((u.uEnvIntensity.value as number) > RANGE.envIntensity) return false;
  for (const name of ['uLightDir', 'uLightColor', 'uSkyColor', 'uGroundColor', 'uUp']) if (!sameVector(u[name], l[name])) return false;
  for (const name of ['uExposure', 'uEnvMaxLod']) if (!sameNumber(u[name], l[name])) return false;
  if ((u.uEnvIntensity.value as number) > 0 && u.uEnvMap.value !== l.uEnvMap.value) return false;
  if ((u.uHasShadow.value as number) > 0.5) {
    if ((l.uHasShadow.value as number) < 0.5 || u.uShadowMap.value !== l.uShadowMap.value) return false;
    if (!(u.uShadowMatrix.value as Matrix4).equals(l.uShadowMatrix.value as Matrix4)) return false;
    for (const name of ['uShadowBias', 'uShadowNormalBias', 'uShadowTexel']) if (!sameNumber(u[name], l[name])) return false;
  }
  if ((u.uHasLightMask.value as number) > 0.5) {
    if ((l.uHasLightMask.value as number) < 0.5 || u.uLightMask.value !== l.uLightMask.value) return false;
    if (!(u.uLightMaskMatrix.value as Matrix4).equals(l.uLightMaskMatrix.value as Matrix4)) return false;
  }
  if ((u.uScreenLightCount.value as number) > 0) {
    if (!sameNumber(u.uScreenLightCount, l.uScreenLightCount) || !sameNumber(u.uScreenLightSize, l.uScreenLightSize)) return false;
    for (const name of ['uScreenLightPos', 'uScreenLightNormal', 'uScreenLightColor']) if (!sameVectors(u[name], l[name])) return false;
  }
  return true;
}

/** 화면을 덮는 큰 삼각형 (정점 셋) */
function fullscreenTriangle(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return geometry;
}

const isRenderable = (object: Object3D) => {
  const o = object as Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
  return Boolean(o.isMesh || o.isPoints || o.isLine || o.isSprite);
};

/** 한 프레임에 나눈 수 (디버그·측정용) */
export interface DeferredSplit {
  /** G버퍼로 그린 물체 수 */
  readonly deferred: number;
  /** 조명 패스 뒤 포워드로 그린 물체 수 */
  readonly forward: number;
}

/**
 * 디퍼드 렌더링 (docs/lib/deferred.md). 장면을 세 번에 나눠 그린다:
 * 1. G버퍼: 디퍼드로 그릴 수 있는 공용 PBR 물체만 재질을 G버퍼 판(`PBR_GBUFFER`)으로 바꿔 그린다. 빛은 계산하지 않는다.
 * 2. 조명 패스: 화면을 덮는 삼각형 하나가 픽셀마다 G버퍼를 읽어 빛을 한 번만 계산하고, G버퍼 깊이를 출력 깊이로 쓴다.
 * 3. 포워드: 나머지 물체(반투명, 천, 내장 재질, 점·선)를 같은 출력에 그대로 그린다. 깊이가 이어져 앞뒤가 맞는다.
 * 출력 타깃의 MSAA는 포워드 물체에만 걸린다 (디퍼드 물체 가장자리는 계단이 진다).
 */
export class DeferredRenderer {
  /** 조명 패스 재질. 빛 값(빛·환경·그림자·빛 가림 그림·화면 빛 uniform)은 만들 때 받은 재질의 uniform 객체를 함께 참조한다 */
  readonly lighting: ShaderMaterial;
  private target: WebGLRenderTarget | null = null;
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly quadScene = new Scene();
  private readonly gbufferMaterials = new Map<ShaderMaterial, ShaderMaterial>();
  private readonly verdicts = new Map<Material, boolean>();
  private readonly deferredObjects: (Object3D & { material: Material })[] = [];
  private readonly originals: Material[] = [];
  private readonly forwardObjects: Object3D[] = [];
  private readonly bufferSize = new Vector2();
  private split: DeferredSplit = { deferred: 0, forward: 0 };

  /** `reference`는 빛 값을 가진 공용 PBR 재질이다. 빛 값이 이것과 같은 재질만 디퍼드로 그린다 (`deferrable`) */
  constructor(reference: ShaderMaterial) {
    const uniforms: Uniforms = {
      ...(reference.uniforms as Uniforms),
      uGBase: { value: null },
      uGNormal: { value: null },
      uGMaterial: { value: null },
      uGEmissive: { value: null },
      uGDepth: { value: null },
      uGInverseViewProjection: { value: new Matrix4() },
    };
    this.lighting = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: LIGHTING_VERTEX_SHADER,
      fragmentShader: LIGHTING_FRAGMENT_SHADER,
      uniforms,
      defines: { ...reference.defines, PBR_LIGHTING_PASS: '' },
      blending: NoBlending,
      depthTest: true,
      depthWrite: true,
      // G버퍼 깊이를 그대로 쓴다 (gl_FragDepth). 깊이 검사를 끄면 깊이도 쓰지 않으므로 늘 통과로 둔다.
      depthFunc: AlwaysDepth,
      side: DoubleSide,
    });
    this.quad = new Mesh(fullscreenTriangle(), this.lighting);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /** 이 렌더러가 반정밀 실수 판에 그릴 수 있는지 (법선 칸). 못 하면 쓰는 쪽이 포워드로 그린다 */
  static supported(renderer: WebGLRenderer): boolean {
    return renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
  }

  /** 지난 프레임에 나눈 수 */
  get lastSplit(): DeferredSplit {
    return this.split;
  }

  /** `scene`을 `output`(`null`이면 캔버스)에 그린다. 출력은 지우고 그린다 (색·깊이). 끝나면 렌더 타깃은 `output`이다 */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, output: WebGLRenderTarget | null): void {
    const [width, height] = output ? [output.width, output.height] : renderer.getDrawingBufferSize(this.bufferSize).toArray();
    const gbuffer = this.ensureTarget(width, height);
    this.divide(scene);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      // 1. G버퍼: 디퍼드 물체만, G버퍼 재질로
      this.deferredObjects.forEach((object, i) => (object.material = this.gbufferMaterial(this.originals[i] as ShaderMaterial)));
      for (const object of this.forwardObjects) object.visible = false;
      renderer.setRenderTarget(gbuffer);
      renderer.clear(true, true, true);
      if (this.deferredObjects.length > 0) renderer.render(scene, camera);
      this.deferredObjects.forEach((object, i) => (object.material = this.originals[i]));
      for (const object of this.forwardObjects) object.visible = true;

      // 2. 조명 패스: 픽셀마다 한 번
      const u = this.lighting.uniforms;
      (u.uGInverseViewProjection.value as Matrix4).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      renderer.setRenderTarget(output);
      renderer.clear(true, true, true);
      if (this.deferredObjects.length > 0) renderer.render(this.quadScene, camera);

      // 3. 포워드: 나머지 물체
      for (const object of this.deferredObjects) object.visible = false;
      if (this.forwardObjects.length > 0) renderer.render(scene, camera);
      for (const object of this.deferredObjects) object.visible = true;
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  dispose(): void {
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.target = null;
    for (const material of this.gbufferMaterials.values()) material.dispose();
    this.gbufferMaterials.clear();
    this.lighting.dispose();
    this.quad.geometry.dispose();
  }

  /** 보이는 물체를 디퍼드·포워드로 나눈다. 재질 판정은 프레임마다 다시 한다 (튜닝으로 빛 값이 바뀔 수 있다) */
  private divide(scene: Scene): void {
    this.deferredObjects.length = 0;
    this.originals.length = 0;
    this.forwardObjects.length = 0;
    this.verdicts.clear();
    scene.traverseVisible((object) => {
      if (!isRenderable(object)) return;
      const material = (object as Object3D & { material: Material | Material[] }).material;
      if (!Array.isArray(material) && this.verdict(material)) {
        this.deferredObjects.push(object as Object3D & { material: Material });
        this.originals.push(material);
      } else {
        this.forwardObjects.push(object);
      }
    });
    this.split = { deferred: this.deferredObjects.length, forward: this.forwardObjects.length };
  }

  private verdict(material: Material): boolean {
    let ok = this.verdicts.get(material);
    if (ok === undefined) {
      ok = isPbrMaterial(material) && deferrable(material, this.lighting);
      this.verdicts.set(material, ok);
    }
    return ok;
  }

  /** 원래 재질과 uniform 객체를 함께 쓰는 G버퍼 판. 원래 재질이 다시 지어지면(`needsUpdate`) 새로 만든다 */
  private gbufferMaterial(source: ShaderMaterial): ShaderMaterial {
    let material = this.gbufferMaterials.get(source);
    if (!material || material.userData.sourceVersion !== source.version) {
      material?.dispose();
      material = new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: source.vertexShader,
        fragmentShader: GBUFFER_FRAGMENT_SHADER,
        uniforms: source.uniforms,
        defines: { ...source.defines, PBR_GBUFFER: '' },
        blending: NoBlending,
      });
      material.userData.sourceVersion = source.version;
      this.gbufferMaterials.set(source, material);
    }
    material.side = source.side;
    // 재질 슬롯이 uniform을 바꿔 끼우면 G버퍼 판도 다시 올린다.
    if (source.uniformsNeedUpdate) material.uniformsNeedUpdate = true;
    return material;
  }

  private ensureTarget(width: number, height: number): WebGLRenderTarget {
    if (this.target && this.target.width === width && this.target.height === height) return this.target;
    if (this.target) {
      this.target.setSize(width, height);
      return this.target;
    }
    const target = new WebGLRenderTarget(width, height, {
      count: GBUFFER_LAYOUT.length,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      generateMipmaps: false,
      depthTexture: new DepthTexture(width, height),
    });
    GBUFFER_LAYOUT.forEach((slot, i) => {
      const texture = target.textures[i];
      texture.name = `gbuffer.${slot.name}`;
      texture.format = slot.format;
      texture.type = slot.type;
    });
    const u = this.lighting.uniforms;
    u.uGBase.value = target.textures[0];
    u.uGNormal.value = target.textures[1];
    u.uGMaterial.value = target.textures[2];
    u.uGEmissive.value = target.textures[3];
    u.uGDepth.value = target.depthTexture;
    this.target = target;
    return target;
  }
}
