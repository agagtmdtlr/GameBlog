// 개발 서버에서만 튜닝 저장·반영 경로(/__tuning/save, info, pending, publish, sync)를 연다 (docs/tools/editor.md).
// 편집기가 막 저장한 tuning.json은 HMR을 건너뛴다. 브라우저에는 이미 그 값이 있고, 페이지를 다시 불러오면 편집 상태를 잃는다.
import { resolve } from 'node:path';
import { currentBranch } from '../assets/paths.mjs';
import { createTuningMiddleware } from './save.mjs';

/** 저장한 뒤 이 시간(ms) 안에 온 파일 변경은 편집기가 쓴 것으로 본다. */
const OWN_WRITE_MS = 2000;

export function tuningEditor() {
  const ownWrites = new Map();
  return {
    name: 'gameblog-tuning-editor',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(
        // 요청마다 브랜치를 본다: 원래 폴더(main) 서버만 반영 단추를 쓴다 (M22).
        createTuningMiddleware(server.config.root, (path) => ownWrites.set(resolve(path), Date.now()), { branchOf: () => currentBranch(server.config.root) }),
      );
    },
    handleHotUpdate({ file }) {
      const key = resolve(file);
      const at = ownWrites.get(key);
      if (at === undefined) return undefined;
      if (Date.now() - at > OWN_WRITE_MS) {
        ownWrites.delete(key);
        return undefined;
      }
      return [];
    },
  };
}
