/** Shared navigator styling and the header notification bell. */
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View, type ColorValue } from "react-native";
import { Icon, Txt, type IconName } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { colors, fonts, layout } from "@/theme";

export const stackScreenOptions = {
  headerStyle: { backgroundColor: colors.canvas },
  headerTitleStyle: { fontFamily: fonts.displaySemi, fontSize: 18, color: colors.ink },
  headerTintColor: colors.ink,
  headerShadowVisible: false,
  headerBackButtonDisplayMode: "minimal",
  contentStyle: { backgroundColor: colors.canvas },
} as const;

export const tabScreenOptions = {
  headerStyle: { backgroundColor: colors.canvas },
  headerTitleStyle: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  headerTitleAlign: "left",
  headerShadowVisible: false,
  tabBarActiveTintColor: colors.grape,
  tabBarInactiveTintColor: colors.mutedInk,
  tabBarItemStyle: { paddingHorizontal: 0 },
  // Five tabs share a narrow phone. The label shrinks a little to fit rather than being cut off
  // ("Community", "Opportunities").
  tabBarLabel: ({ color, children }: { color: ColorValue; children: string }) => (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.semi, fontSize: 11, color, textAlign: "center", width: "100%" }}>
      {children}
    </Text>
  ),
  tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.line },
  sceneStyle: { backgroundColor: colors.canvas },
} as const;

export function tabIcon(name: IconName) {
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Icon name={name} color={typeof color === "string" ? color : colors.mutedInk} size={size} />;
  }
  return TabIcon;
}

/** Notification centre shortcut with an unread badge, shown in every tab header. */
export function HeaderBell() {
  const { me } = useAuth();
  const unread = me?.unreadNotifications ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      onPress={() => router.push("/notifications")}
      style={styles.bell}
    >
      <Icon name="bell" size={22} />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Txt variant="caption" color={colors.white}>
            {unread > 9 ? "9+" : String(unread)}
          </Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: { width: layout.touchTarget, height: layout.touchTarget, alignItems: "center", justifyContent: "center", marginRight: 8 },
  badge: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.grape, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
});
