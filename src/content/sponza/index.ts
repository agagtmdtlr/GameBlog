import type { Environment } from '../../engine/frame';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../engine/content';
import { WalkFlyControls } from '../../engine/controls/walkFlyControls';
import { PlayScreen } from '../../engine/ui/playScreen';
import { FlyCamera } from '../common/flyCamera';
import { skyFaces } from './graphics/skyFaces';
import { SponzaLayer } from './graphics/sponzaLayer';
import { SPONZA_TUNING, TUNED } from './tuning';

/**
 * 그래픽스 데모로 널리 쓰이는 Crytek Sponza 아트리움을 PBR로 그리고 자유 카메라로 둘러보는 씬 (docs/analysis/sponza.md).
 * 모델은 Khronos glTF Sponza를 줄여 묶은 리소스 `sponza/model`이다.
 */
export const sponzaContent: ContentDefinition = {
  id: 'sponza',
  create(ctx) {
    return new SponzaContent(ctx);
  },
};

/** 자유 카메라 값 (모델 단위는 미터) */
export const SPONZA_FLY = { speed: 4, acceleration: 5, near: 0.05 };
/** 카메라 먼 면 (미터). 아트리움 전체가 30m 남짓이다 */
const FAR = 120;
/** 시작 자리: 아트리움 한쪽 끝, 사람 눈높이에서 긴 쪽(+X)을 본다 */
export const SPONZA_START = { position: [-11, 1.7, -0.4] as [number, number, number], yaw: -Math.PI / 2, pitch: 0.08 };

/** 튜닝 `environment` 값으로 만든 엔진 환경 (배경색만 엔진이 쓴다. 빛은 층의 PBR 재질이 받는다) */
export function sponzaEnvironment(): Environment {
  const e = TUNED.environment;
  return {
    lightDirection: e.sunDirection,
    lightColor: e.sunColor,
    skyColor: e.skyColor,
    groundColor: e.groundColor,
    moonColor: [0, 0, 0],
    nightAmbient: e.skyColor,
    background: e.skyZenith,
    shadowRadius: 1,
  };
}

class SponzaContent implements ContentInstance {
  private readonly playScreen: PlayScreen;
  private readonly controls: WalkFlyControls;
  private readonly camera = new FlyCamera(SPONZA_START.position, SPONZA_FLY);
  private readonly sponza: SponzaLayer;
  private readonly stopWatching: () => void;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    // 시작·멈춤 화면과 나는 조작 (앞뒤·옆·위아래 Q/E·Shift·시점)
    this.playScreen = new PlayScreen(ctx.session);
    this.controls = new WalkFlyControls(ctx);
    const paintSky = () => graphics.setSkybox(skyFaces(TUNED.environment.skyZenith, TUNED.environment.skyHorizon));
    paintSky();
    // 하늘 색을 편집기에서 바꾸면 하늘 상자를 다시 그린다.
    const stops = [SPONZA_TUNING.onChange(paintSky, 'environment', 'skyZenith'), SPONZA_TUNING.onChange(paintSky, 'environment', 'skyHorizon')];
    this.stopWatching = () => stops.forEach((stop) => stop());
    this.camera.yaw = SPONZA_START.yaw;
    this.camera.pitch = SPONZA_START.pitch;
    this.sponza = new SponzaLayer(ctx.onError);
    graphics.addLayer(this.sponza);
    this.debug = { camera: this.camera, sponza: this.sponza };
  }

  dispose(): void {
    this.stopWatching();
    this.controls.dispose();
    this.playScreen.dispose();
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
  }

  update(): void {}

  render(alpha: number) {
    const view = this.camera.view(alpha, TUNED.environment.fovDegrees, FAR);
    return {
      items: [],
      billboards: [],
      camera: view,
      environment: sponzaEnvironment(),
      occluder: { center: view.position, radius: 0 },
    };
  }
}
