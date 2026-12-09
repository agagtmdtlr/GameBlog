// 랜딩 에이전트를 임시 저장소(원래 폴더 + 맨 원격)에서 처음부터 끝까지 돌려 본다.
// 서로 부딪히는 더미 브랜치들을 대기열에 넣고 rebase·자동 해결·중단·check·병합·push, 잠금 밖의 배포 확인·랜딩 기록을 본다.
// 테스트·빌드 실행기, 배포 워크플로(gh), 배포된 사이트(Playwright)는 가짜로 바꾼다. 진짜 main·GitHub은 건드리지 않는다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LANDING_LOG, additionsOnly, enqueueTask, landingPages, pageUrl } from './agent.mjs';
import { checkTask } from './task.mjs';
import { LAND_QUEUE, readQueue, readResult, stateDir, tryLock } from './state.mjs';
import { startTask } from './task.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'agent-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const folders = { games: ['snake'], contents: ['meadow', 'pond'] };
const quiet = () => {};
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const commit = (root, file, text, message = `change ${file}`) => {
  write(root, file, text);
  git(['add', '--', file], root);
  git(['commit', '-q', '-m', message], root);
};
const start = (branch) => startTask({ branch, cwd: mainRoot, log: quiet }).path;
const originLog = () => git(['log', '--first-parent', '--format=%s', 'origin/main']).split('\n');
const landingLog = () => readFileSync(join(stateDir(mainRoot), LANDING_LOG), 'utf8').trim().split('\n');

let runs;
let deploys;
let visits;
let runnerStatus;
let site;
const enqueue = (cwd, extra = {}) =>
  enqueueTask({
    cwd,
    runner: (args, where) => (runs.push({ args, cwd: where }), runnerStatus(args)),
    folders,
    assetsPending: () => [],
    watchDeploy: async ({ sha }) => (deploys.push(sha), { status: 'success', url: `https://ci.invalid/${sha.slice(0, 7)}` }),
    checkSite: async ({ url, screenshot }) => {
      visits.push(url);
      write(dirname(screenshot), screenshot.slice(dirname(screenshot).length + 1), 'png');
      return site(url);
    },
    siteUrl: () => 'https://example.invalid/GameBlog/',
    checkPort: async () => false,
    cleanupMode: 'inline',
    pollMs: 10,
    log: quiet,
    ...extra,
  });

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  git(['config', 'user.name', 'test']);
  git(['config', 'user.email', 'test@example.invalid']);
  for (const file of ['src/games/snake/a.ts', 'src/content/meadow/a.ts', 'src/content/pond/a.ts', 'src/lib/x.ts']) write(mainRoot, file, 'one\n');
  write(mainRoot, 'docs/index.md', '# 색인\n\n- 처음\n');
  git(['add', '--', 'src', 'docs']);
  git(['commit', '-q', '-m', 'init']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));
beforeEach(() => {
  runs = [];
  deploys = [];
  visits = [];
  runnerStatus = () => 0;
  site = () => ({ ok: true, problems: [], warnings: [] });
});

describe('덧붙이기끼리의 충돌', () => {
  it('공통 조상 쪽이 빈 덩이만 있으면 덧붙이기다', () => {
    expect(additionsOnly('a\n<<<<<<< ours\n- A\n||||||| base\n=======\n- B\n>>>>>>> theirs\nb\n')).toBe(true);
    expect(additionsOnly('<<<<<<< ours\n- A\n||||||| base\n- 처음\n=======\n- B\n>>>>>>> theirs\n')).toBe(false);
    expect(additionsOnly('<<<<<<< ours\n- A\n=======\n- B\n>>>>>>> theirs\n')).toBe(false);
    expect(additionsOnly('충돌 없음\n')).toBe(false);
  });

  it('스크린샷 주소', () => {
    expect(pageUrl('https://example.invalid/GameBlog/', '?game=chess', 'abcdef123')).toBe('https://example.invalid/GameBlog/?game=chess&landing=abcdef1');
    expect(pageUrl('https://example.invalid/GameBlog/', '', 'abcdef123')).toBe('https://example.invalid/GameBlog/?landing=abcdef1');
  });
});

