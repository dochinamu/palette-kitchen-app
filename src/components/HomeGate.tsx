"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { MyCoursesView } from "@/components/MyCoursesView";
import { TonightFunnel } from "@/components/TonightFunnel";
import { fetchUserRecipes } from "@/lib/recipes";

/**
 * 담은 레시피가 하나도 없으면 "오늘 저녁, 뭐가 먹고 싶어요?" 첫 화면을,
 * 하나라도 있으면 내 코스를 홈으로 보여 준다.
 */
export function HomeGate() {
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { recipesRevision } = useImportJobs();
  const [loaded, setLoaded] = useState<{ userId: string; count: number } | null>(
    null,
  );

  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }
    let active = true;
    fetchUserRecipes(userId)
      .then((list) => {
        if (active) {
          setLoaded({ userId, count: list.length });
        }
      })
      .catch((error) => {
        console.error("Failed to count recipes for home:", error);
        if (active) {
          setLoaded({ userId, count: 0 });
        }
      });
    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision]);

  if (isReady && !userId) {
    return <TonightFunnel />;
  }

  if (!isReady || !loaded || loaded.userId !== userId) {
    return <div className="flex flex-1 flex-col bg-band" />;
  }

  return loaded.count > 0 ? <MyCoursesView variant="home" /> : <TonightFunnel />;
}
