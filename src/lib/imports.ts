import { createClient } from "@supabase/supabase-js";

export type ImportSource =
  | "youtube"
  | "image"
  | "web"
  | "instagram"
  | "tiktok"
  | "text";

export const DAILY_IMPORT_LIMIT = 5;
export const DAILY_IMPORT_LIMIT_ERROR =
  "오늘 가져올 수 있는 횟수(5번)를 다 썼어요. 내일 다시 시도해 주세요.";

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
 * import count (ok = true, recipe_count > 0) against DAILY_IMPORT_LIMIT, and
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

    if (countError) {
      console.error("[imports] Failed to count daily imports:", countError);
    } else if ((count ?? 0) >= DAILY_IMPORT_LIMIT) {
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
  return {
    unlimited: false,
    limit: DAILY_IMPORT_LIMIT,
    used,
    remaining: Math.max(0, DAILY_IMPORT_LIMIT - used),
  };
}
