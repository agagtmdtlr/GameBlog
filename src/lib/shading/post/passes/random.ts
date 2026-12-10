/** 결과가 늘 같은 32비트 난수 (mulberry32, `lib/math/random`과 같은 식). 모듈이 만드는 노이즈 텍스처에 쓴다. */
export function createPassRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
