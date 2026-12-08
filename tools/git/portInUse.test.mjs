import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { portInUse } from './task.mjs';

/** host에서만 듣는 서버. 그 주소를 못 쓰는 기계면 null */
function listen(host) {
  return new Promise((done) => {
    const server = createServer();
    server.once('error', () => done(null));
    server.listen(0, host, () => done(server));
  });
}

describe('포트 확인', () => {
  for (const host of ['127.0.0.1', '::1']) {
    it(`${host}에서만 듣는 서버도 떠 있는 것으로 본다`, async (context) => {
      const server = await listen(host);
      if (!server) return context.skip();
      const { port } = server.address();
      try {
        expect(await portInUse(port)).toBe(true);
      } finally {
        await new Promise((done) => server.close(done));
      }
      expect(await portInUse(port)).toBe(false);
    });
  }
});
