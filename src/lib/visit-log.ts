import type { SupabaseClient, User } from "@supabase/supabase-js";

const LOGGED_KEY = "pk-visit-logged";

function pick(params: URLSearchParams, key: string): string | null {
  const value = params.get(key)?.trim();
  return value ? value.slice(0, 200) : null;
}

/**
 * 브라우저 탭마다 처음 열 때 한 번, 어디서 왔는지(UTM, 들어오기 전 페이지)를 visits 표에 남긴다.
 * 실패해도 화면에는 아무 영향이 없다.
 */
export async function logVisit(supabase: SupabaseClient, user: User): Promise<void> {
  try {
    if (window.sessionStorage.getItem(LOGGED_KEY)) {
      return;
    }
    window.sessionStorage.setItem(LOGGED_KEY, "1");
  } catch {
    // sessionStorage를 못 쓰는 브라우저면 그냥 남긴다.
  }

  const params = new URLSearchParams(window.location.search);
  let referrer: string | null = null;
  try {
    if (document.referrer) {
      const ref = new URL(document.referrer);
      // 앱 안에서 옮겨 다닌 건 빼고 바깥에서 온 것만.
      referrer = ref.origin === window.location.origin ? null : document.referrer.slice(0, 500);
    }
  } catch {
    referrer = null;
  }

  const { error } = await supabase.from("visits").insert({
    user_id: user.id,
    utm_source: pick(params, "utm_source"),
    utm_medium: pick(params, "utm_medium"),
    utm_campaign: pick(params, "utm_campaign"),
    utm_content: pick(params, "utm_content"),
    referrer,
    path: window.location.pathname.slice(0, 200),
  });
  if (error) {
    console.error("Failed to log visit:", error.message);
  }
}
