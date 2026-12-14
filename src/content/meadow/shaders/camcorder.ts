import { Vector2, Vector4, type Texture } from 'three';
import { clamp, float, Fn, If, max, mix, positionGeometry, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import {
  CustomBlending,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ZeroFactor,
  type Node,
} from 'three/webgpu';
import { srgbToLinear } from '../../../lib/shading/node';
import { fragCoord } from '../../../lib/shading/post/node/quad';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/** 글자 칸 수 (timecode, rec, raw, hd, 4k) */
export const TEXT_SLOTS = 5;

/** 캠코더 HUD 재질이 읽는 값 (uniform 노드). 층이 프레임마다 채운다. */
export function createCamcorderUniforms() {
  return {
    resolution: uniform(new Vector2(1, 1)),
    /** 기준 화면(1280 × 720)의 단위 하나의 픽셀 수 */
    unit: uniform(1),
    /** 녹화 시간 (씬 시간) */
    time: uniform(0),
    recOn: uniform(1),
    exposure: uniform(0),
    margin: uniform(0),
    exposureKick: uniform(0),
    /** 글자 칸의 화면 자리 (픽셀: x, y, 폭, 높이) */
    textScreen: Array.from({ length: TEXT_SLOTS }, () => uniform(new Vector4())),
  };
}
export type CamcorderUniforms = ReturnType<typeof createCamcorderUniforms>;

/**
 * 옛날 캠코더의 뷰파인더 HUD (GLSL `camcorder.vert`·`camcorder.frag`의 TSL판). 이미 그려진 화면 위에 미리 곱한 색으로 덮는다
 * (결과 = 이 색 + 화면 × (1 - 알파)). 바랜 색, 비네트, 주사선, 밝기 떨림, 트래킹 띠, 필름 그레인은 그 앞에 공용 스크린 패스 filmLook이 그린다.
 * HUD는 기준 화면(1280 × 720)의 단위(`unit` 픽셀)로 놓는다. `q`가 HUD 단위 좌표(왼쪽 아래 원점)다.
 * 색은 화면 출력값(sRGB)으로 쌓고 마지막에 선형으로 바꿔 미리 곱해 낸다 (WebGPU 길은 선형 프레임 버퍼에서 섞어 가장자리가 조금 다르다).
 * `atlasRects`는 글자 칸의 아틀라스 자리 (u0, v0, u1, v1).
 */
export function createCamcorderMaterial(u: CamcorderUniforms, atlas: Texture, atlasRects: readonly Vector4[]): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  // 미리 곱한 색으로 덮는다: 결과 = 층 색 + 장면 × (1 - 층 알파). 캔버스 알파는 그대로 둔다.
  material.blending = CustomBlending;
  material.blendSrc = OneFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = ZeroFactor;
  material.blendDstAlpha = OneFactor;
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);

  const atlasNode = texture(atlas);

  material.fragmentNode = Fn(() => {
    const unit = u.unit;
    const color = vec3(0).toVar();
    const alpha = float(0).toVar();
    /** 미리 곱한 색 위에 `c`를 `a`만큼 덮는다. */
    const over = (c: V3, a: F) => {
      color.assign(c.mul(a).add(color.mul(a.oneMinus())));
      alpha.assign(a.add(alpha.mul(a.oneMinus())));
    };
    /** 축에 나란한 사각형의 덮임 (가장자리 1픽셀을 부드럽게) */
    const rect = (q: V2, lo: V2, hi: V2): F => {
      const d = max(lo.sub(q), q.sub(hi));
      return clamp(float(0.5).sub(max(d.x, d.y).mul(unit)), 0, 1);
    };
    /** `origin`에서 `dir` 쪽으로 뻗은 ㄱ자 모서리 */
    const corner = (q: V2, origin: V2, dir: V2, arm: V2, width: number): F => {
      const local = q.sub(origin).mul(dir);
      return max(rect(local, vec2(0), vec2(arm.x, width)), rect(local, vec2(0), vec2(width, arm.y)));
    };

    /** HUD의 흰 도형들 (글자 빼고) */
    const hudShapes = (q: V2, size: V2): F => {
      const m = u.margin;
      const s = float(0).toVar();
      const add = (x: F) => s.assign(max(s, x));
      // 화면 모서리 테
      const arm = vec2(90, 60);
      add(corner(q, vec2(m, size.y.sub(m)), vec2(1, -1), arm, 3));
      add(corner(q, vec2(size.x.sub(m), size.y.sub(m)), vec2(-1, -1), arm, 3));
      add(corner(q, vec2(m, m), vec2(1, 1), arm, 3));
      add(corner(q, vec2(size.x.sub(m), m), vec2(-1, 1), arm, 3));

      // 가운데 조준: 작은 모서리 넷과 +
      const c = size.mul(0.5);
      for (let i = 0; i < 4; i++) {
        const sx = i % 2 === 0 ? -1 : 1;
        const sy = i < 2 ? -1 : 1;
        add(corner(q, c.add(vec2(sx * 34, sy * 26)), vec2(-sx, -sy), vec2(14, 14), 2));
      }
      add(rect(q, c.sub(vec2(8, 1)), c.add(vec2(8, 1))));
      add(rect(q, c.sub(vec2(1, 8)), c.add(vec2(1, 8))));

      // 왼쪽 노출 눈금과 표시 (번개가 치면 위로 튄다)
      const x0 = m.add(4);
      add(rect(q, vec2(x0, c.y.sub(80)), vec2(x0.add(2), c.y.add(80))));
      for (let i = 0; i <= 16; i++) {
        const y = c.y.sub(80).add(i * 10);
        const len = i % 4 === 0 ? 16 : 9;
        add(rect(q, vec2(x0, y.sub(1)), vec2(x0.add(len), y.add(1))));
      }
      const ym = c.y.add(clamp(u.exposure.mul(u.exposureKick).add(u.time.mul(0.7).sin().mul(6)).add(0), -78, 78));
      const tx = q.x.sub(x0.add(22));
      const tri = clamp(tx.mul(0.6).sub(q.y.sub(ym).abs()).mul(unit).add(0.5), 0, 1).mul(rect(q, vec2(x0.add(22), ym.sub(8)), vec2(x0.add(31), ym.add(8))));
      add(tri);

      // 왼쪽 아래 배터리 (단자는 왼쪽, 세 칸 중 두 칸)
      const b = vec2(m.add(27), m.add(24));
      const bs = vec2(40, 18);
      add(rect(q, b, b.add(bs)).mul(rect(q, b.add(2.5), b.add(bs).sub(2.5)).oneMinus()));
      add(rect(q, b.add(vec2(-5, 5)), b.add(vec2(0, 13))));
      for (let k = 1; k < 3; k++) {
        const lo = b.add(vec2(5 + k * 11, 4.5));
        add(rect(q, lo, lo.add(vec2(8.5, 9))));
      }
      return s;
    };

    const p = fragCoord;
    // HUD: 그림자, 흰 도형, 글자, REC 점
    const q = p.div(unit);
    const size = u.resolution.div(unit);
    const shadow = hudShapes(q.sub(vec2(1.5, -1.5)), size);
    over(vec3(0), shadow.mul(0.4));
    over(vec3(0.96), hudShapes(q, size));
    for (let i = 0; i < TEXT_SLOTS; i++) {
      const r = u.textScreen[i];
      const t = p.sub(r.xy).div(r.zw);
      const a = atlasRects[i];
      const inside = t.x.greaterThanEqual(0).and(t.y.greaterThanEqual(0)).and(t.x.lessThanEqual(1)).and(t.y.lessThanEqual(1));
      If(inside, () => {
        const tex = atlasNode.sample(mix(vec2(a.x, a.y), vec2(a.z, a.w), t)).level(float(0));
        over(tex.rgb, tex.a);
      });
    }
    const rec = u.textScreen[1];
    const dotCenter = vec2(rec.x.sub(unit.mul(12)), rec.y.add(rec.w.mul(0.5)));
    const dotCover = clamp(unit.mul(9).sub(p.sub(dotCenter).length()).add(0.5), 0, 1);
    const dotShadow = clamp(unit.mul(9).sub(p.sub(dotCenter).sub(vec2(1.5, -1.5).mul(unit)).length()).add(0.5), 0, 1);
    over(vec3(0), dotShadow.mul(0.4).mul(u.recOn));
    over(vec3(0.92, 0.07, 0.05), dotCover.mul(u.recOn));

    // 미리 곱한 sRGB 색을 선형으로 바꿔 다시 미리 곱한다.
    const straight = color.div(alpha.max(1e-5));
    return vec4(srgbToLinear(straight).mul(alpha), alpha);
  })();
  return material;
}
