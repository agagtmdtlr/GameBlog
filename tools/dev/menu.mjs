// 실행기 고르기 메뉴 (npm run edit을 콘텐츠 이름 없이 돌릴 때, docs/dev/environments.md)
// 편집기로 열 콘텐츠를 터미널 번호로 고른다. 작업 자리는 묻지 않는다: 원래 폴더에서 바로 저장·반영한다 (M22).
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

/** 바로가기 창이 까닭을 보이기 전에 닫히지 않게 Enter를 기다린다. 터미널이 아니면 그냥 지나간다 */
export async function waitEnter(message) {
  if (!process.stdin.isTTY) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(message);
  rl.close();
}

/** 저장소의 contents.json에서 읽은 콘텐츠 목록 */
export function contentChoices(root) {
  return editChoices(JSON.parse(readFileSync(join(root, 'src/content/home/contents.json'), 'utf8')).contents);
}
