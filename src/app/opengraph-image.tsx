import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Palette Kitchen";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const HEADLINE_LINE_1 = "저장만 하던 레시피가";
const HEADLINE_LINE_2 = "오늘 저녁이 돼요";
const BRAND_NAME = "Palette Kitchen";

export default async function Image() {
  const [koreanFont, snigletFont] = await Promise.all([
    readFile(join(process.cwd(), "src/app/og-fonts/noto-sans-kr-bold.ttf")),
    readFile(join(process.cwd(), "src/app/og-fonts/sniglet-extrabold.ttf")),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "#FFFFFF",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 88px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              color: "#1F1A17",
              fontFamily: "Noto Sans KR",
              fontWeight: 700,
              fontSize: 56,
              lineHeight: 1.3,
              letterSpacing: "-0.03em",
            }}
          >
            <span>{HEADLINE_LINE_1}</span>
            <span>{HEADLINE_LINE_2}</span>
          </div>
          <div
            style={{
              marginTop: 28,
              fontFamily: "Sniglet",
              fontWeight: 800,
              fontSize: 44,
              color: "#D9483D",
              letterSpacing: "-0.01em",
            }}
          >
            {BRAND_NAME}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <svg
            width="400"
            height="400"
            viewBox="0 0 64 64"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect width="64" height="64" rx="14" fill="#f9efb6" />
            <path
              d="M18 28c4-8 24-8 28 0"
              fill="#fffdf6"
              stroke="#cfc7b0"
              strokeWidth="2.5"
            />
            <path
              d="M10 30h44c-1.5 13-10.5 21-22 21S11.5 43 10 30z"
              fill="#2c48b5"
            />
            <path
              d="M16 36c6 3 26 3 32 0"
              fill="none"
              stroke="#fffdf6"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M26 52h12"
              stroke="#2c48b5"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M44 12l2 6M50 16l-5 3M52 10l-6 6"
              stroke="#d8432f"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        {
          name: "Noto Sans KR",
          data: koreanFont,
          style: "normal",
          weight: 700,
        },
        {
          name: "Sniglet",
          data: snigletFont,
          style: "normal",
          weight: 800,
        },
      ],
    }
  );
}
