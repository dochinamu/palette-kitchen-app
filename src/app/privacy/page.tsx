import type { Metadata } from "next";
import { BackHeader } from "@/components/BackHeader";

export const metadata: Metadata = {
  title: "개인정보처리방침 | Palette Kitchen",
};

const CONTACT_EMAIL = "3e_0nz0ne@naver.com";

const sections: { title: string; items: string[] }[] = [
  {
    title: "모으는 정보",
    items: [
      "처음 들어오면 자동으로 만들어지는 익명 계정 식별자",
      "직접 담은 레시피(넣은 링크나 글, 사진, 읽어 낸 재료와 만드는 법)와 이어서 저장한 끼니 기록",
      "구글 계정을 연결한 경우 구글 계정의 이메일 주소와 이름",
      "하루 이용 횟수를 세기 위한 가져오기 기록",
      "들어온 경로(링크에 붙은 표시, 들어오기 전 페이지), 대략의 지역(나라와 도시), 접속 IP 주소, 머문 시간",
      "앱 안에서 한 주요 행동(메뉴 검색, 레시피 담기, 다음 끼니 담기, 코스 보기 같은 것)과 그 시각",
    ],
  },
  {
    title: "쓰는 곳",
    items: [
      "담은 레시피를 보여 주고, 다른 기기나 홈 화면 아이콘에서도 같은 레시피를 보여 주기 위해 써요.",
      "레시피를 읽고 다음 끼니 메뉴를 고르기 위해 넣은 링크와 글을 Google Gemini API에 보내고, 레시피 영상을 찾기 위해 메뉴 이름을 YouTube Data API에 보내요.",
      "서비스가 어떻게 쓰이는지 수업 프로젝트(연세대학교 SW AI비즈니스응용설계)의 검증 숫자로 셀 수 있어요. 이때 개인을 알아볼 수 있는 정보는 쓰지 않아요.",
      "접속 IP 주소는 같은 사람이 여러 번 들어온 것과 자동 프로그램(봇)의 방문을 가려내는 데만 쓰고, 모은 날로부터 3개월이 지나면 지워요.",
    ],
  },
  {
    title: "맡기는 곳",
    items: [
      "데이터 저장과 로그인: Supabase",
      "서비스 운영: Vercel",
      "레시피 읽기와 메뉴 고르기: Google(Gemini API, YouTube Data API)",
    ],
  },
  {
    title: "지우기",
    items: [
      "레시피는 앱에서 직접 지울 수 있어요. 계정과 모든 기록을 지우고 싶으면 아래 이메일로 알려 주세요. 확인 뒤 지워 드려요.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="flex flex-1 flex-col bg-background">
      <BackHeader />
      <main className="flex flex-1 flex-col px-5 pt-6 pb-12">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          개인정보처리방침
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-foreground">
          팔레트키친(Palette Kitchen)은 레시피를 담고 같은 재료로 다음 끼니를
          찾도록 돕는 서비스예요. 서비스를 쓰는 데 필요한 정보만 모으고, 아래
          목적 말고는 쓰지 않아요.
        </p>

        {sections.map((section) => (
          <section key={section.title} className="mt-7">
            <h2 className="text-base font-bold tracking-tight text-foreground">
              {section.title}
            </h2>
            <ul className="mt-2.5 flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-foreground">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}

        <p className="mt-7 text-sm leading-relaxed text-foreground">
          정보를 팔거나 광고에 쓰지 않아요.
        </p>

        <p className="mt-7 text-sm leading-relaxed text-foreground">
          문의:{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="underline underline-offset-4"
          >
            {CONTACT_EMAIL}
          </a>
        </p>
        <p className="mt-2 text-sm text-muted">시행일: 2026년 12월 6일</p>
      </main>
    </div>
  );
}
