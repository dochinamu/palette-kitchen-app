import type { useRouter } from "next/navigation";
import { markReplace } from "@/lib/navigation-history";

type AppRouter = ReturnType<typeof useRouter>;

/**
 * 레시피 상세로 간다. 새 레시피를 담는 화면(/new)에서 왔으면 그 화면을 기록에서 바꿔치기해서,
 * 상세에서 뒤로 가면 담기 화면이 아니라 홈(내 코스)으로 돌아가게 한다.
 */
export function openRecipe(
  router: AppRouter,
  recipeId: string,
  options?: { saved?: boolean },
) {
  const pathname = `/recipe/${recipeId}`;
  const href = options?.saved ? `${pathname}?saved=1` : pathname;
  if (typeof window !== "undefined" && window.location.pathname === "/new") {
    markReplace(pathname);
    router.replace(href);
    return;
  }
  router.push(href);
}
