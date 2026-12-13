import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { EnvHttpProxyAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';
import { needsEnvProxy, useEnvProxy } from './proxy.mjs';

const original = getGlobalDispatcher();
afterEach(() => setGlobalDispatcher(original));

describe('needsEnvProxy', () => {
  it('프록시 변수가 없으면(로컬 PC) 바꾸지 않는다', () => {
    expect(needsEnvProxy({}, [])).toBe(false);
  });

  it('프록시 변수가 있으면 바꾼다', () => {
    expect(needsEnvProxy({ HTTPS_PROXY: 'http://127.0.0.1:1' }, [])).toBe(true);
    expect(needsEnvProxy({ http_proxy: 'http://127.0.0.1:1' }, [])).toBe(true);
  });

  it('Node가 스스로 프록시를 따르면 바꾸지 않는다', () => {
    expect(needsEnvProxy({ HTTPS_PROXY: 'http://127.0.0.1:1', NODE_USE_ENV_PROXY: '1' }, [])).toBe(false);
    expect(needsEnvProxy({ HTTPS_PROXY: 'http://127.0.0.1:1' }, ['--use-env-proxy'])).toBe(false);
  });
});

describe('useEnvProxy', () => {
  it('프록시 변수가 없으면 전역 fetch를 그대로 둔다', () => {
    expect(useEnvProxy({}, [])).toBe(false);
    expect(getGlobalDispatcher()).toBe(original);
  });

  it('전역 fetch가 프록시를 거치고, 두 번째 부름은 아무것도 하지 않는다', async () => {
    // 프록시: CONNECT로 터널을 열면 그 소켓을 가짜 목적지 서버에 넘긴다 (일반 전달 요청도 받는다)
    const seen = [];
    const target = createServer((request, response) => response.end(`via proxy ${request.url}`));
    const proxy = createServer((request, response) => {
      seen.push(request.url);
      response.end(`via proxy ${new URL(request.url).pathname}`);
    });
    proxy.on('connect', (request, socket) => {
      seen.push(request.url);
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      target.emit('connection', socket);
    });
    await new Promise((done) => proxy.listen(0, '127.0.0.1', done));
    const proxyUrl = `http://127.0.0.1:${proxy.address().port}`;
    try {
      const env = { HTTP_PROXY: proxyUrl, HTTPS_PROXY: proxyUrl, NO_PROXY: '' };
      expect(useEnvProxy(env, [])).toBe(true);
      expect(getGlobalDispatcher()).toBeInstanceOf(EnvHttpProxyAgent);
      expect(useEnvProxy(env, [])).toBe(false);

      const response = await fetch('http://assets.gameblog.invalid/file.glb');
      expect(await response.text()).toBe('via proxy /file.glb');
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatch(/assets\.gameblog\.invalid/);
    } finally {
      await new Promise((done) => proxy.close(done));
    }
  });
});
