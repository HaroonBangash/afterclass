"use client";

import { useEffect } from "react";

/**
 * Pointer spotlight for frosted-glass cards (D-041). Mounted once in the root layout; renders nothing.
 * A soft light follows the mouse across glass surfaces. Scroll reveals are pure CSS (globals.css).
 * Only CSS custom properties are touched, and only after the page has finished loading, so
 * React's server-rendered markup is never changed during hydration.
 */
const GLASS = ".card, .card-ink, .glass, .bg-white.rounded-lg, .bg-white.rounded-xl, .bg-white.rounded-2xl";

export function Motion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let current: HTMLElement | null = null;
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || frame || document.readyState !== "complete") return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const target = (event.target as Element | null)?.closest<HTMLElement>(GLASS) ?? null;
        if (current && current !== target) {
          current.style.removeProperty("--mx");
          current.style.removeProperty("--my");
        }
        current = target;
        if (!target) return;
        const box = target.getBoundingClientRect();
        target.style.setProperty("--mx", `${event.clientX - box.left}px`);
        target.style.setProperty("--my", `${event.clientY - box.top}px`);
      });
    };
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
