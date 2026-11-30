import type { SupabaseClient, User } from "@supabase/supabase-js";
import { shouldTrack } from "@/lib/tracking-consent";

const VISIT_KEY = "pk-visit-id";
const HEARTBEAT_MS = 15_000;

let heartbeatStarted = false;

function pick(params: URLSearchParams, key: string): string | null {
  const value = params.get(key)?.trim();
  return value ? value.slice(0, 200) : null;
}

/** 이 브라우저 탭의 방문 id. 아직 방문을 남기지 않았으면 null. */
export function getVisitId(): string | null {
  try {
    return window.sessionStorage.getItem(VISIT_KEY);
  } catch {
    return null;
  }
}

async function fetchGeo(): Promise<{
  country: string | null;
  region: string | null;
  city: string | null;
}> {
  try {
    const response = await fetch("/api/geo", { cache: "no-store" });
    const data = (await response.json()) as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" && value ? value : null);
    return { country: text(data.country), region: text(data.region), city: text(data.city) };
  } catch {
    return { country: null, region: null, city: null };
  }
}

function startHeartbeat(supabase: SupabaseClient, visitId: string) {
  if (heartbeatStarted) {
    return;
  }
  heartbeatStarted = true;
  const touch = () => {
    void supabase.rpc("touch_visit", { p_visit: visitId }).then(({ error }) => {
      if (error) {
        console.error("Failed to touch visit:", error.message);
      }
    });
  };
  window.setInterval(() => {
    if (document.visibilityState === "visible") {
      touch();
    }
  }, HEARTBEAT_MS);
  // 다른 앱으로 넘어가거나 탭을 닫으려 할 때 마지막으로 한 번 더.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      touch();
    }
  });
}

/**
 * 브라우저 탭마다 처음 열 때 한 번, 어디서 왔는지(UTM, 들어오기 전 페이지, 지역)를 visits 표에 남기고,
 * 화면을 보는 동안 15초마다 last_seen_at을 갱신한다. 실패해도 화면에는 아무 영향이 없다.
 */
export async function logVisit(supabase: SupabaseClient, user: User): Promise<void> {
  if (!(await shouldTrack())) {
    return;
  }
  const existing = getVisitId();
  if (existing) {
    startHeartbeat(supabase, existing);
    return;
  }

  const visitId = crypto.randomUUID();
  try {
    window.sessionStorage.setItem(VISIT_KEY, visitId);
  } catch {
    // sessionStorage를 못 쓰는 브라우저면 이 방문만 남긴다.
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

  const geo = await fetchGeo();
  const { error } = await supabase.from("visits").insert({
    id: visitId,
    user_id: user.id,
    utm_source: pick(params, "utm_source"),
    utm_medium: pick(params, "utm_medium"),
    utm_campaign: pick(params, "utm_campaign"),
    utm_content: pick(params, "utm_content"),
    referrer,
    path: window.location.pathname.slice(0, 200),
    country: geo.country,
    region: geo.region,
    city: geo.city,
    last_seen_at: new Date().toISOString(),
  });
  if (error) {
    console.error("Failed to log visit:", error.message);
    return;
  }
  startHeartbeat(supabase, visitId);
}