describe('랜딩 에이전트', { timeout: 120_000 }, () => {
  it('문서 색인에 같은 자리 덧붙이기로 부딪힌 두 브랜치: 양쪽을 다 살려 차례로 반영한다', async () => {
    const a = start('docs/index-a');
    const b = start('feature/snake-b');
    commit(a, 'docs/index.md', '# 색인\n\n- 처음\n- A가 더함\n');
    commit(b, 'docs/index.md', '# 색인\n\n- 처음\n- B가 더함\n');
    commit(b, 'src/games/snake/a.ts', 'b\n');

    const first = await enqueue(a);
    expect(first).toMatchObject({ status: 'landed', branch: 'docs/index-a', deploy: { status: 'success' } });
    const second = await enqueue(b);
    expect(second).toMatchObject({ status: 'landed', resolved: ['docs/index.md'], pages: ['?game=snake'] });

    expect(git(['show', 'origin/main:docs/index.md'])).toBe('# 색인\n\n- 처음\n- A가 더함\n- B가 더함');
    // 랜딩 기록은 git 밖이라 main에는 병합 커밋만 쌓인다
    expect(originLog().slice(0, 2)).toEqual(["Merge branch 'feature/snake-b'", "Merge branch 'docs/index-a'"]);
    // gitflow를 안 돌리면 테스트는 병렬로, 문서만 바꾼 브랜치는 빌드를 건너뛴다. 배포는 병합 커밋마다, 사이트는 바뀐 게임으로
    expect(runs.map((run) => run.args)).toEqual([['run', 'test:only', 'shared'], ['run', 'test:only', 'snake'], ['run', 'build']]);
    expect(deploys).toEqual([first.merge, second.merge]);
    expect(visits).toEqual(['https://example.invalid/GameBlog/?landing=' + first.merge.slice(0, 7), `https://example.invalid/GameBlog/?game=snake&landing=${second.merge.slice(0, 7)}`]);
    const rows = landingLog().filter((line) => line.startsWith('| 20'));
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatch(new RegExp(`\\| feature/snake-b \\| ${second.merge.slice(0, 7)} \\| success \\| 정상 \\| \\.git/gameblog/landing/feature--snake-b-${second.merge.slice(0, 7)}\\.png \\|$`));
    expect(existsSync(join(mainRoot, '.git/gameblog/landing', `feature--snake-b-${second.merge.slice(0, 7)}.png`))).toBe(true);
    expect(existsSync(a) || existsSync(b)).toBe(false);
    expect(git(['rev-parse', 'main'])).toBe(git(['rev-parse', 'origin/main']));
  });

  it('같은 코드 줄을 서로 바꾼 두 브랜치: 뒤의 것은 rebase를 되돌리고 양쪽 요약과 함께 멈춘다', async () => {
    const c = start('fix/pond-c');
    const d = start('fix/pond-d');
    commit(c, 'src/content/pond/a.ts', 'c\n', 'Pond from c');
    commit(d, 'src/content/pond/a.ts', 'd\n', 'Pond from d');
    const before = git(['rev-parse', 'HEAD'], d);

    expect((await enqueue(c)).status).toBe('landed');
    const pushed = git(['rev-parse', 'origin/main']);
    const result = await enqueue(d);
    expect(result).toMatchObject({ status: 'conflict', files: ['src/content/pond/a.ts'] });
    expect(result.message).toMatch(/main 쪽: \w+ Pond from c/);
    expect(result.message).toMatch(/브랜치 쪽: \w+ Pond from d/);
    expect(git(['rev-parse', 'HEAD'], d)).toBe(before);
    expect(git(['status', '--porcelain'], d)).toBe('');
    expect(git(['rev-parse', 'origin/main'])).toBe(pushed);
    expect(readQueue(stateDir(mainRoot), LAND_QUEUE)).toEqual([]);
    expect(existsSync(d)).toBe(true);
  });

  it('잠금을 쥔 에이전트가 있으면 넣기만 하고, 다음 에이전트가 대기열을 차례로 비운다', async () => {
    const e = start('feature/meadow-e');
    const f = start('feature/snake-f');
    commit(e, 'src/content/meadow/a.ts', 'e\n');
    commit(f, 'src/games/snake/a.ts', 'f\n');
    const dir = stateDir(mainRoot);
    const other = tryLock(join(dir, 'lock'), { branch: 'agent someone' });
    expect(await enqueue(e, { wait: false })).toEqual({ queued: true });
    expect(readQueue(dir, LAND_QUEUE).map((ticket) => ticket.branch)).toEqual(['feature/meadow-e']);
    other.release();

    expect(await enqueue(f)).toMatchObject({ status: 'landed', branch: 'feature/snake-f' });
    // e는 push까지만 되어 있고, 배포 확인은 e의 세션이 잠금 밖에서 한다
    expect(readResult(dir, 'feature/meadow-e')).toMatchObject({ status: 'landed', verified: false });
    expect(originLog().filter((line) => line.startsWith('Merge')).slice(0, 2)).toEqual(["Merge branch 'feature/snake-f'", "Merge branch 'feature/meadow-e'"]);
    // e의 워크트리는 e의 세션이 결과를 볼 때 정리한다
    expect(existsSync(e)).toBe(true);
    const late = await enqueue(e);
    expect(late).toMatchObject({ status: 'landed', verified: true, deploy: { status: 'success' } });
    expect(deploys.at(-1)).toBe(late.merge);
    expect(existsSync(e)).toBe(false);
  });

  it('세션이 통과한 check가 rebase 뒤에도 그대로면 다시 돌리지 않는다', async () => {
    const j = start('feature/snake-j');
    commit(j, 'src/games/snake/a.ts', 'j\n');
    checkTask({ cwd: j, runner: () => 0, folders, assetsPending: () => [], log: quiet });
    expect(await enqueue(j)).toMatchObject({ status: 'landed', verified: true });
    expect(runs).toEqual([]);
  });

  it('뒤 브랜치가 기다리고 있으면 자기 것을 반영한 뒤 잠금을 넘기고 배포 확인으로 간다', async () => {
    const k = start('feature/snake-k');
    const m = start('feature/meadow-m');
    commit(k, 'src/games/snake/a.ts', 'k\n');
    commit(m, 'src/content/meadow/a.ts', 'm\n');
    const dir = stateDir(mainRoot);
    const other = tryLock(join(dir, 'lock'), { branch: 'agent someone' });
    const both = [enqueue(k), enqueue(m)];
    await new Promise((done) => setTimeout(done, 100));
    other.release();
    const [first, second] = await Promise.all(both);
    expect(first).toMatchObject({ status: 'landed', verified: true });
    expect(second).toMatchObject({ status: 'landed', verified: true });
    expect(originLog().filter((line) => line.startsWith('Merge')).slice(0, 2)).toEqual(["Merge branch 'feature/meadow-m'", "Merge branch 'feature/snake-k'"]);
  });

  it('check가 실패하면 push하지 않는다', async () => {
    const g = start('fix/lib-g');
    commit(g, 'src/lib/x.ts', 'broken\n');
    runnerStatus = (args) => (args.includes('test:only') ? 1 : 0);
    const pushed = git(['rev-parse', 'origin/main']);
    expect(await enqueue(g)).toMatchObject({ status: 'check-failed', message: expect.stringMatching(/테스트가 실패/) });
    expect(git(['rev-parse', 'origin/main'])).toBe(pushed);
    expect(deploys).toEqual([]);
  });

  it('배포된 사이트에 문제가 보여도 되돌리지 않고 기록·결과로 알린다', async () => {
    const h = start('feature/pond-h');
    commit(h, 'src/content/pond/a.ts', 'h\n', 'Pond from h\n\nLanding-Page: ?scene=pond&view=wide');
    site = () => ({ ok: false, problems: ['화면이 한 가지 색뿐입니다'], warnings: [] });
    const result = await enqueue(h);
    expect(result).toMatchObject({ status: 'landed', pages: ['?scene=pond&view=wide'], site: { ok: false, problems: ['화면이 한 가지 색뿐입니다'] } });
    expect(git(['rev-parse', 'origin/main'])).toBe(result.merge);
    expect(landingLog().at(-1)).toMatch(/\| 문제: 화면이 한 가지 색뿐입니다 \|/);
  });

  it('워크트리의 .landing.json이 열어 볼 주소를 정한다', () => {
    const path = start('feature/pages-i');
    commit(path, 'src/games/snake/a.ts', 'i\n');
    const tip = git(['rev-parse', 'main']);
    expect(landingPages({ top: path, base: tip, folders })).toEqual(['?game=snake']);
    write(path, '.landing.json', JSON.stringify({ pages: ['?game=snake&mode=hard', ''] }));
    expect(landingPages({ top: path, base: tip, folders })).toEqual(['?game=snake&mode=hard', '']);
    rmSync(join(path, '.landing.json'));
    expect(readFileSync(join(path, 'src/games/snake/a.ts'), 'utf8')).toBe('i\n');
  });
});
