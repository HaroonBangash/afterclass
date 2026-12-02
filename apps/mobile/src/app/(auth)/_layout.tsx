import { Stack } from "expo-router";
import { useAuth } from "@/lib/auth";
import { stackScreenOptions } from "@/lib/nav";

export default function AuthLayout() {
  const { status } = useAuth();
  const needsCode = status === "mfa";
  return (
    <Stack screenOptions={{ ...stackScreenOptions, title: "" }}>
      {/* A signed-in-but-not-yet-verified session can only reach the code screen. */}
      <Stack.Protected guard={!needsCode} redirectTo="/mfa">
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="check-email" options={{ headerBackVisible: false }} />
      </Stack.Protected>
      <Stack.Protected guard={needsCode} redirectTo="/welcome">
        <Stack.Screen name="mfa" options={{ headerBackVisible: false }} />
      </Stack.Protected>
    </Stack>
  );
}
