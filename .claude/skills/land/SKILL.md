---
name: land
description: 로컬 세션에서 작업 워크트리 브랜치를 랜딩 에이전트(npm run task:enqueue)로 main에 반영하고 결과를 보고한다. 로컬 작업을 마치고 main에 넣을 때 쓴다. 클라우드 세션은 /pr을 쓴다.
---

# land

로컬 세션의 main 반영은 랜딩 에이전트만 한다 ([docs/dev/workflow.md](../../../docs/dev/workflow.md)의 "랜딩 에이전트"). `git merge`·`git push`를 손으로 하지 않는다 (훅이 막는다). 명령은 모두 작업 워크트리(`../GameBlog-wt/<주제>`)에서 돌린다. 클라우드 세션(`CLAUDE_CODE_REMOTE=true`)이면 이 스킬 대신 [/pr](../pr/SKILL.md)을 쓴다.

1. **커밋 확인.** `git status`로 이 작업에서 바꾼 파일만 경로로 골라 커밋됐는지 본다. 모르는 변경이 보이면 커밋하지 말고 멈춰 사용자에게 알린다.
2. **시각 변경 확인.** 메인 페이지나 콘텐츠의 보이는 모습이 바뀌었으면, 이 세션에서 브라우저 미리 보기로 기본 시점을 넓은 화면과 모바일 크기 둘 다 확인했는지 본다. 안 했으면 지금 한다 (`task:preview` → `preview_start {name: "preview"}` → 끝나면 `preview_stop`). 확인할 수 없으면 보고에 그렇다고 적는다. `src/content/home/contents.json`의 `updated`와 메인 페이지 미리 보기 그림 최신화도 CLAUDE.md "콘텐츠·리소스"대로 했는지 본다.
3. **enqueue.** `npm run task:enqueue`를 백그라운드로 돌리고 끝날 때까지 기다린다. 다른 명령을 `&&`·`;`로 잇지 않는다. 넣은 뒤에는 이 워크트리를 고치지 않는다 (에이전트가 여기서 rebase 한다).
   - `landed`(종료 코드 0, push까지 끝남): 4로 간다. 배포는 기다리지 않는다.
   - `conflict`: 결과의 양쪽 요약을 읽고, 이 워크트리에서 `npm run task:sync`로 두 쪽의 의도를 모두 살려 풀고 커밋한 뒤 다시 넣는다.
   - `check-failed`: 원인을 고쳐 커밋하고 다시 넣는다. 확정 안 한 리소스 때문이면 확정할지 사용자에게 묻는다.
   - `blocked`: 메시지가 "사용자에게 알린다"면 손대지 말고 알린다. 미리 보기 서버 때문에 정리가 미뤄지면 `preview_stop` 뒤 다시 친다.
4. **보고.** 사용자에게 다음을 적는다.
   - 반영한 브랜치와 main 커밋
   - 바꾼 파일 (요약)
   - check가 돌린 테스트 범위와 결과
   - 브라우저로 확인한 것 (화면 크기, 시점)
   - 확인하지 못한 것 (실제 휴대폰 터치 등)
