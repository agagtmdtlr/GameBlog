/**
 * 배치 조정 앱 (docs/analysis/layoutApp.md, 계획 docs/plans/objectLayout.md 5장). 개발 서버 전용 두 번째 입구 `layout.html`.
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

async function start(): Promise<void> {
  const container = document.getElementById('layout-view')!;
  const name = contentOf(location.search);
  const load = LAYOUT_CONTENTS[name];
  if (!load) {
    const names = Object.keys(LAYOUT_CONTENTS).join(', ');
    container.innerHTML = `<p class="layout-error">배치 앱이 모르는 콘텐츠: ${name.replace(/[<>&]/g, '')}. 고를 수 있는 것: ${names}</p>`;
    return;
  }
  const module = await load();
  document.title = `배치 조정 · ${module.LAYOUT_LABEL}`;
  createLayoutView(container, module.LAYOUT_CONTENT, module.createLayoutScene());

  // 편집기를 오브젝트 모드로 연다 (주소에 `edit`·`mode=objects`를 넣어 두면 설치할 때 바로 열린다)
  const url = new URL(location.href);
  url.searchParams.set('edit', '');
  url.searchParams.set('mode', 'objects');
  history.replaceState(history.state, '', url);
  installEditor(module.LAYOUT_CONTENT, { autoSave: AUTO_SAVE_MS });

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
