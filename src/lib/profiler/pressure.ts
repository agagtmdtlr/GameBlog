/** 기기의 CPU 부담 네 단계 (Compute Pressure API) */
export type CpuPressure = 'nominal' | 'fair' | 'serious' | 'critical';

/** Compute Pressure API의 관찰자 (아직 DOM 타입에 없다) */
interface PressureObserverLike {
  observe(source: 'cpu', options?: { sampleInterval?: number }): Promise<void>;
  disconnect(): void;
}
type PressureObserverConstructor = new (callback: (records: readonly { state: string }[]) => void) => PressureObserverLike;

const STATES: readonly string[] = ['nominal', 'fair', 'serious', 'critical'];

/**
 * 기기 전체의 CPU 부담 단계를 지켜본다 (docs/analysis/profiler.md "무엇을 재나, 얼마나 믿을 수 있나"). 이 페이지만이 아니라 기기 전체의 상태이고,
 * 퍼센트가 아니라 네 단계만 준다. Chromium 데스크톱(125 이후)만 지원해 다른 곳에서는 `null`을 돌려준다.
 * 돌려준 함수를 부르면 그만 본다.
 */
export function watchCpuPressure(
  onChange: (state: CpuPressure) => void,
  scope: unknown = globalThis,
): (() => void) | null {
  const Observer = (scope as { PressureObserver?: PressureObserverConstructor }).PressureObserver;
  if (typeof Observer !== 'function') return null;
  try {
    const observer = new Observer((records) => {
      const state = records[records.length - 1]?.state;
      if (state && STATES.includes(state)) onChange(state as CpuPressure);
    });
    // 권한 정책이나 기기 사정으로 거절될 수 있다. 그때는 값이 오지 않을 뿐이다.
    observer.observe('cpu', { sampleInterval: 1000 }).catch(() => {});
    return () => observer.disconnect();
  } catch {
    return null;
  }
}
