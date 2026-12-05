import { ActivityHub } from "@/components/activity/activity-hub";

export const metadata = { title: "Activity" };

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initial = (["checkin", "sleep", "hydration", "body", "photos", "cardio"] as const).includes(tab as never)
    ? (tab as "checkin" | "sleep" | "hydration" | "body" | "photos" | "cardio")
    : "checkin";
  return <ActivityHub initialTab={initial} />;
}
