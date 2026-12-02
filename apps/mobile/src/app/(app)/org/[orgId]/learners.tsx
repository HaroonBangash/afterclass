import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Banner, Button, Card, CheckRow, Chips, EmptyState, ErrorBanner, Input, KeyValue, QueryBoundary, Row, Screen, Sheet, StatusPill, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { when } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";

const BASIS = [
  { value: "service_agreement", label: "Service agreement" },
  { value: "written_consent", label: "Written consent" },
  { value: "enrolment_terms", label: "Enrolment terms" },
] as const;
type Basis = (typeof BASIS)[number]["value"];

/**
 * PAR-03: a minimal, pseudonymous reference to an authorised adult learner.
 * No name, email or student ID is collected: the specialist only ever sees the reference.
 */
export default function Learners() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  const query = useQuery(() => api.organisations.learners(orgId), [orgId]);
  const action = useAction();
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [label, setLabel] = useState("");
  const [purpose, setPurpose] = useState("");
  const [basis, setBasis] = useState<Basis | null>(null);
  const [reference, setReference] = useState("");
  const [limits, setLimits] = useState("");
  const [sharing, setSharing] = useState("");
  const [adult, setAdult] = useState(false);
  const [informed, setInformed] = useState(false);

  const create = async () => {
    if (!basis) return;
    const ok = await action.run(() =>
      api.organisations.createLearner(orgId, {
        label: label.trim() || undefined,
        purpose: purpose.trim(),
        authorityBasis: basis,
        authorityReference: reference.trim(),
        institutionalLimits: limits.trim(),
        dataSharingBasis: sharing.trim(),
        adultConfirmed: true,
        learnerInformed: true,
      }),
    );
    if (ok) {
      setAdding(false);
      setLabel("");
      setPurpose("");
      setReference("");
      setLimits("");
      setSharing("");
      setAdult(false);
      setInformed(false);
      await query.reload();
    }
  };

  const revoke = async () => {
    if (!revoking) return;
    const ok = await action.run(() => api.organisations.revokeLearner(orgId, revoking, revokeReason.trim()));
    if (ok) {
      setRevoking(null);
      setRevokeReason("");
      await query.reload();
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Learner references" }} />
      <QueryBoundary query={query}>
        {(learners) => (
          <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
            <Txt muted>Record that an adult learner has authorised this support, then use the reference when you create a request. Do not enter names, emails or student numbers.</Txt>
            <Button label="Add a learner reference" icon="plus" onPress={() => setAdding(true)} />
            {learners.length === 0 ? (
              <EmptyState doodle="together" title="No learner references yet" body="You need one before you can post a request." />
            ) : (
              learners.map((learner) => (
                <Card key={learner.id}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Txt variant="heading">{learner.pseudonym}</Txt>
                    <StatusPill label={learner.usable ? "Authority current" : learner.revoked_at ? "Authority withdrawn" : "Authority expired"} tone={learner.usable ? "positive" : "danger"} />
                  </Row>
                  {learner.label ? <Txt variant="small">Your label: {learner.label}</Txt> : null}
                  <KeyValue label="Purpose" value={learner.purpose} />
                  <KeyValue label="Authority" value={`${BASIS.find((b) => b.value === learner.authority_basis)?.label ?? learner.authority_basis} — ${learner.authority_reference}`} />
                  <KeyValue label="Institutional limits" value={learner.institutional_limits} />
                  <KeyValue label="Data sharing" value={learner.data_sharing_basis} />
                  <Txt variant="caption">RECORDED {when(learner.created_at).toUpperCase()}</Txt>
                  {learner.usable ? (
                    <Row gap={2} wrap>
                      <Button label="Create request" compact onPress={() => router.push({ pathname: "/requests/new", params: { orgId } })} />
                      <Button label="Withdraw authority" variant="danger" compact onPress={() => setRevoking(learner.id)} />
                    </Row>
                  ) : null}
                </Card>
              ))
            )}

            <Sheet visible={adding} onClose={() => setAdding(false)} title="New learner reference">
              <Banner tone="info">AfterClass assigns a reference such as AC-L001. That reference, not the learner&apos;s identity, is what the specialist sees.</Banner>
              <ErrorBanner error={action.error} />
              <Input label="Your internal label (optional)" hint="For your own coordination. Not a name, email or ID number." value={label} onChangeText={setLabel} maxLength={60} error={action.fields.label} />
              <TextArea label="Purpose of the support" value={purpose} onChangeText={setPurpose} maxLength={600} error={action.fields.purpose} />
              <Chips label="Basis of the learner's authority" options={BASIS} value={basis} onChange={setBasis} error={action.fields.authorityBasis} />
              <Input label="Where is that recorded?" value={reference} onChangeText={setReference} maxLength={160} placeholder="Service agreement SA-1042, signed 2 Nov 2026" error={action.fields.authorityReference} />
              <TextArea label="What does the learner's institution allow?" value={limits} onChangeText={setLimits} maxLength={800} placeholder="Tutoring and explanation only; no work on assessed submissions." error={action.fields.institutionalLimits} />
              <TextArea label="What may be shared with the specialist, and why?" value={sharing} onChangeText={setSharing} maxLength={600} error={action.fields.dataSharingBasis} />
              <CheckRow label="The learner is an adult aged 18 or over." checked={adult} onChange={setAdult} error={action.fields.adultConfirmed} />
              <CheckRow label="The learner knows an AfterClass specialist will be involved and how their information is used." checked={informed} onChange={setInformed} error={action.fields.learnerInformed} />
              <Button label="Save reference" loading={action.busy} disabled={!basis || !adult || !informed || purpose.trim().length < 10} onPress={() => void create()} />
            </Sheet>

            <Sheet visible={revoking !== null} onClose={() => setRevoking(null)} title="Withdraw authority">
              <Txt variant="small" muted>
                New requests for this learner will be blocked. Bookings already under way are not cancelled automatically; contact support if one needs to stop.
              </Txt>
              <ErrorBanner error={action.error} />
              <TextArea label="Reason" value={revokeReason} onChangeText={setRevokeReason} maxLength={1000} error={action.fields.reason} />
              <Button label="Withdraw authority" variant="danger" loading={action.busy} disabled={revokeReason.trim().length < 5} onPress={() => void revoke()} />
            </Sheet>
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}
