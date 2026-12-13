import { LinearFilter, type Object3D, PerspectiveCamera, type Scene, type Texture, Vector3, Quaternion, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { type DeskWebcam, WEBCAM } from './deskWebcam';

/**
 * 웹캠 화면 (2026-12-13 사용자 요청: "왼쪽 모니터는 이제 웹캠에서 비추는 화면을 보여줘", docs/content/home/crtMonitor.md "웹캠 화면").
 * 왼쪽 모니터 위 공 모양 웹캠(`deskWebcam.ts`)의 렌즈 자리에서 방을 작은 렌더 타깃에 그리고, 왼쪽 모니터가 그것을 CRT 화면으로 띄운다
 * (`DeskMonitor.showFeed`). 방문자의 실제 카메라는 쓰지 않는다 (장면 속 웹캠의 시점이다).
 * 2026-12-13부터 왼쪽 모니터는 로파이 반복 그림(`lofiLoop.ts`)을 띄우고, 이것은 `handheldView.ts`의 `SIDE_SCREEN`이 `'webcam'`일 때만 쓴다.
 *
 * 옛 웹캠처럼 작은 화면(`WEBCAM.feed.size`)을 1초에 `feed.fps`장만 그린다. 그릴 때마다 메인 장면을 한 번 더 그리는 셈이라
 * 그리기 호출이 장면만큼 늘지만, 작은 타깃이라 픽셀 일은 적다. 스크린 패스(SSAO·빛줄기)는 거치지 않는다.
 * 렌더 타깃에는 메인 장면처럼 재질들이 낸 sRGB 값이 담긴다 (모니터 셰이더가 선형으로 푼다).
 *
 * 찍는 동안 웹캠 몸통과 `hidden`(그 아래 왼쪽 모니터)을 숨긴다. 렌즈가 모니터 앞 베젤 윗변보다 1cm도 안 높아,
 * 그대로 찍으면 화면 아래 절반 넘게 모니터 윗면 플라스틱이 찬다.
 */
export interface WebcamFeed {
  /** 웹캠 화면 그림 (sRGB 값이 담긴 렌더 타깃) */
  readonly texture: Texture;
  readonly camera: PerspectiveCamera;
  /** 다음 장을 그릴 때가 되었으면 렌즈 자리에서 장면을 그린다. 그렸으면 true */
  update(renderer: WebGLRenderer, scene: Scene, seconds: number): boolean;
  dispose(): void;
}

/** 지난 장(`last`, 초) 뒤로 다음 장을 그릴 때인지. 처음(`last` 음수)이나 시계가 뒤로 갔으면 바로 그린다 */
export function feedDue(last: number, seconds: number, fps: number): boolean {
  if (last < 0 || seconds < last) return true;
  return seconds - last >= 1 / fps - 1e-6;
}

export function createWebcamFeed(webcam: DeskWebcam, hidden: readonly Object3D[] = []): WebcamFeed {
  const { fov, size, fps, near, far } = WEBCAM.feed;
  const [width, height] = size;
  const target = new WebGLRenderTarget(width, height, { minFilter: LinearFilter, magFilter: LinearFilter });
  target.texture.name = 'webcam-feed';
  const camera = new PerspectiveCamera(fov, width / height, near, far);
  const position = new Vector3();
  const quaternion = new Quaternion();
  const scale = new Vector3();
  let last = -1;
  return {
    texture: target.texture,
    camera,
    update(renderer, scene, seconds) {
      if (!feedDue(last, seconds, fps)) return false;
      last = seconds;
      webcam.group.updateWorldMatrix(true, true);
      webcam.lens.matrixWorld.decompose(position, quaternion, scale);
      camera.position.copy(position);
      camera.quaternion.copy(quaternion);
      camera.updateMatrixWorld();
      // 웹캠 몸통(렌즈 바로 뒤)과 그 아래 모니터를 잠깐 숨긴다
      const hide = [webcam.group, ...hidden];
      const visible = hide.map((object) => object.visible);
      for (const object of hide) object.visible = false;
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(previous);
      hide.forEach((object, i) => (object.visible = visible[i]));
      return true;
    },
    dispose() {
      target.dispose();
    },
  };
}
