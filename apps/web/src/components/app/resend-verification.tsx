"use client";

import { useState, useTransition } from "react";
import { resendVerificationAction } from "@/app/(auth)/actions";

export function ResendVerification() {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (message) {
    return (
      <p role="status" className="text-sm font-bold">
        {message}
      </p>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await resendVerificationAction();
          setMessage(result.message ?? "Sent.");
        })
      }
    >
      {pending ? "Sending…" : "Send the link again"}
    </button>
  );
}
