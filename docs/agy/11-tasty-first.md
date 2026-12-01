# 블록 11: 먹음직스러운 게 먼저 보이게

목적: 앱의 가치를 "해 먹어야 하는 밥도 먹는 즐거움이 있게"로 정했어. 그런데 지금은 레시피 상세 맨 위에 유튜브 "동영상을 재생할 수 없음" 검은 박스가 뜨는 경우가 있고(영상 주인이 퍼가기를 막은 영상), 다음 끼니 카드는 사진이 작고 재료 글씨가 앞에 보여서 고르는 재미보다 재고 정리처럼 보여. 음식 사진이 먼저 보이게 두 곳만 고쳐 줘.

규칙: 새 기능을 넣지 마. DB 변경 금지, 파일 삭제 금지. 단계마다 git commit 하고 git push 해 줘. 문구 원칙은 지금까지와 같아(해요체, 느낌표와 가운뎃점(·)과 긴 대시(—) 금지). 아래에 적힌 것 말고 새 문구를 만들지 마. 블록 8, 9, 10에서 만든 것(앱 안 브라우저 띠, 홈 화면 배너, 계정 시트, 탭 구성, 개인정보처리방침)은 그대로 둬.

## 1단계: 상세 화면 영상 자리를 썸네일 먼저로

대상: src/components/RecipeDetailView.tsx 의 영상 영역(지금 isYouTubeVideo 일 때 바로 iframe 을 그리는 부분).

- 처음에는 iframe 대신 그 영상의 썸네일 사진을 같은 자리, 같은 비율(aspect-video)로 꽉 차게 보여 줘. 주소는 https://i.ytimg.com/vi/<video_id>/hqdefault.jpg. 다른 이미지처럼 unoptimized 로.
- 썸네일 가운데에 반투명 동그라미 안에 재생 삼각형 아이콘 하나. 글자는 넣지 마.
- 영상이 퍼가기가 되는지 확인하는 API 를 하나 만들어 줘: GET /api/youtube/embeddable?id=<video_id>. 서버에서 YOUTUBE_API_KEY 로 https://www.googleapis.com/youtube/v3/videos?part=status&id=<id> 를 부르고 { embeddable: boolean } 을 돌려줘. status.embeddable 이 false 면 false. API 실패나 키 없음이면 true 로 돌려줘(지금처럼 재생 시도). 응답에 Cache-Control: public, s-maxage=86400 을 붙여 줘. 이미 src/lib/youtube-search.ts 에 있는 fetch 와 타임아웃 방식을 참고해.
- 상세 화면에 들어오면 이 API 를 불러 결과를 기억해 둬.
  - embeddable 이 true 면: 썸네일을 누를 때 그 자리를 iframe 으로 바꿔서 바로 재생(embed 주소에 autoplay=1, start_seconds 가 있으면 start 도 그대로).
  - embeddable 이 false 면: 썸네일을 누를 때 원본 영상을 새 탭으로 열어 줘(originalVideoUrl, start_seconds 가 있으면 &t=<초>s 붙여서). iframe 은 그리지 마.
  - 결과가 아직 안 왔을 때 누르면 true 로 보고 재생해.
- 유튜브가 아닌 레시피(사진, 그릇 아이콘)는 지금 그대로.

확인: 양배추전(퍼가기 막힌 영상) 상세에서 검은 오류 박스 대신 음식 썸네일이 보이고, 누르면 유튜브가 새 탭으로 열리는지. 다른 레시피는 누르면 그 자리에서 재생되는지.

## 2단계: 다음 끼니 영상 검색에서 퍼가기 막힌 영상 빼기

대상: src/lib/youtube-search.ts 의 search 요청 파라미터(type: "video" 가 있는 곳).

- 파라미터에 videoEmbeddable: "true" 를 더해 줘. 앞으로 다음 끼니 카드로 저장되는 레시피에서 1단계 같은 일이 생기지 않게 하려는 거야. 다른 조건은 건드리지 마.

## 3단계: 다음 끼니 카드를 사진 위주로

대상: RecipeDetailView.tsx 의 "다음 끼니는 뭘로 차려 볼까요?" 아래 카드(영상 있는 카드 button 과 영상 없는 카드 a 둘 다).

- 지금은 가로 카드(왼쪽 112px 썸네일, 오른쪽 글씨)야. 세로 카드로 바꿔 줘: 위에 사진이 카드 너비를 꽉 채우고(aspect-video, 위쪽 모서리만 둥글게), 아래에 글씨.
- 글씨 영역(px-3 py-2.5 정도):
  - 첫 줄: 메뉴 이름. text-[15px] font-bold. 같은 줄 오른쪽에 지금 있는 상태 표시("저장됨", 읽는 중 표시)를 그대로.
  - 둘째 줄: 지금의 "이어 쓰는 재료 ..." 와 "추가 재료 ..." 를 그대로 두되 한 줄씩 text-xs text-muted 로. 문구는 바꾸지 마.
  - 에러 문구가 있으면 지금처럼 그 아래.
- 영상 없는 카드는 사진 자리에 지금처럼 bg-tomato-light 에 그릇 아이콘(조금 크게, h-10 w-10).
- 카드 사이 간격은 gap-4. 카드 테두리, 누르면 바뀌는 배경은 지금 그대로.

확인: 휴대폰 폭(390px 정도)에서 카드 세 개가 사진 위주로 보이고, 가로로 흔들리지 않는지.

## 끝나고
- 세 단계 커밋 해시를 알려 줘.
- 배포 주소 https://palette-kitchen-app.vercel.app 에서 1단계와 3단계 확인 결과를 한 줄씩 알려 줘.
