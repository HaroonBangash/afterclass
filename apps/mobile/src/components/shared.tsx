/** Feature pieces shared by several screens. */
import type { ReportBody } from "@afterclass/api-client";
import { REPORT_REASONS, SUBJECT_CATEGORIES, formatBps, type ReportReason } from "@afterclass/core";
import { useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { money } from "@/lib/format";
import { useAction } from "@/lib/query";
import { colors, radius, space } from "@/theme";
import { Banner, Button, Card, Chips, Divider, ErrorBanner, Field, Input, MoneyRow, Txt } from "./ui";

/* ───────────── Email verification ───────────── */

/** Shown wherever an unverified account would otherwise hit a wall (AUTH-01). */
export function VerifyEmailBanner() {
  const { me, refresh } = useAuth();
  const action = useAction();
  const [sent, setSent] = useState(false);
  if (!me || me.session.emailVerified) return null;
  return (
    <Banner tone="warning" title="Confirm your email to take part">
      <Txt variant="small" color={colors.warningInk}>
        We sent a link to {me.session.email}. Until you confirm it you can look around, but you cannot post, propose or book.
      </Txt>
      {sent ? (
        <Txt variant="smallStrong" color={colors.warningInk}>
          Sent. Check your inbox, then tap “I have confirmed”.
        </Txt>
      ) : null}
      <View style={styles.bannerActions}>
        <Button
          label="Send the link again"
          variant="secondary"
          compact
          loading={action.busy}
          onPress={() =>
            void action
              .run(() => api.auth.resendVerification(), { alertOnError: true })
              .then((ok) => {
                if (ok) setSent(true);
              })
          }
        />
        <Button label="I have confirmed" variant="ghost" compact onPress={() => void refresh()} />
      </View>
    </Banner>
  );
}

/* ───────────── Reporting ───────────── */

/**
 * `const report = useReport(); … report.open("post", id); … {report.element}`.
 * A report always reaches a human moderator; the reporter is told it was received.
 */
export function useReport() {
  const [target, setTarget] = useState<Pick<ReportBody, "objectType" | "objectId"> | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const action = useAction();

  const close = () => {
    setTarget(null);
    setReason(null);
    setDetail("");
    action.clear();
  };

  const submit = async () => {
    if (!target || !reason) return;
    const result = await action.run(() => api.community.report({ ...target, reason, detail: detail.trim() || undefined }));
    if (result) {
      close();
      Alert.alert("Thank you", "Your report has gone to our moderators. They review every report against the Community Guidelines.");
    }
  };

  const element = (
    <Modal visible={target !== null} animationType="slide" transparent onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            <Txt variant="title" accessibilityRole="header">
              Report this
            </Txt>
            <Txt variant="small" muted>
              Reports are confidential. The person you report is not told who reported them.
            </Txt>
            <ErrorBanner error={action.error} />
            <Chips label="What is wrong?" options={REPORT_REASONS} value={reason} onChange={setReason} />
            <Input label="Anything else we should know? (optional)" value={detail} onChangeText={setDetail} multiline maxLength={1000} />
            <Button label="Send report" loading={action.busy} disabled={!reason} onPress={() => void submit()} />
            <Button label="Cancel" variant="ghost" onPress={close} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );

  return { open: (objectType: ReportBody["objectType"], objectId: string) => setTarget({ objectType, objectId }), element };
}

/* ───────────── Fees ───────────── */

/** What the buyer pays, itemised before any commitment (STU-03, PAY-01). */
export interface BuyerFees {
  baseMinor: number;
  buyerFeeMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  rates: { buyerFeeBps: number };
}

export function BuyerFeeSummary({ fees, simulated = true }: { fees: BuyerFees; simulated?: boolean }) {
  return (
    <Card>
      <MoneyRow label="Session price" amount={money(fees.baseMinor, fees.currency)} />
      <MoneyRow label={`AfterClass service fee (${formatBps(fees.rates.buyerFeeBps)})`} amount={money(fees.buyerFeeMinor, fees.currency)} />
      {fees.taxMinor > 0 ? <MoneyRow label="Tax" amount={money(fees.taxMinor, fees.currency)} /> : null}
      <Divider />
      <MoneyRow label="Total" amount={money(fees.totalMinor, fees.currency)} strong />
      {simulated ? (
        <Txt variant="small" muted>
          Payments are simulated during the pilot: no card details are requested and no money moves.
        </Txt>
      ) : null}
    </Card>
  );
}

/** What the specialist earns: gross, commission, net (TAL-04). */
export function TalentFeeSummary({ baseMinor, talentFeeMinor, netMinor, talentFeeBps, currency = "GBP" }: { baseMinor: number; talentFeeMinor: number; netMinor: number; talentFeeBps: number; currency?: string }) {
  return (
    <Card>
      <MoneyRow label="Your price" amount={money(baseMinor, currency)} />
      <MoneyRow label={`AfterClass commission (${formatBps(talentFeeBps)})`} amount={`− ${money(talentFeeMinor, currency)}`} />
      <Divider />
      <MoneyRow label="You earn" amount={money(netMinor, currency)} strong hint="Paid out after the buyer confirms the session, provided nothing is under review." />
    </Card>
  );
}

/* ───────────── Subject picker ───────────── */

export function SubjectPicker({ value, onChange, error, allowed }: { value: string | null; onChange: (slug: string | null) => void; error?: string; allowed?: readonly string[] }) {
  const categories = useMemo(
    () =>
      SUBJECT_CATEGORIES.map((category) => ({
        name: category.name,
        subjects: category.subjects.filter((subject) => !allowed || allowed.includes(subject.slug)).map((subject) => ({ value: subject.slug as string, label: subject.name as string })),
      })).filter((category) => category.subjects.length > 0),
    [allowed],
  );
  return (
    <Field label="Subject" error={error}>
      <View style={styles.subjectGroups}>
        {categories.map((category) => (
          <View key={category.name} style={styles.subjectGroup}>
            <Txt variant="caption">{category.name.toUpperCase()}</Txt>
            <Chips options={category.subjects} value={value} onChange={onChange} />
          </View>
        ))}
      </View>
    </Field>
  );
}

/* ───────────── Date and time chooser ───────────── */

const TIMES: string[] = [];
for (let hour = 7; hour <= 21; hour += 1) {
  TIMES.push(`${String(hour).padStart(2, "0")}:00`, `${String(hour).padStart(2, "0")}:30`);
}

/**
 * Picks a start time in the device's own time zone from the next three weeks.
 * Built from plain controls so it needs no native date-picker module.
 */
export function DateTimeChooser({ value, onChange }: { value: Date | null; onChange: (value: Date) => void }) {
  const days = useMemo(() => {
    const list: Date[] = [];
    const today = new Date();
    for (let offset = 0; offset < 21; offset += 1) {
      list.push(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));
    }
    return list;
  }, []);
  const [day, setDay] = useState<Date | null>(value ? new Date(value.getFullYear(), value.getMonth(), value.getDate()) : null);
  const time = value ? `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}` : null;

  const pick = (nextDay: Date | null, nextTime: string | null) => {
    if (!nextDay || !nextTime) return;
    const [hours, minutes] = nextTime.split(":").map(Number) as [number, number];
    onChange(new Date(nextDay.getFullYear(), nextDay.getMonth(), nextDay.getDate(), hours, minutes));
  };

  return (
    <View style={styles.subjectGroups}>
      <Field label="Day">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
          {days.map((candidate) => {
            const selected = day?.getTime() === candidate.getTime();
            return (
              <Pressable
                key={candidate.toISOString()}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={candidate.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
                onPress={() => {
                  setDay(candidate);
                  pick(candidate, time);
                }}
                style={[styles.day, selected && styles.daySelected]}
              >
                <Txt variant="caption" color={selected ? colors.white : colors.mutedInk}>
                  {candidate.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase()}
                </Txt>
                <Txt variant="heading" color={selected ? colors.white : colors.ink}>
                  {candidate.getDate()}
                </Txt>
                <Txt variant="caption" color={selected ? colors.white : colors.mutedInk}>
                  {candidate.toLocaleDateString(undefined, { month: "short" }).toUpperCase()}
                </Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      </Field>
      <Chips label="Start time (your local time)" options={TIMES.map((t) => ({ value: t, label: t }))} value={time} onChange={(next) => pick(day, next)} />
    </View>
  );
}

const styles = StyleSheet.create({
  bannerActions: { flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[2] },
  backdrop: { flex: 1, backgroundColor: "rgba(37, 33, 61, 0.55)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.canvas, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: "90%" },
  sheetContent: { padding: space[5], gap: space[4], paddingBottom: space[10] },
  subjectGroups: { gap: space[3] },
  subjectGroup: { gap: space[1] },
  dayRow: { gap: space[2], paddingVertical: 2 },
  day: { width: 64, minHeight: 76, alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.white },
  daySelected: { backgroundColor: colors.grape, borderColor: colors.grape },
});
