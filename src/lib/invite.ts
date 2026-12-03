import type { SupabaseClient, User } from "@supabase/supabase-js";
import { pushAuthDebug } from "@/lib/auth-debug";

// 메일 링크의 ?invite=코드 를 기기에 남겨 두는 자리(supabase/migrations/012).
// 혜택은 구글 계정으로 계속해야 붙는다. 익명으로 들어왔다가 나중에 로그인해도 붙일 수 있게
// 코드가 끝나기 전까지 지우지 않는다.
const INVITE_KEY = "pk-invite";

export function captureInviteFromUrl() {
  try {
    const code = new URL(window.location.href).searchParams.get("invite")?.trim();
    if (code) {
      window.localStorage.setItem(INVITE_KEY, code);
    }
  } catch {
    // Ignore storage errors
  }
}

/** 초대 링크로 들어왔고 아직 쓸 수 있는 코드가 기기에 남아 있으면 true. */
export function hasStoredInvite(): boolean {
  try {
    return Boolean(window.localStorage.getItem(INVITE_KEY));
  } catch {
    return false;
  }
}

/**
 * 저장된 초대 코드가 있고 구글 계정으로 로그인돼 있으면 혜택을 붙인다.
 * 이미 붙어 있으면 아무 일도 없다. 익명 계정이면 부르지 않고 코드를 남겨 둔다.
 */
export async function redeemStoredInvite(supabase: SupabaseClient, user: User) {
  if (user.is_anonymous) {
    return;
  }

  let code: string | null = null;
  try {
    code = window.localStorage.getItem(INVITE_KEY);
  } catch {
    return;
  }
  if (!code) {
    return;
  }

  const { data, error } = await supabase.rpc("redeem_invite", { p_code: code });
  if (error) {
    pushAuthDebug(`invite error: ${error.message}`);
    return;
  }
  pushAuthDebug(`invite ${String(data)}`);

  // 없는 코드거나 기간이 끝났으면 더 부르지 않는다.
  if (data === false) {
    try {
      window.localStorage.removeItem(INVITE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}
