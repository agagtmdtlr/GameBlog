# GameBlog

three.js로 렌더링하는 3D 플레이 공간 형태의 블로그다.

## 작업 전 문서 확인

[docs/README.md](docs/README.md) 색인에서 작업에 해당하는 기능을 찾아 연결된 규칙과 분석 문서를 따른다. 코드는 필요한 파일만 읽는다. 색인에 없으면 코드를 분석하고 색인 안내대로 문서로 남긴다. 코드와 문서가 다르면 코드가 기준이며, 같은 변경에서 문서를 고친다.

## 작업 흐름

여러 세션이 이 폴더를 함께 쓴다. 작업은 병합 대기열 도구(`npm run task:*`)로만 한다. 그 밖의 손 절차는 훅이 막고 이유를 알려 준다. 자세한 것은 [docs/analysis/gitFlow.md](docs/analysis/gitFlow.md).

1. 이 폴더에서 `npm run task:start -- <feature|fix|docs>/<주제>`. 이후 모든 일은 `../GameBlog-wt/<주제>`에서 한다.
2. 화면을 볼 때는 워크트리에서 `npm run task:preview` 뒤 `preview_start {name: "preview"}`. "N번째"로 끝나면 조금 뒤 다시. 끝나면 `preview_stop` (자리는 훅이 돌려준다).
3. 커밋에는 이 작업에서 바꾼 파일만 경로로 고른다. 모르는 변경이 보이면 커밋하지 말고 사용자에게 알린다.
4. 다 했으면 `npm run task:check`(백그라운드) 뒤 `npm run task:land`. 테스트 범위는 check가 고른다.
5. 도구가 "사용자에게 알린다"며 멈추면 손대지 말고 사용자에게 알린다.

## 콘텐츠·리소스

- 콘텐츠(씬·미니 게임)의 보이는 모습이나 놀이가 바뀌면 `src/home/contents.json`의 `updated`를 작업한 때로 고치고, 보이는 모습이 바뀌었으면 메인 페이지 미리 보기 그림도 다시 찍어 확정한다 ([docs/analysis/home.md](docs/analysis/home.md) "미리 보기 최신화"). 빠뜨리면 check가 알린다.
- 리소스(그림·모델·영상)는 git에 넣지 않는다. 로컬 시험 자리에서 고치고 작업 브랜치에서 확정한다 ([docs/rules/assets.md](docs/rules/assets.md)). 확정 안 한 파일이 남아 check가 멈추면 사용자에게 확정할지 묻는다.
