import { Suspense } from "react";
import { HomeGate } from "@/components/HomeGate";

export default function Home() {
  return (
    <Suspense fallback={<div className="flex flex-1 flex-col bg-band" />}>
      <HomeGate />
    </Suspense>
  );
}
