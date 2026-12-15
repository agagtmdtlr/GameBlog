# SlopBlog

<!-- Keep scene/content appearance and gameplay descriptions out of the README; technical facts only (docs/rules.md "문서"). -->

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

A static web app built with three.js (WebGPU) and TypeScript. Picking a 3D scene on the main page loads only that content's code and runs it in the browser.

**Deployed at:** <https://agagtmdtlr.github.io/SlopBlog/>

- The main page's content list is `src/content/home/contents.json`, and entries most recently refreshed (`updated`) come first. Entries with `hidden: true` are left off the main page but still open by address.
- PC browsers only. Input is keyboard and mouse; phones and tablets (touch) are not supported.
- Play records (scores and progress) are stored in the browser's IndexedDB (`src/lib/save/`). There is no server-side storage.
- Requires a browser with WebGPU or WebGL2 support. Without WebGPU, three.js draws the same shaders with WebGL2.

## Tech stack

| Item | Details |
|---|---|
| Rendering | [three.js](https://threejs.org/) `WebGPURenderer` (WebGPU, falling back to WebGL2), with hand-written TSL (`three/tsl`) node shaders |
| Physics | [Rapier](https://rapier.rs/) rigid-body physics engine (`@dimforge/rapier3d`, WASM), downloaded only by content that uses it |
| Language and tools | TypeScript, Vite, Vitest |
| Assets | Cloudflare R2 (see "Assets on Cloudflare R2" below) |
| Deployment | When a change lands on `main`, GitHub Actions runs the asset check (`assets:check`), tests and build, then publishes to GitHub Pages |

There are two runtime dependencies, `three` and `@dimforge/rapier3d`. Rapier is imported only from `src/lib/rapier/`.

### Graphics

- **Renderer:** the runtime creates a single `WebGPURenderer` from `three/webgpu` once. In browsers without WebGPU, three.js draws the same node materials with its WebGL2 backend (there is no separate fallback path). The pixel ratio is capped at 2. The console prints `렌더러: WebGPU` or `렌더러: WebGL2 대체` (WebGL2 fallback).
- **Shaders:** all are TSL node materials (the `NodeMaterial` family). There is no GLSL, `ShaderMaterial` or `#include` (`WebGPURenderer` can't draw `ShaderMaterial`).
- **Color and tone mapping:** the renderer outputs sRGB with no tone mapping. The shared PBR material, which computes light in linear space, tone maps inside its shader (an ACES approximation or AgX); toon and outline output values computed in sRGB as they are.
- **Shadows:** instead of three.js's built-in shadows, content draws its own light-space depth map and the shared PBR material reads it.
- **Post-processing:** a shared screen pass chain (`src/lib/shading/post/`) applies modules picked in order (SSAO, depth of field, light shafts, bloom, lens flare, lens distortion, wet lens, retro degradation, film look, title card). With a chain, the main pass renders into a 4× MSAA render target, and can render smaller at an internal resolution (`renderScale`, a tuning value) and then upscale to the screen.
- **Static batching:** meshes that don't move are merged into one mesh per material to cut draw calls (`src/lib/shading/batching/`).
- **Profiler:** every page shows FPS and the deployed version name (e.g. `2026.12.15-34`) at the top left. Adding `?profile` to the address also shows CPU and GPU time, memory, draw calls and vertex counts, per-section times that content splits out, and buttons to switch sections off and on (`src/lib/profiler/`).

Structure and decisions are in [docs/engine/rendering.md](docs/engine/rendering.md), [docs/lib/shading.md](docs/lib/shading.md), [docs/lib/screenPass.md](docs/lib/screenPass.md) and [docs/lib/profiler.md](docs/lib/profiler.md) (in Korean).

**Address options** (for checking and comparing; join several with `&`)

| Option | What it does |
|---|---|
| `?content=<id>` | Opens that content directly |
| `?profile` / `?profile=0` | Turns the profiler's detailed view on and remembers it in this browser / turns it off |
| `?retro=off` | Removes the retro modules (`retro`, `filmLook`) from the main page's post-processing |
| `?post=off` | Removes the main page's post-processing except the title card (internal resolution and MSAA stay) |
| `?batch=off` | Turns off static batching on the main page |
| `?progressive=off` | Compiles all of the main page's props at once instead of revealing them in stages |
| `?cache=off` / `clear` / `on` | Main page resource cache (IndexedDB): don't use it / clear and refill it / turn it on in the dev server too (by default only the deployed build uses it) |
| `?uber=1` | Puts the surface pattern code in every opaque PBR material to reduce shader variants (off by default) |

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
- **Testable without a browser:** world and object state don't depend on the GPU or DOM. three.js is used only in `runtime/render/`, `runtime/app.ts`, `lib/shading/`, and in `graphics/` and `shaders/` folders and `*Graphics.ts` files.

| Folder | Contents |
|---|---|
| `src/content/home/` | Main page (entry content `home`) and content list (`contents.json`) |
| `src/runtime/` | Runtime: loop, clock and play state, renderer, raw input. Modules content picks: walk/fly controls (`controls/`), start/pause screen (`ui/playScreen.ts`) |
| `src/content/<scene>/` | One scene: world and rules, objects, graphics registration (`graphics/`), TSL shaders (`shaders/`) |
| `src/lib/` | Modules content picks from: fly camera (`camera/`), character body and gait (`character/`), TV shape (`tv/`), math (`math/`), collision (`physics/`), Rapier physics (`rapier/`), shared shading engine and post-processing (`shading/`), profiler (`profiler/`), play record storage (`save/`), asset URLs (`assets/`), tuning values (`tuning/`), and more |
| `src/editor/` | Dev-only shader editor (`npm run edit`, not in the deployed build) |
| `src/layout/` | Abstract view of the dev-only editor (flat colors and outlines, not in the deployed build) |
| `docs/` | Rules and architecture analysis per feature |

**Adding a scene:** create a `ContentDefinition` in `src/content/<scene>/index.ts`, add it to `CONTENT_LOADERS` in `src/content/index.ts`, then add a content entry (`"open": { "content": "<id>" }`) and its preview image to `src/content/home/contents.json`. Full steps are in [docs/engine/architecture.md](docs/engine/architecture.md) and [docs/content/home.md](docs/content/home.md).

**Adding a shader:** don't write a new one per piece of content: first use the shared shading engine's (`src/lib/shading/node.ts`) node materials (`createToonNodeMaterial`, `createOutlineNodeMaterial`, `createPbrNodeMaterial`) and TSL functions (`srgbToLinear`, `toonShade`, `pbrDirect`, etc.). Content-only shaders are written in TSL under `src/content/<scene>/shaders/`, and only styles missing from the shared engine are added under `src/lib/shading/styles/`. Rules are in [docs/rules.md](docs/rules.md); structure and the steps to add a new style are in [docs/lib/shading.md](docs/lib/shading.md).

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
| Objects tab of the same editor | Object position, rotation and scale, main camera framing | Automatically after 0.5 s → `layout.json` |

- The buttons at the top of the panel switch the screen between **그래픽스** (graphics: the real screen) and **추상화** (abstract: flat colors and outlines, with a plan view and the 4:3, 16:9 and 16:10 framings side by side). Nothing reloads, and the selection and undo history carry over. Only the home page has the abstract view.
- Run it without a name to pick the content from a numbered menu, or give a name to open it directly, e.g. `npm run edit -- meadow`.
- One click: run `npm run launch:shortcut` once to put a `GameBlog 편집` shortcut on the desktop and in the Start menu. Double-click it to open the home page's editor with no questions. Closing the window also stops the server.
- **Changing values only:** save on the main checkout's (`main`) server, with no worktree, then press **main에 반영** (publish to main) at the bottom of the editor. Under the landing lock it commits just those value files (`tuning.json`, `layout.json`) on top of the latest `origin/main` and pushes, without touching the main checkout's working files. For a content's values it also bumps that entry's `updated` in `contents.json` in the same commit. Tests and the build are left to the deploy workflow.
- **Changing code as well:** open a task worktree's server with `--topic <topic>`, e.g. `npm run edit -- meadow --topic <topic>`, and commit the saved files like any other change so they land through a PR (`npm run task:pr`).

Ports and environments: [docs/dev/environments.md](docs/dev/environments.md).

## Parallel work with agents

Several agent sessions work on this repository at the same time. No session works on `main` directly or pushes to it, and hooks block anything that goes around this path. Local and cloud sessions alike push a work branch and open a PR to `main`; the PR workflow checks each PR merged with the latest `main` and lands them one at a time.

- **Local sessions** (on the repository owner's PC): each session gets its own branch and worktree and, when done, opens a PR with `npm run task:pr`. When the repository owner changes only value files in the editor, they use **main에 반영** from "Local editing tools" above.
- **Cloud sessions** (Claude Code on the web): push a `claude/` branch and open a PR. See "Cloud sessions" below.

```mermaid
flowchart TB
    subgraph sessions["Sessions working in parallel"]
        a["Local session A<br/>task:start feature/x"] --> wa["worktree<br/>../GameBlog-wt/x"]
        b["Local session B<br/>task:start fix/y"] --> wb["worktree<br/>../GameBlog-wt/y"]
        c["Cloud session<br/>claude/z"]
    end
    wa -- "commit own files,<br/>task:pr" --> local
    wb -- "commit own files,<br/>task:pr" --> local
    local["local checks<br/>merge latest main, assets,<br/>hotspot notes"] -- "push, PR" --> pr
    c -- "push, PR" --> pr
    subgraph pr["PR workflow pr.yml (each PR in parallel)"]
        direction LR
        p1["merge the PR<br/>into origin/main"] --> p2["asset check<br/>npm test, build"] --> p3["push the merge<br/>commit to main"]
    end
    p1 -- "conflict" --> back["back to the session:<br/>task:sync, try again"]
    p2 -- "failure" --> back
    p3 -- "main moved<br/>(up to 3 tries)" --> p1
    p3 --> deploy["deploy workflow<br/>GitHub Pages"]
```

1. **Start:** `npm run task:start -- <feature|fix|docs>/<topic>` creates a branch from the latest `main` in its own worktree (`../GameBlog-wt/<topic>`). Worktrees are created and removed only through these tools; a guard blocks a hand-run `git worktree add`/`remove` or deleting a worktree folder outright (a worktree's `node_modules` is a link to the main checkout's, so a wrong delete wipes the main checkout's packages).
2. **Work:** the session edits only in its worktree and commits only the files it changed. A single local preview slot is shared by taking turns (`npm run task:preview`). Hotspots that several sessions edit together (doc indexes, the home page content list, the handheld folder, value files) have set rules ([docs/rules.md](docs/rules.md) "병렬 작업").
3. **PR:** `npm run task:pr` merges the latest `main` into the branch, runs the checks only a local session can do (unpromoted assets, per-session overrides, the `updated` reminder, hotspot notes), pushes the branch and opens a PR. It then waits for the merge and cleans up the worktree. Tests and the build run in CI (`-- --test` also runs them locally). `-- --draft` opens a draft PR that is checked but not merged.
4. **Merge:** the PR workflow (`.github/workflows/pr.yml`) merges the PR into the fetched `origin/main` with `--no-ff`, runs the asset check, the full `npm test` and the build on that merge commit (about 30 seconds on Linux), then pushes it to `main` without force. If another PR moved `main` in the meantime, the push is rejected and it merges and checks again on the new `main` (up to 3 tries). So two PRs that passed separately never break `main` together, and nobody merges by hand in a chosen order (a guard blocks `gh pr merge`). After merging it deletes the branch and triggers deployment. Draft PRs and PRs from other branches are only checked.
5. **Conflicts:** merge drivers handle the files that clash most. For Markdown, when both sides only appended lines at the same spot, both are kept; the home page content list (`contents.json`) is merged per content with the later `updated`; the asset manifest and `.claude/launch.json` are merged by name. Any other conflict or a failed check goes back to the session untouched; the session resolves it with `npm run task:sync` and runs `task:pr` again. `npm run task:report` ranks the files that clashed most.
6. **Fallback:** when GitHub is unavailable, `npm run task:enqueue` lands through the local landing agent (rebase, scoped tests and push under a lock). `npm run task:status` and `task:watch` show landings in progress.

**Cloud sessions:** they have no local worktrees or R2 keys, so `npm run task:*` stops at once and points to the PR procedure. The session commits only the files it changed on a `claude/<topic>` branch, pushes it and opens a PR; the same PR workflow as step 4 checks and merges it. Promoting assets and retaking preview images are done in a local session.

Full procedure: [CLAUDE.md](CLAUDE.md), [docs/dev/workflow.md](docs/dev/workflow.md), PR landing in [docs/dev/workflow/pr.md](docs/dev/workflow/pr.md), and for cloud sessions [docs/dev/cloud.md](docs/dev/cloud.md).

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
