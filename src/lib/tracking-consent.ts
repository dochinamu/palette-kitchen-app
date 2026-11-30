import { getSupabaseAccessToken } from "@/lib/supabase";

const NO_TRACK_KEY = "pk-no-track";

let cached: { token: string; result: Promise<boolean> } | null = null;

/**
 * 방문과 행동을 남길지. 이런 경우에는 남기지 않는다.
 * - 만든 사람 계정(서버의 UNLIMITED_USER_IDS)
 * - 이 브라우저에서 한 번이라도 주소에 ?notrack=1 을 붙여 들어온 경우(?notrack=0 으로 풀림)
 */
export async function shouldTrack(): Promise<boolean> {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const flag = new URLSearchParams(window.location.search).get("notrack");
    if (flag === "1") {
      window.localStorage.setItem(NO_TRACK_KEY, "1");
    } else if (flag === "0") {
      window.localStorage.removeItem(NO_TRACK_KEY);
    }
    if (window.localStorage.getItem(NO_TRACK_KEY) === "1") {
      return false;
    }
  } catch {
    // localStorage를 못 쓰면 서버 확인만 한다.
  }

  const token = await getSupabaseAccessToken();
  if (!token) {
    return false;
  }
  if (cached && cached.token === token) {
    return cached.result;
  }
  const result = fetch("/api/tracking", {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  })
    .then((response) => (response.ok ? response.json() : { track: true }))
    .then((data: { track?: unknown }) => data.track !== false)
    .catch(() => true);
  cached = { token, result };
  return result;
}
