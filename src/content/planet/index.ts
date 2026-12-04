import { add, length, normalize, scale, sub, type Vec3 } from '../../engine/math';
import type { CameraView } from '../../engine/frame';
import type { Controls, SceneDefinition, SceneInstance } from '../../engine/scene';
import type { Graphics } from '../../engine/render/graphics';
import type { YouTubeScreen } from '../../engine/render/videoScreenLayer';
import { assetUrl } from '../../lib/assets/assetUrl';
import { defineEditScene, poseForward, poseUp, type Bounds, type CameraPose, type EditableObject } from '../../lib/editable';
import { CameraRig } from '../common/cameraRig';
import { defineCharacterMeshes } from '../common/character/characterGraphics';
import { PLANET_BILLBOARD_IMAGES } from './graphics/billboardImages';
import { BubbleLayer } from './graphics/bubbleLayer';
import { definePlanetMeshes } from './graphics/meshes';
import { onSurfaceObjectMoved, SURFACE_OBJECTS, tvVideoScreen, videoVolume, type SurfaceObject } from './objects/surfaceScene';
import { SURFACE_LABELS } from './objects/surfaceSceneFile';
import { TERRAIN } from './objects/terrain';
import { PLANET } from './planet';
import { drawSkyboxFaces } from './shapes/skybox';
import { World } from './world';

/** 표면 객체의 편집 대상: 경계는 충돌 상자(제 좌표 상자 + 축 행렬), 자리는 튜닝 `objects`의 구 표면 값 */
function editableSurfaceObject(o: SurfaceObject): EditableObject {
  return {
    id: o.id,
    label: SURFACE_LABELS[o.id] ?? o.id,
    group: '표면 객체',
    bounds: (): Bounds => {
      const { center, axes, halfExtents } = o.box;
      return {
        min: [-halfExtents[0], -halfExtents[1], -halfExtents[2]],
        max: [...halfExtents],
        matrix: [...axes[0], 0, ...axes[1], 0, ...axes[2], 0, ...center, 1],
      };
    },
    placement: { page: 'objects', key: o.id, sphere: () => PLANET },
  };
}

/**
 * 작은 행성 위를 걸어 다니는 씬. 해·위성·인공위성·비눗방울 띠·별이 떠 있고, 표면에 기차와 텔레비전이 있다.
 * 게임 규칙은 `World`가, 그래픽 등록은 `graphics/`가 맡는다.
 */
export const planetScene: SceneDefinition = {
  id: 'planet',
  create(graphics, onError) {
    return new PlanetScene(graphics, onError);
  },
};

class PlanetScene implements SceneInstance {
  private readonly world = new World();
  private readonly camera = new CameraRig(this.world.player.position, PLANET.center, TERRAIN);
  private readonly bubbles = new BubbleLayer();
  private readonly videoScreens: { id: string; center: Vec3; player: YouTubeScreen }[];
  private direction: Vec3 = [0, 0, 0];
  /** 편집기 연결을 뗀다 (씬을 치울 때) */
  private readonly stopEditing: (() => void)[] = [];
  /** 편집기 자유 카메라 자리. 있으면 따라가는 카메라 대신 이 자리로 그린다 */
  private editorPose: CameraPose | null = null;

  readonly debug = { world: this.world, camera: this.camera };

