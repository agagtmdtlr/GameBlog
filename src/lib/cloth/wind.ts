/**
 * 천에 부는 바람의 공용 모양 (docs/lib/cloth.md). 바람의 방향·자리(창, 열린 하늘)는 씬마다 다르고, 세졌다 잦아드는 박자와
 * 천을 타고 오르는 들쭉날쭉함은 함께 쓴다. DOM과 three.js를 쓰지 않는다.
 */

/** 바람의 세기 0 ~ 1: 느린 두 물결을 겹쳐 세졌다 잦아든다. `rate`는 물결 빠르기 (rad/s) */
export function gust(seconds: number, rate: number): number {
  const w = rate * seconds;
  const g = 0.5 - 0.5 * Math.cos(w) * (0.65 + 0.35 * Math.cos(w * 0.37 + 1.3));
  return Math.min(1, Math.max(0, g));
}

/**
 * 자리·때마다 들쭉날쭉한 몫 (1 둘레): 천을 타고 오르는 물결 두 개의 합으로 천이 펄럭인다.
 * `up`은 높이, `across`는 천 폭 방향 자리, `turbulence`는 흔들리는 몫. `scale`은 자리 단위를 맞추는 배율이다
 * (메인 페이지 커튼의 판 좌표 9cm에서 1. 미터 단위 씬은 약 11).
 */
export function flutter(up: number, across: number, seconds: number, seed: number, turbulence: number, scale = 1): number {
  const z = up * scale;
  const y = across * scale;
  return 1 + turbulence * (0.6 * Math.sin(0.55 * z + 0.35 * y - 2.3 * seconds + seed) + 0.4 * Math.sin(0.3 * y - 0.8 * z - 1.4 * seconds + 2 * seed));
}
