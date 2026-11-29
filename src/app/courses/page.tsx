import { Suspense } from "react";
import { MyCoursesView } from "@/components/MyCoursesView";

export default function CoursesPage() {
  return (
    <Suspense fallback={<div className="flex flex-1 flex-col bg-background" />}>
      <MyCoursesView />
    </Suspense>
  );
}
