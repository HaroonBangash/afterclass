/**
 * Operations-console building blocks. Server-safe (no client state); they
 * compose the shared form and dialog components.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppError, type ScreeningResult, type StatusTone } from "@afterclass/core";
import { DialogButton } from "@/components/ui/dialog";
import { ActionForm, SubmitButton, TextArea } from "@/components/ui/form";
import { Notice, StatusPill } from "@/components/ui/primitives";
import type { FormAction } from "@/lib/action-state";
import { cx, dateTime, param } from "@/lib/format";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const PAGE_SIZE = 25;

/** Loads a record for a detail page; a missing (or out-of-scope) record becomes a proper 404. */
export async function load<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

/** Reads ?page= and turns it into limit/offset, asking for one extra row to know whether a next page exists. */
export function paging(query: Record<string, string | string[] | undefined>, size: number = PAGE_SIZE) {
  const page = Math.min(Math.max(Number.parseInt(param(query.page) ?? "1", 10) || 1, 1), 2000);
  return { page, limit: size + 1, offset: (page - 1) * size, size };
}

export function pageSlice<T>(rows: T[], size: number = PAGE_SIZE): { items: T[]; hasMore: boolean } {
  return { items: rows.slice(0, size), hasMore: rows.length > size };
}

/** Builds a link to the same page with some query values replaced (empty values are dropped). */
export function hrefWith(base: string, current: Record<string, string | undefined>, changes: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...current, ...changes })) {
    if (value !== undefined && value !== "" && !(key === "page" && String(value) === "1")) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `${base}?${text}` : base;
}

