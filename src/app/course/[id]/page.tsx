import { Suspense } from "react";
import { CourseView } from "@/components/CourseView";

export default function CoursePage() {
  return (
    <Suspense fallback={<div className="flex flex-1 flex-col bg-band" />}>
      <CourseView />
    </Suspense>
  );
}
