import { Suspense } from "react";
import { FolderDetailView } from "@/components/FolderDetailView";

function FolderDetailFallback() {
  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="px-5 pt-4 pb-5">
        <div className="h-9 w-9 animate-pulse rounded-full bg-placeholder" />
        <div className="mt-4 h-8 w-36 animate-pulse rounded bg-placeholder" />
      </header>
      <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 px-5">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex flex-col">
            <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-placeholder" />
            <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-placeholder" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function FolderDetailPage() {
  return (
    <Suspense fallback={<FolderDetailFallback />}>
      <FolderDetailView />
    </Suspense>
  );
}
