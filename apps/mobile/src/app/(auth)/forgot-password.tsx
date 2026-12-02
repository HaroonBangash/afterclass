import { router } from "expo-router";
import { useState } from "react";
import { Button, ErrorBanner, Input, Screen, Stack, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/query";

export default function ForgotPassword() {
  const action = useAction();
  const [email, setEmail] = useState("");

  const submit = async () => {
    const ok = await action.run(() => api.auth.forgotPassword(email.trim()));
    // The answer is the same whether or not the address is registered.
    if (ok) router.replace({ pathname: "/check-email", params: { email: email.trim(), reset: "1" } });
  };

  return (
    <Screen>
      <Stack gap={2}>
        <Txt variant="title" accessibilityRole="header">
          Reset your password
        </Txt>
        <Txt muted>Enter your email address and we will send you a link to choose a new password. The link opens the AfterClass website.</Txt>
      </Stack>
      <ErrorBanner error={action.error} />
      <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" error={action.fields.email} onSubmitEditing={() => void submit()} />
      <Button label="Send reset link" loading={action.busy} disabled={!email} onPress={() => void submit()} sticker />
    </Screen>
  );
}
