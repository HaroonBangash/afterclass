/**
 * AfterClass brand marks and the illustration kit.
 *
 * The illustrations are original, flat, two-colour-plus-ink doodles drawn as
 * inline SVG: study objects and "better together" shapes. They are decorative
 * (aria-hidden) and never carry information on their own.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/format";

export function Logo({ href = "/", tone = "grape", className }: { href?: string | null; tone?: "grape" | "white"; className?: string }) {
  const mark = (
    <span className={cx("font-display text-[1.6rem] font-bold leading-none tracking-[-0.06em]", tone === "white" ? "text-white" : "text-grape", className)}>
      after<span className={tone === "white" ? "text-lime" : "text-ink"}>class</span>
      <span className={tone === "white" ? "text-lime" : "text-peach"}>.</span>
    </span>
  );
  if (href === null) return mark;
  return (
    <Link href={href} aria-label="AfterClass home" className="inline-flex rounded-sm no-underline">
      {mark}
    </Link>
  );
}

const INK = "#EAFFF6";

/** A rotated label that looks stuck onto the page. The brand's signature device; use one or two per view. */
export function Sticker({
  children,
  color = "lime",
  tilt = -4,
  className,
}: {
  children: ReactNode;
  color?: "lime" | "peach" | "blue" | "lavender" | "white" | "grape";
  tilt?: number;
  className?: string;
}) {
  const bg = {
    lime: "bg-lime text-ink",
    peach: "bg-peach text-ink",
    blue: "bg-blue text-ink",
    lavender: "bg-lavender text-ink",
    white: "bg-white text-ink",
    grape: "bg-grape text-white",
  }[color];
  return (
    <span
      className={cx("sticker inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-display text-sm font-bold", bg, className)}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      {children}
    </span>
  );
}

