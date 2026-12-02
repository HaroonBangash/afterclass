import type { NotificationPreferenceView } from "@afterclass/api-client";
import { Stack } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Switch, View } from "react-native";
import { Banner, Button, Card, CheckRow, QueryBoundary, Row, Screen, SectionTitle, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { pushSupported, registerForPush } from "@/lib/push";
import { useAction, useQuery } from "@/lib/query";
import { colors } from "@/theme";

/** Notification channels per category, push permission, and marketing/analytics consent (kept separate, AUTH-04). */
export default function Preferences() {
  const query = useQuery(() => api.me.notificationPreferences(), [], { refetchOnFocus: false });
  return (
    <>
      <Stack.Screen options={{ title: "Notifications and consent" }} />
      <QueryBoundary query={query}>{(initial) => <PreferencesForm initial={initial} />}</QueryBoundary>
    </>
  );
}

function PreferencesForm({ initial }: { initial: NotificationPreferenceView[] }) {
  const { profile } = useMe();
  const { refresh } = useAuth();
  const action = useAction();
  const [prefs, setPrefs] = useState<NotificationPreferenceView[]>(initial);
  const [marketing, setMarketing] = useState(profile.marketing_consent);
  const [analytics, setAnalytics] = useState(profile.analytics_consent);
  const [pushMessage, setPushMessage] = useState<string | null>(null);

  const set = (category: string, channel: "inApp" | "email" | "push", value: boolean) =>
    setPrefs((current) => current.map((p) => (p.category === category ? { ...p, [channel]: value } : p)));

  const save = async () => {
    const ok = await action.run(
      async () => {
        await api.me.setNotificationPreferences(prefs.map(({ category, inApp, email, push }) => ({ category, inApp, email, push })));
        await api.me.setConsent({ marketingConsent: marketing, analyticsConsent: analytics });
        return true;
      },
      { alertOnError: true },
    );
    if (ok) {
      await refresh();
      Alert.alert("Saved", "Your preferences have been updated.");
    }
  };

  const enablePush = async () => {
    const outcome = await registerForPush({ prompt: true });
    setPushMessage(
      outcome === "registered"
        ? "Push notifications are on for this device."
        : outcome === "denied"
          ? "Notifications are switched off for AfterClass in your device settings."
          : outcome === "unsupported"
            ? "Push notifications need the installed app on a real device. They are not available in this build."
            : "We could not register this device. Please try again later.",
    );
  };

  return (
          <Screen footer={<Button label="Save preferences" loading={action.busy} onPress={() => void save()} sticker />}>
            <SectionTitle title="Push notifications" />
            <Card>
              <Txt variant="small">Push notifications never contain private details: they tell you something happened and link you back into the app.</Txt>
              <Button label={pushSupported() ? "Turn on for this device" : "Not available in this build"} variant="secondary" compact disabled={!pushSupported()} onPress={() => void enablePush()} />
              {pushMessage ? <Txt variant="small">{pushMessage}</Txt> : null}
            </Card>

            <SectionTitle title="What to tell me about" />
            {prefs.map((pref) => (
              <Card key={pref.category}>
                <Txt variant="bodyStrong">{pref.label}</Txt>
                <Txt variant="small" muted>
                  {pref.description}
                </Txt>
                {pref.mandatory ? (
                  <Txt variant="small" muted>
                    Security and account notices are always sent in the app and by email.
                  </Txt>
                ) : null}
                <Toggle label="In the app" value={pref.inApp} disabled={pref.mandatory} onChange={(v) => set(pref.category, "inApp", v)} />
                <Toggle label="Email" value={pref.email} disabled={pref.mandatory} onChange={(v) => set(pref.category, "email", v)} />
                <Toggle label="Push" value={pref.push} onChange={(v) => set(pref.category, "push", v)} />
              </Card>
            ))}

            <SectionTitle title="Consent" />
            <Banner tone="info">Marketing and analytics are optional and separate from the notices we must send you about your account and bookings.</Banner>
            <CheckRow label="Send me occasional news and offers by email." checked={marketing} onChange={setMarketing} />
            <CheckRow label="Allow privacy-respecting usage analytics to help improve AfterClass. No message or file content is ever included." checked={analytics} onChange={setAnalytics} />
          </Screen>
  );
}

function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <Row style={styles.toggle}>
      <Txt style={styles.flex}>{label}</Txt>
      <View>
        <Switch accessibilityLabel={label} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.grape, false: colors.line }} thumbColor={colors.white} />
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  toggle: { minHeight: 44, justifyContent: "space-between" },
});
