/**
 * Layout pieces shared by the public pages. Kept deliberately few: each page
 * composes them differently so the site does not read as one template.
 */
import type { ReactNode } from "react";
import { calculateFees, formatBps, formatMoney, type FeeRates } from "@afterclass/core";
import { cx } from "@/lib/format";

/** Safe JSON-LD: escapes `<` so user-supplied text can never close the script tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function Wrap({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "header" }) {
  return <Tag className={cx("mx-auto max-w-content px-5 sm:px-8", className)}>{children}</Tag>;
}

/**
 * Page opening: eyebrow, one h1, a lede, and an optional illustration slot.
 * `tone` paints the whole band; the default sits on the canvas.
 */
export function PageIntro({
  eyebrow,
  title,
  lede,
  art,
  actions,
  tone,
  narrow,
}: {
  eyebrow?: string;
  title: ReactNode;
  lede?: ReactNode;
  art?: ReactNode;
  actions?: ReactNode;
  tone?: "lime" | "peach" | "blue" | "lavender" | "grape" | "ink";
  narrow?: boolean;
}) {
  const toneClass = {
    lime: "bg-lime border-b-[1.5px] border-ink",
    peach: "bg-peach border-b-[1.5px] border-ink",
    blue: "bg-blue border-b-[1.5px] border-ink",
    lavender: "bg-lavender border-b border-line",
    grape: "bg-grape text-white border-b-[1.5px] border-ink",
    ink: "bg-band text-white",
  };
  const dark = tone === "grape" || tone === "ink";
  return (
    <header className={tone ? toneClass[tone] : undefined}>
      <div className={cx("mx-auto grid max-w-content items-center gap-8 px-5 py-12 sm:px-8 sm:py-16", art ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]" : null)}>
        <div className={narrow ? "max-w-2xl" : "max-w-3xl"}>
          {eyebrow ? <p className={cx("eyebrow", dark ? "text-lime" : tone ? "text-ink" : "text-grape-deep")}>{eyebrow}</p> : null}
          <h1 className="mt-3 text-[2.25rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[3.25rem]">{title}</h1>
          {lede ? <p className={cx("mt-5 max-w-2xl text-lg sm:text-xl", dark ? "text-white/90" : tone ? "text-ink" : "text-muted-ink")}>{lede}</p> : null}
          {actions ? <div className="mt-7 flex flex-wrap gap-3.5">{actions}</div> : null}
        </div>
        {art ? (
          <div aria-hidden className="hidden justify-self-center lg:block">
            {art}
          </div>
        ) : null}
      </div>
    </header>
  );
}

export function SectionTitle({ eyebrow, title, lede, id, className }: { eyebrow?: string; title: ReactNode; lede?: ReactNode; id?: string; className?: string }) {
  return (
    <div className={cx("max-w-2xl", className)}>
      {eyebrow ? <p className="eyebrow text-grape-deep">{eyebrow}</p> : null}
      <h2 id={id} className={cx("text-[1.75rem] font-bold sm:text-[2.25rem]", eyebrow && "mt-3")}>
        {title}
      </h2>
      {lede ? <p className="mt-3 text-lg text-muted-ink">{lede}</p> : null}
    </div>
  );
}

/** A numbered step with a tilted number tile, as on the homepage. */
export function Step({ number, title, children, tone = "bg-lime" }: { number: number | string; title: string; children: ReactNode; tone?: string }) {
  return (
    <li className="grid grid-cols-[3rem_minmax(0,1fr)] gap-4">
      <span
        aria-hidden
        className={cx("flex h-12 w-12 items-center justify-center rounded-md border-[1.5px] border-ink font-display text-xl font-bold", tone, Number(number) % 2 ? "-rotate-3" : "rotate-3")}
      >
        {number}
      </span>
      <div>
        <h3 className="text-lg font-bold">
          <span className="sr-only">Step {number}: </span>
          {title}
        </h3>
        <div className="mt-1.5 text-muted-ink">{children}</div>
      </div>
    </li>
  );
}

export function TickList({ items, mark = "✓", tone = "bg-lime" }: { items: ReadonlyArray<ReactNode>; mark?: string; tone?: string }) {
  return (
    <ul className="space-y-3">
      {items.map((item, index) => (
        <li key={index} className="flex gap-3">
          <span aria-hidden className={cx("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ink text-xs font-bold text-ink", tone)}>
            {mark}
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A worked fee example. The sums always come from `calculateFees`, the same
 * function the checkout uses, so the page can never disagree with the product.
 */
export function FeeExample({
  baseMinor,
  rates,
  title,
  buyerLabel = "You pay",
  sticker = false,
  footnote,
}: {
  baseMinor: number;
  rates: FeeRates;
  title?: string;
  buyerLabel?: string;
  sticker?: boolean;
  footnote?: ReactNode;
}) {
  const fees = calculateFees(baseMinor, rates);
  return (
    <div className={cx("rounded-xl border-[1.5px] border-ink bg-canvas p-6 sm:p-7", sticker && "shadow-sticker")}>
      <p className="font-display font-bold">{title ?? `A ${formatMoney(fees.baseMinor)} session`}</p>
      <dl className="mt-4 space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <dt>Session price, set by the expert</dt>
          <dd className="font-bold">{formatMoney(fees.baseMinor)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt>AfterClass service fee ({formatBps(fees.rates.buyerFeeBps)})</dt>
          <dd className="font-bold">{formatMoney(fees.buyerFeeMinor)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t-[1.5px] border-ink pt-3 text-lg">
          <dt className="font-bold">{buyerLabel}</dt>
          <dd className="font-display font-bold">{formatMoney(fees.totalMinor)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 text-muted-ink">
          <dt>Commission from the expert ({formatBps(fees.rates.talentFeeBps)})</dt>
          <dd className="font-bold text-ink">−{formatMoney(fees.talentFeeMinor)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt>The expert receives</dt>
          <dd className="font-bold">{formatMoney(fees.talentNetMinor)}</dd>
        </div>
      </dl>
      {footnote ? <p className="mt-4 text-sm text-muted-ink">{footnote}</p> : null}
    </div>
  );
}

/** Shown while a data-driven section streams in. */
export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="skeleton h-56" />
      ))}
    </div>
  );
}

/** The unmissable banner on every policy page. */
export function DraftBanner({ version }: { version: string }) {
  return (
    <div role="note" className="border-b-[1.5px] border-ink bg-[#FFE9A8]">
      <div className="mx-auto max-w-content px-5 py-4 sm:px-8">
        <p className="font-display text-lg font-bold">
          Draft template — not yet reviewed by qualified legal professionals. Not legal advice and not yet in force.
        </p>
        <p className="mt-1 text-[0.9375rem]">
          Version <code className="font-bold">{version}</code>. This text describes how AfterClass is designed to work today so that it can be reviewed. It will change before any public launch.
        </p>
      </div>
    </div>
  );
}
