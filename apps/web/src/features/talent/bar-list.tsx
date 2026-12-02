/**
 * An accessible bar list: every bar has its label and value as text, so the
 * chart reads the same with or without the visual. Used for ratings,
 * earnings by month and organisation spending.
 */
import { cx } from "@/lib/format";

export interface BarItem {
  label: string;
  value: number;
  /** How the value is written, e.g. "£120.00" or "3 reviews". */
  display: string;
  hint?: string;
}

export function BarList({ items, tone = "grape", caption }: { items: BarItem[]; tone?: "grape" | "lime" | "peach" | "blue"; caption: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  const fill = tone === "lime" ? "bg-lime" : tone === "peach" ? "bg-peach" : tone === "blue" ? "bg-blue" : "bg-grape";
  return (
    <ul aria-label={caption} className="space-y-3">
      {items.map((item) => (
        <li key={item.label}>
          <div className="flex items-baseline justify-between gap-3 text-[0.9375rem]">
            <span className="font-semibold">{item.label}</span>
            <span className="shrink-0 font-display font-bold">{item.display}</span>
          </div>
          <div aria-hidden className="mt-1 h-3 overflow-hidden rounded-sm border border-ink bg-white">
            <div className={cx("h-full", fill)} style={{ width: `${Math.round((item.value / max) * 100)}%` }} />
          </div>
          {item.hint ? <p className="mt-0.5 text-sm text-muted-ink">{item.hint}</p> : null}
        </li>
      ))}
    </ul>
  );
}
