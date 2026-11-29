// 개발 서버에서 /__assets/<해시>.<확장자>를 .assets/ 캐시로 내준다. 캐시에 없으면 공개 주소로 넘긴다.
// 그래서 npm run assets:pull을 안 해도 개발 서버가 돌아간다 (docs/plans/assetStore.md "6").
import { createReadStream, existsSync } from 'node:fs';
import { CACHE_DIR, DEV_PREFIX, FILE_PATTERN, contentTypeOf, readManifest } from './manifest.mjs';

export function assetStore() {
  return {
    name: 'gameblog-asset-store',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (!path.startsWith(DEV_PREFIX)) return next();
        const file = path.slice(DEV_PREFIX.length);
        if (!FILE_PATTERN.test(file)) {
          res.statusCode = 400;
          return res.end('bad asset name');
        }
        const cached = new URL(file, CACHE_DIR);
        if (existsSync(cached)) {
          res.setHeader('Content-Type', contentTypeOf(file));
          return createReadStream(cached).pipe(res);
        }
        // 목록은 개발 중에 바뀔 수 있어 요청마다 읽는다.
        const { baseUrl } = readManifest();
        if (!baseUrl) {
          res.statusCode = 404;
          return res.end('not in .assets/ and manifest baseUrl is empty');
        }
        res.statusCode = 302;
        res.setHeader('Location', baseUrl + file);
        res.end();
      });
    },
  };
}
