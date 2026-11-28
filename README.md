# 팔레트키친 (Palette Kitchen)

먹고 싶어서 고른 한 끼에서 시작해, 같은 재료로 다음 끼니까지 이어 먹게 도와주는 웹 앱이에요. SW AI비즈니스응용설계 기말 과제입니다.

- 배포 주소: https://palette-kitchen-app.vercel.app (빌드 없이 바로 써 볼 수 있어요. 로그인 없이 익명으로 시작돼요.)
- GitHub: https://github.com/dochinamu/palette-kitchen-app

## 주요 기능
- 레시피 가져오기: 유튜브, 인스타그램, 틱톡, 웹 페이지(네이버 블로그 포함), 붙여넣은 글, 사진에서 AI(Gemini)가 레시피를 읽어 저장해요.
- 이 재료로 이어 먹기: 레시피 상세에서 누르면 AI가 같은 재료로 이어 먹을 메뉴를 고르고, 유튜브에서 실제 레시피 영상을 찾아 보여 줘요. 카드를 누르면 다음 끼니로 저장돼요. AI는 메뉴 이름과 이어 쓸 재료만 고르고, 레시피와 영상 주소는 지어내지 않아요.
- 코스: 한 레시피에서 이어 먹은 끼니들이 하나의 코스로 묶여 홈의 코스 탭과 상세 화면에 순서대로 보여요.
- 가져오기는 다른 화면으로 이동해도 계속 진행돼요(브라우저 탭을 닫으면 멈춰요).

## 기술 스택
Next.js 16 (App Router), React 19, Tailwind CSS 4, Supabase (Postgres, 익명 로그인, Storage), Google Gemini API, YouTube Data API v3, Vercel

## 로컬에서 실행하기

### 1. 준비물
- Node.js 20.9 이상, npm
- Supabase 프로젝트 (무료 플랜으로 충분해요)
- Gemini API 키: Google AI Studio 에서 발급
- YouTube Data API v3 키: Google Cloud 콘솔 > API 및 서비스 > 라이브러리에서 YouTube Data API v3 사용 설정 후, 사용자 인증 정보 > API 키

### 2. 설치
```bash
git clone https://github.com/dochinamu/palette-kitchen-app.git
cd palette-kitchen-app
npm install
```

### 3. Supabase 설정
1. Supabase 대시보드 > Authentication > Sign In / Providers 에서 Anonymous Sign-Ins 를 켜요.
2. SQL Editor 에서 아래 파일을 순서대로 하나씩 붙여 넣어 실행해요.
   - `supabase/schema.sql`
   - `supabase/migrations/001_add_photo_source_and_storage.sql` (사진 저장소 `recipe-photos` 도 여기서 만들어져요)
   - `supabase/migrations/002_add_folder_column.sql`
   - `supabase/migrations/003_add_folders_table.sql`
   - `supabase/migrations/004_add_imports_table.sql`
   - `supabase/migrations/005_add_source_url_and_sources.sql`
   - `supabase/migrations/006_add_course_columns.sql`
3. 구글 계정 연결을 쓰려면 아래 설정도 켜요.
   - Authentication > Sign In / Providers 에서 Google 공급자를 켜고 Google Cloud OAuth 클라이언트 정보를 입력해요.
   - Authentication > Sign In / Providers(또는 Settings) 에서 Allow manual linking 을 켜요.
   - Authentication > URL Configuration > Redirect URLs 에 로컬 주소(`http://localhost:3000/**`)와 배포 주소를 추가해요.

### 4. 환경 변수
`.env.example` 을 복사해 `.env.local` 을 만들고 값을 채워요.

```bash
cp .env.example .env.local
```

| 이름 | 필수 | 어디서 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | 필수 | Supabase > Project Settings > API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 필수 | Supabase > Project Settings > API |
| `GEMINI_API_KEY` | 필수 | Google AI Studio |
| `YOUTUBE_API_KEY` | 필수(이어 먹기) | Google Cloud 콘솔 |
| `META_ACCESS_TOKEN` | 선택 | Meta 개발자 앱 토큰. 없으면 인스타그램 링크 oEmbed 요청이 실패해 캡처 사진으로 추가하도록 안내해요 |
| `UNLIMITED_USER_IDS` | 선택 | 하루 가져오기·이어 먹기 제한을 풀 Supabase 사용자 id, 쉼표로 구분 |

### 5. 실행
```bash
npm run dev
```
http://localhost:3000 을 열어요.

프로덕션 빌드로 확인하려면:
```bash
npm run build
npm start
```

## 써 보는 순서
1. 오른쪽 아래 + 버튼 > 유튜브 요리 영상 링크 붙여넣기 > 레시피 읽기 > 저장
2. 저장한 레시피를 열고 "이 재료로 이어 먹기"
3. 나온 메뉴 카드를 눌러 다음 끼니 저장
4. 홈의 코스 탭에서 이어진 끼니 확인

## 알아 두면 좋은 제한
- 가져오기는 사용자당 하루 5번(성공 기준), 이어 먹기 메뉴 찾기는 하루 5번이에요(한국 시간 0시 초기화, `UNLIMITED_USER_IDS` 는 예외). 이어 먹기 카드를 눌러 다음 끼니를 저장할 때도 가져오기를 한 번 써요.
- 인스타그램 링크 가져오기는 Meta oEmbed API 를 쓰기 때문에 `META_ACCESS_TOKEN` 이 없으면 실패하고 사진 추가 안내로 넘어가요.
- 유튜브는 공개 영상만 읽을 수 있어요.
- YouTube Data API 기본 할당량은 하루 1만 단위이고 검색 한 번에 100단위를 써요. 그래서 한 레시피의 이어 먹기 결과는 한 번 만들면 저장해 두고 다시 써요.

## 폴더 구조
- `src/app`: 화면(page)과 API 라우트(`api/import`, `api/read`, `api/read-images`, `api/course`, `api/copy-photo`)
- `src/components`: 화면 컴포넌트(레시피 상세, 가져오기 흐름, 코스 표시, 전역 작업 관리)
- `src/lib`: Gemini, 유튜브, Supabase, 가져오기 기록과 제한, 코스 계산
- `src/types`: 레시피·폴더·코스 타입 정의
- `supabase`: DB 스키마와 마이그레이션
