import { storageKey } from '../storage/namespace';
import { FrameGraph } from './frameGraph';
import { FrameMeter, formatFrameStats, type FrameStats } from './meter';
import { loadTrace } from './loadTrace';
import { Profiler, formatProfileLines, type ProfileStats } from './profiler';
import { compareVersion, currentVersion, describeVersion, fetchDeployedVersion, formatVersionLine, formatVersionTag, versionName, type BuildVersion, type VersionCheck } from './version';

/** 이 페이지의 공용 프로파일러. 실행 틀이 프레임마다 시간을 넣고, 프레임 표시가 간격마다 꺼낸다. */
export const profiler = new Profiler();

/** 자세한 표시를 기억하는 열쇠. 같은 출처의 콘텐츠 틀(iframe)도 같은 값을 읽는다. */
const DETAIL_KEY = 'gameblog.profile';
/** 자세한 표시를 켜고 끄는 주소 쿼리: `?profile`(켜기), `?profile=0`(끄기) */
const DETAIL_PARAM = 'profile';
/** 자세한 표시를 접었는지 기억하는 열쇠 (`'1'`이면 접힘) */
const COLLAPSE_KEY = 'gameblog.profile.collapsed';
/** 배포된 버전을 다시 받는 간격 (docs/lib/profiler.md "버전") */
const VERSION_CHECK_MS = 60_000;

let latest: FrameStats | null = null;
let latestStats: ProfileStats | null = null;
let installed = false;

/** 공용 측정기가 마지막으로 낸 프레임 수치. 아직 없으면 null. 콘텐츠의 디버그 보기가 따로 재지 않고 이것을 읽는다. */
export function latestFrameStats(): FrameStats | null {
  return latest;
}

/**
 * 공용 프로파일러가 마지막으로 낸 CPU·GPU·메모리 수치. 아직 없으면 null.
 * GPU·메모리·그리기 호출은 `profiler.enable()`(또는 `?profile`)로 켜야 값이 든다.
 */
export function latestProfile(): ProfileStats | null {
  return latestStats;
}

/**
 * 주소 쿼리와 기억한 값으로 자세한 표시를 켤지 정한다. `store`는 기억할 값(`'1'`), 지울 것(`null`), 그대로(`undefined`).
 * `?profile`·`?profile=1`은 켜고 기억한다, `?profile=0`은 끄고 지운다, 없으면 기억한 값을 따른다.
 */
export function detailFlag(search: string, stored: string | null): { show: boolean; store: '1' | null | undefined } {
  const value = new URLSearchParams(search).get(DETAIL_PARAM);
  if (value === null) return { show: stored === '1', store: undefined };
  if (value === '0' || value === 'off') return { show: false, store: null };
  return { show: true, store: '1' };
}

function readDetailFlag(): boolean {
  try {
    const key = storageKey(DETAIL_KEY);
    const { show, store } = detailFlag(window.location.search, window.localStorage.getItem(key));
    if (store === '1') window.localStorage.setItem(key, store);
    else if (store === null) window.localStorage.removeItem(key);
    return show;
  } catch {
    // 저장소를 막은 브라우저: 주소 쿼리만 따른다.
    return detailFlag(window.location.search, null).show;
  }
}

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(storageKey(COLLAPSE_KEY)) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    const key = storageKey(COLLAPSE_KEY);
    if (collapsed) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    // 저장소를 막은 브라우저: 이번 방문에서만 접힌다.
  }
}

/**
 * 자세한 표시를 접고 펴는 단추를 첫 줄 밑에 둔다. 접으면 첫 줄만 남기고 단추는 그대로 남아 다시 펼 수 있다.
 * 접힘은 localStorage에 기억한다 (2026-12-15 사용자 요청). 단추는 휴대폰에서도 누르기 쉽게 키웠다.
 */
function createCollapseButton(parent: HTMLElement, onChange: (collapsed: boolean) => void): void {
  let collapsed = readCollapsed();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'frame-counter-collapse';
  const apply = () => {
    parent.classList.toggle('is-collapsed', collapsed);
    button.textContent = collapsed ? '▸ profile' : '▾ fold';
    button.setAttribute('aria-expanded', String(!collapsed));
    onChange(collapsed);
  };
  button.addEventListener('click', () => {
    collapsed = !collapsed;
    writeCollapsed(collapsed);
    apply();
  });
  parent.append(button);
  apply();
}

/**
 * 화면 왼쪽 위에 지금 프레임 수를 띄운다 (docs/lib/profiler.md). 메인 페이지·씬 모두 `main.ts`가 한 번 부른다.
 * 콘텐츠의 그리기 고리와 따로 requestAnimationFrame을 돌려 브라우저가 실제로 화면을 그리는 빠르기를 재고,
 * 간격마다 공용 프로파일러의 CPU·GPU·메모리 값을 함께 모은다. 첫 줄 끝에는 이 페이지의 버전명(`2026.12.14-3`)을 늘 붙이고 (2026-12-14 사용자 요청),
 * 자세한 표시(`?profile`)를 켜면 버전 줄(PR·커밋·시각)과 측정 값을 더 보인다. 버전은 콘솔에도 한 번 적는다.
 * 배포 사이트에서는 배포된 버전을 1분마다 다시 받아 더 새 배포가 나왔으면 `new 2026.12.14-4: reload`로 알린다.
 * 누르기를 막지 않고(`pointer-events: none`, `?profile`의 구간 단추 줄만 누를 수 있다), 캔버스 그림(`toDataURL` 미리 보기)에는 들지 않는다.
 */
