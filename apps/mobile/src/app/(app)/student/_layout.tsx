import { Tabs } from "expo-router/js-tabs";
import { useAuth } from "@/lib/auth";
import { HeaderBell, tabIcon, tabScreenOptions } from "@/lib/nav";

/** Student navigation: Home · Explore · Community · Inbox · Profile. */
export default function StudentTabs() {
  const { me } = useAuth();
  const unread = me?.unreadMessages ?? 0;
  return (
    <Tabs screenOptions={{ ...tabScreenOptions, headerRight: () => <HeaderBell /> }}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: tabIcon("home") }} />
      <Tabs.Screen name="explore" options={{ title: "Explore", tabBarIcon: tabIcon("search") }} />
      <Tabs.Screen name="community" options={{ title: "Community", tabBarIcon: tabIcon("users") }} />
      <Tabs.Screen name="inbox" options={{ title: "Inbox", tabBarIcon: tabIcon("message-circle"), tabBarBadge: unread > 0 ? unread : undefined }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: tabIcon("user") }} />
    </Tabs>
  );
}
