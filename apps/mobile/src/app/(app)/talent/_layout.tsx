import { Tabs } from "expo-router/js-tabs";
import { useAuth } from "@/lib/auth";
import { HeaderBell, tabIcon, tabScreenOptions } from "@/lib/nav";

/** Talent navigation: Dashboard · Opportunities · Bookings · Inbox · Earnings. */
export default function TalentTabs() {
  const { me } = useAuth();
  const unread = me?.unreadMessages ?? 0;
  return (
    <Tabs screenOptions={{ ...tabScreenOptions, headerRight: () => <HeaderBell /> }}>
      <Tabs.Screen name="index" options={{ title: "Dashboard", tabBarIcon: tabIcon("grid") }} />
      <Tabs.Screen name="opportunities" options={{ title: "Opportunities", tabBarIcon: tabIcon("compass") }} />
      <Tabs.Screen name="bookings" options={{ title: "Bookings", tabBarIcon: tabIcon("calendar") }} />
      <Tabs.Screen name="inbox" options={{ title: "Inbox", tabBarIcon: tabIcon("message-circle"), tabBarBadge: unread > 0 ? unread : undefined }} />
      <Tabs.Screen name="earnings" options={{ title: "Earnings", tabBarIcon: tabIcon("credit-card") }} />
    </Tabs>
  );
}
