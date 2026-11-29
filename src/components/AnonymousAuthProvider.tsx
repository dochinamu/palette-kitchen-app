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
import { getIdentityAlreadyExistsCleanHref } from "@/lib/oauth-error";
import {
  ensureAnonymousSession,
  getSupabaseClient,
  signInWithGoogleAccount,
} from "@/lib/supabase";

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

    const switchHref = getIdentityAlreadyExistsCleanHref(window.location.href);
    if (switchHref) {
      signInWithGoogleAccount(switchHref).catch((error) => {
        console.error("Failed to sign in with existing Google account:", error);
        window.history.replaceState(null, "", switchHref);
      });
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setUser(session?.user ?? null);
      }
    });

    ensureAnonymousSession()
      .then((anonymousUser) => {
        if (active) {
          setUser(anonymousUser);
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
