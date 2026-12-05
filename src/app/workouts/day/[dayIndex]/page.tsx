import type { Metadata } from "next";
import { WorkoutDayPreview } from "@/components/workouts/workout-day-preview";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ dayIndex: string }>;
}): Promise<Metadata> {
  const { dayIndex } = await params;
  return { title: `Session ${Number(dayIndex) + 1} — Workouts` };
}

export default async function WorkoutDayPage({
  params,
}: {
  params: Promise<{ dayIndex: string }>;
}) {
  const { dayIndex } = await params;
  return <WorkoutDayPreview dayIndex={Number(dayIndex)} />;
}
