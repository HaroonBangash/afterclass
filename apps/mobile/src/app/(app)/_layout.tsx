import * as Notifications from "expo-notifications";
import { Stack, router } from "expo-router";
import { useEffect } from "react";
import { toNativeRoute } from "@/lib/links";
import { stackScreenOptions } from "@/lib/nav";
import { linkFromNotification, pushSupported, registerForPush } from "@/lib/push";

// Notifications that arrive while the app is open are shown as a banner; content is generic by design.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export default function AppLayout() {
  useEffect(() => {
    // Refresh the push token quietly if permission was already given. The permission prompt itself
    // is only ever shown from Settings → Notifications, never on first launch.
    if (pushSupported()) void registerForPush({ prompt: false });
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const route = toNativeRoute(linkFromNotification(response));
      if (route) router.push(route);
      else router.push("/notifications");
    });
    return () => subscription.remove();
  }, []);

  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="student" options={{ headerShown: false }} />
      <Stack.Screen name="talent" options={{ headerShown: false }} />
      <Stack.Screen name="partner/[orgId]" options={{ headerShown: false }} />
    </Stack>
  );
}
