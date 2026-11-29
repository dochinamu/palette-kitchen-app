import { Suspense } from "react";
import { TonightFunnel } from "@/components/TonightFunnel";

export default function Home() {
  return (
    <Suspense fallback={<div className="flex flex-1 flex-col bg-background" />}>
      <TonightFunnel />
    </Suspense>
  );
}
