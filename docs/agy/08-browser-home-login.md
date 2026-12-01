# 블록 8: 앱 안 브라우저, 홈 화면 아이콘, 구글 계정 연결

세 가지를 해 줘. 단계마다 git commit 하고 git push 해 줘. 문구 원칙은 지금까지와 같아(해요체, 느낌표와 가운뎃점(·)과 긴 대시(—) 금지, 아래에 없는 설명 문구를 새로 넣지 마). 코드 쓰기 전에 AGENTS.md 안내대로 node_modules/next/dist/docs/ 에서 manifest 와 metadata API를 확인하고, 설치된 @supabase/supabase-js 의 linkIdentity, signInWithOAuth 타입도 확인해 줘.

목적: 지금은 익명 로그인이라 담은 레시피가 처음 연 브라우저에만 남아. 카톡 같은 앱 안 브라우저, 사파리, 홈 화면 아이콘은 저장 공간이 서로 달라서 다른 데서 열면 비어 보여. 1단계는 앱 안 브라우저에서 빠져나오게, 2단계는 홈 화면 아이콘으로 쓰게, 3단계는 남기고 싶은 사람만 구글 계정을 연결하게 해. 로그인을 강제하지 마.

## 공통
src/lib/browser-env.ts 에 판별 함수를 모아 줘.
- isIOS(), isAndroid()
- getInAppBrowser(): 'kakaotalk' | 'other' | null. user agent 기준. KAKAOTALK 이면 'kakaotalk'. Instagram, FBAN, FBAV, NAVER(inapp, everytimeApp, Line/, DaumApps 처럼 알려진 앱 안 브라우저 표시가 있으면 'other'.
- isStandalone(): matchMedia('(display-mode: standalone)').matches 이거나 navigator.standalone === true.
- 모두 브라우저에서만 돌게 하고(SSR에서 window 접근 금지), 화면에서는 첫 렌더 뒤 useEffect 에서 판별해서 하이드레이션 불일치가 없게 해 줘.

## 1단계: 앱 안 브라우저
- 카톡 앱 안이면 앱이 뜨자마자 window.location.replace('kakaotalk://web/openExternal?url=' + encodeURIComponent(지금 전체 주소)) 로 기본 브라우저로 넘겨. AnonymousAuthProvider 에서 ensureAnonymousSession 을 부르기 전에 이걸 먼저 확인해서, 카톡 앱 안이면 익명 로그인을 건너뛰어 줘(버려지는 익명 계정이 생기지 않게).
- 그 밖의 앱 안 브라우저면 모든 화면 맨 위(430px 래퍼 안)에 띠 하나. 연한 토마토 바탕, 작은 글씨.
  - 문구 "이 앱 안에서 담은 레시피는 나중에 사라질 수 있어요. 사파리나 크롬에서 열어 주세요."
  - 오른쪽 버튼: 안드로이드면 "크롬으로 열기"(intent://<host><path><search>#Intent;scheme=https;package=com.android.chrome;end 로 이동), 아이폰이면 "주소 복사"(누르면 지금 주소를 복사하고 버튼 글자를 "복사했어요"로 바꿔).
  - 닫기 버튼은 두지 마.

## 2단계: 홈 화면 아이콘
- src/app/manifest.ts 추가: name "Palette Kitchen", short_name "팔레트키친", start_url "/", display "standalone", background_color 와 theme_color "#FFFFFF". 아이콘은 지금 있는 src/app/icon.svg 와 apple-icon.png 를 쓰고, 192px, 512px png 가 필요하면 apple-icon.png 로 만들어 public 에 넣어 줘.
- layout.tsx metadata 에 appleWebApp: { capable: true, title: "팔레트키친", statusBarStyle: "default" }.
- 홈(RecipeBookHome) 헤더에서 로고 바로 아래, 탭 위에 배너 한 줄: 연한 회색 바탕, 둥근 모서리, 왼쪽 문구 "홈 화면에 아이콘 추가하기", 오른쪽 ">" 화살표. 누르면 /guide/home-screen 으로 이동.
  - 보여 주는 조건: 아이폰이나 안드로이드이고, 앱 안 브라우저가 아니고, isStandalone() 이 false 일 때만. 데스크톱과 아이콘으로 연 상태에서는 숨겨.
  - 오른쪽 끝에 작은 X. 누르면 localStorage 'pk-home-guide-dismissed' 에 저장하고 다시 보여 주지 마(localStorage 읽기 쓰기는 try/catch).
- 새 화면 src/app/guide/home-screen/page.tsx. 상단바는 레시피 상세처럼 뒤로 가기 버튼만.
  - 제목 "홈 화면에 아이콘을 추가해 주세요"
  - 그 아래 한 줄 "아이콘으로 열면 담은 레시피가 이 폰에 계속 남아요."
  - 아이폰일 때 단계 3개(번호 원과 한 줄씩):
    1. "사파리 아래쪽의 공유 버튼을 눌러 주세요. 공유 버튼이 안 보이면 ⋯ 버튼을 먼저 눌러 주세요."
    2. "목록을 아래로 내려서 '홈 화면에 추가'를 눌러 주세요."
    3. "오른쪽 위의 '추가'를 눌러 주세요."
    2번 아래에 public/guide/ios-share-sheet.jpg 를 보여 줘(폭 최대 240px, 둥근 모서리, 가운데 정렬).
  - 안드로이드일 때 단계 2개:
    1. "크롬 오른쪽 위의 ⋮ 버튼을 눌러 주세요."
    2. "'홈 화면에 추가'나 '앱 설치'를 눌러 주세요."
  - 맨 아래 회색 박스: "사파리에서 이미 담은 레시피는 아이콘에서 보이지 않아요. 구글 계정을 먼저 연결해 두면 아이콘에서 같은 계정으로 들어와 그대로 볼 수 있어요." 그 아래 버튼 "구글 계정 연결하기"(3단계의 연결 동작과 같아). 이미 구글과 연결된 사용자면 이 박스를 숨겨.

## 3단계: 구글 계정 연결(선택)
- AuthContext 에 isAnonymous(user?.is_anonymous) 를 추가해 줘.
- 홈 헤더의 로고와 같은 줄 오른쪽 끝에 작은 사람 모양 아이콘 버튼. 누르면 아래에서 올라오는 시트(FolderPicker 시트와 같은 모양).
- 익명 사용자일 때 시트:
  - 제목 "담은 레시피를 다른 곳에서도 보기"
  - 설명 "구글 계정을 연결하면 폰을 바꾸거나 홈 화면 아이콘으로 열어도 담은 레시피가 그대로 보여요."
  - 버튼 "구글 계정 연결하기": supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: 지금 주소 } }). user_id 가 그대로 유지되니까 레시피, 폴더, 기록은 옮기지 않아도 돼.
  - 작은 글자 버튼 "이미 연결한 계정이 있어요": supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 지금 주소 } }). 지금 익명 계정에 레시피가 하나라도 있으면 바로 넘어가지 말고, 시트 안에 "지금 이 브라우저에서 담은 레시피는 옮겨지지 않아요. 그래도 들어갈까요?" 와 "들어가기" 버튼을 먼저 보여 줘. window.confirm 은 쓰지 마.
