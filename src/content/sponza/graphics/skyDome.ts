import { BackSide, Mesh, SphereGeometry, Vector3 } from 'three';
import { dot, float, Fn, max, mix, positionLocal, pow, select, smoothstep, uniform, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { srgbToLinear } from '../../../lib/shading/node/color';
import { TUNED } from '../tuning';

/** 하늘 구 반지름 (미터). 카메라 먼 면(120m)보다 안쪽이어야 잘리지 않는다 */
const RADIUS = 100;

/**
 * 뚫린 지붕 위로 보이는 하늘 (docs/content/sponza.md "하늘"). 카메라를 따라다니는 큰 구의 안쪽에 지평선 → 꼭대기 그러데이션을 그린다.
 * 8비트 하늘 상자 그림은 밝기가 1을 넘을 수 없어, HDR 카메라(`hdrCamera`)로 볼 때 하늘이 실제처럼 마당보다 밝고 해가 눈부시게
 * 셰이더로 그린다. HDR이 꺼지면(`hdr` 0) 하늘 색을 화면 출력값 그대로 낸다 (예전 하늘 상자와 같은 화면).
 * 깊이를 쓰지 않고 가장 먼저 그리므로(층을 가장 먼저 더한다) 모델이 그 위에 그려진다. 그림자·하늘 가림 그림에는 들어가지 않는다.
 */
export class SponzaSky implements RenderLayer {
  readonly object: Mesh;
  private readonly material = new MeshBasicNodeMaterial();
  private readonly u = {
    zenith: uniform(new Vector3()),
    horizon: uniform(new Vector3()),
    /** HDR이면 1. 0이면 예전 하늘 상자처럼 화면 출력값 그대로 */
    hdr: uniform(0),
    /** 하늘 밝기 배율 (HDR일 때만) */
    brightness: uniform(1),
    sunDirection: uniform(new Vector3(0, 1, 0)),
    sunColor: uniform(new Vector3(1, 1, 1)),
    /** 해 원반 반지름의 코사인 (안쪽 끝, 바깥 끝) */
    sunInner: uniform(1),
    sunOuter: uniform(1),
  };

  constructor() {
    const u = this.u;
    const m = this.material;
    m.side = BackSide;
    m.depthWrite = false;
    m.fog = false;
    m.fragmentNode = Fn(() => {
      const dir = positionLocal.normalize();
      const height = dir.y;
      // 높이^0.6으로 꼭대기 쪽, 지평선 아래는 지평선 색을 조금 어둡게 (아트리움 벽에 가려 거의 보이지 않는다)
      const t = pow(max(height, 0), 0.6);
      const shade = select(height.lessThan(0), float(0.85), float(1));
      const display = mix(u.horizon, u.zenith, t).mul(shade);
      const sky = srgbToLinear(display).toVar();
      const sun = smoothstep(u.sunOuter, u.sunInner, dot(dir, u.sunDirection));
      const hdrSky = sky.mul(u.brightness).add(u.sunColor.mul(sun));
      return vec4(select(u.hdr.greaterThan(0.5), hdrSky, sky), 1);
    })();
    const geometry = new SphereGeometry(RADIUS, 48, 24);
    this.object = new Mesh(geometry, m);
    this.object.frustumCulled = false;
    this.object.renderOrder = -1000;
  }

  /** HDR 카메라로 볼지 (콘텐츠가 체인에 `hdrCamera`가 켜져 있는지에 맞춘다) */
  set hdr(on: boolean) {
    this.u.hdr.value = on ? 1 : 0;
  }

  update(view: FrameView): void {
    const e = TUNED.environment;
    const u = this.u;
    this.object.position.fromArray(view.camera.position);
    this.object.updateMatrixWorld();
    (u.zenith.value as Vector3).set(...e.skyZenith);
    (u.horizon.value as Vector3).set(...e.skyHorizon);
    // 하늘도 재질과 같은 장면 밝기 배율(`exposure`)을 받는다. 그래야 하늘과 마당의 밝기 비가 노출과 상관없다.
    u.brightness.value = e.skyBrightness * e.exposure;
    (u.sunDirection.value as Vector3).set(...e.sunDirection).normalize();
    (u.sunColor.value as Vector3).set(...e.sunColor).multiplyScalar(e.sunDisc * e.exposure);
    const radius = (e.sunDiscDegrees * Math.PI) / 180;
    u.sunInner.value = Math.cos(radius * 0.8);
    u.sunOuter.value = Math.cos(radius * 1.25);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.material.dispose();
  }
}
