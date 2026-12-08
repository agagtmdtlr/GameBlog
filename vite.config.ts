import { defineConfig } from 'vitest/config';
import { assetStore } from './tools/assets/vitePlugin.mjs';
import { tuningEditor } from './tools/tuning/vitePlugin.mjs';
import { storageNamespace } from './tools/dev/namespace.mjs';
import { contentFolders } from './tools/test/projects.mjs';

const { games, contents } = contentFolders();
const contentDirs = [...games.map((name) => `games/${name}`), ...contents.map((name) => `content/${name}`)];

export default defineConfig({
  // 상대 경로로 빌드해 GitHub Pages 저장소 이름과 무관하게 동작하게 한다.
  base: './',
  // 미리 구운 의존성 캐시를 워크트리마다 따로 둔다. node_modules가 원래 폴더의 연결(junction)이어도 겹치지 않는다 (docs/analysis/gitFlow.md M14).
  cacheDir: '.vite',
  // 리소스 저장소(R2)의 개발 서버 경로 /__assets/ (docs/analysis/assets.md),
  // 튜닝 저장 경로 /__tuning/ (docs/analysis/tuningEditor.md),
  // 작업 브랜치 서버의 브라우저 저장소 이름 공간 (docs/analysis/gitFlow.md M13)
  plugins: [assetStore(), tuningEditor(), storageNamespace()],
  build: { target: 'es2022' },
  test: {
    // 테스트 프로젝트 (docs/PROJECT_OVERVIEW.md의 "테스트"): 게임·콘텐츠 폴더마다 하나,
    // 함께 쓰는 코드(`shared`: engine, lib, home, content/common, tools), 병합 대기열 도구(`gitflow`: tools/git), 계층 규칙(`layers`), 저장소 전체 검사(`repo`: git에 리소스 파일 없음, 남은 초안 없음, 문서 색인).
    // `npm test`는 전부, `npm run test:only <이름>`은 그 프로젝트와 `layers`, `repo`만 돌린다.
    projects: [
      ...contentDirs.map((dir) => ({
        extends: true as const,
        test: { name: dir.split('/')[1], include: [`src/${dir}/**/*.test.ts`] },
      })),
      {
        extends: true,
        test: {
          name: 'shared',
          include: ['src/**/*.test.ts', 'tools/**/*.test.mjs'],
          exclude: ['src/layers.test.ts', 'tools/assets/repo.test.mjs', 'tools/test/docsIndex.test.mjs', 'tools/git/**', ...contentDirs.map((dir) => `src/${dir}/**`)],
        },
      },
      // 병합 대기열 도구(tools/git/). 임시 저장소에서 git을 많이 돌려 느리다(수십 초~2분): 그 도구를 바꿀 때만 돈다 (docs/analysis/gitFlow.md)
      { extends: true, test: { name: 'gitflow', include: ['tools/git/**/*.test.mjs'], testTimeout: 60_000, hookTimeout: 60_000 } },
      { extends: true, test: { name: 'layers', include: ['src/layers.test.ts'] } },
      { extends: true, test: { name: 'repo', include: ['tools/assets/repo.test.mjs', 'tools/test/docsIndex.test.mjs'] } },
    ],
  },
});
