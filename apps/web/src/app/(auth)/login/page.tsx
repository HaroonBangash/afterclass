import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Notice } from "@/components/ui/primitives";
import { cx, param } from "@/lib/format";
import { getActor, homeFor, safeNext } from "@/lib/session";
import { signInAction } from "../actions";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  const next = safeNext(param(query.next), "");
  const actor = await getActor();
  if (actor && (!actor.mfaEnrolled || actor.mfaVerified)) redirect(next || homeFor(actor));
  // D-044: clients and experts have separate accounts and separate doors.
  const as = param(query.as) === "expert" ? "expert" : "client";
  const tab = (value: "client" | "expert") => {
    const params = new URLSearchParams({ as: value });
    if (next) params.set("next", next);
    return `/login?${params.toString()}`;
  };

  return (
    <>
      <h1 className="text-[2rem] font-bold">Welcome back</h1>
      <p className="mt-2 text-muted-ink">{as === "expert" ? "Sign in to find work and reply to clients." : "Sign in to post projects and hire verified experts."}</p>

      <nav aria-label="Account type" className="mt-6 grid grid-cols-2 gap-1.5 rounded-xl border border-ink bg-white p-1.5">
        {(["client", "expert"] as const).map((value) => (
          <Link
            key={value}
            href={tab(value)}
            aria-current={as === value ? "page" : undefined}
            className={cx(
              "flex min-h-11 flex-col items-center justify-center rounded-lg px-3 py-2 text-center no-underline transition-colors",
              as === value ? "bg-grape text-white" : "text-ink hover:bg-lavender",
            )}
          >
            <span className="font-bold">{value === "client" ? "I'm a client" : "I'm an expert"}</span>
            <span className={cx("text-xs", as === value ? "text-white/90" : "text-muted-ink")}>{value === "client" ? "I want to hire" : "I want to work"}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-6 space-y-3">
        {param(query.verified) ? <Notice tone="positive" title="Email confirmed">You can sign in now.</Notice> : null}
        {param(query.reset) ? <Notice tone="positive" title="Password updated">Sign in with your new password. Other devices have been signed out.</Notice> : null}
        {param(query.invited) ? <Notice tone="positive" title="Password set">Sign in to finish setting up two-step verification.</Notice> : null}
        {next ? <Notice tone="info">Sign in to continue to the page you asked for.</Notice> : null}
      </div>

      <ActionForm action={signInAction} className="mt-6 space-y-5">
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="as" value={as} />
        <Field name="email" label="Email address" type="email" autoComplete="email" inputMode="email" required />
        <Field name="password" label="Password" type="password" autoComplete="current-password" required />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SubmitButton pendingLabel="Signing in…">{as === "expert" ? "Sign in as an expert" : "Sign in as a client"}</SubmitButton>
          <Link href="/forgot-password" className="link text-sm">
            Forgotten your password?
          </Link>
        </div>
      </ActionForm>

      <p className="mt-8 border-t border-line pt-6 text-muted-ink">
        New to AfterClass?{" "}
        <Link href={as === "expert" ? "/register?as=expert" : "/register?as=client"} className="link">
          {as === "expert" ? "Join as an expert" : "Create a free client account"}
        </Link>
        <span className="mt-2 block text-sm">Staff: use either door.</span>
      </p>
    </>
  );
}
