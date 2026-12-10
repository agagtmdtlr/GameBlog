import {
  CapsuleGeometry,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  RawShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import giantVert from '../shaders/giant.vert?raw';
import giantFrag from '../shaders/giant.frag?raw';
import { resolveShading } from '../../../lib/shading';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import type { GiantSegment } from '../objects/giants';
import { TUNED } from '../tuning';

/** 거인 몸의 색(선형 RGB, 어두운 회색이라 안개 속에서 그림자 같은 실루엣이 된다)과 안개 받는 몫은 튜닝(`tuning.ts`의 giant)이다. */
const tuned = TUNED.giant;
/** 담을 수 있는 마디 수. 거인 7명 × 11마디보다 넉넉하다. */
const CAPACITY = 128;

/**
 * 원경의 거인들을 그린다. 거인마다 캡슐 마디(몸통·목·머리·팔다리)를 인스턴스로 그리고, 마디 끝점은 프레임마다 다시 담는다.
 * 장면의 안개를 다 받지 않고 희미하게 남는다 (`shaders/giant.frag`).
 */
export class GiantLayer implements RenderLayer {
  readonly object: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  private segments: readonly GiantSegment[] = [];
  private readonly a = new InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private readonly b = new InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private readonly radius = new InstancedBufferAttribute(new Float32Array(CAPACITY), 1);

  constructor() {
    const capsule = new CapsuleGeometry(1, 1, 6, 14);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(capsule.getIndex());
    geometry.setAttribute('position', capsule.getAttribute('position'));
    geometry.setAttribute('normal', capsule.getAttribute('normal'));
    for (const [name, attribute] of [['iA', this.a], ['iB', this.b], ['iRadius', this.radius]] as const) {
      attribute.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
    }
    geometry.instanceCount = 0;
    this.object = new Mesh(
      geometry,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: giantVert,
        fragmentShader: resolveShading(giantFrag),
        uniforms: {
          uCameraPos: { value: new Vector3() },
          uLightDir: { value: new Vector3() },
          uLightColor: { value: new Vector3() },
          uSkyColor: { value: new Vector3() },
          uGroundColor: { value: new Vector3() },
          uAlbedo: { value: new Vector3(...tuned.color) },
          uHaze: { value: new Vector2(tuned.haze, tuned.hazeFar) },
          uFadeOut: { value: new Vector2(...tuned.fadeOut) },
          uFogColor: { value: new Vector3() },
          uFogRange: { value: new Vector2() },
        },
      }),
    );
    this.object.frustumCulled = false;
  }

  /** 이번 프레임의 거인 마디. 씬이 `frame`을 만들 때 넘긴다. */
  set(segments: readonly GiantSegment[]): void {
    this.segments = segments;
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    const u = this.object.material.uniforms;
    u.uCameraPos.value.fromArray(camera.position);
    u.uLightDir.value.fromArray(environment.lightDirection);
    u.uLightColor.value.fromArray(environment.lightColor);
    u.uSkyColor.value.fromArray(environment.skyColor);
    u.uGroundColor.value.fromArray(environment.groundColor);
    u.uFogColor.value.fromArray(environment.background);
    u.uFogRange.value.set(environment.fog?.near ?? 0, environment.fog?.far ?? 0);
    u.uAlbedo.value.fromArray(tuned.color);
    u.uHaze.value.set(tuned.haze, tuned.hazeFar);
    u.uFadeOut.value.fromArray(tuned.fadeOut);

    const count = Math.min(this.segments.length, CAPACITY);
    const a = this.a.array as Float32Array;
    const b = this.b.array as Float32Array;
    const radius = this.radius.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const s = this.segments[i];
      a.set(s.a, i * 3);
      b.set(s.b, i * 3);
      radius[i] = s.radius;
    }
    for (const attribute of [this.a, this.b, this.radius]) attribute.needsUpdate = true;
    this.object.geometry.instanceCount = count;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
