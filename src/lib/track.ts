import { getSupabaseClient } from "@/lib/supabase";
import { shouldTrack } from "@/lib/tracking-consent";
import { getVisitId } from "@/lib/visit-log";

type Props = Record<string, string | number | boolean | null | undefined>;

function clean(props: Props): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) {
      continue;
    }
    out[key] = typeof value === "string" ? value.slice(0, 300) : value;
  }
  return out;
}

/**
 * 가설과 발표에 쓰는 행동 하나를 events 표에 남긴다(행동 이름 목록은 009 마이그레이션 아래).
 * 기다리지 않고, 실패해도 화면에는 아무 영향이 없다.
 */
export function track(name: string, props: Props = {}): void {
  if (typeof window === "undefined") {
    return;
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return;
  }
  void (async () => {
    try {
      if (!(await shouldTrack())) {
        return;
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const userId = session?.user?.id;
      if (!userId) {
        return;
      }
      const { error } = await supabase.from("events").insert({
        user_id: userId,
        visit_id: getVisitId(),
        name,
        props: clean(props),
        path: window.location.pathname.slice(0, 200),
      });
      if (error) {
        console.error(`Failed to track ${name}:`, error.message);
      }
    } catch (error) {
      console.error(`Failed to track ${name}:`, error);
    }
  })();
}
