"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { markPopState, recordPathname } from "@/lib/navigation-history";

export function NavigationHistoryTracker() {
  const pathname = usePathname();

  useEffect(() => {
    window.addEventListener("popstate", markPopState);
    return () => {
      window.removeEventListener("popstate", markPopState);
    };
  }, []);

  useEffect(() => {
    if (pathname) {
      recordPathname(pathname);
    }
  }, [pathname]);

  return null;
}
