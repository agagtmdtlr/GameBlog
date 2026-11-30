import { GLSL3, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer, type IUniform } from 'three';
import { resolveShading } from '../../../lib/shading';
import { BOWL, fishPose, FISH, MAX_RIPPLES, METERS_PER_UNIT, PLANTS, RIPPLE_SECONDS, type Ripple } from '../bowl';
import { FOV, type OrbitCamera } from '../orbit';
import { FISHBOWL_TUNING } from '../tuning';
import aquariumVert from '../shaders/aquarium.vert?raw';
import aquariumFrag from '../shaders/aquarium.frag?raw';

/** 그리기 해상도 배율의 범위 (CSS px 하나에 그리는 픽셀). 빛 추적이 무거워 장면 시간을 보고 고른다. */
const SCALE_MIN = 0.45;
const SCALE_MAX = 1.5;
/** 이보다 오래 걸리면 해상도를 낮추고, 화면 주기(60Hz)를 지키면 올린다 (ms) */
const SLOW_FRAME = 26;
const FAST_FRAME = 17.8;

/**
 * 어항 그리기: 화면 전체 사각형 하나를 빛 추적 셰이더(`shaders/aquarium.frag`)로 칠한다.
 * 튜닝 값은 공유 uniform으로 쥐어서 편집기에서 바꾸면 바로 보인다.
 */
export class AquariumView {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private readonly uniforms: Record<string, IUniform>;
  private width = 1;
  private height = 1;
  private scale: number;
  /** 최근 장면 시간의 이동 평균 (ms) */
  private frameMs = 16;
  private sinceScale = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.scale = Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer.setPixelRatio(this.scale);

    const tuned: Record<string, IUniform> = {};
    const page = FISHBOWL_TUNING.pages.aquarium.params;
    for (const key of Object.keys(page) as (keyof typeof page)[]) {
      tuned[`u${key[0].toUpperCase()}${key.slice(1)}`] = FISHBOWL_TUNING.uniform('aquarium', key);
    }
    this.uniforms = {
      ...tuned,
      uResolution: { value: new Vector2(1, 1) },
      uCamPos: { value: new Vector3() },
      uCamRight: { value: new Vector3() },
      uCamUp: { value: new Vector3() },
      uCamForward: { value: new Vector3() },
      uTanHalfFov: { value: Math.tan((FOV * Math.PI) / 360) },
      uTime: { value: 0 },
      uOuter: { value: BOWL.outer },
      uInner: { value: BOWL.inner },
      uCut: { value: BOWL.cut },
      uWater: { value: BOWL.water },
      uGravel: { value: BOWL.gravel },
      uTable: { value: BOWL.table },
      uMetersPerUnit: { value: METERS_PER_UNIT },
      uFishPos: { value: FISH.map(() => new Vector3()) },
      uFishDir: { value: FISH.map(() => new Vector3(1, 0, 0)) },
      uFishWiggle: { value: FISH.map(() => 0) },
      uPlants: { value: new Vector3(PLANTS.x, PLANTS.z, PLANTS.height) },
      uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new Vector4()) },
    };
    this.material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: aquariumVert,
      fragmentShader: resolveShading(aquariumFrag),
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.syncResolution();
  }

  /** `elapsedMs`: 지난 장면부터 흐른 실제 시간. 해상도 배율을 고르는 데 쓴다. */
  render(time: number, orbit: OrbitCamera, ripples: readonly Ripple[], elapsedMs: number): void {
    this.adapt(elapsedMs);
    const u = this.uniforms;
    u.uTime.value = time;
    const position = orbit.position();
    const { right, up, forward } = orbit.basis();
    (u.uCamPos.value as Vector3).set(...position);
    (u.uCamRight.value as Vector3).set(...right);
    (u.uCamUp.value as Vector3).set(...up);
    (u.uCamForward.value as Vector3).set(...forward);
    const fishPos = u.uFishPos.value as Vector3[];
    const fishDir = u.uFishDir.value as Vector3[];
    const wiggle = u.uFishWiggle.value as number[];
    for (let i = 0; i < FISH.length; i++) {
      const pose = fishPose(i, time);
      fishPos[i].set(...pose.position);
      fishDir[i].set(...pose.heading);
      wiggle[i] = pose.wiggle;
    }
    const slots = u.uRipples.value as Vector4[];
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const ripple = ripples[i];
      if (ripple && time - ripple.start < RIPPLE_SECONDS) slots[i].set(ripple.x, ripple.z, ripple.start, 1);
      else slots[i].set(0, 0, 0, 0);
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** 개발 확인용: 지금 해상도 배율 */
  get pixelScale(): number {
    return this.scale;
  }

  dispose(): void {
    this.material.dispose();
    this.renderer.dispose();
  }

  private syncResolution(): void {
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    (this.uniforms.uResolution.value as Vector2).copy(size);
  }

  private adapt(elapsedMs: number): void {
    if (!(elapsedMs > 0 && elapsedMs < 250)) return;
    this.frameMs += (elapsedMs - this.frameMs) * 0.1;
    this.sinceScale += 1;
    if (this.sinceScale < 30) return;
    const ceiling = Math.min(window.devicePixelRatio || 1, SCALE_MAX);
    let next = this.scale;
    if (this.frameMs > SLOW_FRAME) next = Math.max(SCALE_MIN, this.scale * 0.85);
    else if (this.frameMs < FAST_FRAME) next = Math.min(ceiling, this.scale * 1.1);
    if (Math.abs(next - this.scale) < 0.01) return;
    this.scale = next;
    this.sinceScale = 0;
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(this.width, this.height, false);
    this.syncResolution();
  }
}
