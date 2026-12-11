/**
 * 배치 조정 앱 (docs/tools/layoutApp.md). 개발 서버 전용 두 번째 입구 `layout.html`.
 * `npm run layout -- <콘텐츠>`가 서버를 띄우고 주소창 없는 앱 창으로 연다.
 *
 * 왼쪽은 콘텐츠 등록부(`objects.ts`)가 만든 가벼운 장면, 오른쪽은 셰이더 편집기의 오브젝트 모드 패널(목록, W·E·R 손잡이, 자유 카메라, 실행 취소)이다.
 * 값이 바뀌고 0.5초 지나면 배치 파일(`layout.json`)에 저절로 저장한다. 원래 폴더(main) 서버면 보기 전용이라 크게 알린다.
 */
import { installEditor } from '../editor';
import { contentOf, LAYOUT_CONTENTS } from './contents';
import { createLayoutView } from './graphics/layoutView';
import './layout.css';

/** 자동 저장까지 기다리는 시간 (ms). 끌기를 놓거나 칸을 바꾼 뒤 */
const AUTO_SAVE_MS = 500;

/** 실제 보기 창 주소 (콘텐츠 이름 → 페이지) */
const REAL_VIEWS: Readonly<Record<string, string>> = { home: '/' };

type ToolButton =
  | { label: string; title: string; toggle(): boolean; pressed: boolean }
  | { label: string; title: string; press(button: HTMLButtonElement): void };

/** 작업 화면 왼쪽 위의 단추 줄 */
function toolbar(buttons: readonly ToolButton[]): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'layout-toolbar';
  for (const spec of buttons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = spec.label;
    button.title = spec.title;
    if ('toggle' in spec) button.setAttribute('aria-pressed', String(spec.pressed));
    button.addEventListener('click', () => {
      if ('toggle' in spec) button.setAttribute('aria-pressed', String(spec.toggle()));
      else spec.press(button);
    });
    bar.append(button);
  }
  return bar;
}

async function start(): Promise<void> {
  const container = document.getElementById('layout-view')!;
  const name = contentOf(location.search);
  const load = (LAYOUT_CONTENTS as Readonly<Record<string, (typeof LAYOUT_CONTENTS)[keyof typeof LAYOUT_CONTENTS] | undefined>>)[name];
  if (!load) {
    const names = Object.keys(LAYOUT_CONTENTS).join(', ');
    container.innerHTML = `<p class="layout-error">배치 앱이 모르는 콘텐츠: ${name.replace(/[<>&]/g, '')}. 고를 수 있는 것: ${names}</p>`;
    return;
  }
  const module = await load();
  document.title = `배치 조정 · ${module.LAYOUT_LABEL}`;
  const controls = createLayoutView(container, module.LAYOUT_CONTENT, module.createLayoutScene());

  // 실제 보기: 콘텐츠 화면(셰이딩·후처리 포함)을 옆 창으로 연다. 저장할 때마다 다시 불러와 바뀐 배치를 보인다.
  let realView: Window | null = null;
  const openRealView = () => {
    if (realView && !realView.closed) realView.focus();
    else realView = window.open(REAL_VIEWS[name] ?? '/', `gameblog-real-${name}`, 'popup,width=1280,height=800');
  };
  const reloadRealView = () => {
    if (realView && !realView.closed) realView.location.reload();
  };
  // 자유 카메라가 아니면 넣지 않고 단추 글로 잠깐 알린다
  let notice = 0;
  const cameraFromView = (button: HTMLButtonElement) => {
    if (controls.cameraFromView()) return;
    const label = '지금 시점을 카메라로';
    button.textContent = '자유 카메라에서만 (오른쪽 끌기)';
    clearTimeout(notice);
    notice = window.setTimeout(() => (button.textContent = label), 1800);
  };
  // 편집기의 고르기 겹판(z-index 998)보다 위에 둔다
  document.body.append(
    toolbar([
      { label: '평면도', title: '위에서 내려다본다 (다시 누르면 콘텐츠 구도)', toggle: () => controls.togglePlan(), pressed: false },
      { label: '안내선', title: '삼분할 선·안전 여백·가운데 표시', toggle: () => controls.toggleGuides(), pressed: true },
      { label: '지금 시점을 카메라로', title: '자유 카메라로 보는 시점을 콘텐츠 카메라 값으로 넣는다 (저절로 저장)', press: cameraFromView },
      { label: '실제 보기', title: '콘텐츠 화면을 옆 창으로 연다. 저장하면 다시 불러온다', press: openRealView },
    ]),
  );

  // 편집기를 오브젝트 모드로 연다 (주소에 `edit`·`mode=objects`를 넣어 두면 설치할 때 바로 열린다)
  const url = new URL(location.href);
  url.searchParams.set('edit', '');
  url.searchParams.set('mode', 'objects');
  history.replaceState(history.state, '', url);
  installEditor(module.LAYOUT_CONTENT, { autoSave: AUTO_SAVE_MS, onSaved: reloadRealView, placement: true });

  const badge = document.createElement('div');
  badge.className = 'layout-badge';
  badge.textContent = `배치 조정 · ${module.LAYOUT_LABEL} · 놓으면 저절로 저장`;
  document.body.append(badge);
  try {
    const info = (await (await fetch('/__tuning/info')).json()) as { readOnly?: boolean };
    if (info.readOnly) {
      const banner = document.createElement('div');
      banner.className = 'layout-readonly';
      banner.textContent = '보기 전용: 원래 폴더(main) 서버라 저장되지 않는다. npm run layout -- <콘텐츠> --topic <주제>로 연다';
      document.body.append(banner);
      badge.textContent = `배치 조정 · ${module.LAYOUT_LABEL} · 보기 전용`;
    }
  } catch {
    // 저장 경로가 없으면 편집기 패널이 알린다
  }
}

void start();
