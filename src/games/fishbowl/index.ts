import type { GameDefinition } from '../game';
import { hitWater, MAX_RIPPLES, type Ripple } from './bowl';
import { AquariumView } from './graphics/aquariumView';
import { OrbitCamera } from './orbit';

const ICON_HOME =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h5v-5.5h3V20h5V9.5"/></svg>';
/** 이 거리(CSS px)보다 덜 움직이고 떼면 누르기(물결)로 본다. */
const TAP_SLOP = 6;
/** 한 장면에서 따라잡는 가장 긴 시간 (초) */
const MAX_FRAME = 0.1;

/**
 * 어항: 작은 유리 구 안의 물과 물고기를 빛 추적으로 그린 관찰용 그래픽 콘텐츠 (docs/analysis/fishbowl.md).
 * 놀이 규칙은 없다. 끌어서 둘레를 돌고, 휠·두 손가락으로 다가가며, 수면을 누르면 물결이 퍼진다.
 */
function startFishbowl(root: HTMLElement): void {
  const shell = document.createElement('div');
  shell.className = 'fishbowl';
  root.append(shell);
  const canvas = document.createElement('canvas');
  canvas.className = 'fishbowl-canvas';
  shell.append(canvas);
  const home = document.createElement('a');
  home.className = 'fishbowl-home';
  home.href = './';
  home.setAttribute('aria-label', '메인으로');
  home.innerHTML = ICON_HOME;
  shell.append(home);

  const view = new AquariumView(canvas);
  const orbit = new OrbitCamera();
  const ripples: Ripple[] = [];
  let time = 0;

  const resize = () => view.resize(shell.clientWidth, shell.clientHeight);
  new ResizeObserver(resize).observe(shell);
  resize();

  // 누르기·끌기·두 손가락
  const pointers = new Map<number, { x: number; y: number; at: number }>();
  let travelled = 0;
  let pinch = 0;
  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, at: event.timeStamp });
    if (pointers.size === 1) travelled = 0;
    if (pointers.size === 2) pinch = pinchDistance();
    orbit.hold();
  });
  canvas.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    const seconds = (event.timeStamp - last.at) / 1000;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, at: event.timeStamp });
    travelled += Math.hypot(dx, dy);
    if (pointers.size === 1) orbit.drag(dx, dy, seconds);
    else if (pointers.size === 2) {
      const distance = pinchDistance();
      if (pinch > 0 && distance > 0) orbit.zoom(pinch / distance);
      pinch = distance;
    }
  });
  const release = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size === 0 && travelled < TAP_SLOP && event.type === 'pointerup') tap(event.clientX, event.clientY);
    if (pointers.size > 0) travelled = TAP_SLOP;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      orbit.zoom(Math.exp(event.deltaY * 0.001));
    },
    { passive: false },
  );

  /** 수면을 누르면 그 자리에서 물결이 퍼진다. */
  const tap = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const hit = hitWater(orbit.position(), orbit.ray(ndcX, ndcY, rect.width / rect.height));
    if (!hit) return;
    ripples.unshift({ x: hit.x, z: hit.z, start: time });
    ripples.length = Math.min(ripples.length, MAX_RIPPLES);
  };

  let last = performance.now();
  const frame = (now: number) => {
    const elapsed = now - last;
    last = now;
    const seconds = Math.min(elapsed / 1000, MAX_FRAME);
    time += seconds;
    orbit.update(seconds, pointers.size > 0);
    view.render(time, orbit, ripples, elapsed);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) {
    Object.assign(window, { __fishbowl: { view, orbit, ripples, gl: view.renderer.getContext() } });
  }
}

export const fishbowlGame: GameDefinition = { id: 'fishbowl', start: startFishbowl };
