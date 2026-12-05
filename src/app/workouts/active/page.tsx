import type { Metadata } from "next";
import { WorkoutExecution } from "@/components/workouts/workout-execution";

export const metadata: Metadata = { title: "Workout in progress" };

export default function ActiveWorkoutPage() {
  return <WorkoutExecution />;
}
