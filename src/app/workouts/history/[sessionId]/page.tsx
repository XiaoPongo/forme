import { SessionDetail } from "@/components/workouts/session-detail";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}): Promise<{ title: string }> {
  const { sessionId } = await params;
  return { title: `Session — Workouts (${sessionId.slice(0, 6)})` };
}

export default async function SessionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ justFinished?: string }>;
}) {
  const { sessionId } = await params;
  const { justFinished } = await searchParams;
  return <SessionDetail sessionId={sessionId} justFinished={justFinished === "1"} />;
}
