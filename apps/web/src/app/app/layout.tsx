import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/app/app-shell";
import { Logo } from "@/components/brand/brand";
import { PageSkeleton } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: { default: "Your workspace", template: "%s · AfterClass" },
  robots: { index: false, follow: false },
};

function ShellFallback() {
  return (
    <div className="min-h-dvh">
      <div className="border-b border-line px-5 py-3">
        <Logo href={null} />
      </div>
      <div className="mx-auto max-w-[68rem] px-4 py-8 sm:px-8">
        <PageSkeleton />
      </div>
    </div>
  );
}

/** Everything under /app needs a signed-in member; the shell resolves that on the server for every request. */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
