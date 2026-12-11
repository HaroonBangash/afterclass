/**
 * Presentational building blocks. No client-side state: safe to use from
 * server components everywhere.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { initials, type StatusTone } from "@afterclass/core";
import { cx } from "@/lib/format";

/* ── Buttons that are links ───────────────────────────────────────────── */

type Variant = "primary" | "lime" | "secondary" | "quiet" | "danger";

export function ButtonLink({
  href,
  children,
  variant = "primary",
  size,
  className,
  prefetch,
}: {
  href: string;
  children: ReactNode;
  variant?: Variant;
  size?: "sm";
  className?: string;
  prefetch?: boolean;
}) {
  return (
    <Link href={href} prefetch={prefetch} className={cx("btn", `btn-${variant}`, size === "sm" && "btn-sm", className)}>
      {children}
    </Link>
  );
}

/* ── Status ───────────────────────────────────────────────────────────── */

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "bg-lavender text-ink border-lavender",
  info: "bg-blue-soft text-info-ink border-blue",
  positive: "bg-lime-soft text-success-ink border-lime",
  warning: "bg-warning-soft text-warning-ink border-[#F2D08A]",
  danger: "bg-danger-soft text-danger-ink border-[#F3B9B2]",
};

const TONE_MARK: Record<StatusTone, string> = { neutral: "○", info: "◆", positive: "✓", warning: "!", danger: "×" };