- 구글과 연결된 사용자일 때 시트: "<이메일> 계정과 연결돼 있어요." 와 "로그아웃" 버튼. 로그아웃하면 signOut 뒤 새 익명 세션으로 시작하게 해 줘.
- 앱 안 브라우저에서는 구글이 로그인을 막으니까 버튼들 대신 "사파리나 크롬에서 열어야 구글 계정을 연결할 수 있어요." 만 보여 줘.
- 돌아왔을 때: 주소(쿼리나 해시)에 error_code=identity_already_exists 가 있으면 시트를 다시 열고 "이 구글 계정은 이미 다른 기록과 연결돼 있어요. '이미 연결한 계정이 있어요'로 들어가 주세요." 를 보여 줘. 그 밖의 에러면 "구글 계정을 연결하지 못했어요. 다시 시도해 주세요." 를 보여 줘. 둘 다 처리한 뒤 주소에서 에러 파라미터를 지워 줘(router.replace).
- ensureAnonymousSession 은 지금처럼 세션이 없을 때만 익명 로그인해야 해. 구글 세션이 있으면 그대로 써.
- 연결이나 로그인 뒤 user 가 onAuthStateChange 로 바뀌고, 홈 레시피 목록과 코스가 새 user 기준으로 다시 불러와지는지 확인해 줘. 안 되면 user.id 를 의존성으로 다시 불러오게 해 줘.

## 마지막
README 에 구글 계정 연결 설정(Supabase Google 공급자, Allow manual linking, Redirect URLs)을 짧게 추가해 줘. 키 값은 적지 마.
