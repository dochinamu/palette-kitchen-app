import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { prepareMergeTicket } from "@/lib/account-merge";
import { pushAuthDebug } from "@/lib/auth-debug";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let browserClient: SupabaseClient | null = null;
let anonymousSignInPromise: Promise<User | null> | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  if (!browserClient) {
    browserClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }

  return browserClient;
}

/**
 * Ensures the visitor has an active Supabase session.
 * If no session exists yet, signs in anonymously so subsequent reads/writes
 * are scoped to that anonymous user's `user_id`.
 */
export async function ensureAnonymousSession(): Promise<User | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return null;
  }

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (session?.user) {
    return session.user;
  }

  if (!anonymousSignInPromise) {
    anonymousSignInPromise = supabase.auth
      .signInAnonymously()
      .then(({ data, error }) => {
        if (error) {
          throw error;
        }
        return data.user ?? null;
      })
      .finally(() => {
        anonymousSignInPromise = null;
      });
  }

  return anonymousSignInPromise;
}

// 돌아올 주소에 #이 붙어 있으면 Supabase가 토큰을 그 뒤에 또 #으로 붙여서 토큰을 못 읽는다.
// 그래서 # 뒷부분과 지난 로그인의 에러 파라미터를 지운 주소를 쓴다.
function toCleanRedirect(href: string): string {
  try {
    const url = new URL(href);
    url.hash = "";
    for (const key of ["error", "error_code", "error_description"]) {
      url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return href;
  }
}

// 구글 화면을 한 번만 거치게: 비회원으로 담은 레시피는 표를 받아 두었다가
// 로그인한 뒤 구글 계정으로 옮긴다(처음 로그인이든 다른 기기에서 이미 쓰던 계정이든 같다).
export async function continueWithGoogle(redirectTo: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }
  await prepareMergeTicket(supabase);
  await signInWithGoogleAccount(redirectTo);
}

export async function linkGoogleAccount(redirectTo: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }

  const cleanRedirectTo = toCleanRedirect(redirectTo);
  pushAuthDebug(`link start redirectTo=${cleanRedirectTo}`);
  const { error } = await supabase.auth.linkIdentity({
    provider: "google",
    options: { redirectTo: cleanRedirectTo },
  });

  if (error) {
    throw error;
  }
}

export async function signInWithGoogleAccount(redirectTo: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }

  const cleanRedirectTo = toCleanRedirect(redirectTo);
  pushAuthDebug(`signIn start redirectTo=${cleanRedirectTo}`);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: cleanRedirectTo },
  });

  if (error) {
    throw error;
  }
}

export async function signOutToAnonymousSession(): Promise<User | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return null;
  }

  const { error } = await supabase.auth.signOut();
  if (error) {
    throw error;
  }

  return ensureAnonymousSession();
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return null;
  }

  try {
    await ensureAnonymousSession();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  } catch (error) {
    console.error("Failed to get Supabase access token:", error);
    return null;
  }
}
