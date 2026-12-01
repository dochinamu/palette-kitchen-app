import { Suspense } from "react";
import { EditRecipeEditor } from "@/components/RecipeEditor";

function EditRecipeFallback() {
  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="flex items-center justify-between border-b border-line px-4 py-3.5">
        <span className="text-sm font-medium text-muted">취소</span>
        <span className="text-base font-bold text-foreground">
          레시피 수정
        </span>
        <span className="text-sm font-semibold text-point-ink opacity-40">
          저장
        </span>
      </header>
      <div className="px-5 pt-5">
        <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-placeholder" />
        <div className="mt-5 h-12 w-full animate-pulse rounded-xl bg-placeholder" />
      </div>
    </div>
  );
}

export default function EditRecipePage() {
  return (
    <Suspense fallback={<EditRecipeFallback />}>
      <EditRecipeEditor />
    </Suspense>
  );
}
