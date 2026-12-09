# GameBlog

**English** | [한국어](README.ko.md)

GameBlog is a blog built as a 3D playground with three.js. Instead of reading posts, you enjoy it by moving and poking at the content on screen.

**Visit:** <https://agagtmdtlr.github.io/GameBlog/>

## Main page

When you open the site, you see a main page split into panels like a comic book page. Each panel holds one piece of content; click the one you like to play it right away.

- **Play instantly:** some are 3D spaces you walk around with a character, others are light mini games. Everything is rendered live in the browser and controlled with keyboard, mouse or touch.
- **Newest first:** the most recently added content takes the first panel. As content grows, empty panels fill up one by one.
- **Back to main:** the "Main" button inside a piece of content takes you back to the main page. In 3D spaces it is on the start screen and the pause screen.
- **Saved records:** mini game scores and games in progress are saved in the browser you are using.

Controls differ per content. Please open the site in a browser that supports WebGL2.

## Tech stack

| Item | Details |
|---|---|
| Rendering | [three.js](https://threejs.org/) 0.187 (WebGL2). Lighting and materials are drawn with hand-written GLSL shaders. Shaders used in many places (toon, outline, PBR) live in the shared shading engine (`src/lib/shading/`) and are used first |
| Language and tools | TypeScript, Vite, Vitest |
| Deployment | Pushing to `main` makes GitHub Actions run the tests and build, then publish to GitHub Pages |

The only runtime dependency is `three`.

## Getting started

Tested with Node.js 24 (the same version as the deploy workflow).

```bash
npm ci
```

```bash
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run edit -- <content>` | Start the dev server and open that content's editor in the browser (e.g. `meadow`, `snake`; the main page if omitted) |
| `npm test` | All unit tests (Vitest) |
| `npm run test:only <name>` | Tests of one game or content only (see "Tests" below) |
| `npm run build` | Type-check, then build into `dist/` |
| `npm run preview` | Preview the build output |

With nothing appended to the address, the main page opens. To open a specific piece of content directly, append:

- `?scene=<id>`: a 3D space (list in `src/content/index.ts`)
- `?game=<id>`: a mini game (list in `src/games/index.ts`)

In a 3D space, type `window.__game` in the browser console to inspect the world, camera, input and WebGL context.

To add content to the main page, add an entry to `src/home/contents.json` and upload its preview image to the asset store (R2) with `npm run assets:add -- preview/<name> <file>`. Assets are not stored in git ([assets/README.md](assets/README.md)). See [docs/analysis/home.md](docs/analysis/home.md) for details.

### Shader editor

Click the settings button (⚙) at the top of a piece of content, or append `&edit` to the address (e.g. `http://localhost:25173/?scene=meadow&edit`), to show the content on the left and a shader value panel on the right. The `` ` `` key also toggles it. Changes show up on screen immediately. **Save** writes them to `tuning.json` in that content's folder. The editor is dev-server only, so the deployed blog has neither the ⚙ button nor the editor. For how to run it, per-content addresses and troubleshooting, see [docs/analysis/tuningEditor/run.md](docs/analysis/tuningEditor/run.md).

### Tests

Games and content are built independently of each other, so tests are split by folder too. Just run the tests for what you changed.

```bash
npm run test:only chess
```

| Name | Tests it runs |
|---|---|
| Game folder name (`chess`, `snake`, ...) | Tests in `src/games/<name>/` |
| Content folder name (`planet`, `meadow`) | Tests in `src/content/<name>/` |
| `shared` | Code shared by many places: `engine/`, `lib/`, `home/`, `content/common/` |

- Whatever name you pick, the structure rule tests (`src/layers.test.ts`, e.g. games must not import each other) run too.
- You can pass several names (`npm run test:only snake game2048`). Running with no name or an unknown name lists the available ones.
- Creating a new game folder automatically creates a test group of the same name.
- For changes across many places or changes to the test setup, run everything with `npm test`. The deploy workflow runs everything as well.

## Folder structure

```
src/
├─ main.ts        Entry point: opens the main page, a 3D space or a mini game depending on the address
├─ home/          Main page: panel layout, content list for the panels (contents.json), preview images
├─ engine/        Core engine: game loop, scene definition, three.js renderer with toon/billboard shaders, input, math, physics, on-screen hints
├─ content/       3D spaces (scenes) running on the engine
│  ├─ index.ts    Scene list
│  ├─ common/     Character, NPCs and camera shared by scenes
│  └─ <scene>/    Per-scene world, objects, graphics registration, GLSL, images
├─ games/         Mini games running without the engine
│  ├─ index.ts    Game list
│  └─ <game>/     Per-game rules, screens, drawing
└─ lib/           Code shared by many pieces of content: shared shading engine (shading/), play record storage, cut-out letter titles, etc.
docs/             Architecture analysis and rule documents
```

The main page loads no engine or game code up front; only the code needed is loaded when you click a piece of content. The engine knows nothing about content; each scene registers its meshes, images and shader layers through `Graphics`. three.js is used only in `engine/render/`, the shared shading engine (`lib/shading/`) and the `graphics/` folders of content and games. World and object state do not depend on the GPU or DOM, so they can be tested without a browser. The full architecture is described in [docs/analysis/architecture.md](docs/analysis/architecture.md).

When you need a shader, don't write a new one per game or scene: first use the shared shading engine's styles (`createToonMaterial`, `createOutlineMaterial`, `createPbrMaterial`) and GLSL chunks (`#include <shading/color>`, etc.). Only styles missing from the shared engine are added under `src/lib/shading/styles/`. Rules are in [docs/rules/shading.md](docs/rules/shading.md); structure and the steps to add a new style are in [docs/analysis/shading.md](docs/analysis/shading.md).

## Documents

Documents other than this README are written in Korean.

| Document | Contents |
|---|---|
| [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) | Concept, tech, commands, folder map, test projects |
| [docs/README.md](docs/README.md) | Index of per-feature rules (`rules/`) and architecture analysis (`analysis/`) |
| [CLAUDE.md](CLAUDE.md) | How to check documents before work, branch and commit rules |

Before changing a feature, please check its rule and analysis documents in `docs/README.md` first.

## Workflow

Several tasks share this repository at once, so nobody works on `main` directly; work goes through the merge queue tools (`npm run task:*`). See [CLAUDE.md](CLAUDE.md) and [docs/analysis/gitFlow.md](docs/analysis/gitFlow.md) for the full procedure.

1. `npm run task:start -- <feature|fix|docs>/<topic>` creates a task branch from the latest `main` in its own worktree (`../GameBlog-wt/<topic>`).
2. Make your changes in that worktree and commit only the files you changed.
3. `npm run task:enqueue` puts the branch in the merge queue. The landing agent rebases, runs the checks (tests and build) and pushes to `main`.
