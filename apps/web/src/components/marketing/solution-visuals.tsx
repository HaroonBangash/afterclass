import type { CSSProperties } from "react";
import type { ExampleVisual, SolutionCategory } from "@/content/solutions";

/**
 * Decorative, animated illustrations for AfterClass Solutions. Pure CSS motion (see the
 * "Solutions motion" block in globals.css); all of it stops for reduced motion. aria-hidden:
 * the same information is always given as text next to them.
 */

/** A ring of category tiles turning slowly in 3D around a glowing core. */
export function Orbit({ categories }: { categories: SolutionCategory[] }) {
  const step = 360 / categories.length;
  return (
    <div aria-hidden className="orbit-stage">
      <div className="orbit-core">
        <span className="font-display text-sm font-bold uppercase tracking-[0.18em]">End to end</span>
      </div>
      <div className="orbit-ring">
        {categories.map((category, index) => (
          <div key={category.id} className="orbit-item" style={{ "--angle": `${index * step}deg` } as CSSProperties}>
            <div className="orbit-tile">
              <span className="font-display text-xl font-bold">{category.glyph}</span>
              <span className="mt-1 text-[0.7rem] font-bold leading-tight">{category.name}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A small moving picture of the kind of result an example project produces. */
export function ExampleArt({ visual }: { visual: ExampleVisual }) {
  switch (visual) {
    case "dashboard":
      return (
        <div aria-hidden className="art art-dashboard">
          <div className="flex gap-1.5">
            <span className="art-kpi" />
            <span className="art-kpi" />
            <span className="art-kpi" />
          </div>
          <div className="mt-3 flex h-20 items-end gap-1.5">
            {[55, 80, 40, 95, 65, 85, 50, 75].map((height, index) => (
              <span key={index} className="art-bar" style={{ "--h": `${height}%`, animationDelay: `${index * 120}ms` } as CSSProperties} />
            ))}
          </div>
        </div>
      );
    case "code":
      return (
        <div aria-hidden className="art art-code">
          <div className="mb-2 flex gap-1.5">
            <span className="h-2 w-2 rounded-full bg-peach" />
            <span className="h-2 w-2 rounded-full bg-lime" />
            <span className="h-2 w-2 rounded-full bg-blue" />
          </div>
          {[78, 52, 88, 40, 66, 30].map((width, index) => (
            <span key={index} className="art-line" style={{ "--w": `${width}%`, animationDelay: `${index * 260}ms` } as CSSProperties} />
          ))}
        </div>
      );
    case "shield":
      return (
        <div aria-hidden className="art art-shield">
          <span className="art-ping" />
          <svg viewBox="0 0 64 72" className="relative h-20 w-auto">
            <path d="M32 4 58 14v20c0 17-11 29-26 34C17 63 6 51 6 34V14L32 4Z" fill="#D4F4BF" stroke="#0D2B1D" strokeWidth="3" />
            <path className="art-tick" d="m20 36 9 9 16-18" fill="none" stroke="#11733A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      );
    case "chart":
      return (
        <div aria-hidden className="art art-chart">
          <svg viewBox="0 0 160 80" className="h-24 w-full">
            {[20, 40, 60].map((y) => (
              <line key={y} x1="0" x2="160" y1={y} y2={y} stroke="#D2E6D8" strokeWidth="1" />
            ))}
            <polyline className="art-trace" points="0,66 22,58 44,62 66,40 88,46 110,24 132,30 160,10" fill="none" stroke="#11733A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            {[
              [22, 58],
              [66, 40],
              [110, 24],
              [160, 10],
            ].map(([x, y], index) => (
              <circle key={index} className="art-dot" cx={x} cy={y} r="4" fill="#FFE2CF" stroke="#0D2B1D" strokeWidth="1.5" style={{ animationDelay: `${600 + index * 300}ms` }} />
            ))}
          </svg>
        </div>
      );
    case "cube":
      return (
        <div aria-hidden className="art art-cube-stage">
          <div className="art-cube">
            {["front", "back", "right", "left", "top", "bottom"].map((face) => (
              <span key={face} className={`art-face art-${face}`} />
            ))}
          </div>
        </div>
      );
    case "flow":
      return (
        <div aria-hidden className="art art-flow">
          {["Plan", "Model", "Raise"].map((label, index) => (
            <div key={label} className="flex items-center gap-2">
              <span className="art-node" style={{ animationDelay: `${index * 500}ms` }}>
                {label}
              </span>
              {index < 2 ? <span className="art-link" style={{ animationDelay: `${index * 500 + 250}ms` }} /> : null}
            </div>
          ))}
        </div>
      );
  }
}
