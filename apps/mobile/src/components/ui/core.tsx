/**
 * Core building blocks: text, buttons, screens, cards.
 * Everything here is styled from the shared design tokens (see src/theme.ts).
 */
import Feather from "@expo/vector-icons/Feather";
import { BottomTabBarHeightContext } from "expo-router/js-tabs";
import { use, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { accents, colors, layout, radius, space, sticker, text, type Accent, type TextVariant } from "@/theme";

export type IconName = ComponentProps<typeof Feather>["name"];

export function Icon({ name, size = 20, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Feather name={name} size={size} color={color} />;
}

/* ───────────── Text ───────────── */

export interface TxtProps extends TextProps {
  variant?: TextVariant;
  muted?: boolean;
  color?: string;
  center?: boolean;
}

/** All text goes through here so font families, sizes and dynamic-type limits stay consistent. */
export function Txt({ variant = "body", muted, color, center, style, ...rest }: TxtProps) {
  const override: TextStyle = {
    ...(muted ? { color: colors.mutedInk } : null),
    ...(color ? { color } : null),
    ...(center ? { textAlign: "center" as const } : null),
  };
  return <Text maxFontSizeMultiplier={1.6} {...rest} style={[text[variant], override, style]} />;
}

/* ───────────── Button ───────────── */

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "lime";
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  /** The flat ink "sticker" offset. Reserved for the one primary call to action on a screen. */
  sticker?: boolean;
  compact?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

const BUTTON_COLORS = {
  primary: { background: colors.grape, pressed: colors.grapeDeep, text: colors.white, border: colors.grape },
  secondary: { background: colors.white, pressed: colors.grapeWash, text: colors.ink, border: colors.ink },
  ghost: { background: "transparent", pressed: colors.grapeWash, text: colors.grapeDeep, border: "transparent" },
  danger: { background: colors.white, pressed: colors.dangerSoft, text: colors.dangerInk, border: colors.dangerInk },
  lime: { background: colors.lime, pressed: "#0E5A45", text: colors.ink, border: colors.ink },
} as const;

export function Button({ label, onPress, variant = "primary", loading, disabled, icon, sticker: withSticker, compact, accessibilityHint, style }: ButtonProps) {
  const palette = BUTTON_COLORS[variant];
  const inactive = disabled || loading;
  const button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: pressed ? palette.pressed : palette.background, borderColor: palette.border, opacity: inactive ? 0.55 : 1 },
        withSticker && pressed ? { transform: [{ translateX: 2 }, { translateY: 2 }] } : null,
        !withSticker && style,
      ]}
    >
      {loading ? <ActivityIndicator color={palette.text} /> : icon ? <Icon name={icon} size={18} color={palette.text} /> : null}
      <Txt variant={compact ? "smallStrong" : "bodyStrong"} color={palette.text} numberOfLines={2} style={styles.buttonLabel}>
        {label}
      </Txt>
    </Pressable>
  );
  if (!withSticker) return button;
  return (
    <View style={[styles.stickerWrap, style]}>
      <View style={styles.stickerShadow} />
      {button}
    </View>
  );
}

/* ───────────── Screen ───────────── */

export interface ScreenProps {
  children: ReactNode;
  /** Wrap content in a ScrollView (default). Turn off for screens that own a FlatList. */
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  padded?: boolean;
  /** Pinned below the content, above the home indicator. */
  footer?: ReactNode;
  edges?: readonly Edge[];
  background?: string;
  contentStyle?: StyleProp<ViewStyle>;
}

export function Screen({ children, scroll = true, onRefresh, refreshing = false, padded = true, footer, edges, background = colors.canvas, contentStyle }: ScreenProps) {
  // Inside a tab navigator the tab bar already sits above the home indicator, so no bottom inset is added.
  const insideTabs = use(BottomTabBarHeightContext) !== undefined;
  const safeEdges: readonly Edge[] = edges ?? (insideTabs ? ["left", "right"] : ["left", "right", "bottom"]);
  const content = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[padded && styles.padded, styles.scrollContent, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.grape} colors={[colors.grape]} /> : undefined}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, padded && styles.padded, contentStyle]}>{children}</View>
  );
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: background }]} edges={safeEdges}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}>
        {content}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Vertical stack with a consistent gap. */
export function Stack({ children, gap = 4, style }: { children: ReactNode; gap?: keyof typeof space; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap: space[gap] }, style]}>{children}</View>;
}

/**
 * A horizontal group. `spread` pushes the first and last child to opposite edges (a title with a
 * status pill, a label with an amount) and lets the last one drop to its own line on a narrow
 * screen instead of running off the edge.
 */
export function Row({ children, gap = 2, style, wrap, spread, ...rest }: { children: ReactNode; gap?: keyof typeof space; style?: StyleProp<ViewStyle>; wrap?: boolean; spread?: boolean } & Pick<ViewProps, "accessibilityRole" | "accessibilityLabel">) {
  return (
    <View {...rest} style={[styles.row, { gap: space[gap] }, wrap && styles.wrap, spread && styles.spread, style]}>
      {children}
    </View>
  );
}

/* ───────────── Card ───────────── */

export interface CardProps {
  children: ReactNode;
  /** A brand accent surface (ink text on colour) instead of white. */
  accent?: Accent | "wash";
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  /** Ink outline, for feature cards. */
  outlined?: boolean;
}

export function Card({ children, accent, onPress, accessibilityLabel, style, outlined }: CardProps) {
  const background = accent === "wash" ? colors.grapeWash : accent ? accents[accent] : colors.white;
  const base: StyleProp<ViewStyle> = [styles.card, { backgroundColor: background, borderColor: outlined ? colors.ink : accent ? background : colors.line }, outlined && styles.cardOutlined, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [base, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: space[4] },
  scrollContent: { paddingTop: space[4], paddingBottom: space[10], gap: space[4] },
  footer: { paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[3], borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.canvas, gap: space[2] },
  row: { flexDirection: "row", alignItems: "center" },
  wrap: { flexWrap: "wrap" },
  spread: { justifyContent: "space-between", flexWrap: "wrap", rowGap: space[1] },
  button: {
    minHeight: layout.touchTarget + 4,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: space[5],
    paddingVertical: space[3],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
  },
  buttonCompact: { minHeight: layout.touchTarget, paddingHorizontal: space[4], paddingVertical: space[2] },
  buttonLabel: { textAlign: "center", flexShrink: 1 },
  stickerWrap: { paddingRight: sticker.offsetX, paddingBottom: sticker.offsetY },
  stickerShadow: { position: "absolute", left: sticker.offsetX, top: sticker.offsetY, right: 0, bottom: 0, backgroundColor: sticker.color, borderRadius: radius.md },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space[4], gap: space[2] },
  cardOutlined: { borderWidth: 1.5 },
  pressed: { opacity: 0.85 },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: space[1] },
});
