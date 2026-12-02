import { DEFAULT_TALENT_FEE_BPS, STUDY_LEVELS, calculateFees, screenText } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { TalentFeeSummary } from "@/components/shared";
import { Banner, Button, Card, Chips, ErrorBanner, Input, KeyValue, QueryBoundary, Row, Screen, SectionTitle, StatusPill, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { money, parsePounds, proposalStatus, when } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";
import { colors } from "@/theme";

/** An approved request as a specialist sees it (no buyer identity), with the proposal form. */
export default function Opportunity() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery(() => api.talent.opportunity(id), [id]);
  const rates = useQuery(() => api.catalog.feePreview(10_000), [], { refetchOnFocus: false });
  const action = useAction();
  const [plan, setPlan] = useState("");
  const [scope, setScope] = useState("");
  const [sessions, setSessions] = useState("1");
  const [minutes, setMinutes] = useState<number>(60);
  const [availability, setAvailability] = useState("");
  const [price, setPrice] = useState("");
  const [validDays, setValidDays] = useState<number>(7);
  const [sent, setSent] = useState<string | null>(null);

  const screening = useMemo(() => screenText("proposal", plan, scope, availability), [plan, scope, availability]);
  const baseMinor = parsePounds(price);
  const talentFeeBps = rates.data?.rates.talentFeeBps ?? DEFAULT_TALENT_FEE_BPS;
  const preview = baseMinor && baseMinor >= 1000 ? calculateFees(baseMinor, { talentFeeBps, buyerFeeBps: rates.data?.rates.buyerFeeBps ?? 500 }) : null;

  const submit = async () => {
    if (!baseMinor) return;
    const result = await action.run(() =>
      api.talent.propose(id, {
        learningPlan: plan.trim(),
        scope: scope.trim(),
        sessionCount: Math.min(Math.max(Number(sessions) || 1, 1), 20),
        sessionMinutes: minutes,
        availabilityNote: availability.trim(),
        baseMinor,
        expiresInDays: validDays,
      }),
    );
    if (result) {
      setSent(result.moderationState);
      await query.reload();
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Opportunity" }} />
      <QueryBoundary query={query}>
        {(opportunity) => {
          const mine = opportunity.my_proposal_state ? proposalStatus(opportunity.my_proposal_state, opportunity.my_proposal_moderation ?? "pending") : null;
          const level = STUDY_LEVELS.find((l) => l.value === opportunity.level)?.label ?? opportunity.level;
          return (
            <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
              <Card>
                <Row style={{ justifyContent: "space-between" }}>
                  <Txt variant="caption">{opportunity.subject.toUpperCase()}</Txt>
                  {opportunity.direct ? <StatusPill label="Direct request to you" tone="positive" /> : <StatusPill label={opportunity.buyer_type === "partner" ? "Partner organisation" : "Student"} tone="neutral" />}
                </Row>
                <Txt variant="title" accessibilityRole="header">
                  {opportunity.title}
                </Txt>
                <KeyValue label="Learning goal" value={opportunity.learning_goal} />
                <KeyValue label="Level" value={level} />
                <KeyValue label="Institution's rules" value={opportunity.institutional_rules} />
                <KeyValue label="Preferred times" value={`${opportunity.preferred_times} (${opportunity.timezone})`} />
                <KeyValue label="Budget" value={`${money(opportunity.budget_minor, opportunity.currency)} for ${opportunity.session_count} session${opportunity.session_count === 1 ? "" : "s"}`} />
                <Txt variant="caption">
                  {opportunity.competing_proposals} PROPOSAL{opportunity.competing_proposals === 1 ? "" : "S"} SO FAR
                  {opportunity.expires_at ? ` · OPEN UNTIL ${when(opportunity.expires_at).toUpperCase()}` : ""}
                </Txt>
                <Txt variant="small" muted>
                  The buyer&apos;s identity is shared only after a booking is made, and a partner&apos;s learner is shown by reference only.
                </Txt>
              </Card>

              {mine ? (
                <Banner tone={mine.tone === "danger" ? "danger" : "info"} title={`Your proposal: ${mine.label}`} action={{ label: "See my proposals", onPress: () => router.push("/proposals") }}>
                  {sent === "pending" || opportunity.my_proposal_moderation === "pending"
                    ? "Every proposal is checked by our team before the buyer sees it."
                    : "You have already sent a proposal for this version of the request."}
                </Banner>
              ) : (
                <>
                  <SectionTitle title="Send a proposal" />
                  <ErrorBanner error={action.error} />
                  <TextArea
                    label="How will you teach this?"
                    hint="Describe your approach: explanation, guided practice, feedback on the learner's own work where their institution allows it."
                    value={plan}
                    onChangeText={setPlan}
                    maxLength={3000}
                    error={action.fields.learningPlan}
                  />
                  <TextArea label="What is included" hint="For example: one 60-minute online session and a short recap of the concepts covered." value={scope} onChangeText={setScope} maxLength={1500} error={action.fields.scope} />
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Input label="Sessions" value={sessions} onChangeText={(v) => setSessions(v.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" error={action.fields.sessionCount} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input label="Your price (£)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" error={action.fields.baseMinor} />
                    </View>
                  </View>
                  <Chips label="Session length" options={[30, 45, 60, 90, 120].map((m) => ({ value: m, label: `${m} min` }))} value={minutes} onChange={(v) => setMinutes(v ?? 60)} />
                  <Input label="When are you available?" value={availability} onChangeText={setAvailability} maxLength={300} placeholder="Tuesday or Thursday 18:30 UK time" error={action.fields.availabilityNote} />
                  <Chips label="Proposal valid for" options={[3, 7, 14].map((d) => ({ value: d, label: `${d} days` }))} value={validDays} onChange={(v) => setValidDays(v ?? 7)} />

                  {preview ? (
                    <TalentFeeSummary baseMinor={preview.baseMinor} talentFeeMinor={preview.talentFeeMinor} netMinor={preview.talentNetMinor} talentFeeBps={talentFeeBps} />
                  ) : (
                    <Txt variant="small" muted>
                      Enter a price of at least £10 to see what you would earn after commission.
                    </Txt>
                  )}
                  {preview ? (
                    <Txt variant="small" muted>
                      The buyer also pays a service fee on top of your price, shown to them before they commit.
                    </Txt>
                  ) : null}

                  {screening.flags.length > 0 ? (
                    <Banner tone={screening.verdict === "likely_prohibited" ? "danger" : "warning"} title={screening.verdict === "likely_prohibited" ? "This proposal cannot be sent as written" : "A reviewer may query this"}>
                      {screening.flags.map((flag) => (
                        <Txt key={flag.rule} variant="small" color={screening.verdict === "likely_prohibited" ? colors.dangerInk : colors.warningInk}>
                          • {flag.guidance}
                        </Txt>
                      ))}
                    </Banner>
                  ) : null}
                  <Button label="Send proposal for review" loading={action.busy} disabled={!preview || plan.trim().length < 60 || scope.trim().length < 20 || !availability.trim()} onPress={() => void submit()} sticker />
                  <Txt variant="small" muted>
                    Sending a proposal is free. Proposals that offer to complete assessed work or promise grades are blocked.
                  </Txt>
                </>
              )}
            </Screen>
          );
        }}
      </QueryBoundary>
    </>
  );
}
