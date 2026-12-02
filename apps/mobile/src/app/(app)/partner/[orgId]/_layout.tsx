import { Tabs } from "expo-router/js-tabs";
import { HeaderBell, tabIcon, tabScreenOptions } from "@/lib/nav";

/** Partner navigation, scoped to one organisation: Dashboard · Requests · Talent · Bookings · Account. */
export default function PartnerTabs() {
  return (
    <Tabs screenOptions={{ ...tabScreenOptions, headerRight: () => <HeaderBell /> }}>
      <Tabs.Screen name="index" options={{ title: "Dashboard", tabBarIcon: tabIcon("grid") }} />
      <Tabs.Screen name="requests" options={{ title: "Requests", tabBarIcon: tabIcon("file-text") }} />
      <Tabs.Screen name="talent" options={{ title: "Talent", tabBarIcon: tabIcon("award") }} />
      <Tabs.Screen name="bookings" options={{ title: "Bookings", tabBarIcon: tabIcon("calendar") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: tabIcon("briefcase") }} />
    </Tabs>
  );
}
