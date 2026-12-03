"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { getInAppBrowser } from "@/lib/browser-env";
import { claimMergeTicket, prepareMergeTicket } from "@/lib/account-merge";
import { describeUrlForDebug, pushAuthDebug } from "@/lib/auth-debug";
import { captureInviteFromUrl, redeemStoredInvite } from "@/lib/invite";
import { getIdentityAlreadyExistsCleanHref } from "@/lib/oauth-error";
import {
  ensureAnonymousSession,
  getSupabaseClient,
  signInWithGoogleAccount,
} from "@/lib/supabase";
import { logVisit } from "@/lib/visit-log";

interface AuthContextValue {
  user: User | null;
  isReady: boolean;
  isAnonymous: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isReady: false,
  isAnonymous: false,
});

export function AnonymousAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isReady, setIsReady] = useState(() => !getSupabaseClient());

  useEffect(() => {
    if (getInAppBrowser() === "kakaotalk") {
      window.location.replace(
        `kakaotalk://web/openExternal?url=${encodeURIComponent(window.location.href)}`,
      );
      return;
    }

    let active = true;
    const supabase = getSupabaseClient();

    if (!supabase) {
      return;
    }

    captureInviteFromUrl();
    pushAuthDebug(`load ${describeUrlForDebug(window.location.href)}`);
    void supabase.auth.initialize().then(({ error }) => {
      pushAuthDebug(`initialize ${error ? `error: ${error.message}` : "ok"}`);
    });

    const switchHref = getIdentityAlreadyExistsCleanHref(window.location.href);
    if (switchHref) {
      pushAuthDebug(`switch to signIn redirectTo=${switchHref}`);
      prepareMergeTicket(supabase)
        .then(() => signInWithGoogleAccount(switchHref))
        .catch((error) => {
        pushAuthDebug(`signIn error: ${error instanceof Error ? error.message : String(error)}`);
        console.error("Failed to sign in with existing Google account:", error);
        window.history.replaceState(null, "", switchHref);
      });
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      pushAuthDebug(
        `event ${event} user=${session?.user?.id?.slice(0, 8) ?? "none"} anon=${String(session?.user?.is_anonymous)}`,
      );
      if (active) {
        setUser(session?.user ?? null);
      }
    });

    ensureAnonymousSession()
      .then(async (anonymousUser) => {
        if (active) {
          setUser(anonymousUser);
        }
        if (anonymousUser && !switchHref) {
          void logVisit(supabase, anonymousUser);
        }
        if (anonymousUser && !switchHref) {
          // 담기 한도를 읽기 전에 붙여야 첫 화면부터 늘어난 횟수가 보인다.
          await redeemStoredInvite(supabase, anonymousUser);
        }
        if (anonymousUser && !anonymousUser.is_anonymous) {
          const moved = await claimMergeTicket(supabase);
          if (moved && active) {
            window.location.reload();
          }
        }
      })
      .catch((error) => {
        console.error("Anonymous sign-in failed:", error);
      })
      .finally(() => {
        if (active) {
          setIsReady(true);
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const isAnonymous = Boolean(user?.is_anonymous);

  return (
    <AuthContext.Provider value={{ user, isReady, isAnonymous }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
