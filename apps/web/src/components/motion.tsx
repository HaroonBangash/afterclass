"use client";

import { useEffect } from "react";

/**
 * Pointer-driven effects (D-041, D-042). Mounted once in the root layout; renders nothing.
 *  - Glass spotlight: a soft light follows the mouse across frosted surfaces.
 *  - 3D tilt: elements marked `data-tilt` (with the `tilt` class) lean towards the pointer.
 * Scroll reveals are pure CSS (globals.css).
 * Only CSS custom properties are touched, and only after the page has finished loading, so
 * React's server-rendered markup is never changed during hydration.
 */
const GLASS = ".card, .card-ink, .glass, .bg-white.rounded-lg, .bg-white.rounded-xl, .bg-white.rounded-2xl";

export function Motion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let current: HTMLElement | null = null;
    let tilted: HTMLElement | null = null;
    const resetTilt = (element: HTMLElement | null) => {
      element?.style.removeProperty("--rx");
      element?.style.removeProperty("--ry");
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || frame || document.readyState !== "complete") return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const tilt = (event.target as Element | null)?.closest<HTMLElement>("[data-tilt]") ?? null;
        if (tilted && tilted !== tilt) resetTilt(tilted);
        tilted = tilt;
        if (tilt) {
          const area = tilt.getBoundingClientRect();
          const x = (event.clientX - area.left) / area.width - 0.5;
          const y = (event.clientY - area.top) / area.height - 0.5;
          tilt.style.setProperty("--ry", `${(x * 14).toFixed(2)}deg`);
          tilt.style.setProperty("--rx", `${(-y * 12).toFixed(2)}deg`);
        }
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
