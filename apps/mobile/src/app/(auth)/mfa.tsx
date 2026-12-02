import { useState } from "react";
import { Button, ErrorBanner, Input, Screen, Stack, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/query";

/** Second step for members who switched on two-step verification. */
export default function Mfa() {
  const { verifyMfa, signOut } = useAuth();
  const action = useAction();
  const [code, setCode] = useState("");

  return (
    <Screen>
      <Stack gap={2}>
        <Txt variant="title" accessibilityRole="header">
          Two-step verification
        </Txt>
        <Txt muted>Enter the 6-digit code from your authenticator app, or one of your recovery codes.</Txt>
      </Stack>
      <ErrorBanner error={action.error} />
      <Input
        label="Verification code"
        value={code}
        onChangeText={setCode}
        autoCapitalize="none"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        keyboardType="default"
        error={action.fields.code}
        onSubmitEditing={() => void action.run(() => verifyMfa(code))}
      />
      <Button label="Continue" loading={action.busy} disabled={code.trim().length < 6} onPress={() => void action.run(() => verifyMfa(code))} sticker />
      <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
    </Screen>
  );
}
