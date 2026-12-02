import { MINIMUM_AGE, ageOn } from "@afterclass/core";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Button, CheckRow, Chips, ErrorBanner, Field, Input, Row, Screen, Stack, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { webLink } from "@/lib/config";
import { useAction } from "@/lib/query";
import { colors } from "@/theme";

type Intent = "student" | "talent" | "partner";

const INTENTS: readonly { value: Intent; label: string }[] = [
  { value: "student", label: "I'm a student" },
  { value: "talent", label: "I want to teach" },
  { value: "partner", label: "I represent a business" },
];

const INTENT_NOTE: Record<Intent, string> = {
  student: "Join communities, find verified experts and post learning requests.",
  talent: "You will apply with evidence of your expertise. Nobody is shown as verified until our team has reviewed it.",
  partner: "After registering you can apply for a partner organisation workspace, which is reviewed before you can post or pay.",
};

const POLICIES: readonly { label: string; path: string }[] = [
  { label: "Terms of Service", path: "/terms" },
  { label: "Privacy Policy", path: "/privacy" },
  { label: "Academic Integrity Policy", path: "/academic-integrity" },
  { label: "Community Guidelines", path: "/community-guidelines" },
];

export default function Register() {
  const action = useAction();
  const [intent, setIntent] = useState<Intent>("student");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = async () => {
    const errors: Record<string, string> = {};
    const dob = `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(dob) && !Number.isNaN(Date.parse(`${dob}T00:00:00Z`)) && Number(year) > 1900;
    if (!validDate) errors.dateOfBirth = "Enter your date of birth as day, month and year.";
    else if (ageOn(dob) < MINIMUM_AGE) errors.dateOfBirth = `AfterClass is for adults aged ${MINIMUM_AGE} and over.`;
    if (displayName.trim().length < 2) errors.displayName = "Enter the name you would like others to see.";
    if (password.length < 12) errors.password = "Use at least 12 characters.";
    if (!accepted) errors.acceptPolicies = "You need to accept the policies to continue.";
    setLocal(errors);
    if (Object.keys(errors).length > 0) return;

    const ok = await action.run(() =>
      api.auth.register({ email: email.trim(), password, displayName: displayName.trim(), dateOfBirth: dob, roleIntent: intent, acceptPolicies: true, marketingConsent: marketing, analyticsConsent: false }),
    );
    if (ok) router.replace({ pathname: "/check-email", params: { email: email.trim() } });
  };

  const errors = { ...action.fields, ...local };

  return (
    <Screen>
      <Stack gap={2}>
        <Txt variant="title" accessibilityRole="header">
          Join AfterClass
        </Txt>
        <Txt muted>One account for everything. You can add another role later.</Txt>
      </Stack>
      <ErrorBanner error={action.error} />

      <Chips label="How will you mostly use AfterClass?" options={INTENTS} value={intent} onChange={(value) => setIntent(value ?? "student")} hint={INTENT_NOTE[intent]} />
      <Input label="Your name" value={displayName} onChangeText={setDisplayName} autoComplete="name" textContentType="name" error={errors.displayName} />
      <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={errors.email} />
      <Input
        label="Password"
        hint="At least 12 characters. A few unrelated words work well."
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors.password}
      />

      <Field label="Date of birth" hint={`AfterClass is currently for adults aged ${MINIMUM_AGE} and over. We check your age and do not store your date of birth.`} error={errors.dateOfBirth}>
        <Row gap={2}>
          <View style={styles.dobSmall}>
            <Input label="Day" value={day} onChangeText={(v) => setDay(v.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" placeholder="DD" maxLength={2} />
          </View>
          <View style={styles.dobSmall}>
            <Input label="Month" value={month} onChangeText={(v) => setMonth(v.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" placeholder="MM" maxLength={2} />
          </View>
          <View style={styles.dobLarge}>
            <Input label="Year" value={year} onChangeText={(v) => setYear(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" placeholder="YYYY" maxLength={4} />
          </View>
        </Row>
      </Field>

      <CheckRow label="I accept the AfterClass policies." checked={accepted} onChange={setAccepted} error={errors.acceptPolicies}>
        <View style={styles.policies}>
          {POLICIES.map((policy) => (
            <Pressable key={policy.path} accessibilityRole="link" accessibilityLabel={`Read the ${policy.label}`} onPress={() => void WebBrowser.openBrowserAsync(webLink(policy.path))} hitSlop={6} style={styles.policyLink}>
              <Txt variant="smallStrong" color={colors.grapeDeep} style={styles.underline}>
                {policy.label}
              </Txt>
            </Pressable>
          ))}
          <Txt variant="small" muted>
            These are draft policies pending legal review.
          </Txt>
        </View>
      </CheckRow>
      <CheckRow label="Send me occasional news and offers by email (optional). You can change this at any time." checked={marketing} onChange={setMarketing} />

      <Button label="Create account" loading={action.busy} onPress={() => void submit()} sticker />
      <Button label="I already have an account" variant="ghost" onPress={() => router.replace("/sign-in")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dobSmall: { flex: 1 },
  dobLarge: { flex: 1.4 },
  policies: { marginTop: 6, gap: 2 },
  policyLink: { minHeight: 32, justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
});
