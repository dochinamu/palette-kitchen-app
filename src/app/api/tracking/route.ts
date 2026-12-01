import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isUnlimitedUser } from "@/lib/imports";

/** 요청이 온 IP. Vercel은 x-forwarded-for 맨 앞에 실제 접속 IP를 넣는다. */
function requestIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || null;
}

function ownerIps(): string[] {
  return (process.env.OWNER_IPS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

/** 만든 사람이 쓰는 네트워크(OWNER_IPS, 쉼표로 구분)에서 온 요청인지. */
function isOwnerIp(request: Request): boolean {
  const ip = requestIp(request);
  if (!ip) {
    return false;
  }
  return ownerIps().includes(ip);
}

/**
 * 이 사용자의 방문과 행동을 남길지 알려 준다. 이런 경우에는 남기지 않는다.
 * - 만든 사람 계정(UNLIMITED_USER_IDS)
 * - 만든 사람 네트워크(OWNER_IPS)에서 온 요청. 브라우저마다 새 익명 id가 생겨도 걸러진다
 * 확인하지 못하면 남긴다.
 */
export async function GET(request: Request) {
  // /api/tracking?debug=1 : 지금 접속한 IP와 OWNER_IPS에 걸리는지 확인용. 저장된 IP 목록 자체는 보여 주지 않는다.
  if (new URL(request.url).searchParams.get("debug") === "1") {
    return NextResponse.json(
      {
        ip: requestIp(request),
        ownerIpsSet: ownerIps().length,
        matched: isOwnerIp(request),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  if (isOwnerIp(request)) {
    return NextResponse.json({ track: false }, { headers: { "Cache-Control": "no-store" } });
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")?.trim() ?? "")?.[1];
  if (!supabaseUrl || !supabaseAnonKey || !token) {
    return NextResponse.json({ track: true });
  }
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser(token);
  return NextResponse.json(
    { track: !(user && isUnlimitedUser(user.id)) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
