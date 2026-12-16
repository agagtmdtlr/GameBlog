/**
 * 판 위 기준 자리의 옮기기 기즈모 계산 (docs/tools/editor/objects.md "손잡이"). 판 좌표의 x·y·z 축 셋과
 * 축 둘이 만드는 면 셋(xy·xz·yz)을 손잡이로 두고, 광선을 축·면에 맞춰 판 좌표의 옮긴 양으로 바꾼다.
 * 축은 판의 축이다 (기준 자리를 돌린 각과 상관없다). three.js·DOM 없이 수만 다룬다.
 */
import { transform4, type Ray, type Vec3 } from './pick';
import type { Placement } from './place';
import { SNAP } from './place';
import { axisParam, planePoint, type RigHandle } from './rig';

/** 옮기기 손잡이: 축 하나(x·y·z) 또는 축 둘의 면(xy·xz·yz) */
export type GizmoHandle = Extract<RigHandle, 'x' | 'y' | 'z' | 'xy' | 'xz' | 'yz'>;

/** 손잡이가 움직이는 판 좌표 성분 (0 = x, 1 = y, 2 = z) */
const COMPONENTS: Readonly<Record<GizmoHandle, readonly number[]>> = { x: [0], y: [1], z: [2], xy: [0, 1], xz: [0, 2], yz: [1, 2] };

export const gizmoComponents = (handle: GizmoHandle): readonly number[] => COMPONENTS[handle];

/** 누른 때의 기즈모: 월드 가운데, 판 축 셋(월드 단위 벡터), 판 단위 1의 월드 길이, 판 좌표 → 월드 */
export interface GizmoFrame {
  readonly origin: Vec3;
  readonly axes: readonly [Vec3, Vec3, Vec3];
  readonly units: readonly [number, number, number];
  readonly toWorld: (point: Vec3) => Vec3;
}

/** `frame`은 판 좌표 → 월드 행렬, `place`는 기즈모 가운데의 판 좌표 `[x, y, 높이]`. 축이 퇴화했으면 `null` */
export function gizmoFrame(frame: readonly number[], place: Vec3): GizmoFrame | null {
  const toWorld = (p: Vec3): Vec3 => {
    const [x, y, z, w] = transform4(frame, p);
    return [x / w, y / w, z / w];
  };
  const origin = toWorld(place);
  const axes: Vec3[] = [];
  const units: number[] = [];
  for (let i = 0; i < 3; i++) {
    const step: [number, number, number] = [place[0], place[1], place[2]];
    step[i] += 1;
    const tip = toWorld(step);
    const d: Vec3 = [tip[0] - origin[0], tip[1] - origin[1], tip[2] - origin[2]];
    const length = Math.hypot(d[0], d[1], d[2]);
    if (!(length > 1e-9)) return null;
    axes.push([d[0] / length, d[1] / length, d[2] / length]);
    units.push(length);
  }
  return { origin, axes: axes as unknown as GizmoFrame['axes'], units: units as unknown as GizmoFrame['units'], toWorld };
}

/** 면 손잡이의 법선 축 번호 (면을 이루지 않는 나머지 축) */
const normalOf = (handle: GizmoHandle): number => 3 - COMPONENTS[handle][0] - COMPONENTS[handle][1];

/** 누른 자리: 축은 축 위 t, 면은 면 위 누른 점. 광선이 닿지 않으면 `null` */
export type GizmoGrab = number | Vec3;

export function gizmoGrab(handle: GizmoHandle, gizmo: GizmoFrame, ray: Ray): GizmoGrab | null {
  const c = COMPONENTS[handle];
  return c.length === 1 ? axisParam(ray, gizmo.origin, gizmo.axes[c[0]]) : planePoint(ray, gizmo.origin, gizmo.axes[normalOf(handle)]);
}

/** 지금 광선이 누른 자리에서 판 좌표로 얼마나 옮겼는가 `[dx, dy, dz]`. 닿지 않으면 `null` */
export function gizmoDelta(handle: GizmoHandle, gizmo: GizmoFrame, ray: Ray, grab: GizmoGrab): Vec3 | null {
  const c = COMPONENTS[handle];
  const delta = [0, 0, 0];
  if (c.length === 1) {
    const t = axisParam(ray, gizmo.origin, gizmo.axes[c[0]]);
    if (t === null || typeof grab !== 'number') return null;
    delta[c[0]] = (t - grab) / gizmo.units[c[0]];
    return delta as unknown as Vec3;
  }
  const hit = planePoint(ray, gizmo.origin, gizmo.axes[normalOf(handle)]);
  if (!hit || typeof grab === 'number') return null;
  const d: Vec3 = [hit[0] - grab[0], hit[1] - grab[1], hit[2] - grab[2]];
  for (const i of c) delta[i] = (d[0] * gizmo.axes[i][0] + d[1] * gizmo.axes[i][1] + d[2] * gizmo.axes[i][2]) / gizmo.units[i];
  return delta as unknown as Vec3;
}

/** 옮긴 양을 시작 자리에 더한다. `snap`이면 움직인 성분만 0.05 격자에 맞춘다 */
export function applyGizmoDelta(handle: GizmoHandle, start: Placement, delta: Vec3, snap = false): Placement {
  const next: [number, number, number, number, number] = [start[0], start[1], start[2], start[3], start[4]];
  const slot = [0, 1, 4];
  for (const i of COMPONENTS[handle]) {
    let value = next[slot[i]] + delta[i];
    if (snap) value = Math.round(value / SNAP.move) * SNAP.move;
    next[slot[i]] = value;
  }
  return next;
}

/** 월드에 그릴 손잡이 모양: 축은 `reach`(판 단위) 길이의 선, 면은 두 축 쪽으로 [0.25, 0.55]·`reach`인 네모 */
export function gizmoShapes(
  gizmo: GizmoFrame,
  place: Vec3,
  reach: number,
  editable: (component: number) => boolean,
): { handle: GizmoHandle; points: Vec3[]; closed: boolean }[] {
  const at = (...offsets: readonly (readonly [number, number])[]): Vec3 => {
    const p: [number, number, number] = [place[0], place[1], place[2]];
    for (const [i, v] of offsets) p[i] += v;
    return gizmo.toWorld(p);
  };
  const out: { handle: GizmoHandle; points: Vec3[]; closed: boolean }[] = [];
  for (const handle of ['x', 'y', 'z', 'xy', 'xz', 'yz'] as const) {
    const c = COMPONENTS[handle];
    if (!c.every(editable)) continue;
    if (c.length === 1) {
      out.push({ handle, points: [gizmo.toWorld(place), at([c[0], reach * 0.8])], closed: false });
    } else {
      const [a, b] = c;
      const lo = reach * 0.25;
      const hi = reach * 0.55;
      out.push({ handle, points: [at([a, lo], [b, lo]), at([a, hi], [b, lo]), at([a, hi], [b, hi]), at([a, lo], [b, hi])], closed: true });
    }
  }
  return out;
}
