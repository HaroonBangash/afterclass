"use client";

import { useEffect } from "react";

/**
 * Catches unexpected errors below the root layout. Details stay in the server log;
 * the person sees a plain explanation, a reference they can quote and a way to try again.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-5 py-16 sm:px-8">
      <p className="font-display text-[1.6rem] font-bold leading-none tracking-[-0.06em] text-grape">
        after<span className="text-ink">class</span>
        <span className="text-peach">.</span>
      </p>
      <h1 className="mt-10 text-[2.25rem] font-bold leading-tight sm:text-[3rem]">Something went wrong on our side</h1>
      <p className="mt-4 text-lg text-muted-ink">Nothing you did caused this. Please try again; if it keeps happening, let us know.</p>
      {digest ? (
        <p className="mt-4 text-sm text-muted-ink">
          Reference for support: <code className="rounded bg-lavender px-1.5 py-0.5 font-bold text-ink">{digest}</code>
        </p>
      ) : null}
      <div className="mt-8 flex flex-wrap gap-3.5">
        <button type="button" className="btn btn-primary" onClick={() => retry()}>
          Try again
        </button>
        {/* Plain anchors on purpose: a full page load also clears whatever client state led here. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn btn-secondary">
          Back to the home page
        </a>
        <a href="/contact" className="btn btn-quiet">
          Contact us
        </a>
      </div>
    </main>
  );
}
