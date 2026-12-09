# GameBlog

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

A static web app built with three.js (WebGL2) and TypeScript. Picking a 3D scene or mini game on the main page loads only that content's code and runs it in the browser.

**Deployed at:** <https://agagtmdtlr.github.io/GameBlog/>

- The main page's panel list is `src/home/contents.json`; entries with the most recent `added` come first.
- Input: keyboard, mouse and touch.
- Mini game scores and progress are stored in the browser's IndexedDB (`src/lib/save/`). There is no server-side storage.
- Requires a browser with WebGL2 support.

## Tech stack

| Item | Details |
|---|---|
| Rendering | [three.js](https://threejs.org/) (WebGL2) with hand-written GLSL shaders |
| Language and tools | TypeScript, Vite, Vitest |
| Assets | Cloudflare R2 (see "Assets on Cloudflare R2" below) |
| Deployment | Pushing to `main` makes GitHub Actions run the tests and build, then publish to GitHub Pages |

The only runtime dependency is `three`.

## How content is organized

Every piece of content is either a **scene** (a 3D space running on the engine) or a **mini game** (runs on its own). Each one lives in its own folder and does not know about the others, so new content is added by adding a folder and registering it in a list.

```mermaid
flowchart LR
    list["src/home/contents.json<br/>panel list"] --> home["Main page<br/>panels"]
    home -- "click a panel" --> main["main.ts<br/>reads the address"]
    main -- "?scene=id" --> scenes["content/index.ts<br/>SCENES"]
    main -- "?game=id" --> games["games/index.ts<br/>GAMES"]
    scenes --> scene["content/&lt;scene&gt;/<br/>SceneDefinition"]
    scene -- "registers meshes,<br/>images, shaders" --> engine["engine/<br/>game loop + renderer"]
    games --> game["games/&lt;game&gt;/<br/>GameDefinition"]
    common["content/common/<br/>character, camera"] -.-> scene
    lib["lib/<br/>shared shading, saves"] -.-> scene
    lib -.-> game
```

- **Loaded on demand:** the main page loads no engine or game code up front; the code of a piece of content is fetched only when you click it.
- **The engine knows no content:** a scene's `create(graphics)` registers its meshes, images and shader layers through `Graphics`, and the engine just runs the loop and draws what it is given.
- **Isolated folders:** scenes don't import each other, games don't import each other or the engine, and the engine never imports content. `src/layers.test.ts` checks these rules.
- **Testable without a browser:** world and object state don't depend on the GPU or DOM. three.js is used only in `engine/render/`, `lib/shading/` and the `graphics/` folders.

| Folder | Contents |
|---|---|
| `src/home/` | Main page: panel layout, panel list (`contents.json`) |
| `src/engine/` | Core engine: game loop, renderer, input, math, physics |
| `src/content/<scene>/` | One scene: world and rules, objects, graphics registration, GLSL |
| `src/content/common/` | Character, NPCs and camera shared by scenes |
| `src/games/<game>/` | One mini game: rules, screens, drawing |
| `src/lib/` | Code shared by many pieces of content: shared shading engine (`shading/`), play record storage |
| `docs/` | Rules and architecture analysis per feature |

**Adding a scene:** create a `SceneDefinition` in `src/content/<scene>/index.ts`, add it to `SCENES` in `src/content/index.ts`, then add a panel entry (`"open": { "scene": "<id>" }`) and its preview image to `src/home/contents.json`. Mini games work the same way with `GameDefinition` and `GAMES`. Full steps are in [docs/analysis/architecture.md](docs/analysis/architecture.md) and [docs/analysis/home.md](docs/analysis/home.md).

When you need a shader, don't write a new one per game or scene: first use the shared shading engine's styles (`createToonMaterial`, `createOutlineMaterial`, `createPbrMaterial`) and GLSL chunks (`#include <shading/color>`, etc.). Only styles missing from the shared engine are added under `src/lib/shading/styles/`. Rules are in [docs/rules/shading.md](docs/rules/shading.md); structure and the steps to add a new style are in [docs/analysis/shading.md](docs/analysis/shading.md).

## Assets on Cloudflare R2

Large files such as images, models and videos are not stored in git. Git keeps every past version of a file in its history, so large files would make the repository heavier with every change. Instead, the actual files live in Cloudflare R2, and git holds only **a list of which name points to which file**, `assets/manifest.json`.

```json
"character": { "file": "deb6ce17…5553.glb", "bytes": 43480, "kind": "model" }
```

Each file in R2 is named after a hash (SHA-256) of its contents. When the contents change, so does the name, so an uploaded file never changes and browsers can safely cache it for a long time. Code never deals with hashes; it asks by name, as in `assetUrl('character')`.

```mermaid
flowchart LR
    edit["1. Edit<br/>on your PC only"] --> promote["2. Promote<br/>assets:promote"]
    promote --> r2[("Upload file to R2")]
    promote --> manifest["Update manifest.json<br/>→ commit"]
    manifest --> deploy["3. Deploy<br/>read the list, fetch from R2"]
    r2 --> deploy
```

1. **Edit:** nothing is uploaded while you work. Changed files stay in `.assets/local/` on your PC, and the dev server serves them first. However many times you change a file, nothing piles up in R2.
2. **Promote:** when you are happy with the result, run `npm run assets:promote -- <name>` once on the task branch. The file is uploaded to R2, the list is updated with the new hash, and you commit that list change.
3. **Deploy:** the built site reads the list and fetches the files from the R2 public URL.

The upload keys exist only on your PC outside the repository, so uploads happen only from there; the deploy CI builds from the list alone. Checks stop if unpromoted files remain or an asset file ends up in git.

Commands and details: [assets/README.md](assets/README.md), [docs/analysis/assets.md](docs/analysis/assets.md), [docs/analysis/r2.md](docs/analysis/r2.md).

## Local editing tools

Tools that attach only to the dev server: you adjust values while watching the screen, and they are saved to files in the content's folder. They are not included in the deployed build.

| Command | What you adjust | Saved to |
|---|---|---|
| `npm run edit` | Shader, post-processing and material values (panel next to the content) | Save button → `tuning.json` |
| `npm run layout` | Object position, rotation and scale, main camera framing (separate app window showing 16:9, phone and tablet ratios side by side) | Automatically after 0.5 s → `layout.json` |

- Run without a name to pick the content and the workspace (new task, continue, view only) from a numbered menu. Give a name to open it directly, e.g. `npm run edit -- meadow`.
- Saving works only on a task worktree's server. The server in the main checkout (`main`) is view-only.
- Saved files are committed like any other change and land through the merge queue.

Ports and environments: [docs/analysis/environments.md](docs/analysis/environments.md).

## Parallel work with agents

Several agent sessions work on this repository at the same time. Nobody works on `main` directly: each session gets its own branch and worktree, and a **merge queue** lands the branches on `main` one at a time. Hooks block anything that goes around this path.

```mermaid
flowchart TB
    subgraph sessions["Sessions working in parallel"]
        a["Session A<br/>task:start feature/x"] --> wa["worktree<br/>../GameBlog-wt/x"]
        b["Session B<br/>task:start fix/y"] --> wb["worktree<br/>../GameBlog-wt/y"]
    end
    wa -- "commit own files,<br/>task:enqueue" --> q
    wb -- "commit own files,<br/>task:enqueue" --> q
    q[["Landing queue<br/>(first come, first served)"]] --> agent
    subgraph agent["Landing agent (one branch at a time, under a lock)"]
        direction LR
        s1["catch up<br/>with main"] --> s2["rebase on<br/>main"] --> s3["check<br/>tests + build"] --> s4["merge --no-ff<br/>+ push"]
    end
    s2 -- "conflict" --> back["back to the session:<br/>fix, enqueue again"]
    s3 -- "check-failed" --> back
    s4 --> ci["GitHub Actions<br/>tests, build, Pages"]
```

1. **Start:** `npm run task:start -- <feature|fix|docs>/<topic>` creates a branch from the latest `main` in its own worktree (`../GameBlog-wt/<topic>`), so sessions never touch each other's files.
2. **Work:** the session edits only in its worktree and commits only the files it changed. A single local preview slot is shared by taking turns (`npm run task:preview`).
3. **Enqueue:** `npm run task:enqueue` puts the branch in the queue and waits. There is no daemon: whichever `enqueue` command grabs the lock becomes the landing agent and empties the queue, others' branches included.
4. **Land:** for each branch the agent rebases onto `main`, runs only the tests for what changed plus the build, then merges and pushes. Pushing is the end of landing; deploy failures show up in CI and in `npm run task:status`.
5. **Conflicts:** appends to the same Markdown spot (e.g. two rows added to a doc index) are merged automatically. Any other conflict or a failed check sends the branch back to its session untouched.

Full procedure: [CLAUDE.md](CLAUDE.md), [docs/analysis/gitFlow.md](docs/analysis/gitFlow.md).

## Getting started

Tested with Node.js 24 (the same version as the deploy workflow).

| Command | What it does |
|---|---|
| `npm ci` | Install dependencies |
| `npm run dev` | Start the dev server |
| `npm test` | All unit tests (Vitest) |
| `npm run build` | Type-check, then build into `dist/` |

With nothing appended to the address, the main page opens. To open a piece of content directly, append `?scene=<id>` (3D space) or `?game=<id>` (mini game). Other commands (per-folder tests, assets) are listed in [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md).

## Documents

All other documents, including the main [README.md](README.md), are written in Korean.

| Document | Contents |
|---|---|
| [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) | Concept, tech, commands, folder map, test projects |
| [docs/README.md](docs/README.md) | Index of per-feature rules (`rules/`) and architecture analysis (`analysis/`) |
| [CLAUDE.md](CLAUDE.md) | How to check documents before work, the task workflow, content and asset rules |

Before changing a feature, please check its rule and analysis documents in `docs/README.md` first.
