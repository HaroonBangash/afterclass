"use client";

/**
 * Small client pieces for the talent forms: an error line for checkbox
 * groups, private evidence upload, and the live proposal helpers.
 */
import { useEffect, useRef, useState } from "react";
import { calculateFees, formatBps, formatMoney, parseMajorToMinor, screenText, MIN_BASE_MINOR, MAX_BASE_MINOR } from "@afterclass/core";
import { useFormState } from "@/components/ui/form";

/** Shows the server's message for a group of controls (for example "choose at least one skill"). */
export function GroupError({ name }: { name: string }) {
  const error = useFormState().fields?.[name];
  if (!error) return null;
  return (
    <p role="alert" className="field-error">
      {error}
    </p>
  );
}

/* ── Evidence upload ──────────────────────────────────────────────────── */

const EVIDENCE_KINDS = [
  { value: "qualification", label: "Qualification or certificate" },
  { value: "teaching", label: "Teaching or tutoring experience" },
  { value: "identity", label: "Identity" },
  { value: "other", label: "Something else" },
];

interface Upload {
  state: "idle" | "uploading" | "done" | "error";
  fileId?: string;
  name?: string;
  message?: string;
}

function EvidenceRow({ index }: { index: number }) {
  const [upload, setUpload] = useState<Upload>({ state: "idle" });
  const state = useFormState();
  const value = (key: string) => state.values?.[`${key}_${index}`] ?? "";

  async function send(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setUpload({ state: "error", message: "Files can be up to 10 MB." });
      return;
    }
    setUpload({ state: "uploading", name: file.name });
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("purpose", "verification_evidence");
      const response = await fetch("/api/v1/files", { method: "POST", body, headers: { "x-afterclass-client": "web" } });
      const json = (await response.json()) as { data?: { id: string; name: string; scanState: string; reason?: string }; error?: { message: string } };
      if (!response.ok || !json.data) {
        setUpload({ state: "error", message: json.error?.message ?? "The upload did not work. Please try again." });
        return;
      }
      if (json.data.scanState !== "clean") {
        setUpload({ state: "error", message: json.data.reason ?? "This file did not pass our safety checks." });
        return;
      }
      setUpload({ state: "done", fileId: json.data.id, name: json.data.name });
    } catch {
      setUpload({ state: "error", message: "The upload did not work. Check your connection and try again." });
    }
  }

  return (
    <fieldset className="rounded-lg border border-line bg-white p-4">
      <legend className="px-1 text-sm font-bold">
        Evidence {index + 1}
        {index > 0 ? <span className="ml-1 font-normal text-muted-ink">(optional)</span> : null}
      </legend>
      <div className="grid gap-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
        <div>
          <label htmlFor={`evidence_kind_${index}`} className="field-label">
            Type
          </label>
          <select id={`evidence_kind_${index}`} name={`evidence_kind_${index}`} defaultValue={value("evidence_kind") || "qualification"} className="input">
            {EVIDENCE_KINDS.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`evidence_description_${index}`} className="field-label">
            What is it?
          </label>
          <input
            id={`evidence_description_${index}`}
            name={`evidence_description_${index}`}
            defaultValue={value("evidence_description")}
            maxLength={500}
            placeholder="e.g. MSc Statistics certificate, University of Leeds, 2019"
            className="input"
          />
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`evidence_url_${index}`} className="field-label">
            Link we can check <span className="font-normal text-muted-ink">(optional)</span>
          </label>
          <input id={`evidence_url_${index}`} name={`evidence_url_${index}`} type="url" defaultValue={value("evidence_url")} placeholder="https://…" className="input" />
        </div>
        <div>
          <label htmlFor={`evidence_upload_${index}`} className="field-label">
            Document <span className="font-normal text-muted-ink">(optional)</span>
          </label>
          <input
            id={`evidence_upload_${index}`}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx,application/pdf,image/png,image/jpeg"
            className="input !py-2"
            aria-describedby={`evidence_status_${index}`}
            onChange={(event) => void send(event.target.files?.[0])}
          />
          <input type="hidden" name={`evidence_file_${index}`} value={upload.fileId ?? ""} />
          <p id={`evidence_status_${index}`} role="status" className={upload.state === "error" ? "field-error" : "field-hint"}>
            {upload.state === "uploading" ? `Uploading ${upload.name}…` : null}
            {upload.state === "done" ? `✓ ${upload.name} is attached privately.` : null}
            {upload.state === "error" ? upload.message : null}
            {upload.state === "idle" ? "PDF, PNG, JPG or DOCX, up to 10 MB." : null}
          </p>
        </div>
      </div>
    </fieldset>
  );
}

