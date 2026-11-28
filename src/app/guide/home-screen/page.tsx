import { Suspense } from "react";
import { HomeScreenGuideView } from "@/components/HomeScreenGuideView";

export default function HomeScreenGuidePage() {
  return (
    <Suspense fallback={null}>
      <HomeScreenGuideView />
    </Suspense>
  );
}
