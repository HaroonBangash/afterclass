import { router } from "expo-router";
import { useState } from "react";
import { Button, ErrorBanner, Input, Screen, Stack, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/query";

export default function SignIn() {
  const { signIn } = useAuth();
  const action = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <Screen>
      <Stack gap={2}>
        <Txt variant="title" accessibilityRole="header">
          Welcome back
        </Txt>
        <Txt muted>Sign in with the email address you registered with.</Txt>
      </Stack>
      {/* Staff accounts are web-only: the server answers 403 and its message is shown here. */}
      <ErrorBanner error={action.error} />
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        error={action.fields.email}
        returnKeyType="next"
      />
      <Input
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={action.fields.password}
        onSubmitEditing={() => void action.run(() => signIn(email, password))}
      />
      <Button label="Sign in" loading={action.busy} disabled={!email || !password} onPress={() => void action.run(() => signIn(email, password))} sticker />
      <Button label="Forgot your password?" variant="ghost" onPress={() => router.push("/forgot-password")} />
      <Button label="New here? Create an account" variant="ghost" onPress={() => router.replace("/register")} />
    </Screen>
  );
}
