"use client";

import { useState } from "react";
import type { SolutionCategory } from "@/content/solutions";
import { cx } from "@/lib/format";

const ACCENT_BG: Record<SolutionCategory["accent"], string> = {
  lime: "bg-lime",
  blue: "bg-blue",
  peach: "bg-peach",
  lavender: "bg-lavender",
};

/**
 * Interactive catalogue of what specialists deliver. Choosing a category re-deals the cards with
 * a staggered 3D flip-in. Keyboard: the category buttons are a tab list (arrow keys move between them).
 */
export function ServiceExplorer({ categories }: { categories: SolutionCategory[] }) {
  const [active, setActive] = useState(categories[0]!.id);
  const current = categories.find((category) => category.id === active) ?? categories[0]!;

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + categories.length) % categories.length;
    setActive(categories[next]!.id);
    document.getElementById(`solution-tab-${categories[next]!.id}`)?.focus();
  };

  return (
    <div>
      <div role="tablist" aria-label="Kinds of project" className="flex flex-wrap gap-2.5">
        {categories.map((category, index) => {
          const selected = category.id === active;
          return (
            <button
              key={category.id}
              id={`solution-tab-${category.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="solution-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(category.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cx(
                "flex min-h-11 items-center gap-2 rounded-lg border px-4 py-2 text-[0.9375rem] font-bold transition-all duration-200",
                selected ? "border-transparent bg-grape text-white shadow-sticker" : "border-ink bg-white text-ink hover:-translate-y-0.5",
              )}
            >
              <span aria-hidden className={cx("grid h-7 min-w-7 place-items-center rounded-md px-1 font-display text-xs", selected ? "bg-white text-grape-deep" : ACCENT_BG[category.accent])}>
                {category.glyph}
              </span>
              {category.name}
            </button>
          );
        })}
      </div>

      <div id="solution-panel" role="tabpanel" aria-labelledby={`solution-tab-${current.id}`} className="mt-8">
        <p className="font-display text-xl font-bold">{current.tagline}</p>
        <ul key={current.id} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 [perspective:1200px]">
          {current.services.map((service, index) => (
            <li key={service.name} className="deal-in" style={{ animationDelay: `${index * 70}ms` }}>
              <div data-tilt className="tilt h-full rounded-xl border border-ink bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-lg font-bold leading-snug">{service.name}</h3>
                  <span aria-hidden className={cx("grid h-9 min-w-9 shrink-0 place-items-center rounded-lg px-1.5 font-display text-xs font-bold", ACCENT_BG[current.accent])}>
                    {current.glyph}
                  </span>
                </div>
                <p className="mt-2 text-muted-ink">{service.blurb}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Typical tools">
                  {service.tools.map((tool) => (
                    <li key={tool} className="rounded-md bg-lavender px-2 py-0.5 text-xs font-bold">
                      {tool}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
