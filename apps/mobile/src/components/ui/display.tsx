/** Display components: status, banners, avatars, list rows, money, and the loading / empty / error states every screen uses. */
import type { ApiError } from "@afterclass/api-client";
import { initials, type StatusTone } from "@afterclass/core";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import type { Query } from "@/lib/query";
import { avatarHues, colors, layout, radius, space, statusTones, decorative } from "@/theme";
import { Button, Icon, Row, Txt, type IconName } from "./core";

/* ───────────── Status ───────────── */

/** Status is never colour alone: the label always says what the state is. */
export function StatusPill({ label, tone = "neutral" }: { label: string; tone?: StatusTone }) {
  const palette = statusTones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.background, borderColor: palette.border }]} accessibilityLabel={`Status: ${label}`}>
      <Txt variant="caption" color={palette.text} numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

const BANNER_ICON: Record<StatusTone, IconName> = { neutral: "info", info: "info", positive: "check-circle", warning: "alert-triangle", danger: "alert-octagon" };

/**
 * True when children are only text (a string, a number, or a mix such as `Skills: {list}.`).
 * React Native throws if a bare string is rendered inside a View, so text must be wrapped.
 */
function isTextOnly(children: ReactNode): boolean {
  if (typeof children === "string" || typeof children === "number") return true;
  return Array.isArray(children) && children.length > 0 && children.every((child) => typeof child === "string" || typeof child === "number");
}

export function Banner({ tone = "info", title, children, action }: { tone?: StatusTone; title?: string; children?: ReactNode; action?: { label: string; onPress: () => void } }) {
  const palette = statusTones[tone];
  return (
    <View style={[styles.banner, { backgroundColor: palette.background, borderColor: palette.border }]} accessibilityRole={tone === "danger" ? "alert" : "summary"}>
      <Icon name={BANNER_ICON[tone]} size={20} color={palette.text} />
      <View style={styles.flexGap}>
        {title ? <Txt variant="bodyStrong" color={palette.text}>{title}</Txt> : null}
        {isTextOnly(children) ? (
          <Txt variant="small" color={palette.text}>
            {children}
          </Txt>
        ) : (
          children
        )}
        {action ? (
          <Pressable accessibilityRole="button" onPress={action.onPress} style={styles.bannerAction}>
            <Txt variant="smallStrong" color={palette.text} style={styles.underline}>
              {action.label}
            </Txt>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Shows an API error, including any screening guidance the server attached. */
export function ErrorBanner({ error }: { error: ApiError | null }) {
  if (!error) return null;
  const flags = error.screening?.flags ?? [];
  return (
    <Banner tone={error.code === "POLICY_REVIEW" ? "warning" : "danger"} title={error.message}>
      {flags.length > 0 ? (
        <View style={styles.flexGap}>
          {flags.map((flag) => (
            <Txt key={flag.rule} variant="small" color={statusTones.warning.text}>
              • {flag.guidance}
            </Txt>
          ))}
        </View>
      ) : null}
    </Banner>
  );
}

/* ───────────── Avatar ───────────── */

export function Avatar({ name, hue = 0, size = 44 }: { name: string; hue?: number; size?: number }) {
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: avatarHues[Math.abs(hue) % avatarHues.length] }]}
      {...decorative}
    >
      <Txt variant={size >= 56 ? "heading" : "smallStrong"}>{initials(name)}</Txt>
    </View>
  );
}

/* ───────────── Lists ───────────── */

export function SectionTitle({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <Row style={styles.sectionTitle}>
      <Txt variant="heading" accessibilityRole="header" style={styles.flex}>
        {title}
      </Txt>
      {action ? (
        <Pressable accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} hitSlop={10} style={styles.sectionAction}>
          <Txt variant="smallStrong" color={colors.grapeDeep}>
            {action.label}
          </Txt>
        </Pressable>
      ) : null}
    </Row>
  );
}