  constructor(graphics: Graphics, onError: (error: unknown) => void) {
    // 다리 모델은 비동기로 불러온다. 불러오기 전에는 몸만 보인다.
    defineCharacterMeshes(graphics).catch(onError);
    definePlanetMeshes(graphics);
    graphics.setSkybox(drawSkyboxFaces());
    graphics.setBillboardImages(PLANET_BILLBOARD_IMAGES);
    // 우주인 스티커 그림도 비동기로 불러온다. 실패해도 스티커만 빠지므로 플레이는 계속한다.
    graphics.loadBillboardImage('astronaut', assetUrl('astronaut-sticker')).catch((error: unknown) => console.error(error));
    graphics.addLayer(this.bubbles);

    // 텔레비전 화면의 YouTube 영상. 음소거로 재생하다가 플레이 중에 가까이 가면 소리가 난다.
    this.videoScreens = SURFACE_OBJECTS.flatMap((o) => {
      const place = tvVideoScreen(o);
      return place ? [{ id: o.id, center: place.center, player: graphics.addVideoScreen(place.youtube, 'tvScreen', place.model, place) }] : [];
    });

    // 편집기 오브젝트 모드 (docs/analysis/tuningEditor.md): 표면 객체를 고르고 표면을 따라 옮긴다.
    // 자리는 튜닝 `objects`(장면 파일에 저장)이고, 바뀌면 `surfaceScene.ts`가 상자·충돌을 옮긴 뒤 여기서 영상 화면을 옮긴다.
    this.stopEditing.push(
      onSurfaceObjectMoved((o) => {
        const screen = this.videoScreens.find((s) => s.id === o.id);
        const place = tvVideoScreen(o);
        if (!screen || !place) return;
        screen.center = place.center;
        graphics.moveVideoScreen(screen.player, place.model, place);
      }),
      defineEditScene({
        content: 'planet',
        canvas: () => graphics.canvas,
        viewProjection: () => graphics.viewProjection(),
        objects: () => SURFACE_OBJECTS.map(editableSurfaceObject),
        camera: {
          current: () => {
            const view = this.camera.view;
            return { position: [...view.position], forward: sub(view.target, view.position) };
          },
          override: (pose) => (this.editorPose = pose),
          fovY: () => this.camera.view.fovY,
          // 위쪽은 그 자리의 표면 법선 (월드 +Y로 두면 북극 밖에서 축이 기운다)
          up: (position) => (length(sub(position, PLANET.center)) > 1e-6 ? normalize(sub(position, PLANET.center)) : [0, 1, 0]),
        },
      }),
    );
  }

  dispose(): void {
    for (const stop of this.stopEditing.splice(0)) stop();
  }

  applyControls({ forward, strafe, lookX, lookY }: Controls): void {
    this.camera.applyLook(lookX, lookY);
    const direction = add(scale(this.camera.forward, forward), scale(this.camera.right, strafe));
    const magnitude = length(direction);
    this.direction = magnitude > 1 ? scale(direction, 1 / magnitude) : direction;
  }

  fixedStep(dt: number): void {
    this.world.fixedStep(dt, { direction: this.direction });
  }

  update(frameSeconds: number, alpha: number, playing: boolean): void {
    if (playing) this.camera.follow(this.world.interpolatedPlayerPosition(alpha), frameSeconds);
    for (const screen of this.videoScreens) {
      const distance = length(sub(this.world.player.position, screen.center));
      screen.player.setVolume(playing ? videoVolume(distance) : 0);
    }
  }

  /** 그릴 카메라: 편집기 자유 카메라가 있으면 그 자리 (docs/analysis/tuningEditor.md "카메라 바꾸기"), 아니면 따라가는 카메라 */
  private view(): CameraView {
    const view = this.camera.view;
    const pose = this.editorPose;
    if (!pose) return view;
    // 행성에서 멀리 날아가도 잘리지 않게 따라가는 카메라에서 떨어진 만큼 먼 면을 늘린다
    const far = view.far + length(sub(pose.position, view.position));
    return { ...view, position: [...pose.position], target: add(pose.position, poseForward(pose)), up: poseUp(pose), far };
  }

  frame(alpha: number) {
    const world = this.world;
    const view = this.view();
    this.bubbles.set(world.buildBubbles(alpha));
    return {
      items: world.buildDrawList(alpha),
      billboards: world.buildBillboards(alpha, view),
      camera: view,
      environment: world.environment(alpha),
      occluder: world.occluder(alpha),
    };
  }
}
