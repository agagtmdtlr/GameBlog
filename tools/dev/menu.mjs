// 실행기 고르기 메뉴 (npm run edit / npm run layout을 콘텐츠 이름 없이 돌릴 때, docs/dev/environments.md)
// 콘텐츠를 터미널 번호로 고른다. 작업 자리는 묻지 않는다: 원래 폴더에서 바로 저장·반영한다 (M22).
// 목록 만들기는 순수 함수, 묻기는 `askChoice`(readline)만 한다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

/** 메인 페이지 이름 (edit.mjs의 HOME_ID와 같다) */
const HOME = 'home';
const HOME_LABEL = '메인 페이지';

/** 편집기로 열 수 있는 콘텐츠: 메인 페이지 + contents.json의 이 사이트 콘텐츠 (보이는 차례) */
export function editChoices(contents) {
  const items = contents
    .filter((content) => content.open?.content)
    .map((content) => ({ id: content.open.content, label: content.title }));
  return [{ id: HOME, label: HOME_LABEL }, ...items];
}

/** 배치 앱에 올라간 콘텐츠 id (`src/lib/sceneObjects/index.ts`의 `LAYOUT_APP_CONTENTS`를 글로 읽는다) */
export function layoutAppContents(source) {
  const found = /LAYOUT_APP_CONTENTS\s*=\s*\[([^\]]*)\]/.exec(source);
  if (!found) throw new Error('LAYOUT_APP_CONTENTS를 찾지 못했습니다 (src/lib/sceneObjects/index.ts)');
  return [...found[1].matchAll(/'([^']+)'|"([^"]+)"/g)].map((match) => match[1] ?? match[2]);
}

/** 배치 앱으로 열 수 있는 콘텐츠 (이름은 편집기 목록에서 빌린다) */
export function layoutChoices(contents, ids) {
  const labels = new Map(editChoices(contents).map((item) => [item.id, item.label]));
  return ids.map((id) => ({ id, label: labels.get(id) ?? id }));
}

/** 번호 목록을 보이고 고른 것을 돌려준다. 하나뿐이면 묻지 않는다. 빈 입력은 1번 */
export async function askChoice(title, choices, { input = process.stdin, output = process.stdout } = {}) {
  if (choices.length === 1) return choices[0];
  const rl = createInterface({ input, output });
  try {
    output.write(`\n${title}\n`);
    choices.forEach((choice, i) => output.write(`  ${i + 1}) ${choice.label}\n`));
    for (;;) {
      const answer = (await rl.question('번호 (Enter = 1)> ')).trim();
      const n = answer === '' ? 1 : Number(answer);
      if (Number.isInteger(n) && n >= 1 && n <= choices.length) return choices[n - 1];
      output.write(`1~${choices.length} 중에서 고릅니다\n`);
    }
  } finally {
    rl.close();
  }
}

/** 콘텐츠 목록 (편집기 또는 배치 앱) */
export function contentChoices(root, kind) {
  const contents = JSON.parse(readFileSync(join(root, 'src/content/home/contents.json'), 'utf8')).contents;
  if (kind === 'edit') return editChoices(contents);
  return layoutChoices(contents, layoutAppContents(readFileSync(join(root, 'src/lib/sceneObjects/index.ts'), 'utf8')));
}
