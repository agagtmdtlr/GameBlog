# GameBlog

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

A static web app built with three.js (WebGL2) and TypeScript. Picking a 3D scene or mini game on the main page loads only that content's code and runs it in the browser.

**Deployed at:** <https://agagtmdtlr.github.io/GameBlog/>

- The main page is a 3D handheld game console on a desk; you pick content on its screen. The content list is `src/home/contents.json`, and entries most recently refreshed (`updated`) come first. Entries with `hidden: true` are left off the main page but still open by address.
- Input: keyboard, mouse and touch.
- Mini game scores and progress are stored in the browser's IndexedDB (`src/lib/save/`). There is no server-side storage.
- Requires a browser with WebGL2 support.

## Tech stack

| Item | Details |
|---|---|
| Rendering | [three.js](https://threejs.org/) (WebGL2) with hand-written GLSL shaders |
| Language and tools | TypeScript, Vite, Vitest |
| Assets | Cloudflare R2 (see "Assets on Cloudflare R2" below) |
| Deployment | When a change lands on `main`, GitHub Actions runs the asset check (`assets:check`), tests and build, then publishes to GitHub Pages |

The only runtime dependency is `three`.

## Content structure: scenes and mini games

There are two kinds of content.

- **Scene:** a 3D space you walk around in. It runs on the engine (`engine/`). The engine is not a general-purpose game engine but a scene runtime that assumes movement, camera control, start and pause.
- **Mini game:** a game played on a grid, in turns or by clicking. It does not use the engine and draws directly with the shared library (`lib/`).

Each piece of content lives in its own folder and does not know about the others, so new content is added by adding a folder and registering it in a list.

```mermaid
flowchart LR
    list["src/home/contents.json<br/>content list"] --> home["Main page<br/>handheld console"]
    home -- "pick content" --> main["main.ts<br/>reads the address"]
    main -- "?scene=id" --> scenes["content/index.ts<br/>SCENES"]
    main -- "?game=id" --> games["games/index.ts<br/>GAMES"]
    scenes --> scene["content/&lt;scene&gt;/<br/>SceneDefinition"]
    scene -- "registers meshes,<br/>images, shaders" --> engine["engine/<br/>scene runtime + renderer"]
    games --> game["games/&lt;game&gt;/<br/>GameDefinition"]
    common["content/common/<br/>character, camera"] -.-> scene
    lib["lib/<br/>shared shading, saves,<br/>game shell"] -.-> scene
    lib -.-> game
    lib -.-> engine
```

- **Loaded on demand:** the main page loads no engine or game code up front; the code of a piece of content is fetched only when you pick it.
- **The engine knows no content:** a scene's `create(graphics)` registers its meshes, images and shader layers through `Graphics`, and the engine just runs the loop and draws what it is given.
- **Isolated folders:** scenes don't import each other, nor do games. The engine never imports content, and the main page imports neither the engine nor content. Games don't import the engine either. Anything scenes and games share goes in `lib/`, not the engine, and `lib/` imports none of the engine, content or main page. `src/layers.test.ts` checks these rules.
- **Testable without a browser:** world and object state don't depend on the GPU or DOM. three.js is used only in `engine/render/`, `engine/app.ts`, `lib/shading/`, and in `graphics/` folders and `*Graphics.ts` files.

| Folder | Contents |
|---|---|
| `src/home/` | Main page: handheld console view, content list (`contents.json`) |
| `src/engine/` | Scene runtime: loop, renderer, input, math, physics (scenes only; mini games don't use it) |
| `src/content/<scene>/` | One scene: world and rules, objects, graphics registration, GLSL |
| `src/content/common/` | Character, NPCs and camera shared by scenes |
| `src/games/<game>/` | One mini game: rules, screens, drawing |
| `src/lib/` | Code shared by many pieces of content: shared shading engine and post-processing (`shading/`), play record storage (`save/`), mini game shell (`gameShell/`: renderer, WebGL2 check, frame loop, resize tracking), asset URLs (`assets/`), tuning values (`tuning/`), and more |
| `src/editor/` | Dev-only shader editor (`npm run edit`, not in the deployed build) |
| `src/layout/` | Dev-only layout app (`npm run layout`, not in the deployed build) |
| `docs/` | Rules and architecture analysis per feature |

**Adding a scene:** create a `SceneDefinition` in `src/content/<scene>/index.ts`, add it to `SCENES` in `src/content/index.ts`, then add a content entry (`"open": { "scene": "<id>" }`) and its preview image to `src/home/contents.json`. Mini games work the same way with `GameDefinition` and `GAMES`. Full steps are in [docs/analysis/architecture.md](docs/analysis/architecture.md) and [docs/analysis/home.md](docs/analysis/home.md).

**Adding a shader:** don't write a new one per game or scene: first use the shared shading engine's styles (`createToonMaterial`, `createOutlineMaterial`, `createPbrMaterial`) and GLSL chunks (`#include <shading/color>`, etc.). Only styles missing from the shared engine are added under `src/lib/shading/styles/`. Rules are in [docs/rules/shading.md](docs/rules/shading.md); structure and the steps to add a new style are in [docs/analysis/shading.md](docs/analysis/shading.md).

## Assets on Cloudflare R2

Large files such as images, models and videos are not stored in git. Git keeps every past version of a file in its history, so large files would make the repository heavier with every change. Instead, the actual files live in Cloudflare R2, and git holds only **a list of which name points to which file**, `assets/manifest.json`.

```json
"character": { "file": "deb6ce17…5553.glb", "bytes": 43480, "kind": "model" }
```

Each file in R2 is named after a hash (SHA-256) of its contents. When the contents change, so does the name, so an uploaded file never changes and browsers can safely cache it for a long time. Code never deals with hashes; it asks by name, as in `assetUrl('character')`.

```mermaid
flowchart LR
    edit["1. Edit<br/>on the local PC only"] --> promote["2. Promote<br/>assets:promote"]
    promote --> r2[("Upload file to R2")]
    promote --> manifest["Update manifest.json<br/>→ commit"]
    manifest --> deploy["3. Deploy<br/>read the list, fetch from R2"]
    r2 --> deploy
```

1. **Edit:** nothing is uploaded while you work. Changed files stay in `.assets/local/` (the local trial spot) in the repository folder on the local PC, and the dev server serves them first. However many times you change a file, nothing piles up in R2.
2. **Promote:** when you are happy with the result, run `npm run assets:promote -- <name>` once on the task branch. The file is uploaded to R2, the list is updated with the new hash, and you commit that list change.
3. **Deploy:** the built site reads the list and fetches the files from the R2 public URL.

The R2 upload keys live only on the repository owner's local PC, outside the repository, so promoting (uploading) happens only in a local session on that PC. Cloud sessions and the deploy CI check and build from the list alone, without keys. Checks stop if unpromoted files remain or an asset file ends up in git.

Commands and details: [assets/README.md](assets/README.md), [docs/analysis/assets.md](docs/analysis/assets.md), [docs/analysis/r2.md](docs/analysis/r2.md).

## Local editing tools

Tools that attach only to the dev server: you adjust values while watching the screen, and they are saved to files in the content's folder. They are not included in the deployed build.

| Command | What you adjust | Saved to |
|---|---|---|
| `npm run edit` | Shader, post-processing and material values (panel next to the content) | Save button → `tuning.json` |
| `npm run layout` | Object position, rotation and scale, main camera framing (separate app window showing 16:9, phone and tablet ratios side by side) | Automatically after 0.5 s → `layout.json` |

- Run without a name to pick from a numbered menu which content to open and where to open it (create a new task worktree, continue a worktree not yet landed, or view `main` only without saving). Give a name to open it directly, e.g. `npm run edit -- meadow`.
- Saving works only on a task worktree's server. The server in the main checkout (`main`) is view-only.
- Saved files are committed like any other change and land through the merge queue.

Ports and environments: [docs/analysis/environments.md](docs/analysis/environments.md).

## Parallel work with agents

Several agent sessions work on this repository at the same time. No session works on `main` directly or pushes to it, and hooks block anything that goes around this path. There are two ways to land, depending on where the session runs.

- **Local sessions** (on the repository owner's PC): each session gets its own branch and worktree, and a **merge queue** lands the branches on `main` one at a time. The diagram and steps below describe this path.
- **Cloud sessions** (Claude Code on the web): push a `claude/` branch and open a PR to `main`. See "Cloud sessions" below.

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

**Cloud sessions:** they have no local worktrees, queue or R2 keys, so `npm run task:*` stops at once and points to the PR procedure. The session commits only the files it changed on a `claude/<topic>` branch, pushes it and opens a PR. The PR workflow (`.github/workflows/pr.yml`) runs the same checks as deployment (asset check, tests, build); when they pass, it merges only non-draft PRs from this repository's `claude/` branches and then triggers deployment. Promoting assets and retaking preview images are done in a local session.

Full procedure: [CLAUDE.md](CLAUDE.md), [docs/analysis/gitFlow.md](docs/analysis/gitFlow.md), and for cloud sessions [docs/analysis/gitFlow/cloud.md](docs/analysis/gitFlow/cloud.md).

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
