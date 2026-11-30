import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isUnlimitedUser } from "@/lib/imports";

/**
 * 이 사용자의 방문과 행동을 남길지 알려 준다. 만든 사람 계정(UNLIMITED_USER_IDS)은 남기지 않는다.
 * 확인하지 못하면 남긴다.
 */
export async function GET(request: Request) {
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
