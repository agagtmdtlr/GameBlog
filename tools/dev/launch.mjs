// 편집 환경 원클릭 실행기: npm run launch (바탕화면·시작 메뉴 바로가기 `GameBlog 편집`이 이것을 부른다)
// (docs/dev/environments.md "원클릭 실행")
// ① 셰이더 편집기 / 배치 조정 앱을 번호로 고르고, 그다음은 `npm run edit`·`layout`의 번호 메뉴(`menu.mjs`)를 그대로 묻는다.
// 바로가기 창에서 돌기 때문에, 멈출 일이 생기면 까닭을 보인 채 Enter를 기다려 창이 바로 닫히지 않게 한다.
// `--shortcut`: 바탕화면과 시작 메뉴에 바로가기를 만든다 (Windows만, 원래 폴더의 이 파일을 node로 부른다).
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TaskError, context } from '../git/task.mjs';
import { EditError, editTask } from './edit.mjs';
import { layoutTask } from './layout.mjs';
import { askChoice } from './menu.mjs';
import { SlotError } from './slot.mjs';

/** 바로가기 이름 (파일 이름은 `<이름>.lnk`) */
export const SHORTCUT_NAME = 'GameBlog 편집';

/** 처음 묻는 것: 무엇을 열까 (Enter = 셰이더 편집기) */
export const TOOL_CHOICES = [
  { label: '셰이더 편집기   셰이더·후처리·재질 값 → tuning.json', kind: 'edit' },
  { label: '배치 조정 앱    오브젝트 자리·카메라 구도 → layout.json', kind: 'layout' },
];

/** 바로가기가 부를 명령: 원래 폴더에서 `node tools/dev/launch.mjs` */
export function shortcutSpec(mainRoot, node = process.execPath) {
  return {
    name: SHORTCUT_NAME,
    target: node,
    args: `"${join(mainRoot, 'tools', 'dev', 'launch.mjs')}"`,
    cwd: mainRoot,
    description: 'GameBlog 셰이더 편집기·배치 조정 앱 열기',
  };
}

// 경로는 환경 변수로 넘겨 PowerShell 따옴표가 깨지지 않게 한다. 바탕화면은 OneDrive로 옮겨져 있을 수 있어 GetFolderPath로 찾는다.
const SHORTCUT_SCRIPT = `
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  $path = Join-Path $folder ($env:GB_NAME + '.lnk')
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = $env:GB_TARGET
  $link.Arguments = $env:GB_ARGS
  $link.WorkingDirectory = $env:GB_CWD
  $link.Description = $env:GB_DESC
  $link.IconLocation = $env:GB_TARGET + ',0'
  $link.Save()
  Write-Output $path
}
`;

export function createShortcuts(spec, { log = console.log } = {}) {
  if (process.platform !== 'win32') throw new EditError('바로가기 만들기는 Windows에서만 됩니다. 터미널에서 npm run launch를 씁니다');
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SHORTCUT_SCRIPT], {
    encoding: 'utf8',
    env: { ...process.env, GB_NAME: spec.name, GB_TARGET: spec.target, GB_ARGS: spec.args, GB_CWD: spec.cwd, GB_DESC: spec.description },
  });
  for (const path of out.split(/\r?\n/).filter(Boolean)) log(`바로가기를 만들었습니다: ${path}`);
}

async function waitEnter(message) {
  if (!process.stdin.isTTY) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(message);
  rl.close();
}

export async function launch({ argv = [] } = {}) {
  // 바로가기가 어디서 부르든 원래 폴더(또는 이 파일이 든 워크트리)에서 돈다
  process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
  if (argv.includes('--shortcut')) {
    createShortcuts(shortcutSpec(context(process.cwd()).mainRoot));
    return;
  }
  process.title = SHORTCUT_NAME;
  const tool = await askChoice('무엇을 열까요?', TOOL_CHOICES);
  await (tool.kind === 'layout' ? layoutTask({ argv }) : editTask({ argv }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  launch({ argv: process.argv.slice(2) }).catch(async (error) => {
    const known = error instanceof EditError || error instanceof TaskError || error instanceof SlotError;
    console.error(known ? error.message : (error.stack ?? error));
    process.exitCode = 1;
    await waitEnter('\nEnter를 누르면 창을 닫습니다');
  });
}
