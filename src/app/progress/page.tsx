import { Suspense } from "react";
import { ProgressHub } from "@/components/progress/progress-hub";

export const metadata = { title: "Progress" };

export default function ProgressPage() {
  return (
    <Suspense>
      <ProgressHub />
    </Suspense>
  );
}
