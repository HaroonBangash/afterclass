/**
 * Mobile theme. Every value comes from @afterclass/design-tokens so the app and
 * the website cannot drift apart; this file only adapts tokens to React Native.
 */
import { Platform } from "react-native";
import { avatarHues, colors, layout, radius, semantic, space, statusTones, sticker, typeScale } from "@afterclass/design-tokens";
import type { TextStyle } from "react-native";

export { avatarHues, colors, layout, radius, semantic, space, statusTones, sticker };

/** Font family names as registered by expo-font in the root layout. */
export const fonts = {
  display: "SpaceGrotesk_700Bold",
  displaySemi: "SpaceGrotesk_600SemiBold",
  body: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semi: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
} as const;

/** Phone-sized type ramp derived from the shared scale (hero and display are scaled down for small screens). */
export const text = {
  display: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, letterSpacing: -0.8, color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, letterSpacing: typeScale.title.tracking, color: colors.ink },
  heading: { fontFamily: fonts.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: typeScale.heading.tracking, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: typeScale.body.size, lineHeight: typeScale.body.line, color: colors.ink },
  bodyStrong: { fontFamily: fonts.semi, fontSize: typeScale.body.size, lineHeight: typeScale.body.line, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: typeScale.small.size, lineHeight: typeScale.small.line, color: colors.ink },
  smallStrong: { fontFamily: fonts.semi, fontSize: typeScale.small.size, lineHeight: typeScale.small.line, color: colors.ink },
  caption: { fontFamily: fonts.semi, fontSize: typeScale.caption.size, lineHeight: typeScale.caption.line, letterSpacing: typeScale.caption.tracking, color: colors.mutedInk },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof text;

/** Which accent surface belongs to which part of the ecosystem. Always paired with ink text. */
export const accents = {
  grape: colors.grape,
  lime: colors.lime,
  peach: colors.peach,
  blue: colors.blue,
  lavender: colors.lavender,
} as const;
export type Accent = keyof typeof accents;

/**
 * Props that hide a purely decorative element from screen readers. Native uses the
 * platform props; the web build uses `aria-hidden` (the native props are not valid DOM attributes).
 */
export const decorative =
  Platform.OS === "web"
    ? ({ "aria-hidden": true } as const)
    : ({ accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const);
