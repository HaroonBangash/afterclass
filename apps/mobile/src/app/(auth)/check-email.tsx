import { router, useLocalSearchParams } from "expo-router";
import { Banner, Button, Doodle, Screen, Stack, Txt } from "@/components/ui";

export default function CheckEmail() {
  const { email, reset } = useLocalSearchParams<{ email?: string; reset?: string }>();
  const isReset = reset === "1";
  return (
    <Screen>
      <Stack gap={4} style={{ alignItems: "center", paddingTop: 24 }}>
        <Doodle name="bubble" size={120} />
        <Txt variant="title" center accessibilityRole="header">
          Check your inbox
        </Txt>
        <Txt muted center>
          {isReset
            ? `If an account exists for ${email ?? "that address"}, we have sent a link to choose a new password. It works once and expires in an hour.`
            : `We have sent a confirmation link to ${email ?? "your email address"}. Confirm it to post requests, join discussions and book sessions.`}
        </Txt>
      </Stack>
      {!isReset ? (
        <Banner tone="info" title="You can sign in straight away">
          Until your email is confirmed you can look around, but you cannot post, propose or book.
        </Banner>
      ) : null}
      <Button label="Go to sign in" onPress={() => router.replace("/sign-in")} sticker />
    </Screen>
  );
}
