// 이 저장소의 git 설정 (npm install·npm ci의 prepare가 돌린다. 여러 번 돌려도 같다).
// - assets/manifest.json 병합 드라이버 (.gitattributes, tools/assets/mergeManifest.mjs, docs/plans/assetEditing.md E7)
// - .claude/launch.json 병합 드라이버 (설정 이름별, tools/git/mergeLaunch.mjs, docs/analysis/gitFlow.md M10)
// - git 훅 폴더 .githooks (main은 병합 대기열만 바꾼다, docs/analysis/gitFlow.md "훅"). 상대 경로라 워크트리마다 자기 .githooks를 쓴다
// 설정은 .git/config에 들어가 워크트리들도 함께 쓴다. git이 없거나 저장소가 아니면 조용히 넘어간다.
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const GIT_CONFIG = {
  'merge.asset-manifest.name': 'assets/manifest.json을 리소스 이름별로 병합',
  // git은 병합 드라이버를 작업 폴더 맨 위에서 돌린다.
  'merge.asset-manifest.driver': 'node tools/assets/mergeManifest.mjs %O %A %B',
  'merge.launch-config.name': '.claude/launch.json을 설정 이름별로 병합',
  'merge.launch-config.driver': 'node tools/git/mergeLaunch.mjs %O %A %B',
  'core.hooksPath': '.githooks',
};

export function setupGit(root = fileURLToPath(new URL('../../', import.meta.url))) {
  try {
    execFileSync('git', ['rev-parse', '--git-dir'], { cwd: root, stdio: 'ignore' });
  } catch {
    return false; // git 저장소가 아니다 (패키지로 받은 경우 등).
  }
  for (const [key, value] of Object.entries(GIT_CONFIG)) execFileSync('git', ['config', key, value], { cwd: root, stdio: 'ignore' });
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    setupGit();
  } catch (error) {
    console.warn(`git 설정을 넣지 못했습니다: ${error.message}`);
  }
}
