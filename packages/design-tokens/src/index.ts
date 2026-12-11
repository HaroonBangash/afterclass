/**
 * AfterClass design tokens — "Glass" theme (owner decision D-041, 12 December 2026, a trial that
 * replaces the dark Aurora theme D-040). Light and vibrant: a pale mint canvas, frosted-glass
 * surfaces on the web, and deep animated green bands where the dark sections used to be.
 *
 * One source for the web (CSS variables / Tailwind theme in tokens.css) and
 * mobile (React Native styles). A test keeps tokens.css in step with this file.
 *
 * Token NAMES are historical slots; read them by role:
 *  - `grape`    primary action (forest green). Carries `white` text.
 *  - `white`    raised surface (rendered as frosted glass on the web) and text on primary.
 *  - `canvas`   page background (pale mint).   `ink`  text and outlines (deep forest).
 *  - `lime`, `peach`, `blue`, `lavender`  tinted surfaces (spring green, apricot, sky, sage).
 *               They always carry `ink` text.
 *  - `band`     base colour of the deep green feature bands. Carries `white` text.
 *
 * Colour rules:
 *  - Colour never carries meaning alone: every status also has a label or icon.
 *  - All text/background pairs below meet WCAG 2.2 AA (4.5:1) — see the contrast test.
 */

export const palette = {
  grape: "#11733A",
  lime: "#D4F4BF",
  peach: "#FFE2CF",
  blue: "#D3EEF5",
  canvas: "#F2FAF4",
  ink: "#0D2B1D",
  lavender: "#E2F0E6",
  mutedInk: "#41604F",
} as const;

/** Derived tones. Each exists for a specific accessibility or interaction reason. */
export const derived = {
  /** Hover/pressed primary, and primary-coloured text on tinted surfaces: a lighter mint for extra contrast. */
  grapeDeep: "#0E6631",
  /** Quiet wash for selected rows and soft callouts. */
  grapeWash: "#E8F6EC",
  white: "#FFFFFF",
  /** Deep green base of the feature bands (footer, calls to action, hero). Carries `white` text. */
  band: "#0E4A2C",
  /** Hairline borders on white and canvas. */
  line: "#D2E6D8",
  /** Stronger border for inputs (3:1 against white for non-text contrast). */
  lineStrong: "#6E8D79",
  limeSoft: "#EDFAE3",
  peachSoft: "#FFF1E7",
  blueSoft: "#EAF7FA",
  /** Status text colours, each ≥ 4.5:1 on its soft background and on white. */
  successInk: "#146C36",
  warningInk: "#7A4A00",
  warningSoft: "#FFF3D6",
  dangerInk: "#B42330",
  dangerSoft: "#FDE8E6",
  infoInk: "#0E5470",
} as const;

export const colors = { ...palette, ...derived } as const;
export type ColorToken = keyof typeof colors;

/** Semantic roles. Interfaces should reach for these, not raw palette names. */
export const semantic = {
  background: colors.canvas,
  surface: colors.white,
  surfaceMuted: colors.lavender,
  text: colors.ink,
  textMuted: colors.mutedInk,
  textOnPrimary: colors.white,
  primary: colors.grape,
  primaryPressed: colors.grapeDeep,
  border: colors.line,
  borderStrong: colors.lineStrong,
  focusRing: colors.grapeDeep,
  /** Which accent belongs to which part of the ecosystem. */
  marketplace: colors.lime,
  community: colors.peach,
  learning: colors.blue,
  partners: colors.blue,
  talent: colors.lavender,
} as const;

export type StatusTone = "neutral" | "info" | "positive" | "warning" | "danger";

export const statusTones: Record<StatusTone, { background: string; text: string; border: string }> = {
  neutral: { background: colors.lavender, text: colors.ink, border: colors.lavender },
  info: { background: colors.blueSoft, text: colors.infoInk, border: colors.blue },
  positive: { background: colors.limeSoft, text: colors.successInk, border: colors.lime },
  warning: { background: colors.warningSoft, text: colors.warningInk, border: "#F2D08A" },
  danger: { background: colors.dangerSoft, text: colors.dangerInk, border: "#F3B9B2" },
};

/** Avatar backgrounds, indexed by the account's `avatar_hue` (0–5). All carry ink text. */
export const avatarHues = [colors.lavender, colors.lime, colors.peach, colors.blue, "#FFE9A8", "#C9F2D8"] as const;

export const fonts = {
  /** Headlines and the wordmark. */
  display: "Space Grotesk",
  /** Interface and body text. */
  body: "Plus Jakarta Sans",
  displayFallback: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  bodyFallback: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
} as const;

/** Type scale (UX-001 §06): size / line height in px. */
export const typeScale = {
  hero: { size: 56, line: 60, weight: 700, tracking: -1.5 },
  display: { size: 40, line: 46, weight: 700, tracking: -1 },
  title: { size: 28, line: 34, weight: 700, tracking: -0.5 },
  heading: { size: 20, line: 28, weight: 600, tracking: -0.2 },
  body: { size: 16, line: 24, weight: 400, tracking: 0 },
  bodyStrong: { size: 16, line: 24, weight: 600, tracking: 0 },
  small: { size: 14, line: 20, weight: 400, tracking: 0 },
  caption: { size: 12, line: 16, weight: 600, tracking: 0.4 },
} as const;

/** 4-point spacing scale. */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64, 20: 80 } as const;

/** Corners are confident but not pill-shaped; pills are reserved for status labels. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

export const layout = {
  /** Minimum touch target (WCAG 2.2 target size, and comfortable on phones). */
  touchTarget: 44,
  maxContentWidth: 1200,
  readingWidth: 680,
} as const;

/**
 * The "sticker" offset used by the mobile app on primary calls to action (the web uses a soft glow). Used on
 * primary calls to action and hero stickers only — never as general elevation.
 */
export const sticker = { offsetX: 3, offsetY: 3, color: "#0E6631" } as const;

export const motion = { fast: 120, base: 180, slow: 280, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" } as const;

/** WCAG relative luminance contrast ratio between two #RRGGBB colours. */
export function contrastRatio(foreground: string, background: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
    const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