/** A status is always a word plus a mark: colour is never the only signal. */
export function StatusPill({ tone = "neutral", children }: { tone?: StatusTone; children: ReactNode }) {
  return (
    <span className={cx("pill", TONE_CLASS[tone])}>
      <span aria-hidden className="text-[0.7rem] leading-none">
        {TONE_MARK[tone]}
      </span>
      {children}
    </span>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: StatusTone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "note"}
      className={cx("flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3.5", TONE_CLASS[tone], className)}
    >
      <div className="min-w-0 flex-1">
        {title ? <p className="font-bold">{title}</p> : null}
        {children ? <div className={cx("text-[0.9375rem]", title && "mt-0.5")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ── Surfaces ─────────────────────────────────────────────────────────── */

export function Card({
  children,
  className,
  as: Tag = "div",
  tone,
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article" | "li";
  tone?: "lime" | "peach" | "blue" | "lavender" | "ink";
}) {
  const toneClass =
    tone === "lime"
      ? "bg-lime border-ink"
      : tone === "peach"
        ? "bg-peach border-ink"
        : tone === "blue"
          ? "bg-blue border-ink"
          : tone === "lavender"
            ? "bg-lavender border-lavender"
            : tone === "ink"
              ? "bg-band text-white border-ink"
              : "";
  return <Tag className={cx(tone ? "rounded-lg border-[1.5px]" : "card", toneClass, "p-5 sm:p-6", className)}>{children}</Tag>;
}

export function PageHeader({
  title,
  lede,
  eyebrow,
  actions,
  back,
}: {
  title: ReactNode;
  lede?: ReactNode;
  eyebrow?: string;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="mb-6 sm:mb-8">
      {back ? (
        <Link href={back.href} className="link mb-3 inline-flex items-center gap-1 text-sm no-underline hover:underline">
          <span aria-hidden>←</span> {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          {eyebrow ? <p className="eyebrow mb-2 text-grape-deep">{eyebrow}</p> : null}
          <h1 className="text-[1.75rem] font-bold sm:text-[2rem]">{title}</h1>
          {lede ? <p className="mt-2 text-muted-ink">{lede}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
      </div>
    </header>
  );
}

export function SectionHeading({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="text-xl font-bold">
        {children}
      </h2>
      {action}
    </div>
  );
}

/** An empty state says what belongs here and offers the next sensible step. */
export function EmptyState({
  title,
  children,
  action,
  mark = "✳",
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  mark?: string;
}) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong bg-white px-6 py-10 text-center">
      <div aria-hidden className="mx-auto mb-4 flex h-12 w-12 -rotate-6 items-center justify-center rounded-md border-[1.5px] border-ink bg-lime text-xl font-bold">
        {mark}
      </div>
      <h3 className="text-lg font-bold">{title}</h3>
      {children ? <div className="mx-auto mt-1.5 max-w-md text-muted-ink">{children}</div> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

/* ── Data display ─────────────────────────────────────────────────────── */

const AVATAR_BG = ["bg-lavender", "bg-lime", "bg-peach", "bg-blue", "bg-[#FFE9A8]", "bg-[#C9F2D8]"];

export function Avatar({ name, hue = 0, size = "md" }: { name: string; hue?: number; size?: "sm" | "md" | "lg" }) {
  const dimension = size === "sm" ? "h-8 w-8 text-xs" : size === "lg" ? "h-16 w-16 text-xl" : "h-11 w-11 text-sm";
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink font-display font-bold text-ink",
        dimension,
        AVATAR_BG[hue % AVATAR_BG.length],
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "lime" | "peach" | "blue" | "lavender" }) {
  const bg = tone === "lime" ? "bg-lime-soft" : tone === "peach" ? "bg-peach-soft" : tone === "blue" ? "bg-blue-soft" : tone === "lavender" ? "bg-grape-wash" : "bg-white";
  return (
    <div className={cx("rounded-lg border border-line p-4 sm:p-5", bg)}>
      <p className="text-sm font-semibold text-muted-ink">{label}</p>
      <p className="mt-1 font-display text-[1.75rem] font-bold leading-tight tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-sm text-muted-ink">{hint}</p> : null}
    </div>
  );
}

export function DefinitionList({ items, className }: { items: Array<{ term: string; value: ReactNode }>; className?: string }) {
  return (
    <dl className={cx("divide-y divide-line", className)}>
      {items.map((item) => (
        <div key={item.term} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_1fr] sm:gap-4">
          <dt className="text-sm font-semibold text-muted-ink">{item.term}</dt>
          <dd className="min-w-0 whitespace-pre-line break-words">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Responsive table: scrolls sideways inside its card on narrow screens instead of breaking the page. */
export function DataTable({
  caption,
  columns,
  children,
}: {
  caption: string;
  columns: Array<{ label: string; align?: "right" }>;
  children: ReactNode;
}) {
  return (
    <div className="card overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="w-full min-w-[44rem] border-collapse text-left text-[0.9375rem] [&_td:first-child]:min-w-[11rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {columns.map((column) => (
              <th key={column.label} scope="col" className={cx("px-4 py-3 text-sm font-bold text-muted-ink", column.align === "right" && "text-right")}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&_td]:px-4 [&_td]:py-3 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

/** In-page tab navigation built from links, so it works without JavaScript and keeps the URL shareable. */
export function TabLinks({ tabs, current, label }: { tabs: Array<{ href: string; label: string; key: string; count?: number }>; current: string; label: string }) {
  return (
    <nav aria-label={label} className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "-mb-px inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap border-b-[3px] px-3.5 text-[0.9375rem] font-bold",
              active ? "border-grape text-ink" : "border-transparent text-muted-ink hover:text-ink",
            )}
          >
            {tab.label}
            {tab.count ? <span className="rounded-full bg-lavender px-2 py-0.5 text-xs">{tab.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** Loading placeholder that keeps the page's shape while data arrives. */
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="skeleton mb-3 h-9 w-64 max-w-full" />
      <div className="skeleton mb-8 h-5 w-96 max-w-full" />
      <div className="grid gap-4">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="skeleton h-24 w-full" />
        ))}
      </div>
    </div>
  );
}

export function Pagination({ page, hasMore, hrefFor }: { page: number; hasMore: boolean; hrefFor: (page: number) => string }) {
  if (page <= 1 && !hasMore) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-3">
      {page > 1 ? (
        <ButtonLink href={hrefFor(page - 1)} variant="secondary" size="sm">
          ← Previous
        </ButtonLink>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-ink">Page {page}</span>
      {hasMore ? (
        <ButtonLink href={hrefFor(page + 1)} variant="secondary" size="sm">
          Next →
        </ButtonLink>
      ) : (
        <span />
      )}
    </nav>
  );
}
