/**
 * AfterClass design tokens — "Aurora" theme (owner decision, 12 December 2026; see
 * docs/DECISION_REGISTER.md D-040). A dark theme drawn from a northern-lights photograph:
 * night-sky surfaces, aurora green for action, deep teal, ocean blue and violet tints.
 *
 * One source for the web (CSS variables / Tailwind theme in tokens.css) and
 * mobile (React Native styles). A test keeps tokens.css in step with this file.
 *
 * The token NAMES are slots kept from the original light theme so that every screen
 * follows a palette change. Read them by role, not by the colour in the name:
 *  - `grape`    primary action colour (aurora green). Carries `white` text.
 *  - `white`    the raised surface (cards, inputs) and the text colour on primary. A deep navy.
 *  - `canvas`   page background (night sky).
 *  - `ink`      text and outlines (pale mint).
 *  - `lime`, `peach`, `blue`, `lavender`  tinted surfaces (emerald, violet, ocean, slate).
 *               They always carry `ink` text.
 *
 * Colour rules:
 *  - Colour never carries meaning alone: every status also has a label or icon.
 *  - All text/background pairs below meet WCAG 2.2 AA (4.5:1) — see the contrast test.
 */

export const palette = {
  grape: "#2EE694",
  lime: "#0B4A38",
  peach: "#3B2C7A",
  blue: "#0E3F5E",
  canvas: "#060D17",
  ink: "#EAFFF6",
  lavender: "#15293A",
  mutedInk: "#9FB9B2",
} as const;

/** Derived tones. Each exists for a specific accessibility or interaction reason. */
export const derived = {
  /** Hover/pressed primary, and primary-coloured text on tinted surfaces: a lighter mint for extra contrast. */
  grapeDeep: "#8CFFC6",
  /** Quiet wash for selected rows and soft callouts. */
  grapeWash: "#0F2230",
  white: "#0D1B29",
  /** Aurora-teal band for the few full-width feature blocks (footer, calls to action). Carries `white` (navy) text. */
  band: "#2FDDB5",
  /** Hairline borders on white and canvas. */
  line: "#1F3445",
  /** Stronger border for inputs (3:1 against white for non-text contrast). */
  lineStrong: "#5F8394",
  limeSoft: "#0B3A2E",
  peachSoft: "#251C4D",
  blueSoft: "#0B2C42",
  /** Status text colours, each ≥ 4.5:1 on its soft background and on white. */
  successInk: "#6DF2A8",
  warningInk: "#FFD479",
  warningSoft: "#3A2C0A",
  dangerInk: "#FF9A9A",
  dangerSoft: "#401A20",
  infoInk: "#8FD8FF",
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
  warning: { background: colors.warningSoft, text: colors.warningInk, border: "#6B5417" },
  danger: { background: colors.dangerSoft, text: colors.dangerInk, border: "#7A2E36" },
};

/** Avatar backgrounds, indexed by the account's `avatar_hue` (0–5). All carry ink text. */
export const avatarHues = [colors.lavender, colors.lime, colors.peach, colors.blue, "#5A4A12", "#1D4B5C"] as const;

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
 * The one "sticker" shadow in the system: a flat offset in aurora teal, no blur. Used on
 * primary calls to action and hero stickers only — never as general elevation.
 */
export const sticker = { offsetX: 3, offsetY: 3, color: "#2FDDB5" } as const;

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
