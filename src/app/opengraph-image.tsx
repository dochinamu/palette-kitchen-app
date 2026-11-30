import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Palette Kitchen";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const HEADLINE_LINE_1 = "고른 한 끼의 재료로";
const HEADLINE_LINE_2 = "다음 끼니까지 이어 드려요";
const BRAND_NAME = "Palette Kitchen";

export default async function Image() {
  const [koreanFont, fredokaFont] = await Promise.all([
    readFile(join(process.cwd(), "src/app/og-fonts/noto-sans-kr-bold.ttf")),
    readFile(join(process.cwd(), "src/app/og-fonts/fredoka-semibold.ttf")),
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
              fontSize: 54,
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
              fontFamily: "Fredoka",
              fontWeight: 600,
              fontSize: 44,
              color: "#4e8ddf",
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
          {/* 앱 아이콘(src/app/icon.svg)과 같은 그림 */}
          <svg
            width="330"
            height="330"
            viewBox="0 0 64 64"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect width="64" height="64" rx="14" fill="#4e8ddf" />
            <path d="M17 29c3-9 27-9 30 0z" fill="#ffd54a" />
            <path
              d="M10 30h44c-1.5 13-10.5 21-22 21S11.5 43 10 30z"
              fill="#ffffff"
            />
            <path
              d="M17 36.5c6 2.6 24 2.6 30 0"
              fill="none"
              stroke="#4e8ddf"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M25 13.5c0-2.6 2-3.4 2-6M32 12.5c0-2.6 2-3.4 2-6M39 13.5c0-2.6 2-3.4 2-6"
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.6"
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
          name: "Fredoka",
          data: fredokaFont,
          style: "normal",
          weight: 600,
        },
      ],
    }
  );
}
