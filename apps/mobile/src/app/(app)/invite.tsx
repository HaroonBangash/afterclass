import { Stack, router, useLocalSearchParams } from "expo-router";
import { VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, Doodle, ErrorBanner, Screen, Stack as VStack, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useAction } from "@/lib/query";

/** Accepts a partner team invitation opened from the emailed link (afterclass://invite?token=…). */
export default function Invite() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const me = useMe();
  const { refresh, selectWorkspace } = useAuth();
  const action = useAction();

  const accept = async () => {
    if (!token) return;
    const result = await action.run(() => api.organisations.acceptInvitation(token));
    if (result) {
      await refresh();
      selectWorkspace({ kind: "partner", orgId: result.orgId });
      router.replace(`/partner/${result.orgId}`);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Team invitation" }} />
      <Screen>
        <VStack gap={4} style={{ alignItems: "center", paddingTop: 24 }}>
          <Doodle name="together" size={120} />
          <Txt variant="title" center accessibilityRole="header">
            Join a partner organisation
          </Txt>
          <Txt muted center>
            You are signed in as {me.session.email}. An invitation can only be accepted by the email address it was sent to, and it works once.
          </Txt>
        </VStack>
        <VerifyEmailBanner />
        <ErrorBanner error={action.error} />
        {!token ? (
          <Banner tone="warning" title="This link is incomplete">
            Open the invitation from the email you received.
          </Banner>
        ) : (
          <Button label="Accept invitation" loading={action.busy} onPress={() => void accept()} sticker />
        )}
        <Button label="Not now" variant="ghost" onPress={() => router.replace("/")} />
      </Screen>
    </>
  );
}
