import type { SupabaseClient } from "@supabase/supabase-js";
import { pushAuthDebug } from "@/lib/auth-debug";

// 비회원으로 담은 레시피를 로그인한 구글 계정으로 옮기기 위한 표(supabase/migrations/007).
const MERGE_TICKET_KEY = "pk-merge-ticket";

export async function prepareMergeTicket(supabase: SupabaseClient) {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user?.is_anonymous) {
      return;
    }
    const { data, error } = await supabase.rpc("create_merge_ticket");
    if (error || typeof data !== "string") {
      pushAuthDebug(`merge ticket error: ${error?.message ?? "no data"}`);
      return;
    }
    window.localStorage.setItem(MERGE_TICKET_KEY, data);
    pushAuthDebug("merge ticket ready");
  } catch (error) {
    pushAuthDebug(
      `merge ticket error: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// 옮긴 레시피가 있으면 true.
export async function claimMergeTicket(supabase: SupabaseClient): Promise<boolean> {
  let ticket: string | null = null;
  try {
    ticket = window.localStorage.getItem(MERGE_TICKET_KEY);
  } catch {
    return false;
  }
  if (!ticket) {
    return false;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user || session.user.is_anonymous) {
    return false;
  }

  try {
    window.localStorage.removeItem(MERGE_TICKET_KEY);
  } catch {
    // Ignore storage errors
  }

  const { data, error } = await supabase.rpc("claim_merge_ticket", {
    p_ticket: ticket,
  });
  if (error) {
    pushAuthDebug(`merge claim error: ${error.message}`);
    return false;
  }
  pushAuthDebug(`merge moved ${String(data)}`);
  return typeof data === "number" && data > 0;
}
