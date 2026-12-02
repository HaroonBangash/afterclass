"use client";

import { useState, useTransition } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { ButtonLink, Notice } from "@/components/ui/primitives";
import { beginMfaSetupAction, confirmMfaSetupAction } from "../../actions";

/** Three steps: get a key, enter a code, save the recovery codes. */
export function MfaSetup() {
  const [enrolment, setEnrolment] = useState<{ secret: string; uri: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, startTransition] = useTransition();
  const [done, setDone] = useState<{ recoveryCodes: string[]; home: string } | null>(null);

  if (done) {
    const recoveryCodes = done.recoveryCodes;
    return (
      <div className="mt-6">
        <Notice tone="positive" title="Two-step verification is on" />
        <h2 className="mt-6 text-xl font-bold">Save your recovery codes</h2>
        <p className="mt-2 text-muted-ink">
          Each code works once if you ever lose access to your authenticator app. Store them somewhere safe. They will not be shown again.
        </p>
        <ul className="mt-4 grid grid-cols-2 gap-2 rounded-lg border-[1.5px] border-ink bg-white p-4 font-mono text-[0.9375rem]">
          {recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <div className="mt-6">
          <ButtonLink href={done.home}>I have saved them — continue</ButtonLink>
        </div>
      </div>
    );
  }

  if (!enrolment) {
    return (
      <div className="mt-6">
        {error ? (
          <Notice tone="danger" className="mb-4">
            {error}
          </Notice>
        ) : null}
        <ol className="mb-6 list-decimal space-y-1.5 pl-5 text-muted-ink">
          <li>Install an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.</li>
          <li>Add AfterClass using the key we show you next.</li>
          <li>Enter the 6-digit code the app displays.</li>
        </ol>
        <button
          type="button"
          className="btn btn-primary"
          disabled={starting}
          onClick={() =>
            startTransition(async () => {
              const result = await beginMfaSetupAction();
              if (result.ok && result.data) setEnrolment(result.data as { secret: string; uri: string });
              else setError(result.message ?? "Could not start set-up. Please try again.");
            })
          }
        >
          {starting ? "Preparing…" : "Start set-up"}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <h2 className="text-lg font-bold">1. Add this key to your authenticator app</h2>
      <p className="mt-1 text-sm text-muted-ink">Choose &ldquo;enter a setup key&rdquo; in the app, with account name AfterClass and type &ldquo;time based&rdquo;.</p>
      <p className="mt-3 break-all rounded-lg border-[1.5px] border-ink bg-white p-4 font-mono text-[0.9375rem] tracking-wider">{enrolment.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
      <p className="mt-2 text-sm">
        <a className="link" href={enrolment.uri}>
          Open in an authenticator app on this device
        </a>
      </p>
      <h2 className="mt-7 text-lg font-bold">2. Enter the code it shows</h2>
      <ActionForm
        action={confirmMfaSetupAction}
        className="mt-3 space-y-5"
        onSuccess={(state) =>
          setDone({ recoveryCodes: (state.data?.recoveryCodes as string[] | undefined) ?? [], home: (state.data?.home as string | undefined) ?? "/app" })
        }
      >
        <Field name="code" label="6-digit code" autoComplete="one-time-code" inputMode="numeric" required maxLength={6} placeholder="123456" />
        <SubmitButton pendingLabel="Checking…">Turn on two-step verification</SubmitButton>
      </ActionForm>
    </div>
  );
}
