import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="mb-1 text-xs font-medium uppercase tracking-widest text-accent">404</p>
      <h1 className="font-display text-2xl font-semibold tracking-tight">This page does not exist.</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
        The link may be outdated. Your data is safe — head back to Home.
      </p>
      <div className="mt-6">
        <Button asChild>
          <Link href="/">Go to Home</Link>
        </Button>
      </div>
    </div>
  );
}
