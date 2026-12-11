"use client";

import { useEffect, useRef } from "react";

/**
 * A living network of points drifting in depth and linking up when they come close — the
 * "everything connects" backdrop for the green hero bands. Decorative (aria-hidden).
 *
 * Cheap by design: one canvas, at most ~70 points, paused when off screen or in a background
 * tab, and a single still frame for visitors who ask for reduced motion.
 */
export function ParticleField({ className, density = 1 }: { className?: string; density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let points: Array<{ x: number; y: number; z: number; vx: number; vy: number }> = [];
    const pointer = { x: -9999, y: -9999 };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.round(Math.min(70, (width * height) / 16000) * density);
      points = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        z: 0.35 + Math.random() * 0.65, // depth: nearer points are bigger, brighter and faster
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
      }));
    };

    const draw = () => {
      context.clearRect(0, 0, width, height);
      for (const point of points) {
        if (!still) {
          point.x += point.vx * point.z;
          point.y += point.vy * point.z;
          if (point.x < -20) point.x = width + 20;
          if (point.x > width + 20) point.x = -20;
          if (point.y < -20) point.y = height + 20;
          if (point.y > height + 20) point.y = -20;
          // Points lean gently away from the pointer: the field reacts to you.
          const dx = point.x - pointer.x;
          const dy = point.y - pointer.y;
          const distance = Math.hypot(dx, dy);
          if (distance < 140 && distance > 0) {
            point.x += (dx / distance) * 0.6 * point.z;
            point.y += (dy / distance) * 0.6 * point.z;
          }
        }
      }
      for (let i = 0; i < points.length; i += 1) {
        const a = points[i]!;
        for (let j = i + 1; j < points.length; j += 1) {
          const b = points[j]!;
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          if (distance < 130) {
            context.strokeStyle = `rgba(190, 242, 160, ${(1 - distance / 130) * 0.32 * Math.min(a.z, b.z)})`;
            context.lineWidth = 1;
            context.beginPath();
            context.moveTo(a.x, a.y);
            context.lineTo(b.x, b.y);
            context.stroke();
          }
        }
      }
      for (const point of points) {
        context.fillStyle = `rgba(214, 250, 200, ${0.35 + point.z * 0.55})`;
        context.beginPath();
        context.arc(point.x, point.y, 1.2 + point.z * 2.2, 0, Math.PI * 2);
        context.fill();
      }
    };

    let frame = 0;
    let visible = true;
    const loop = () => {
      draw();
      frame = visible && !document.hidden && !still ? requestAnimationFrame(loop) : 0;
    };
    const start = () => {
      if (!frame) frame = requestAnimationFrame(loop);
    };

    resize();
    draw();
    const resizeObserver = new ResizeObserver(() => {
      resize();
      draw();
    });
    resizeObserver.observe(canvas);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible && !still) start();
    });
    visibility.observe(canvas);
    const onPointerMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = event.clientX - box.left;
      pointer.y = event.clientY - box.top;
    };
    const onVisibility = () => {
      if (!document.hidden && visible && !still) start();
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    if (!still) start();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      visibility.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [density]);

  return <canvas ref={ref} aria-hidden className={className ?? "pointer-events-none absolute inset-0 h-full w-full"} />;
}
