/**
 * Push notification registration.
 *
 * Remote push needs a real device and a development or production build: it is
 * not available in Expo Go on Android, on simulators, or on web. Every step is
 * guarded so an unsupported environment simply skips registration and never
 * crashes. Notification text is generic by design — the server never puts
 * private detail in it.
 */
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

export type PushOutcome = "registered" | "denied" | "unsupported" | "failed";

export function pushSupported(): boolean {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return false;
  if (!Device.isDevice) return false;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return false; // Expo Go
  return true;
}

export async function registerForPush(options: { prompt: boolean }): Promise<PushOutcome> {
  if (!pushSupported()) return "unsupported";
  try {
    if (Platform.OS === "android") {
      // eslint-disable-next-line import/namespace -- the enum is re-exported through a type barrel the import plugin cannot follow
      await Notifications.setNotificationChannelAsync("default", { name: "AfterClass", importance: Notifications.AndroidImportance.DEFAULT });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && options.prompt && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted) return "denied";
    const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
    const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    // Without an EAS project id, Expo push tokens cannot be issued. See apps/mobile/README.md.
    if (!projectId) return "unsupported";
    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.notifications.registerPushToken(token.data, Platform.OS === "ios" ? "ios" : "android");
    return "registered";
  } catch {
    return "failed";
  }
}

/** The web path carried by a tapped notification, if any. */
export function linkFromNotification(response: Notifications.NotificationResponse): string | null {
  const data = response.notification.request.content.data as { link?: unknown } | undefined;
  return typeof data?.link === "string" ? data.link : null;
}
