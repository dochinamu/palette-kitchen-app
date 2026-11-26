import { Suspense } from "react";
import { RecipeDetailView } from "@/components/RecipeDetailView";

function RecipeDetailFallback() {
  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-line bg-background px-4">
        <div className="h-9 w-9 animate-pulse rounded-full bg-placeholder" />
        <div className="h-7 w-14 animate-pulse rounded-full bg-placeholder" />
      </header>
      <div className="aspect-video w-full animate-pulse bg-placeholder" />
      <div className="px-5 pt-6">
        <div className="h-7 w-2/3 animate-pulse rounded bg-placeholder" />
        <div className="mt-3 h-4 w-28 animate-pulse rounded bg-placeholder" />
      </div>
    </div>
  );
}

export default function RecipeDetailPage() {
  return (
    <Suspense fallback={<RecipeDetailFallback />}>
      <RecipeDetailView />
    </Suspense>
  );
}
