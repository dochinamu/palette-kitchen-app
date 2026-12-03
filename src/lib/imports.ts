import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type ImportSource =
  | "youtube"
  | "image"
  | "web"
  | "instagram"
  | "tiktok"
  | "text";

export const DAILY_IMPORT_LIMIT = 5;
export const DAILY_IMPORT_LIMIT_ERROR =
  "오늘 담을 수 있는 횟수를 다 썼어요. 내일 다시 시도해 주세요.";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function getKstTodayStartIso(now: Date = new Date()): string {
  const kstDate = new Date(now.getTime() + KST_OFFSET_MS);
  const year = kstDate.getUTCFullYear();
  const month = String(kstDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(kstDate.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}T00:00:00+09:00`;
}

export function isUnlimitedUser(
  userId: string,
  rawEnv: string | undefined = process.env.UNLIMITED_USER_IDS,
): boolean {
  if (!rawEnv || !rawEnv.trim()) {
    return false;
  }

  return rawEnv
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .includes(userId);
}

/**
 * 이 사용자의 오늘 담기 한도. 초대 링크로 받은 혜택(user_perks, migrations/012)이
 * 살아 있으면 그 숫자(null 이면 제한 없음), 아니면 DAILY_IMPORT_LIMIT.
 * 읽다 실패하면 기본값으로 간다.
 */
async function getDailyImportLimit(
  supabase: SupabaseClient,
  userId: string,
): Promise<number | null> {
  const { data, error } = await supabase
    .from("user_perks")
    .select("daily_import_limit")
    .eq("user_id", userId)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (error) {
    console.error("[imports] Failed to read user perks:", error);
    return DAILY_IMPORT_LIMIT;
  }
  if (!data) {
    return DAILY_IMPORT_LIMIT;
  }
  if (data.daily_import_limit === null) {
    return null;
  }
  return Math.max(DAILY_IMPORT_LIMIT, data.daily_import_limit);
}

export interface ImportRecordInput {
  source: ImportSource;
  input: string;
  recipeCount: number;
  ok: boolean;
}

export interface ImportGuard {
  isLimited: boolean;
  record: (entry: ImportRecordInput) => Promise<void>;
}

const NOOP_GUARD: ImportGuard = {
  isLimited: false,
  record: async () => {},
};

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

/**
 * Verifies the caller's Supabase session token, checks today's (KST) successful
 * import count (ok = true, recipe_count > 0) against the user's daily limit
 * (DAILY_IMPORT_LIMIT, or a larger one from an invite perk), and
 * returns a recorder bound to that user. Users listed in UNLIMITED_USER_IDS
 * bypass the daily limit.
 */
export async function createImportGuard(
  request: Request,
): Promise<ImportGuard> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NOOP_GUARD;
  }

  const accessToken = extractBearerToken(request);
  if (!accessToken) {
    console.warn("[imports] Missing Authorization header; skipping import log");
    return NOOP_GUARD;
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(accessToken);

  if (userError || !user) {
    console.warn("[imports] Failed to verify Supabase user:", userError?.message);
    return NOOP_GUARD;
  }

  if (!isUnlimitedUser(user.id)) {
    const todayStartIso = getKstTodayStartIso();
    const { count, error: countError } = await supabase
      .from("imports")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("ok", true)
      .gt("recipe_count", 0)
      .gte("created_at", todayStartIso);

    const dailyLimit = await getDailyImportLimit(supabase, user.id);

    if (countError) {
      console.error("[imports] Failed to count daily imports:", countError);
    } else if (dailyLimit !== null && (count ?? 0) >= dailyLimit) {
      return {
        isLimited: true,
        record: async () => {},
      };
    }
  }

  return {
    isLimited: false,
    record: async ({ source, input, recipeCount, ok }: ImportRecordInput) => {
      const { error: insertError } = await supabase.from("imports").insert({
        user_id: user.id,
        source,
        input,
        recipe_count: recipeCount,
        ok,
      });

      if (insertError) {
        console.error("[imports] Failed to record import:", insertError);
      }
    },
  };
}

export interface ImportQuota {
  unlimited: boolean;
  limit: number;
  used: number;
  remaining: number;
}

/** 오늘(한국 시간) 남은 담기 횟수. 확인할 수 없으면 null. */
export async function getImportQuota(request: Request): Promise<ImportQuota | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const accessToken = extractBearerToken(request);
  if (!supabaseUrl || !supabaseAnonKey || !accessToken) {
    return null;
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(accessToken);
  if (userError || !user) {
    return null;
  }

  if (isUnlimitedUser(user.id)) {
    return { unlimited: true, limit: DAILY_IMPORT_LIMIT, used: 0, remaining: DAILY_IMPORT_LIMIT };
  }

  const { count, error } = await supabase
    .from("imports")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("ok", true)
    .gt("recipe_count", 0)
    .gte("created_at", getKstTodayStartIso());
  if (error) {
    console.error("[imports] Failed to count daily imports:", error);
    return null;
  }

  const used = count ?? 0;
  const limit = await getDailyImportLimit(supabase, user.id);
  if (limit === null) {
    return { unlimited: true, limit: DAILY_IMPORT_LIMIT, used, remaining: DAILY_IMPORT_LIMIT };
  }
  return {
    unlimited: false,
    limit,
    used,
    remaining: Math.max(0, limit - used),
  };
}
