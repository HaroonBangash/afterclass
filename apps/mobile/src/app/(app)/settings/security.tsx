import { Stack } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Banner, Button, Card, ErrorBanner, Input, QueryBoundary, Row, Screen, SectionTitle, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { ago } from "@/lib/format";
import { confirm, useAction, useQuery } from "@/lib/query";

/** Change password and manage the devices signed in to this account. */
export default function Security() {
  const me = useMe();
  const sessions = useQuery(() => api.auth.sessions(), []);
  const password = useAction();
  const revoke = useAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");

  const change = async () => {
    const ok = await password.run(() => api.auth.changePassword(current, next));
    if (ok) {
      setCurrent("");
      setNext("");
      await sessions.reload();
      Alert.alert("Password changed", "Your other devices have been signed out.");
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Password and devices" }} />
      <Screen refreshing={sessions.refreshing} onRefresh={() => void sessions.refresh()}>
        <SectionTitle title="Change password" />
        <ErrorBanner error={password.error} />
        <Input label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" error={password.fields.currentPassword} />
        <Input label="New password" hint="At least 12 characters." value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" error={password.fields.newPassword} />
        <Button label="Change password" loading={password.busy} disabled={!current || next.length < 12} onPress={() => void change()} />

        <SectionTitle title="Two-step verification" />
        <Banner tone={me.session.mfaEnrolled ? "positive" : "info"} title={me.session.mfaEnrolled ? "Two-step verification is on" : "Two-step verification is off"}>
          You can set up or remove an authenticator app from Settings on the AfterClass website.
        </Banner>

        <SectionTitle title="Signed-in devices" />
        <QueryBoundary query={sessions}>
          {(list) => (
            <>
              {list.map((session) => (
                <Card key={session.id}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Txt variant="bodyStrong" style={{ flex: 1 }}>
                      {session.device_label ?? (session.client === "mobile" ? "Mobile app" : "Web browser")}
                    </Txt>
                    {session.current ? <StatusPill label="This device" tone="positive" /> : null}
                  </Row>
                  <Txt variant="small" muted>
                    {session.client === "mobile" ? "Mobile app" : "Web"} · last active {ago(session.last_seen_at)} · signed in {ago(session.created_at)}
                  </Txt>
                  {!session.current ? (
                    <Button
                      label="Sign this device out"
                      variant="danger"
                      compact
                      loading={revoke.busy}
                      onPress={() =>
                        confirm("Sign this device out?", "It will need the password to sign in again.", "Sign out", () => {
                          void revoke.run(() => api.auth.revokeSession(session.id), { alertOnError: true }).then(() => sessions.reload());
                        }, true)
                      }
                    />
                  ) : null}
                </Card>
              ))}
            </>
          )}
        </QueryBoundary>
      </Screen>
    </>
  );
}
