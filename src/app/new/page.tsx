import { Suspense } from "react";
import { TonightFunnel } from "@/components/TonightFunnel";

export default function NewRecipePage() {
  return (
    <Suspense fallback={<div className="flex flex-1 flex-col bg-band" />}>
      <TonightFunnel showBack />
    </Suspense>
  );
}
