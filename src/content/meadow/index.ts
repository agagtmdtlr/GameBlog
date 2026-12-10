import { add, length, scale, type Vec3 } from '../../engine/math';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../engine/content';
import { WalkFlyControls } from '../../engine/controls/walkFlyControls';
import type { PlaySession } from '../../engine/session';
import { PlayScreen } from '../../engine/ui/playScreen';
import { PLAYER_RADIUS } from '../common/character/player';
import { FirstPersonCamera } from './firstPersonCamera';
import { CamcorderLayer } from './graphics/camcorderLayer';
import { GiantLayer } from './graphics/giantLayer';
import { GrassLayer } from './graphics/grassLayer';
import { LightningLayer } from './graphics/lightningLayer';
import { RainLayer } from './graphics/rainLayer';
import { MeadowScreenPasses } from './graphics/screenPasses';
import { GroundLayer } from './graphics/groundLayer';
import { SkyTvLayer } from './graphics/skyTvLayer';
import { MEADOW_CENTER } from './objects/meadowTerrain';
import { MEADOW_GROUND_COLOR, MeadowWorld } from './world';

/**
 * 바람 부는 넓은 초원. 언덕진 분지를 빽빽한 잔디가 덮고, 바람 물결이 잔디를 눕히며 지나간다.
 * 하늘에는 플레이어 둘레에 절차적으로 스폰되는 검은 텔레비전들이 떠 있고, 바람에 비스듬히 비가 내리며, 하늘 곳곳에 번개가 쳐 초원을 번쩍 비춘다. 원경의 안개 속에는 거인들이 희미하게 서 있거나 걸어 다닌다.
 * 사람 눈높이의 1인칭 시점으로 걸어 다니고, 발치의 잔디가 갈라진다. 화면은 녹화 중인 옛날 캠코더처럼 보인다. 게임 규칙은 `MeadowWorld`가, 그래픽 등록은 `graphics/`가 맡는다.
 */
export const meadowContent: ContentDefinition = {
  id: 'meadow',
  create(ctx) {
    return new MeadowContent(ctx);
  },
};

class MeadowContent implements ContentInstance {
  private readonly world = new MeadowWorld();
  private readonly camera = new FirstPersonCamera(this.world.player.position, MEADOW_CENTER, PLAYER_RADIUS);
  private readonly ground = new GroundLayer(MEADOW_GROUND_COLOR);
  private readonly grass = new GrassLayer(MEADOW_GROUND_COLOR);
  private readonly skyTvs = new SkyTvLayer();
  private readonly giants = new GiantLayer();
  private readonly rain = new RainLayer();
  private readonly lightning = new LightningLayer();
  private readonly camcorder = new CamcorderLayer();
  private readonly screen = new MeadowScreenPasses();
  private direction: Vec3 = [0, 0, 0];
  private readonly session: PlaySession;
  private readonly playScreen: PlayScreen;
  private readonly controls: WalkFlyControls;

  readonly debug = { world: this.world, camera: this.camera };

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    this.session = ctx.session;
    // 시작·멈춤 화면과 걷기 조작 (1인칭: 앞뒤·옆·시점만 쓴다)
    this.playScreen = new PlayScreen(ctx.session);
    this.controls = new WalkFlyControls(ctx);
    graphics.setSkybox(null);
    graphics.addLayer(this.ground);
    graphics.addLayer(this.giants);
    graphics.addLayer(this.skyTvs);
    graphics.addLayer(this.grass);
    // 번개와 비는 반투명이라 불투명한 텔레비전·잔디 다음에 그린다. 앞의 비가 먼 번개 위에 덮인다.
    graphics.addLayer(this.lightning);
    graphics.addLayer(this.rain);
    // 캠코더 HUD는 스크린 패스 뒤에 화면에 바로 덮는다 (overlay).
    graphics.addLayer(this.camcorder);
    // 렌즈 왜곡, 젖은 렌즈, 필름 룩은 스크린 패스로 한다. 캠코더 HUD(overlay)는 그 뒤에 덮는다.
    // 순서는 튜닝 `post.chain`이고, 편집기에서 바꾸면 새 순서로 다시 넘긴다 (빠진 모듈은 엔진이 지운다).
    graphics.setScreenPasses(this.screen.passes());
    this.screen.watch((passes) => graphics.setScreenPasses(passes));
  }

  dispose(): void {
    this.screen.dispose();
    this.controls.dispose();
    this.playScreen.dispose();
  }

  beforeStep(): void {
    const { forward, strafe, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    const direction = add(scale(this.camera.forward, forward), scale(this.camera.right, strafe));
    const magnitude = length(direction);
    this.direction = magnitude > 1 ? scale(direction, 1 / magnitude) : direction;
  }

  fixedStep(dt: number): void {
    this.world.fixedStep(dt, { direction: this.direction });
  }

  update(seconds: number, alpha: number): void {
    if (this.session.playing) this.camera.follow(this.world.interpolatedPlayerPosition(alpha), seconds);
  }

  render(alpha: number) {
    const world = this.world;
    const wind = world.windFrame(alpha);
    this.ground.set(world.time);
    this.grass.set(wind, world.grassPusher(alpha), world.time);
    this.rain.set(wind);
    this.lightning.set(world.lightning.current, world.lightningFlash());
    this.skyTvs.set(world.skyTvList(), world.time);
    this.giants.set(world.giantSegments());
    this.camcorder.set(world.time, world.lightningFlash());
    this.screen.set(world.time);
    return {
      items: world.buildDrawList(),
      billboards: [],
      camera: this.camera.view,
      environment: world.environment(alpha),
      occluder: world.occluder(alpha),
    };
  }
}
