import { Vector3 } from 'three';
import { clamp, cos, dot, fract, fwidth, mix, normalize, pow, reflect, select, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { surfaceBump } from '../../../../lib/shading/node';
import type { FieldShadeInput } from '../../graphics/fieldMaterial';

/**
 * 홀로그램 들판의 재질 (GLSL `holo.glsl`의 TSL판, graphics/holoLook.ts가 구·도형 층의 음영 갈래로 건넨다).
 * 모든 개체가 녹은 호일 같은 무지개빛 크롬이다 (2026-12-05 사용자 요청, 홀로그래픽 호일 참고 그림).
 *   물결: 개체 자기 좌표의 비틀린 사인 물결이 높이가 되고, 화면 미분(surfaceBump)으로 법선을 구긴다. 물결은 천천히 흐른다.
 *   무지개빛: 보는 각(1 - N·V)과 물결 높이가 색 고리(분홍 → 하늘 → 보라 → 민트)의 자리를 정한다 (얇은 막 간섭 흉내).
 *   반사: 검은 우주라 비칠 것이 없어서, 반사 방향으로 읽는 절차 스튜디오(빛 띠 + 위쪽 밝음)를 둔다. 크롬이 무지개빛으로 물든다.
 *   반짝임: 직사광의 날카로운 정반사. 톤 매핑에서 흰색으로 포화해 렌즈 플레어(스크린 패스)가 이 점을 고른다.
 * `id`, `cluster`는 개체마다 색 자리를 흩는 데만 쓴다.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/** 재질이 읽는 값 (uniform 노드). `HoloLook.update`가 프레임마다 채운다. */
export function createHoloUniforms() {
  return {
    time: uniform(0),
    lightDir: uniform(new Vector3()),
    lightColor: uniform(new Vector3()),
    /** 월드 한 단위에 물결 몇 개 */
    rippleScale: uniform(1),
    /** 법선을 구기는 세기 */
    rippleDepth: uniform(0),
    /** 물결이 흐르는 빠르기 */
    rippleFlow: uniform(0),
    /** 가운데 → 가장자리로 색 고리가 몇 바퀴 도나 */
    filmAngle: uniform(0),
    /** 물결 높이가 색을 미는 몫 */
    filmRipple: uniform(0),
    filmSaturation: uniform(0),
    /** 색이 빠진 곳의 은빛 (선형) */
    filmSilver: uniform(new Vector3()),
    envIntensity: uniform(0),
    /** 반사 속 빛 띠 수 */
    envStripes: uniform(0),
    specPower: uniform(1),
    specIntensity: uniform(0),
    diffuse: uniform(0),
  };
}

export type HoloUniforms = ReturnType<typeof createHoloUniforms>;

const PINK = vec3(1.0, 0.18, 0.62);
const LAVENDER = vec3(0.45, 0.28, 1.0);
const CYAN = vec3(0.12, 0.7, 1.0);
const MINT = vec3(0.35, 1.0, 0.75);
const CREAM = vec3(1.0, 0.85, 0.6);

/** 홀로그램 호일의 색 고리 (0~1 한 바퀴): 분홍 → 보라 → 하늘 → 민트 → 연노랑 → 분홍. 노랑·초록은 짧게 지나간다. */
function holoHue(t: F): V3 {
  const x = fract(t).mul(5);
  const f = smoothstep(0, 1, fract(x));
  const i = x.floor();
  return select(
    i.lessThan(0.5),
    mix(PINK, LAVENDER, f),
    select(i.lessThan(1.5), mix(LAVENDER, CYAN, f), select(i.lessThan(2.5), mix(CYAN, MINT, f), select(i.lessThan(3.5), mix(MINT, CREAM, f), mix(CREAM, PINK, f)))),
  );
}

/** 녹아 흐른 듯한 물결 높이 (대략 -1.5 ~ 1.5) */
function holoRipple(p: V3, t: F): F {
  const q0 = p.add(vec3(sin(p.y.mul(1.3).add(t)), sin(p.z.mul(1.1).sub(t.mul(0.7))), sin(p.x.mul(1.7).add(t.mul(0.5)))).mul(0.55)).toVar();
  const q = q0.add(vec3(sin(q0.z.mul(2.3).sub(t.mul(0.6))), sin(q0.x.mul(2.1).add(t.mul(0.4))), sin(q0.y.mul(1.9).add(t.mul(0.8)))).mul(0.35)).toVar();
  return sin(q.x.mul(1.6).add(q.y.mul(0.7))).mul(cos(q.y.mul(1.4).sub(q.z.mul(0.9)))).add(sin(q.z.mul(2.7).add(q.x.mul(1.1))).mul(0.5));
}

/** 반사 방향으로 본 스튜디오: 어두운 바탕에 비스듬한 빛 띠와 위쪽 밝음 */
function holoStudio(r: V3, u: HoloUniforms): F {
  const stripes = pow(sin(r.y.mul(u.envStripes).add(r.x.mul(1.7)).add(r.z.mul(0.6))).mul(0.5).add(0.5), 3);
  const top = smoothstep(-0.2, 0.9, r.y);
  const side = pow(dot(r, normalize(vec3(-0.8, 0.1, 0.5))).max(0), 4);
  return stripes.mul(0.7).add(0.06).add(top.mul(0.55)).add(side.mul(0.8));
}

/** 개체 하나의 점의 선형 색 (GLSL `shadeFieldMaterial`) */
export function holoShade(u: HoloUniforms, { id, cluster, n: n0, v, worldPos, localPos }: FieldShadeInput): V3 {
  const p = localPos.mul(u.rippleScale).toVar();
  const h = holoRipple(p, u.time.mul(u.rippleFlow)).toVar();
  // 물결이 화면에서 픽셀보다 잘아지면(멀거나 작은 개체) 구김을 빼서 반짝이가 깜빡이지 않게 한다.
  const footprint = fwidth(p).length();
  const keep = smoothstep(0.25, 0.9, footprint).oneMinus().toVar();
  const n = surfaceBump(n0, worldPos, h, keep.mul(u.rippleDepth).div(u.rippleScale)).toVar();

  const ndv = clamp(dot(n, v), 0, 1).toVar();
  const seed = dot(cluster, vec3(0.31, 0.53, 0.71)).add(id.toFloat().mul(0.137));
  const phase = u.filmAngle.mul(ndv.oneMinus()).add(u.filmRipple.mul(h).mul(keep)).add(seed).add(u.time.mul(0.02));
  const film = mix(u.filmSilver, holoHue(phase), u.filmSaturation).toVar();

  const r = reflect(v.negate(), n).toVar();
  const fresnel = mix(0.55, 1.0, pow(ndv.oneMinus(), 5));
  const color = film.mul(holoStudio(r, u)).mul(u.envIntensity).mul(fresnel).toVar();
  color.addAssign(film.mul(u.diffuse).mul(dot(n, u.lightDir).max(0)).mul(u.lightColor));
  // 정반사 반짝임은 흰빛에 가깝게 (조금만 물든다)
  const spec = pow(dot(r, u.lightDir).max(0), u.specPower).mul(u.specIntensity);
  color.addAssign(mix(vec3(1), film, 0.25).mul(u.lightColor).mul(spec));
  return color;
}
