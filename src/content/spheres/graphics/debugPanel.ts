import type { CullStats } from './cullView';

/** 패널에 보일 줄 하나의 재료 */
export interface DebugSource {
  spheres: CullStats;
  shapes: CullStats;
  /** 메시 모양별 (이름, 그린 수, 전체 수) */
  perShape: readonly { name: string; drawn: number; total: number }[];
  culling: boolean;
}

/** 글을 고치는 간격 (초). 매 프레임 고치면 숫자가 떨려 읽기 어렵다. */
const REFRESH_SECONDS = 0.25;

/**
 * 구체 들판의 디버그 보기 (docs/analysis/spheres.md). 화면 왼쪽 위에 뜬다 (개발 서버와 배포 사이트 모두).
 * 지금 프레임 수(FPS)·프레임 시간과, 전체 인스턴스 중 컬링을 지나 그리기에 든 수를 층·모양별로 보인다.
 * `C` 키로 컬링을 켜고 끄고, `F3` 키로 패널을 숨기고 보인다.
 */
export class DebugPanel {
  private readonly root = document.createElement('div');
  private readonly body = document.createElement('pre');
  private elapsed = 0;
  private frames = 0;
  private worst = 0;
  private last: number | undefined;
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.repeat) return;
    if (event.code === 'KeyC') this.toggleCulling();
    else if (event.code === 'F3') {
      event.preventDefault();
      this.root.hidden = !this.root.hidden;
    }
  };

  constructor(
    host: HTMLElement,
    private readonly read: () => DebugSource,
    private readonly toggleCulling: () => void,
  ) {
    this.root.className = 'spheres-debug';
    Object.assign(this.root.style, {
      position: 'fixed',
      left: '12px',
      top: '12px',
      zIndex: '5',
      padding: '8px 10px',
      borderRadius: '6px',
      background: 'rgba(10, 10, 20, 0.72)',
      color: '#e6e6f0',
      font: '12px/1.45 ui-monospace, Consolas, monospace',
      pointerEvents: 'none',
      whiteSpace: 'pre',
    } satisfies Partial<CSSStyleDeclaration>);
    this.body.style.margin = '0';
    this.body.style.font = 'inherit';
    this.root.append(this.body);
    host.append(this.root);
    window.addEventListener('keydown', this.onKey);
  }

  /** 프레임마다 부른다. 실제 프레임 사이 시간을 재서 쌓고, 간격마다 글을 고친다. */
  frame(): void {
    const now = performance.now();
    const frameSeconds = this.last === undefined ? 0 : (now - this.last) / 1000;
    this.last = now;
    if (frameSeconds <= 0) return;
    this.elapsed += frameSeconds;
    this.frames++;
    this.worst = Math.max(this.worst, frameSeconds);
    if (this.elapsed < REFRESH_SECONDS) return;
    const fps = this.frames / this.elapsed;
    const average = (this.elapsed / this.frames) * 1000;
    const worst = this.worst * 1000;
    this.elapsed = 0;
    this.frames = 0;
    this.worst = 0;
    if (!this.root.hidden) this.body.textContent = formatPanel(this.read(), fps, average, worst);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}

const number = (n: number) => n.toLocaleString('en-US');
const percent = (part: number, whole: number) => (whole > 0 ? ((part / whole) * 100).toFixed(1) : '0.0') + '%';
const pad = (text: string, width: number) => text.padStart(width);

/** 패널 글. GPU·DOM 없이 만든다. */
export function formatPanel(source: DebugSource, fps: number, averageMs: number, worstMs: number): string {
  const { spheres, shapes } = source;
  const drawn = spheres.visible + shapes.visible;
  const total = spheres.total + shapes.total;
  const row = (name: string, d: number, t: number) => `${name.padEnd(11)}${pad(number(d), 8)} / ${pad(number(t), 8)}  ${pad(percent(d, t), 6)}`;
  return [
    `FPS ${fps.toFixed(1)}   frame ${averageMs.toFixed(2)} ms (max ${worstMs.toFixed(1)})`,
    `culling ${source.culling ? 'ON ' : 'OFF'}  ${(spheres.milliseconds + shapes.milliseconds).toFixed(2)} ms   [C] toggle  [F3] hide`,
    '',
    `${'rendered'.padEnd(11)}${pad('drawn', 8)} / ${pad('total', 8)}`,
    row('all', drawn, total),
    row('sphere', spheres.visible, spheres.total),
    ...source.perShape.map((shape) => row(shape.name, shape.drawn, shape.total)),
    '',
    `cells  in ${number(spheres.cellsInside + shapes.cellsInside)}  partial ${number(spheres.cellsPartial + shapes.cellsPartial)}  out ${number(spheres.cellsOutside + shapes.cellsOutside)}`,
  ].join('\n');
}
