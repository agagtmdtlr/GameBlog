# GameBlog

<!-- Keep scene/content appearance and gameplay descriptions out of the README; technical facts only (docs/rules.md "문서"). -->

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

A static web app built with three.js (WebGL2) and TypeScript. Picking a 3D scene on the main page loads only that content's code and runs it in the browser.

**Deployed at:** <https://agagtmdtlr.github.io/GameBlog/>

- The main page's content list is `src/content/home/contents.json`, and entries most recently refreshed (`updated`) come first. Entries with `hidden: true` are left off the main page but still open by address.
- PC browsers only. Input is keyboard and mouse; phones and tablets (touch) are not supported.
- Play records (scores and progress) are stored in the browser's IndexedDB (`src/lib/save/`). There is no server-side storage.
- Requires a browser with WebGL2 support.

## Tech stack

| Item | Details |
|---|---|
| Rendering | [three.js](https://threejs.org/) (WebGL2) with hand-written GLSL shaders |
| Language and tools | TypeScript, Vite, Vitest |
| Assets | Cloudflare R2 (see "Assets on Cloudflare R2" below) |
| Deployment | When a change lands on `main`, GitHub Actions runs the asset check (`assets:check`), tests and build, then publishes to GitHub Pages |

The only runtime dependency is `three`.

## Content structure

All content today is a **scene** (a 3D space) running on the engine (`runtime/`). The engine owns the real-time loop, input and renderer; a scene registers its own world and graphics. Each piece of content lives in its own folder and does not know about the others, so new content is added by adding a folder and registering it in a list.

The engine (runtime) now holds only the loop, clock, play state and raw input; walk/fly controls and the start/pause screen are modules each piece of content picks. Every piece of content, the main page included, is built on one runtime by combining control, interaction, simulation and navigation modules, whatever its play style (moved on 2026-12-10; decisions and open items in [docs/engine/architecture.md](docs/engine/architecture.md), in Korean). The separate mini game layer that bypassed the engine (`?game=`) has been removed.

```mermaid
flowchart LR
    list["src/content/home/contents.json<br/>content list"] --> home["Main page<br/>content/home/"]
    home -- "pick content" --> main["main.ts<br/>reads the address"]
    main -- "?content=id" --> scenes["content/index.ts<br/>CONTENT_LOADERS"]
    scenes --> scene["content/&lt;scene&gt;/<br/>ContentDefinition"]
    scene -- "registers layers,<br/>post-processing" --> engine["runtime/<br/>scene runtime + renderer"]
    lib["lib/<br/>modules: camera, character, collision,<br/>shared shading, saves, tuning"] -.-> scene
    lib -.-> engine
```

- **Loaded on demand:** the registry fetches only the code of the content being opened. The main page is itself the entry content (`home`) running on the runtime and loads no scene code; its loading noise shows before the runtime arrives.
- **The engine knows no content:** a content's `create(ctx)` registers its shader layers and post-processing through `ctx.graphics`, and the engine just runs the loop and draws them with the camera and light the content hands back.
- **Isolated folders:** pieces of content don't import each other. The engine never imports content, and the main page counts as a piece of content, so it imports no other content. Anything shared goes in `lib/` as a module, and `lib/` imports none of the engine (except its contract types), content or main page. `src/layers.test.ts` checks these rules.
- **Testable without a browser:** world and object state don't depend on the GPU or DOM. three.js is used only in `runtime/render/`, `runtime/app.ts`, `lib/shading/`, and in `graphics/` folders and `*Graphics.ts` files.

| Folder | Contents |
|---|---|
| `src/content/home/` | Main page (entry content `home`) and content list (`contents.json`) |
| `src/runtime/` | Runtime: loop, clock and play state, renderer, raw input. Modules content picks: walk/fly controls (`controls/`), start/pause screen (`ui/playScreen.ts`) |
| `src/content/<scene>/` | One scene: world and rules, objects, graphics registration, GLSL |
| `src/lib/` | Modules content picks from: fly camera (`camera/`), character body and gait (`character/`), TV shape (`tv/`), math (`math/`), collision (`physics/`), shared shading engine and post-processing (`shading/`), play record storage (`save/`), asset URLs (`assets/`), tuning values (`tuning/`), and more |
| `src/editor/` | Dev-only shader editor (`npm run edit`, not in the deployed build) |
| `src/layout/` | Dev-only layout app (`npm run layout`, not in the deployed build) |
| `docs/` | Rules and architecture analysis per feature |

**Adding a scene:** create a `ContentDefinition` in `src/content/<scene>/index.ts`, add it to `CONTENT_LOADERS` in `src/content/index.ts`, then add a content entry (`"open": { "content": "<id>" }`) and its preview image to `src/content/home/contents.json`. Full steps are in [docs/engine/architecture.md](docs/engine/architecture.md) and [docs/content/home.md](docs/content/home.md).

**Adding a shader:** don't write a new one per piece of content: first use the shared shading engine's styles (`createToonMaterial`, `createOutlineMaterial`, `createPbrMaterial`) and GLSL chunks (`#include <shading/color>`, etc.). Only styles missing from the shared engine are added under `src/lib/shading/styles/`. Rules are in [docs/rules.md](docs/rules.md); structure and the steps to add a new style are in [docs/lib/shading.md](docs/lib/shading.md).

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

Commands and details: [assets/README.md](assets/README.md), [docs/tools/assets.md](docs/tools/assets.md), [docs/tools/r2.md](docs/tools/r2.md).

## Local editing tools

Tools that attach only to the dev server: you adjust values while watching the screen, and they are saved to files in the content's folder. They are not included in the deployed build.

| Command | What you adjust | Saved to |
|---|---|---|
| `npm run edit` | Shader, post-processing and material values (panel next to the content) | Save button → `tuning.json` |
| `npm run layout` | Object position, rotation and scale, main camera framing (separate app window showing the 4:3 main page frame, 16:9 and 16:10 side by side) | Automatically after 0.5 s → `layout.json` (shows the last save time instead of a save button) |

- Run without a name to pick which content to open from a numbered menu. Give a name to open it directly, e.g. `npm run edit -- meadow`.
- One click: run `npm run launch:shortcut` once to put a `GameBlog 편집` shortcut on the desktop and in the Start menu. Double-click it to open the home page's shader editor with no questions; switch to the layout app with the editor's **배치 앱으로** button. Closing the window also stops the server.
- **Changing values only:** save on the main checkout's (`main`) server, with no worktree, then press **main에 반영** (publish to main) at the bottom of the editor. Under the landing lock it commits just those value files (`tuning.json`, `layout.json`) on top of the latest `origin/main` and pushes, without touching the main checkout's working files. For a content's values it also bumps that entry's `updated` in `contents.json` in the same commit. Tests and the build are left to the deploy workflow.
- **Changing code as well:** open a task worktree's server with `--topic <topic>`, e.g. `npm run edit -- meadow --topic <topic>`, and commit the saved files like any other change so they land through the merge queue.

Ports and environments: [docs/dev/environments.md](docs/dev/environments.md).

## Parallel work with agents

Several agent sessions work on this repository at the same time. No session works on `main` directly or pushes to it, and hooks block anything that goes around this path. There are two ways to land, depending on where the session runs.

- **Local sessions** (on the repository owner's PC): each session gets its own branch and worktree, and a **merge queue** lands the branches on `main` one at a time. The diagram and steps below describe this path. When the repository owner changes only value files in the editor, they use **main에 반영** from "Local editing tools" above.
- **Cloud sessions** (Claude Code on the web): push a `claude/` branch and open a PR to `main`. See "Cloud sessions" below.

```mermaid
flowchart TB
    subgraph sessions["Sessions working in parallel"]
        a["Session A<br/>task:start feature/x"] --> wa["worktree<br/>../GameBlog-wt/x"]
        b["Session B<br/>task:start fix/y"] --> wb["worktree<br/>../GameBlog-wt/y"]
    end
    wa -- "commit own files,<br/>task:enqueue" --> pre
    wb -- "commit own files,<br/>task:enqueue" --> pre
    pre["pre-check<br/>each session, outside the lock, in parallel<br/>scoped tests + build"] -- "pass" --> q
    pre -- "check-failed" --> back
    q[["Landing queue<br/>(first come, first served)"]] --> agent
    subgraph agent["Landing agent (one branch at a time, under a lock)"]
        direction LR
        s1["fetch<br/>origin/main"] --> s2["rebase on<br/>main"] --> s3["carry the<br/>check record"] --> s4["build merge commit<br/>+ push"]
    end
    s2 -- "conflict" --> back["back to the session:<br/>fix, enqueue again"]
    s3 -- "check-failed" --> back
    s4 -- "main moved<br/>(up to 3 tries)" --> s1
    s4 --> ci["GitHub Actions<br/>tests, build, Pages"]
```

1. **Start:** `npm run task:start -- <feature|fix|docs>/<topic>` creates a branch from the latest `main` in its own worktree (`../GameBlog-wt/<topic>`), so sessions never touch each other's files.
2. **Work:** the session edits only in its worktree and commits only the files it changed. A single local preview slot is shared by taking turns (`npm run task:preview`).
3. **Enqueue:** `npm run task:enqueue` first runs the tests for what changed plus the build (the pre-check) in the session's own worktree, outside the lock, so several sessions can check at once; if it fails, the branch never joins the queue. When it passes, the branch goes into the queue and the command waits. There is no daemon: whichever `enqueue` command grabs the lock becomes the landing agent and empties the queue, others' branches included.
4. **Land:** for each branch the agent rebases onto the fetched `origin/main`. If `main` meanwhile changed only areas the branch cannot reach, it carries the pre-check record over instead of rerunning the tests (otherwise it reruns them), so under the lock it usually just rebases, merges and pushes, and a landing takes a dozen seconds or so. The merge commit is built outside the main folder with `git merge-tree` and `commit-tree` and pushed, so files in the main folder (such as values saved in the editor) never get in the way. Pushing is the end of landing; deploy failures show up in CI and in `npm run task:status`. If `main` moves during the check or the push (e.g. a cloud PR merged), the agent starts again from the rebase on the new `main`; if it still moves after three tries, it stops and asks you to enqueue again a little later. Per-step timings are kept in the landing log (`land.log`).
5. **Conflicts:** appends to the same Markdown spot (e.g. two rows added to a doc index) are merged automatically. Any other conflict or a failed check sends the branch back to its session untouched.

**Cloud sessions:** they have no local worktrees, queue or R2 keys, so `npm run task:*` stops at once and points to the PR procedure. The session commits only the files it changed on a `claude/<topic>` branch, pushes it and opens a PR. The PR workflow (`.github/workflows/pr.yml`) runs the same checks as deployment (asset check, tests, build); when they pass, it merges only non-draft PRs from this repository's `claude/` branches and then triggers deployment. Promoting assets and retaking preview images are done in a local session.

Full procedure: [CLAUDE.md](CLAUDE.md), [docs/dev/workflow.md](docs/dev/workflow.md), and for cloud sessions [docs/dev/cloud.md](docs/dev/cloud.md).

## Getting started

Tested with Node.js 24 (the same version as the deploy workflow).

| Command | What it does |
|---|---|
| `npm ci` | Install dependencies |
| `npm run dev` | Start the dev server |
| `npm test` | All unit tests (Vitest) |
| `npm run build` | Type-check, then build into `dist/` |

With nothing appended to the address, the main page opens. To open a piece of content directly, append `?content=<id>`. Other commands (per-folder tests, assets) are listed in [docs/overview.md](docs/overview.md).

## Documents

All other documents, including the main [README.md](README.md), are written in Korean.

| Document | Contents |
|---|---|
| [docs/overview.md](docs/overview.md) | Concept, tech, commands, folder map, test projects |
| [docs/README.md](docs/README.md) | Document index: rules (`rules.md`), workflow (`dev/`), engine (`engine/`), shared modules (`lib/`), tools (`tools/`), contents (`content/`) |
| [CLAUDE.md](CLAUDE.md) | How to check documents before work, the task workflow, content and asset rules |

Before changing a feature, please check its rule and analysis documents in `docs/README.md` first.
