import { Stack } from "expo-router";
import { useState } from "react";
import { Banner, Button, Card, ErrorBanner, Input, Screen, TextArea, Txt } from "@/components/ui";
import { api, clearToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirm, useAction } from "@/lib/query";

export default function DeleteAccount() {
  const { signOut } = useAuth();
  const action = useAction();
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");

  const submit = () =>
    confirm("Delete your account?", "Your profile, preferences and sign-in are erased immediately. This cannot be undone.", "Delete my account", () => {
      void action.run(() => api.me.deleteAccount({ password, reason: reason.trim() || undefined })).then(async (ok) => {
        if (ok) {
          await clearToken();
          await signOut();
        }
      });
    }, true);

  return (
    <>
      <Stack.Screen options={{ title: "Delete account" }} />
      <Screen>
        <Banner tone="danger" title="This is permanent">
          Your name, email, bio, preferences and sign-in are erased straight away.
        </Banner>
        <Card>
          <Txt variant="bodyStrong">What we keep, and why</Txt>
          <Txt variant="small">
            Completed bookings, invoices, payment records and audit entries are retained without your identifying details, because the law and fair dispute handling require it. Your community posts stay, shown as from a deleted member.
          </Txt>
          <Txt variant="bodyStrong">When we cannot delete yet</Txt>
          <Txt variant="small">If you have a booking in progress, an open dispute or refund, earnings not yet paid out, or you own an organisation with other team members, we will tell you what needs to finish first.</Txt>
        </Card>
        <ErrorBanner error={action.error} />
        <Input label="Confirm with your password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" error={action.fields.password} />
        <TextArea label="Why are you leaving? (optional)" value={reason} onChangeText={setReason} maxLength={500} />
        <Button label="Delete my account" variant="danger" loading={action.busy} disabled={!password} onPress={submit} />
      </Screen>
    </>
  );
}
