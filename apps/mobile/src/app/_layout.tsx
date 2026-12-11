// Each weight is imported from its own entry so only the six files the design system uses are bundled.
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { SpaceGrotesk_600SemiBold } from "@expo-google-fonts/space-grotesk/600SemiBold";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Button, Doodle, Screen, Stack as VStack, Txt } from "@/components/ui";
import { AuthProvider, useAuth } from "@/lib/auth";
import { API_URL } from "@/lib/config";
import { colors } from "@/theme";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  // If the fonts cannot load the app still starts, with system fonts.
  if (!fontsLoaded && !fontError) return null;
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const { status, retry, signOut } = useAuth();

  useEffect(() => {
    if (status !== "loading") void SplashScreen.hideAsync();
  }, [status]);

  if (status === "loading") return null;

  if (status === "unreachable") {
    return (
      <Screen edges={["top", "bottom", "left", "right"]}>
        <VStack gap={4} style={{ alignItems: "center", paddingTop: 80 }}>
          <Doodle name="bubble" size={120} />
          <Txt variant="title" center>
            We cannot reach AfterClass
          </Txt>
          <Txt muted center>
            Check your connection and try again. You are still signed in on this device.
          </Txt>
          {__DEV__ ? (
            <Txt variant="small" muted center selectable>
              Trying {API_URL}
            </Txt>
          ) : null}
          <Button label="Try again" icon="refresh-cw" onPress={retry} sticker />
          <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
        </VStack>
      </Screen>
    );
  }

  const signedIn = status === "signedIn";
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Protected guard={!signedIn} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn} redirectTo="/welcome">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}
