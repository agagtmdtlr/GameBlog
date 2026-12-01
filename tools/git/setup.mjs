// 이 저장소의 git 설정 (npm install·npm ci의 prepare가 돌린다. 여러 번 돌려도 같다).
// - assets/manifest.json 병합 드라이버 (.gitattributes, tools/assets/mergeManifest.mjs, docs/plans/assetEditing.md E7)
// 설정은 .git/config에 들어가 워크트리들도 함께 쓴다. git이 없거나 저장소가 아니면 조용히 넘어간다.
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const GIT_CONFIG = {
  'merge.asset-manifest.name': 'assets/manifest.json을 리소스 이름별로 병합',
  // git은 병합 드라이버를 작업 폴더 맨 위에서 돌린다.
  'merge.asset-manifest.driver': 'node tools/assets/mergeManifest.mjs %O %A %B',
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
