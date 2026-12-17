import { describe, expect, it } from 'vitest';
import { AdditiveBlending, BoxGeometry, BufferGeometry, Line, Mesh, MeshBasicMaterial, Points } from 'three';
import { debugLightColor, planDebugDraw } from './debugPlan';

describe('렌더 모드에서 그리는 방식', () => {
  const box = () => new Mesh(new BoxGeometry(), new MeshBasicMaterial());

  it('실제 화면은 모두 그대로', () => {
    expect(planDebugDraw(box(), 'lit')).toBe('keep');
    expect(planDebugDraw(new Points(new BufferGeometry()), 'lit')).toBe('keep');
  });

  it('광원 보기는 재질을 바꾸지 않고 점(먼지)만 숨긴다', () => {
    expect(planDebugDraw(box(), 'lighting')).toBe('keep');
    expect(planDebugDraw(new Points(new BufferGeometry()), 'lighting')).toBe('hide');
  });

  it('선·노멀은 메시 재질을 바꾸고 점·선·더하는 빛판·추상화에서 숨는 것은 숨긴다', () => {
    expect(planDebugDraw(box(), 'wireframe')).toBe('swap');
    expect(planDebugDraw(box(), 'normals')).toBe('swap');
    expect(planDebugDraw(new Points(new BufferGeometry()), 'normals')).toBe('hide');
    expect(planDebugDraw(new Line(new BufferGeometry()), 'wireframe')).toBe('hide');
    const glow = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ blending: AdditiveBlending }));
    expect(planDebugDraw(glow, 'normals')).toBe('hide');
    const sky = box();
    sky.userData.layoutHidden = true;
    expect(planDebugDraw(sky, 'wireframe')).toBe('hide');
    sky.userData.debugDrawn = true;
    expect(planDebugDraw(sky, 'wireframe')).toBe('swap');
    const pane = box();
    pane.userData.debugClear = true;
    expect(planDebugDraw(pane, 'wireframe')).toBe('swap');
    expect(planDebugDraw(pane, 'normals')).toBe('hide');
    const custom = new Mesh(new BoxGeometry(), Object.assign(new MeshBasicMaterial(), { vertexNode: {} }));
    expect(planDebugDraw(custom, 'normals')).toBe('hide');
  });

  it('광원 표시 색은 가장 큰 성분을 1로 맞춘다', () => {
    expect(debugLightColor([2, 1, 0.5])).toEqual([1, 0.5, 0.25]);
    expect(debugLightColor([0, 0, 0])).toEqual([0.3, 0.3, 0.3]);
  });
});
