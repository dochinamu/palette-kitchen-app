import { NextResponse } from "next/server";
import { getImportQuota } from "@/lib/imports";

/** 오늘 남은 담기 횟수를 돌려준다(한국 시간 자정에 다시 채워진다). */
export async function GET(request: Request) {
  const quota = await getImportQuota(request);
  if (!quota) {
    return NextResponse.json({ error: "확인할 수 없어요" }, { status: 401 });
  }
  return NextResponse.json(quota, { headers: { "Cache-Control": "no-store" } });
}
