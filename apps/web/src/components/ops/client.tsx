"use client";

/** Small client pieces that read the result of the enclosing <ActionForm>. */
import { useFormState } from "@/components/ui/form";

/** Shows a newly created automation key exactly once, straight from the action result. It is never stored in the page. */
export function RevealKey() {
  const state = useFormState();
  const key = state.ok ? (state.data?.key as string | undefined) : undefined;
  if (!key) return null;
  return (
    <div className="rounded-lg border-[1.5px] border-ink bg-lime-soft p-4">
      <p className="font-bold">Your new key</p>
      <p className="mt-1 text-sm text-muted-ink">Store it in the automation tool&rsquo;s credential vault now. Only a hash is kept here, so it cannot be shown again.</p>
      <p className="mt-3 select-all break-all rounded-md border border-ink bg-white p-3 font-mono text-sm">{key}</p>
    </div>
  );
}

interface Mismatch {
  kind: string;
  reference: string;
  detail: string;
}

/** Lists the mismatches from the reconciliation run that just finished. */
export function ReconciliationResult() {
  const state = useFormState();
  const mismatches = state.ok ? (state.data?.mismatches as Mismatch[] | undefined) : undefined;
  if (!mismatches || mismatches.length === 0) return null;
  return (
    <div className="mt-4 overflow-x-auto rounded-lg border border-[#7A2E36] bg-danger-soft p-4">
      <p className="font-bold text-danger-ink">Mismatches in this run</p>
      <ul className="mt-2 space-y-1.5 text-[0.9375rem]">
        {mismatches.map((mismatch, index) => (
          <li key={`${mismatch.reference}-${index}`}>
            <span className="font-semibold capitalize">{mismatch.kind}</span> · <code className="break-all">{mismatch.reference}</code> — {mismatch.detail}
          </li>
        ))}
      </ul>
    </div>
  );
}
