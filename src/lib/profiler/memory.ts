/** 자바스크립트 힙 (MB). Chromium만 주는 비표준 값이라 다른 브라우저에서는 `null`. */
export interface JsHeapStats {
  /** 쓰는 힙 */
  readonly usedMB: number;
  /** 이 페이지가 쓸 수 있는 힙의 상한 */
  readonly limitMB: number;
}

/** Chromium의 `performance.memory` (표준이 아니라 DOM 타입에 없다) */
interface ChromiumMemory {
  readonly usedJSHeapSize: number;
  readonly jsHeapSizeLimit: number;
}

const MB = 1024 * 1024;

/**
 * 자바스크립트 힙을 읽는다 (docs/analysis/profiler.md "무엇을 재나, 얼마나 믿을 수 있나"). Chromium의 `performance.memory`만 쓴다.
 * 이 값은 보안 때문에 거칠게 묶어(양자화) 주고 늦게 바뀌므로 추정치다. 정밀한 측정 API
 * (`performance.measureUserAgentSpecificMemory`)는 교차 출처 격리(COOP·COEP 헤더)가 필요한데 GitHub Pages는 그 헤더를 붙일 수 없다.
 */
export function readJsHeap(source: unknown = globalThis.performance): JsHeapStats | null {
  const memory = (source as { memory?: ChromiumMemory } | undefined)?.memory;
  if (!memory || !(memory.usedJSHeapSize > 0) || !(memory.jsHeapSizeLimit > 0)) return null;
  return { usedMB: memory.usedJSHeapSize / MB, limitMB: memory.jsHeapSizeLimit / MB };
}
