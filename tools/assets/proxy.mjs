// 프록시를 거쳐야만 밖으로 나가는 곳(예: Claude Code 클라우드 세션)에서 Node의 fetch가 HTTPS_PROXY를 따르게 한다.
// Node의 fetch는 NODE_USE_ENV_PROXY·--use-env-proxy 없이는 프록시 환경 변수를 보지 않고 바로 연결하려다 실패한다
// (클라우드 세션에서는 `getaddrinfo ENOTFOUND`). 프록시 변수가 없는 로컬 PC에서는 아무것도 하지 않는다.
import { EnvHttpProxyAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';

const PROXY_VARIABLES = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy'];

/** 프록시 변수가 있고 Node가 스스로 따르지 않을 때만 true */
export function needsEnvProxy(env = process.env, execArgv = process.execArgv) {
  if (!PROXY_VARIABLES.some((name) => env[name])) return false;
  const nodeHandlesIt = env.NODE_USE_ENV_PROXY === '1' || execArgv.includes('--use-env-proxy');
  return !nodeHandlesIt;
}

/**
 * 전역 fetch(그리고 그 위의 aws4fetch)가 HTTP(S)_PROXY·NO_PROXY를 따르게 한다. 여러 번 불러도 한 번만 바꾼다.
 * 바꿨으면 true.
 */
export function useEnvProxy(env = process.env, execArgv = process.execArgv) {
  if (!needsEnvProxy(env, execArgv)) return false;
  if (getGlobalDispatcher() instanceof EnvHttpProxyAgent) return false;
  setGlobalDispatcher(new EnvHttpProxyAgent({
    httpProxy: env.http_proxy || env.HTTP_PROXY || undefined,
    httpsProxy: env.https_proxy || env.HTTPS_PROXY || undefined,
    noProxy: env.no_proxy ?? env.NO_PROXY ?? '',
  }));
  return true;
}
