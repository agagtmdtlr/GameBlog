import { AmbientLight, Color, DirectionalLight, Matrix4, PerspectiveCamera, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { defineEditScene, type CameraPose } from '../../lib/editable';
import type { LayoutSceneView } from '../contents';

/** 자유 카메라의 가장 먼 거리 */
const FAR = 200;

/**
 * 배치 앱의 그리기 (docs/analysis/layoutApp.md): 콘텐츠 등록부가 만든 가벼운 장면을 그리고 편집 장면으로 올린다.
 * 콘텐츠 카메라는 등록부의 구도(화면 비율 맞춤)이고, 편집기 자유 카메라를 받으면 그 자리로 그린다. 빛은 위 앞에서 오는 하나와 고른 둘레빛뿐이다.
 */
export function createLayoutView(container: HTMLElement, content: string, view: LayoutSceneView): () => void {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.append(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0xf4f1ea);
  scene.add(view.root);
  scene.add(new AmbientLight(0xffffff, 1.4));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(-1, 2, 3);
  scene.add(sun);

  const camera = new PerspectiveCamera(30, 1, 0.01, FAR);
  const rest = { position: new Vector3(), target: new Vector3() };
  let editorPose: CameraPose | null = null;

  const frame = () => {
    const framed = view.frame(camera.aspect);
    camera.fov = framed.fovY;
    rest.position.set(...framed.position);
    rest.target.set(...framed.target);
    camera.updateProjectionMatrix();
    placeCamera();
  };
  const placeCamera = () => {
    if (editorPose) {
      camera.position.set(...editorPose.position);
      camera.quaternion.set(...editorPose.orientation);
    } else {
      camera.position.copy(rest.position);
      camera.lookAt(rest.target);
    }
    camera.updateMatrixWorld();
  };
  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const size = renderer.getDrawingBufferSize(new Vector2());
    view.resize(size.x, size.y);
    frame();
  };

  let raf = 0;
  const tick = () => {
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };

  const viewProjection = new Matrix4();
  const stopEditing = defineEditScene({
    content,
    canvas: () => (renderer.domElement.isConnected ? renderer.domElement : null),
    viewProjection: () => viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements,
    objects: () => view.editables,
    camera: {
      current: () => {
        const forward = rest.target.clone().sub(rest.position).normalize();
        return { position: rest.position.toArray(), forward: forward.toArray() };
      },
      override: (pose) => {
        editorPose = pose;
        placeCamera();
      },
      fovY: () => (camera.fov * Math.PI) / 180,
    },
  });
  const stopFollowing = view.follow(() => {}, frame);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  tick();

  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    stopFollowing();
    stopEditing();
    view.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