const humanise = (value: string) => value.replace(/[_.]/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
export { humanise };

/* ── Status tones for the many state vocabularies the console shows ───── */

const TONES: Record<string, StatusTone> = {
  // good
  approved: "positive",
  open: "positive",
  completed: "positive",
  published: "positive",
  paid: "positive",
  captured: "positive",
  resolved: "positive",
  active: "positive",
  delivered: "positive",
  eligible: "positive",
  upheld: "positive",
  clear: "positive",
  visible: "positive",
  // waiting on someone
  pending: "warning",
  submitted: "warning",
  in_review: "warning",
  clarification: "warning",
  awaiting_payment: "warning",
  completion_pending: "warning",
  waiting_on_member: "warning",
  investigating: "warning",
  held: "warning",
  review: "warning",
  appealed: "warning",
  partially_refunded: "warning",
  high: "warning",
  invited: "warning",
  // problems
  rejected: "danger",
  disputed: "danger",
  failed: "danger",
  suspended: "danger",
  chargeback: "danger",
  likely_prohibited: "danger",
  urgent: "danger",
  removed: "danger",
  dead: "danger",
  blocked: "danger",
  // in flight
  confirmed: "info",
  scheduled: "info",
  in_progress: "info",
  awarded: "info",
  selected: "info",
};

/** Booking states worded for staff (the shared labels speak to the buyer). */
const BOOKING_LABEL: Record<string, string> = {
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completion_pending: "Awaiting buyer confirmation",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Under review",
};
export const bookingLabel = (state: string): string => BOOKING_LABEL[state] ?? humanise(state);

export function toneFor(state: string | null | undefined): StatusTone {
  return (state && TONES[state]) || "neutral";
}

/**
 * `work` marks states of things staff have to act on (cases, appeals), where "open" means
 * "waiting on us" rather than the good news it is for a learning request.
 */
export function StatePill({ state, label, work = false }: { state: string | null | undefined; label?: string; work?: boolean }) {
  if (!state) return <span className="text-muted-ink">—</span>;
  const tone = work && state === "open" ? "warning" : toneFor(state);
  return <StatusPill tone={tone}>{label ?? humanise(state)}</StatusPill>;
}

/* ── Filters ──────────────────────────────────────────────────────────── */

/** A row of filter links. Plain links, so filters are shareable URLs and work without JavaScript. */
export function FilterLinks({
  label,
  options,
  current,
}: {
  label: string;
  options: Array<{ href: string; label: string; value: string }>;
  current: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-sm font-semibold text-muted-ink">{label}</span>
      {options.map((option) => {
        const active = option.value === current;
        return (
          <Link
            key={option.value}
            href={option.href}
            aria-current={active ? "true" : undefined}
            className={cx(
              "inline-flex min-h-[36px] items-center rounded-md border px-3 text-sm font-bold no-underline",
              active ? "border-ink bg-band text-white" : "border-line-strong bg-white text-ink hover:bg-lavender",
            )}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** A GET search form: the query lands in the URL. */
export function SearchForm({ action, name = "q", defaultValue, placeholder, hidden }: { action: string; name?: string; defaultValue?: string; placeholder: string; hidden?: Record<string, string | undefined> }) {
  return (
    <form action={action} method="get" role="search" className="flex w-full max-w-md items-center gap-2">
      {Object.entries(hidden ?? {}).map(([key, value]) => (value ? <input key={key} type="hidden" name={key} value={value} /> : null))}
      <label className="sr-only" htmlFor={`search-${name}`}>
        {placeholder}
      </label>
      <input id={`search-${name}`} type="search" name={name} defaultValue={defaultValue} placeholder={placeholder} className="input" />
      <button type="submit" className="btn btn-secondary">
        Search
      </button>
    </form>
  );
}

/* ── Panels ───────────────────────────────────────────────────────────── */

export function Panel({ title, children, action, className }: { title: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={cx("card p-5 sm:p-6", className)}>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A card whose body is a full-width table: the title is padded, the table runs edge to edge. */
export function TablePanel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("card overflow-hidden", className)}>
      <h2 className="px-5 pb-3 pt-5 text-lg font-bold sm:px-6">{title}</h2>
      <div className="relative overflow-x-auto" role="region" aria-label={title} tabIndex={0}>
        {children}
      </div>
    </section>
  );
}

/**
 * The automated screening result, presented as assistance. It explains which
 * rules matched and why; the decision always belongs to the reviewer.
 */
export function ScreeningPanel({ screening, subject = "request" }: { screening: ScreeningResult | null | undefined; subject?: string }) {
  if (!screening) {
    return (
      <Panel title="Automated screening">
        <p className="text-muted-ink">No screening result is recorded for this {subject}.</p>
      </Panel>
    );
  }
  const verdictLabel = screening.verdict === "clear" ? "No rules matched" : screening.verdict === "review" ? "Needs a closer look" : "Likely prohibited";
  return (
    <Panel title="Automated screening" action={<StatePill state={screening.verdict} label={verdictLabel} />}>
      <p className="text-sm text-muted-ink">
        Rule-based assistance (ruleset {screening.rulesetVersion}). It highlights wording for you to consider and can miss things or be wrong. You decide.
      </p>
      {screening.flags.length === 0 ? (
        <p className="mt-3">Nothing was flagged. Read the {subject} in full before deciding.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {screening.flags.map((flag) => (
            <li key={flag.rule} className={cx("rounded-md border px-4 py-3", flag.severity === "prohibited" ? "border-[#F3B9B2] bg-danger-soft" : "border-[#F2D08A] bg-warning-soft")}>
              <p className="flex flex-wrap items-center gap-2 font-bold">
                {humanise(flag.rule)}
                <StatusPill tone={flag.severity === "prohibited" ? "danger" : "warning"}>{flag.severity === "prohibited" ? "Prohibited pattern" : "Review"}</StatusPill>
              </p>
              <p className="mt-1.5 text-[0.9375rem]">
                <span className="font-semibold">Matched text:</span> <q className="break-words">{flag.excerpt}</q>
              </p>
              <p className="mt-1 text-[0.9375rem] text-muted-ink">{flag.guidance}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function NotesPanel({
  notes,
  action,
  hiddenName,
  hiddenValue,
  title = "Staff notes",
}: {
  notes: Array<{ id: string; body: string; created_at: string; author: string }>;
  action?: FormAction;
  hiddenName?: string;
  hiddenValue?: string;
  title?: string;
}) {
  return (
    <Panel title={title}>
      {notes.length === 0 ? (
        <p className="text-muted-ink">No notes yet.</p>
      ) : (
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id} className="rounded-md bg-grape-wash px-4 py-3">
              <p className="whitespace-pre-line break-words">{note.body}</p>
              <p className="mt-1 text-sm text-muted-ink">
                {note.author} · {dateTime(note.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {action ? (
        <ActionForm action={action} className="mt-4 space-y-3" resetOnSuccess successMessage="Note added.">
          {hiddenName ? <input type="hidden" name={hiddenName} value={hiddenValue} /> : null}
          <TextArea name="body" label="Add a note" rows={3} required hint="Visible to staff only. Keep personal details to what the case needs." />
          <SubmitButton variant="secondary" size="sm" pendingLabel="Saving…">
            Add note
          </SubmitButton>
        </ActionForm>
      ) : null}
    </Panel>
  );
}

/**
 * A button that opens a dialog asking for a written reason before the action
 * runs. Used for every decision that the audit log needs a reason for.
 */
export function ReasonAction({
  label,
  title,
  description,
  action,
  hidden,
  variant = "secondary",
  submitVariant,
  submitLabel,
  reasonLabel = "Reason",
  reasonHint = "Recorded in the audit log with your name and the time.",
  size = "sm",
  children,
}: {
  label: string;
  title: string;
  description?: ReactNode;
  action: FormAction;
  hidden: Record<string, string>;
  variant?: "primary" | "lime" | "secondary" | "danger" | "quiet";
  submitVariant?: "primary" | "lime" | "secondary" | "danger" | "quiet";
  submitLabel?: string;
  reasonLabel?: string;
  reasonHint?: string;
  size?: "sm";
  children?: ReactNode;
}) {
  return (
    <DialogButton label={label} title={title} variant={variant} size={size}>
      {description ? <div className="mb-4 text-muted-ink">{description}</div> : null}
      <ActionForm action={action} className="space-y-4">
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {children}
        <TextArea name="reason" label={reasonLabel} rows={3} required hint={reasonHint} />
        <SubmitButton variant={submitVariant ?? (variant === "danger" ? "danger" : "primary")} pendingLabel="Saving…">
          {submitLabel ?? label}
        </SubmitButton>
      </ActionForm>
    </DialogButton>
  );
}

/** A group of same-named checkboxes (roles, scopes, skills). */
export function CheckGroup({
  legend,
  name,
  options,
  hint,
}: {
  legend: string;
  name: string;
  options: Array<{ value: string; label: string; detail?: string; defaultChecked?: boolean }>;
  hint?: string;
}) {
  return (
    <fieldset>
      <legend className="field-label">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label key={option.value} className="flex cursor-pointer items-start gap-3 rounded-md border border-line-strong bg-white p-3 has-[:checked]:border-ink has-[:checked]:bg-grape-wash">
            <input type="checkbox" name={name} value={option.value} defaultChecked={option.defaultChecked} className="check" />
            <span className="min-w-0">
              <span className="block font-semibold">{option.label}</span>
              {option.detail ? <span className="block text-sm text-muted-ink">{option.detail}</span> : null}
            </span>
          </label>
        ))}
      </div>
      {hint ? <p className="field-hint">{hint}</p> : null}
    </fieldset>
  );
}

/* ── Charts: plain CSS bars with their values written out ─────────────── */

export function BarList({
  title,
  rows,
  format = (value: number) => String(value),
  tone = "bg-grape",
  empty = "Nothing to show for this period yet.",
}: {
  title: string;
  rows: Array<{ label: string; value: number; note?: string }>;
  format?: (value: number) => string;
  tone?: string;
  empty?: string;
}) {
  const max = Math.max(...rows.map((row) => row.value), 0);
  return (
    <figure>
      <figcaption className="mb-3 font-display font-bold">{title}</figcaption>
      {rows.length === 0 || max === 0 ? (
        <p className="text-muted-ink">{empty}</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((row) => (
            <li key={row.label}>
              <div className="flex items-baseline justify-between gap-3 text-[0.9375rem]">
                <span className="min-w-0 truncate font-semibold">{row.label}</span>
                <span className="shrink-0 tabular-nums">
                  {format(row.value)}
                  {row.note ? <span className="ml-2 text-sm text-muted-ink">{row.note}</span> : null}
                </span>
              </div>
              <div aria-hidden className="mt-1 h-2.5 rounded-sm bg-lavender">
                <div className={cx("h-full rounded-sm", tone)} style={{ width: `${Math.max((row.value / max) * 100, row.value > 0 ? 2 : 0)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}

/** A rate that may not be measurable yet. Never shows 0% when the truth is "no data". */
export function RateStat({ label, value, target, definition }: { label: string; value: number | null; target?: string; definition: string }) {
  return (
    <div className="rounded-lg border border-line bg-white p-4 sm:p-5">
      <p className="text-sm font-semibold text-muted-ink">{label}</p>
      {value === null ? (
        <p className="mt-1 font-display text-lg font-bold leading-tight">Not enough data yet</p>
      ) : (
        <p className="mt-1 font-display text-[1.75rem] font-bold leading-tight tracking-tight">{value}%</p>
      )}
      {target ? <p className="mt-1 text-sm font-semibold text-grape-deep">Target {target}</p> : null}
      <p className="mt-1.5 text-sm text-muted-ink">{definition}</p>
    </div>
  );
}

export function SimulatedProviderNotice() {
  return (
    <Notice tone="warning" title="Simulated payment provider" className="mb-6">
      No real money moves in this environment. Payments, refunds and payouts are processed by a simulated provider through the same signed webhooks a real one would send.
    </Notice>
  );
}
