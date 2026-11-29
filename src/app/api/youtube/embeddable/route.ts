import { NextResponse } from "next/server";
import { fetchYouTubeEmbeddable } from "@/lib/youtube-search";

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";

  if (!VIDEO_ID_PATTERN.test(id)) {
    return NextResponse.json({ embeddable: true });
  }

  const embeddable = await fetchYouTubeEmbeddable(id);
  return NextResponse.json(
    { embeddable },
    { headers: { "Cache-Control": "public, s-maxage=86400" } },
  );
}