export function showFrameCounter(host: HTMLElement = document.body): void {
  if (installed) return;
  installed = true;
  const detailed = readDetailFlag();
  if (detailed) profiler.enable();
  const label = document.createElement('div');
  label.className = 'frame-counter';
  const text = document.createElement('div');
  text.setAttribute('aria-hidden', 'true');
  text.textContent = '-- FPS';
  label.append(text);
  let collapsed = false;
  if (detailed) createCollapseButton(label, (value) => (collapsed = value));
  // 최근 프레임 간격 막대 그래프 (튄 프레임은 빨강, docs/lib/profiler.md "튄 프레임")
  const graph = detailed ? new FrameGraph(label) : null;
  const toggles = detailed ? createSectionToggles(label) : null;
  host.append(label);
  const version = currentVersion();
  if (detailed) createTraceButton(label, version);
  if (version) console.info(`GameBlog ${describeVersion(version)}`);
  let versionCheck: VersionCheck = { state: 'checking' };
  if (version && !version.dev) {
    const check = () => void fetchDeployedVersion().then((deployed) => (versionCheck = compareVersion(version, deployed)));
    check();
    window.setInterval(check, VERSION_CHECK_MS);
  }
  const meter = new FrameMeter();
  const loop = (now: number) => {
    const stats = meter.tick(now);
    graph?.draw((out) => profiler.recentIntervals(out), profiler.hitchThresholdMs);
    if (stats) {
      latest = stats;
      latestStats = profiler.collect(stats);
      const tag = formatVersionTag(version, versionCheck);
      const lines = [tag ? `${formatFrameStats(stats)}  ${tag}` : formatFrameStats(stats)];
      if (detailed) lines.push(formatVersionLine(version, versionCheck), ...formatProfileLines(latestStats), ...loadTrace.formatLines());
      text.textContent = (collapsed ? lines.slice(0, 1) : lines).join('\n');
      toggles?.refresh();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

/** 트레이스 파일 이름: `gameblog-trace-2026.12.14-21-0829.json` (버전과 저장한 시각) */
export function traceFileName(version: BuildVersion | null, at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const name = version ? versionName(version) : 'unknown';
  return `gameblog-trace-${name}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}.json`;
}

/**
 * 자세한 표시 밑에 `save trace` 단추를 둔다. 누르면 남겨 둔 최근 프레임(약 17초)을 크롬 트레이스 JSON 파일로 내려받는다
 * (docs/lib/profiler.md "튄 프레임": Perfetto에서 열거나 대화에 올려 함께 본다). 튄 직후에 누르면 그 프레임이 든다.
 */
function createTraceButton(parent: HTMLElement, version: BuildVersion | null): void {
  const row = document.createElement('div');
  row.className = 'frame-counter-toggles';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'save trace';
  button.addEventListener('click', () => {
    const at = new Date();
    const trace = profiler.exportTrace({
      version: version ? describeVersion(version) : 'unknown',
      savedAt: at.toISOString(),
      userAgent: navigator.userAgent,
      screen: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}`,
      query: window.location.search || '(없음)',
      ...loadTrace.info,
    });
    // 로딩·초기화 단계, 힙 곡선, 내려받은 자원 (docs/lib/loadTrace.md)
    trace.traceEvents.push(...loadTrace.toTraceEvents());
    const url = URL.createObjectURL(new Blob([JSON.stringify(trace)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = traceFileName(version, at);
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  row.append(button);
  parent.append(row);
}

/**
 * 자세한 표시 밑에 콘텐츠가 잰 구간(`profiler.time`)마다 단추를 둔다. 누르면 그 구간을 끄고 켠다 (주소를 바꾸지 않고 비교, 2026-12-14 사용자 요청).
 * 끈 구간은 다시 불러오면 켜진다. 단추 줄만 누를 수 있고 나머지 표시는 누르기를 막지 않는다.
 */
function createSectionToggles(parent: HTMLElement): { refresh(): void } {
  const row = document.createElement('div');
  row.className = 'frame-counter-toggles';
  parent.append(row);
  let shown = '';
  const refresh = () => {
    const names = profiler.sectionNames();
    const key = names.map((name) => `${name}:${profiler.sectionOn(name) ? 1 : 0}`).join(',');
    if (key === shown) return;
    shown = key;
    row.replaceChildren(
      ...names.map((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.setAttribute('aria-pressed', String(profiler.sectionOn(name)));
        button.addEventListener('click', () => {
          profiler.setSection(name, !profiler.sectionOn(name));
          refresh();
        });
        return button;
      }),
    );
  };
  return { refresh };
}