export function EvidenceRows() {
  const [rows, setRows] = useState(1);
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }, (_, index) => (
        <EvidenceRow key={index} index={index} />
      ))}
      <GroupError name="evidence" />
      {rows < 5 ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRows((count) => count + 1)}>
          + Add more evidence
        </button>
      ) : null}
    </div>
  );
}

/* ── Live helpers for the proposal and listing forms ──────────────────── */

/** Watches named controls in the surrounding form without taking control of them. */
function useWatched(names: string[]): { ref: (node: HTMLElement | null) => void; values: Record<string, string> } {
  const [values, setValues] = useState<Record<string, string>>({});
  const nodeRef = useRef<HTMLElement | null>(null);
  const key = names.join("|");
  useEffect(() => {
    const form = nodeRef.current?.closest("form");
    if (!form) return;
    const read = () => {
      const next: Record<string, string> = {};
      for (const name of key.split("|")) {
        const control = form.elements.namedItem(name);
        if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement) next[name] = control.value;
      }
      setValues(next);
    };
    read();
    form.addEventListener("input", read);
    return () => form.removeEventListener("input", read);
  }, [key]);
  return {
    ref: (node) => {
      nodeRef.current = node;
    },
    values,
  };
}

/** Gross, commission and what you receive, recalculated as the price is typed (TAL-04). */
export function EarningsPreview({ rates, buyerLabel, field = "price" }: { rates: { talentFeeBps: number; buyerFeeBps: number; taxBps: number }; buyerLabel: string; field?: string }) {
  const { ref, values } = useWatched([field]);
  const minor = parseMajorToMinor(values[field] ?? "");
  const valid = minor !== null && minor >= MIN_BASE_MINOR && minor <= MAX_BASE_MINOR;
  const fees = valid ? calculateFees(minor, rates) : null;
  return (
    <div ref={ref} className="rounded-lg border-[1.5px] border-ink bg-canvas p-4" aria-live="polite">
      <p className="font-display font-bold">What this price means</p>
      {fees ? (
        <dl className="mt-2 space-y-1.5 text-[0.9375rem]">
          <div className="flex justify-between gap-4">
            <dt>Your price</dt>
            <dd className="font-semibold">{formatMoney(fees.baseMinor)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>AfterClass commission ({formatBps(fees.rates.talentFeeBps)})</dt>
            <dd className="font-semibold">−{formatMoney(fees.talentFeeMinor)}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t-[1.5px] border-ink pt-2 text-base">
            <dt className="font-bold">You receive</dt>
            <dd className="font-display font-bold">{formatMoney(fees.talentNetMinor)}</dd>
          </div>
          <div className="flex justify-between gap-4 pt-1 text-sm text-muted-ink">
            <dt>
              {buyerLabel} pays, including their {formatBps(fees.rates.buyerFeeBps)} service fee
            </dt>
            <dd>{formatMoney(fees.totalMinor)}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-1 text-sm text-muted-ink">
          Enter a price between {formatMoney(MIN_BASE_MINOR)} and {formatMoney(MAX_BASE_MINOR)} to see your commission and what you would receive.
        </p>
      )}
      <p className="mt-2 text-sm text-muted-ink">Sending a proposal is free. You are paid after the buyer confirms the session.</p>
    </div>
  );
}

/** The same integrity screening a moderator sees, explained as the text is written. */
export function WordingCheck({ fields, context }: { fields: string[]; context: "proposal" | "listing" }) {
  const { ref, values } = useWatched(fields);
  const result = screenText(context, ...fields.map((field) => values[field]));
  return (
    <div ref={ref}>
      {result.verdict !== "clear" ? (
        <div role="status" className="rounded-lg border border-[#F2D08A] bg-warning-soft px-4 py-3 text-warning-ink">
          <p className="font-bold">
            {result.verdict === "likely_prohibited" ? "This wording describes something AfterClass does not allow" : "A quick check on your wording"}
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {result.flags.map((flag) => (
              <li key={flag.rule}>{flag.guidance}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm">
            {result.verdict === "likely_prohibited"
              ? "It will be blocked if you send it as it is. Describe how you will teach, coach or give feedback instead."
              : "You can still send it; a person on our team reviews it. Making clear that the learner does their own work usually helps."}
          </p>
        </div>
      ) : null}
    </div>
  );
}