/** Eight-point spark. */
export function Spark({ className, fill = "#0B4A38" }: { className?: string; fill?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className={className}>
      <path
        d="M24 2 L28.5 17 L43 12 L33 24 L46 30 L31 31.5 L34 46 L24 35 L14 46 L17 31.5 L2 30 L15 24 L5 12 L19.5 17 Z"
        fill={fill}
        stroke={INK}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Two overlapping circles: "better together". */
export function Together({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 96 64" className={className}>
      <circle cx="34" cy="32" r="26" fill="#3B2C7A" stroke={INK} strokeWidth="2" />
      <circle cx="62" cy="32" r="26" fill="#0E3F5E" stroke={INK} strokeWidth="2" fillOpacity="0.92" />
      <path d="M48 10.6 a26 26 0 0 1 0 42.8 a26 26 0 0 1 0 -42.8 Z" fill="#0B4A38" stroke={INK} strokeWidth="2" />
    </svg>
  );
}

/** A stack of three books. */
export function Books({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 96 80" className={className}>
      <rect x="10" y="54" width="76" height="18" rx="3" fill="#2EE694" stroke={INK} strokeWidth="2" />
      <rect x="18" y="36" width="62" height="18" rx="3" fill="#0B4A38" stroke={INK} strokeWidth="2" transform="rotate(-3 49 45)" />
      <rect x="14" y="17" width="66" height="18" rx="3" fill="#3B2C7A" stroke={INK} strokeWidth="2" transform="rotate(4 47 26)" />
      <path d="M22 60 h18 M58 60 h16" stroke="#0D1B29" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M28 44 h22" stroke={INK} strokeWidth="2.5" strokeLinecap="round" transform="rotate(-3 49 45)" />
    </svg>
  );
}

/** Speech bubbles in conversation. */
export function Chat({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 96 80" className={className}>
      <path d="M8 12 h52 a6 6 0 0 1 6 6 v24 a6 6 0 0 1 -6 6 H30 l-12 11 v-11 H8 a6 6 0 0 1 -6 -6 V18 a6 6 0 0 1 6 -6 Z" fill="#0E3F5E" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M44 34 h44 a6 6 0 0 1 6 6 v20 a6 6 0 0 1 -6 6 h-8 v10 l-11 -10 H44 a6 6 0 0 1 -6 -6 V40 a6 6 0 0 1 6 -6 Z" fill="#0B4A38" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M14 26 h36 M14 35 h22" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="54" cy="50" r="2.6" fill={INK} />
      <circle cx="66" cy="50" r="2.6" fill={INK} />
      <circle cx="78" cy="50" r="2.6" fill={INK} />
    </svg>
  );
}

/** A lightbulb moment. */
export function Idea({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 72 96" className={className}>
      <path d="M36 8 a26 26 0 0 1 15 47 c-3 3 -4 6 -4 10 H25 c0 -4 -1 -7 -4 -10 A26 26 0 0 1 36 8 Z" fill="#0B4A38" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <rect x="24" y="66" width="24" height="9" rx="3" fill="#0D1B29" stroke={INK} strokeWidth="2" />
      <rect x="27" y="76" width="18" height="8" rx="3" fill="#2EE694" stroke={INK} strokeWidth="2" />
      <path d="M29 46 l7 -11 l7 11" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M36 35 v30" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** A laptop with a progress chart. */
export function Laptop({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 112 80" className={className}>
      <rect x="18" y="8" width="76" height="50" rx="5" fill="#0D1B29" stroke={INK} strokeWidth="2" />
      <rect x="25" y="15" width="62" height="36" rx="2" fill="#15293A" stroke={INK} strokeWidth="1.5" />
      <rect x="32" y="36" width="8" height="10" fill="#2EE694" stroke={INK} strokeWidth="1.5" />
      <rect x="44" y="30" width="8" height="16" fill="#3B2C7A" stroke={INK} strokeWidth="1.5" />
      <rect x="56" y="24" width="8" height="22" fill="#0B4A38" stroke={INK} strokeWidth="1.5" />
      <path d="M68 40 l5 -8 l5 4 l5 -10" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 62 h100 l-6 10 H12 Z" fill="#0E3F5E" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

/** A verified badge: a rosette with a tick. */
export function Rosette({ className, fill = "#0B4A38" }: { className?: string; fill?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" className={className}>
      <path
        d="M32 3 l6.5 5.5 l8.4 -1.2 l3.3 7.8 l7.8 3.3 l-1.2 8.4 L62 33 l-5.2 6.2 l1.2 8.4 l-7.8 3.3 l-3.3 7.8 l-8.4 -1.2 L32 63 l-6.5 -5.5 l-8.4 1.2 l-3.3 -7.8 l-7.8 -3.3 l1.2 -8.4 L2 33 l5.2 -6.2 l-1.2 -8.4 l7.8 -3.3 l3.3 -7.8 l8.4 1.2 Z"
        fill={fill}
        stroke={INK}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M21 33 l8 8 l14 -16" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A building: partner organisations. */
export function Building({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 88 80" className={className}>
      <rect x="10" y="22" width="40" height="52" fill="#0E3F5E" stroke={INK} strokeWidth="2" />
      <rect x="50" y="38" width="28" height="36" fill="#15293A" stroke={INK} strokeWidth="2" />
      <path d="M6 22 L30 6 L54 22 Z" fill="#2EE694" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <rect x="18" y="32" width="9" height="9" fill="#0D1B29" stroke={INK} strokeWidth="1.5" />
      <rect x="33" y="32" width="9" height="9" fill="#0B4A38" stroke={INK} strokeWidth="1.5" />
      <rect x="18" y="48" width="9" height="9" fill="#0B4A38" stroke={INK} strokeWidth="1.5" />
      <rect x="33" y="48" width="9" height="9" fill="#0D1B29" stroke={INK} strokeWidth="1.5" />
      <rect x="58" y="48" width="12" height="8" fill="#0D1B29" stroke={INK} strokeWidth="1.5" />
      <rect x="25" y="62" width="10" height="12" fill="#3B2C7A" stroke={INK} strokeWidth="1.5" />
      <path d="M2 74 h84" stroke={INK} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** A friendly face made of simple shapes. Used at most once per page. */
export function Smile({ className, fill = "#0B4A38" }: { className?: string; fill?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 80 80" className={className}>
      <circle cx="40" cy="40" r="36" fill={fill} stroke={INK} strokeWidth="2.5" />
      <circle cx="28" cy="33" r="4" fill={INK} />
      <circle cx="52" cy="33" r="4" fill={INK} />
      <path d="M24 47 q16 16 32 0" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/** A loose hand-drawn arrow pointing right and down. */
export function Arrow({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 96 64" className={className}>
      <path d="M6 12 C 30 4, 62 10, 76 44" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <path d="M62 40 L77 47 L84 32" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