export function ListItem({
  title,
  subtitle,
  meta,
  icon,
  left,
  right,
  onPress,
  destructive,
}: {
  title: string;
  subtitle?: string | null;
  meta?: string | null;
  icon?: IconName;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
}) {
  const body = (
    <>
      {left ?? (icon ? <View style={styles.listIcon}><Icon name={icon} size={18} color={destructive ? colors.dangerInk : colors.ink} /></View> : null)}
      <View style={styles.flexGapSmall}>
        <Txt variant="bodyStrong" color={destructive ? colors.dangerInk : undefined} numberOfLines={2}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt variant="small" muted numberOfLines={3}>
            {subtitle}
          </Txt>
        ) : null}
        {meta ? <Txt variant="caption">{meta}</Txt> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-right" size={20} color={colors.mutedInk} /> : null)}
    </>
  );
  if (!onPress) return <View style={styles.listItem}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [styles.listItem, pressed && styles.pressed]}>
      {body}
    </Pressable>
  );
}

export function KeyValue({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={styles.keyValue}>
      <Txt variant="caption">{label.toUpperCase()}</Txt>
      <Txt variant="body" selectable>
        {value}
      </Txt>
    </View>
  );
}

/* ───────────── Money ───────────── */

export function MoneyRow({ label, amount, strong, hint }: { label: string; amount: string; strong?: boolean; hint?: string }) {
  return (
    <View>
      <Row style={styles.moneyRow}>
        <Txt variant={strong ? "bodyStrong" : "body"} style={styles.flex}>
          {label}
        </Txt>
        <Txt variant={strong ? "heading" : "body"}>{amount}</Txt>
      </Row>
      {hint ? (
        <Txt variant="small" muted>
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

/* ───────────── Doodles: small original illustrations for empty states ───────────── */

export type DoodleName = "spark" | "bubble" | "books" | "together" | "calendar";

export function Doodle({ name, size = 96 }: { name: DoodleName; size?: number }) {
  const ink = colors.ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" {...decorative}>
      {name === "spark" ? (
        <>
          <Circle cx="48" cy="48" r="34" fill={colors.lime} stroke={ink} strokeWidth="2.5" />
          <Path d="M48 24 L53 43 L72 48 L53 53 L48 72 L43 53 L24 48 L43 43 Z" fill={colors.white} stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
        </>
      ) : null}
      {name === "bubble" ? (
        <>
          <Path d="M14 22 h54 a8 8 0 0 1 8 8 v24 a8 8 0 0 1 -8 8 h-30 l-14 12 v-12 h-10 a8 8 0 0 1 -8 -8 v-24 a8 8 0 0 1 8 -8 z" fill={colors.peach} stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
          <Circle cx="30" cy="42" r="3.5" fill={ink} />
          <Circle cx="44" cy="42" r="3.5" fill={ink} />
          <Circle cx="58" cy="42" r="3.5" fill={ink} />
          <Circle cx="78" cy="70" r="8" fill={colors.lime} stroke={ink} strokeWidth="2.5" />
        </>
      ) : null}
      {name === "books" ? (
        <>
          <Rect x="16" y="58" width="64" height="14" rx="3" fill={colors.blue} stroke={ink} strokeWidth="2.5" />
          <Rect x="22" y="44" width="54" height="14" rx="3" fill={colors.lime} stroke={ink} strokeWidth="2.5" />
          <Rect x="28" y="30" width="44" height="14" rx="3" fill={colors.peach} stroke={ink} strokeWidth="2.5" />
          <Path d="M44 22 q6 -8 12 0" stroke={ink} strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </>
      ) : null}
      {name === "together" ? (
        <>
          <Circle cx="36" cy="48" r="24" fill={colors.lavender} stroke={ink} strokeWidth="2.5" />
          <Circle cx="60" cy="48" r="24" fill={colors.lime} stroke={ink} strokeWidth="2.5" fillOpacity="0.9" />
          <Path d="M40 54 q8 8 16 0" stroke={ink} strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <Circle cx="42" cy="42" r="2.5" fill={ink} />
          <Circle cx="54" cy="42" r="2.5" fill={ink} />
        </>
      ) : null}
      {name === "calendar" ? (
        <>
          <Rect x="16" y="22" width="64" height="56" rx="8" fill={colors.white} stroke={ink} strokeWidth="2.5" />
          <Rect x="16" y="22" width="64" height="16" rx="8" fill={colors.blue} stroke={ink} strokeWidth="2.5" />
          <Path d="M32 16 v12 M64 16 v12" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
          <Path d="M36 58 l8 8 l16 -18" stroke={colors.grape} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : null}
    </Svg>
  );
}

/* ───────────── Loading / empty / error ───────────── */

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <View style={styles.state} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size="large" color={colors.grape} />
      <Txt variant="small" muted>
        {label}
      </Txt>
    </View>
  );
}

export function EmptyState({ title, body, action, doodle = "spark" }: { title: string; body?: string; action?: { label: string; onPress: () => void }; doodle?: DoodleName }) {
  return (
    <View style={styles.state}>
      <Doodle name={doodle} />
      <Txt variant="heading" center>
        {title}
      </Txt>
      {body ? (
        <Txt variant="small" muted center style={styles.stateBody}>
          {body}
        </Txt>
      ) : null}
      {action ? <Button label={action.label} onPress={action.onPress} variant="secondary" compact /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const offline = error.code === "NETWORK";
  const hidden = error.code === "NOT_FOUND" || error.code === "FORBIDDEN";
  return (
    <View style={styles.state} accessibilityRole="alert">
      <View style={styles.errorIcon}>
        <Icon name={offline ? "wifi-off" : hidden ? "lock" : "alert-triangle"} size={26} color={colors.dangerInk} />
      </View>
      <Txt variant="heading" center>
        {offline ? "You are offline" : hidden ? "Not available" : "Something went wrong"}
      </Txt>
      <Txt variant="small" muted center style={styles.stateBody}>
        {hidden && error.code === "NOT_FOUND" ? "This does not exist, or it is not part of your workspace." : error.message}
      </Txt>
      {onRetry && !hidden ? <Button label="Try again" icon="refresh-cw" onPress={onRetry} variant="secondary" compact /> : null}
    </View>
  );
}

/**
 * Renders the right thing for a query's state. Screens pass only what to show
 * when data is present (and, for lists, when it is empty).
 */
export function QueryBoundary<T>({ query, children, isEmpty, empty, loadingLabel }: { query: Query<T>; children: (data: T) => ReactNode; isEmpty?: (data: T) => boolean; empty?: ReactNode; loadingLabel?: string }) {
  if (query.data === undefined) {
    if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refresh()} />;
    return <LoadingState label={loadingLabel} />;
  }
  if (isEmpty && empty && isEmpty(query.data)) return <>{empty}</>;
  return <>{children(query.data)}</>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexGap: { flex: 1, gap: space[1] },
  flexGapSmall: { flex: 1, gap: 2 },
  pill: { alignSelf: "flex-start", flexShrink: 1, maxWidth: "100%", paddingHorizontal: space[2], paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1 },
  banner: { flexDirection: "row", gap: space[3], padding: space[3], borderRadius: radius.md, borderWidth: 1, alignItems: "flex-start" },
  bannerAction: { minHeight: 32, justifyContent: "center", alignSelf: "flex-start" },
  underline: { textDecorationLine: "underline" },
  avatar: { alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.ink },
  sectionTitle: { marginTop: space[2], alignItems: "center" },
  sectionAction: { minHeight: layout.touchTarget, justifyContent: "center" },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: layout.touchTarget + 12,
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  listIcon: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.lavender, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.8 },
  keyValue: { gap: 2 },
  moneyRow: { justifyContent: "space-between", alignItems: "baseline", minHeight: 28 },
  state: { alignItems: "center", justifyContent: "center", gap: space[3], paddingVertical: space[10], paddingHorizontal: space[6] },
  stateBody: { maxWidth: 320 },
  errorIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.dangerSoft, alignItems: "center", justifyContent: "center" },
});
