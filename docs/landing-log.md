# 랜딩 기록

랜딩 에이전트(`npm run task:enqueue`, [analysis/gitFlow.md](analysis/gitFlow.md) "랜딩 에이전트")가 main에 반영할 때마다 한 줄을 덧붙인다. 스크린샷은 git 밖(원래 폴더의 `.git/gameblog/landing/`)에 있다.

2026-12-09부터는 덧붙이지 않는다. 기록 커밋·push가 잠금을 붙잡아 대기를 늘려서, 같은 꼴의 기록을 git 밖 `.git/gameblog/landing/log.md`에 적는다 ([analysis/gitFlow/landing.md](analysis/gitFlow/landing.md)). 반영 시각과 커밋은 `git log --first-parent --merges main`에도 있다.

| 시각 | 브랜치 | 커밋 | 배포(CI) | 사이트 | 스크린샷 |
|---|---|---|---|---|---|
| 2026-12-05 08:48 | feature/landing-agent | 4b564bd | success | 정상 | .git/gameblog/landing/feature--landing-agent-4b564bd.png |
| 2026-12-05 08:56 | feature/sponza | 37d7b64 | success | 정상 | .git/gameblog/landing/feature--sponza-37d7b64.png<br>.git/gameblog/landing/feature--sponza-37d7b64-1.png |
| 2026-12-05 08:58 | feature/spheres-home-entry | e5dcfad | success | 정상 | .git/gameblog/landing/feature--spheres-home-entry-e5dcfad.png |
| 2026-12-05 09:24 | feature/fly-camera-vertical-boost | f4a8e0e | success | 정상 | .git/gameblog/landing/feature--fly-camera-vertical-boost-f4a8e0e.png<br>.git/gameblog/landing/feature--fly-camera-vertical-boost-f4a8e0e-1.png |
| 2026-12-05 09:31 | fix/sponza-depth-targets | 1483fec | success | 정상 | .git/gameblog/landing/fix--sponza-depth-targets-1483fec.png |
| 2026-12-05 09:47 | feature/sphere-materials | 2dcd2ba | success | 정상 | .git/gameblog/landing/feature--sphere-materials-2dcd2ba.png |
| 2026-12-05 10:14 | feature/holo-field | 6e5efd6 | success | 정상 | .git/gameblog/landing/feature--holo-field-6e5efd6.png |
| 2026-12-05 10:53 | feature/holo-bloom | e77de7a | success | 정상 | .git/gameblog/landing/feature--holo-bloom-e77de7a.png |
| 2026-12-05 13:29 | fix/home-shadows | f4aa382 | success | 정상 | .git/gameblog/landing/fix--home-shadows-f4aa382.png |
| 2026-12-05 23:37 | feature/home-ssao | 28cbdc1 | success | 정상 | .git/gameblog/landing/feature--home-ssao-28cbdc1.png |
| 2026-12-06 09:28 | fix/home-shadow-range | cb1f0cd | success | 정상 | .git/gameblog/landing/fix--home-shadow-range-cb1f0cd.png |
| 2026-12-06 09:38 | feature/home-blue-dusk | 07458f2 | success | 정상 | .git/gameblog/landing/feature--home-blue-dusk-07458f2.png |
| 2026-12-06 09:40 | fix/boot-shot-no-download | 37209a6 | success | 정상 | .git/gameblog/landing/fix--boot-shot-no-download-37209a6.png |
| 2026-12-06 09:45 | feature/handheld-holes | f812c66 | success | 정상 | .git/gameblog/landing/feature--handheld-holes-f812c66.png |
| 2026-12-06 09:48 | fix/mobile-depth-stripes | 75005b7 | success | 정상 | .git/gameblog/landing/fix--mobile-depth-stripes-75005b7.png |
| 2026-12-06 09:51 | fix/no-content-tooltip | facbe48 | success | 정상 | .git/gameblog/landing/fix--no-content-tooltip-facbe48.png |
| 2026-12-06 09:58 | fix/fixed-desk-clock | f95eca0 | success | 정상 | .git/gameblog/landing/fix--fixed-desk-clock-f95eca0.png |
| 2026-12-06 10:04 | feature/tv-signal-boot | 365595c | success | 정상 | .git/gameblog/landing/feature--tv-signal-boot-365595c.png |
| 2026-12-06 10:34 | feature/fullscreen-static-boot | 9fa4a50 | success | 정상 | .git/gameblog/landing/feature--fullscreen-static-boot-9fa4a50.png |
| 2026-12-06 10:59 | feature/handheld-camera-shake | ebf752e | success | 정상 | .git/gameblog/landing/feature--handheld-camera-shake-ebf752e.png |
| 2026-12-06 11:39 | fix/softer-handheld-camera | f93269b | success | 정상 | .git/gameblog/landing/fix--softer-handheld-camera-f93269b.png |
| 2026-12-06 12:02 | feature/frame-meter | e5ce880 | success | 정상 | .git/gameblog/landing/feature--frame-meter-e5ce880.png |
| 2026-12-08 23:23 | feature/hide-chess-planet-coloring | d4089dd | success | 정상 | .git/gameblog/landing/feature--hide-chess-planet-coloring-d4089dd.png |
| 2026-12-08 23:29 | feature/keep-home-loaded | 7a4621c | success | 정상 | .git/gameblog/landing/feature--keep-home-loaded-7a4621c.png |
| 2026-12-08 23:49 | feature/edit-command | 3316736 | success | 정상 | .git/gameblog/landing/feature--edit-command-3316736.png |
| 2026-12-08 23:57 | docs/slim-docs-index | 05a5acd | success | 정상 | .git/gameblog/landing/docs--slim-docs-index-05a5acd.png |
| 2026-12-09 00:02 | fix/preview-port-ipv6 | 5c9556f | success | 정상 | .git/gameblog/landing/fix--preview-port-ipv6-5c9556f.png |
| 2026-12-09 00:08 | docs/object-layout-plan | d3b3079 | success | 정상 | .git/gameblog/landing/docs--object-layout-plan-d3b3079.png |
| 2026-12-09 00:16 | docs/split-big-analysis | 56e5737 | success | 정상 | .git/gameblog/landing/docs--split-big-analysis-56e5737.png |
| 2026-12-09 00:27 | feature/scene-objects | 4784968 | success | 정상 | .git/gameblog/landing/feature--scene-objects-4784968.png |
| 2026-12-09 00:40 | feature/desk-layout | 291f56a | success | 정상 | .git/gameblog/landing/feature--desk-layout-291f56a.png |
| 2026-12-09 00:57 | feature/coloring-layout | ddd8bad | success | 정상 | .git/gameblog/landing/feature--coloring-layout-ddd8bad.png |
| 2026-12-09 01:10 | feature/home-camera-layout | 8f89cdc | success | 정상 | .git/gameblog/landing/feature--home-camera-layout-8f89cdc.png |
| 2026-12-09 20:42 | feature/layout-app | 3db11d6 | success | 정상 | .git/gameblog/landing/feature--layout-app-3db11d6.png |
| 2026-12-09 21:11 | feature/layout-app-views | f80fb59 | success | 정상 | .git/gameblog/landing/feature--layout-app-views-f80fb59.png |
