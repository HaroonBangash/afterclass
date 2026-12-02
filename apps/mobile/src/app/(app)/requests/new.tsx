import type { RequestBody, RequestView } from "@afterclass/api-client";
import { PERMITTED_SUPPORT, PROHIBITED_SUPPORT, STUDY_LEVELS, screenText, type StudyLevel } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { SubjectPicker, VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, Card, CheckRow, Chips, ErrorBanner, ErrorState, Input, LoadingState, Screen, Stack as VStack, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { deviceTimezone, parsePounds } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";
import { colors } from "@/theme";

/**
 * Create (or edit) a learning request. The same form serves students and
 * partner coordinators; a partner must also choose an authorised learner
 * reference. Every request is reviewed by a person before specialists see it.
 */
export default function NewRequest() {
  const params = useLocalSearchParams<RequestParams>();
  const editId = params.editId || undefined;
  const existing = useQuery(() => api.requests.get(editId!), [editId], { enabled: !!editId, refetchOnFocus: false });
  if (editId && existing.data === undefined) {
    return (
      <>
        <Stack.Screen options={{ title: "Edit request" }} />
        {existing.error ? <ErrorState error={existing.error} onRetry={() => void existing.refresh()} /> : <LoadingState />}
      </>
    );
  }
  return <RequestForm params={params} existing={existing.data ?? null} />;
}

type RequestParams = {
  orgId?: string;
  talentId?: string;
  talentName?: string;
  listingId?: string;
  subject?: string;
  title?: string;
  editId?: string;
};

function RequestForm({ params, existing }: { params: RequestParams; existing: RequestView | null }) {
  const me = useMe();
  const action = useAction();
  const editId = existing?.id;
  const orgId = params.orgId || undefined;
  const requestOrgId = existing?.org_id ?? orgId;

  const [subject, setSubject] = useState<string | null>(existing?.subject_slug ?? params.subject ?? null);
  const [title, setTitle] = useState(existing?.title ?? params.title ?? "");
  const [goal, setGoal] = useState(existing?.learning_goal ?? "");
  const [level, setLevel] = useState<StudyLevel | null>((existing?.level as StudyLevel | undefined) ?? null);
  const [rules, setRules] = useState(existing?.institutional_rules ?? "");
  const [times, setTimes] = useState(existing?.preferred_times ?? "");
  const [budget, setBudget] = useState(existing ? (existing.budget_minor / 100).toFixed(2).replace(/\.00$/, "") : "50");
  const [sessions, setSessions] = useState(existing ? String(existing.session_count) : "1");
  const [learnerRefId, setLearnerRefId] = useState<string | null>(existing?.learner_ref_id ?? null);
  const [ack, setAck] = useState(false);
  const [authorityAck, setAuthorityAck] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});

  const learners = useQuery(() => api.organisations.learners(requestOrgId!), [requestOrgId], { enabled: !!requestOrgId });
  // Explains wording a reviewer is likely to query, as the person types. It never blocks submission:
  // a human moderator makes the decision.
  const screening = useMemo(() => screenText("request", title, goal, rules, times), [title, goal, rules, times]);
  const usableLearners = (learners.data ?? []).filter((l) => l.usable);

  const submit = async () => {
    const errors: Record<string, string> = {};
    const budgetMinor = parsePounds(budget);
    if (!subject) errors.subjectSlug = "Choose a subject.";
    if (!level) errors.level = "Choose your level of study.";
    if (budgetMinor === null || budgetMinor < 1000) errors.budgetMinor = "Enter a budget of at least £10.";
    if (!ack) errors.integrityAck = "Confirm this is permitted learning support.";
    if (requestOrgId && !learnerRefId) errors.learnerRefId = "Choose the authorised learner this request is for.";
    if (requestOrgId && !authorityAck) errors.authority = "Confirm the learner's authority and permitted information sharing.";
    setLocal(errors);
    if (Object.keys(errors).length > 0 || !subject || !level || budgetMinor === null) return;

    const body: RequestBody = {
      subjectSlug: subject,
      title: title.trim(),
      learningGoal: goal.trim(),
      level,
      institutionalRules: rules.trim(),
      preferredTimes: times.trim(),
      timezone: deviceTimezone(me.session.timezone),
      budgetMinor,
      sessionCount: Math.min(Math.max(Number(sessions) || 1, 1), 20),
      integrityAck: true,
      orgId: requestOrgId ?? undefined,
      learnerRefId: requestOrgId ? (learnerRefId ?? undefined) : undefined,
      directTalentId: editId ? undefined : params.talentId || undefined,
      listingId: editId ? undefined : params.listingId || undefined,
    };
    const result = await action.run(async () => {
      if (editId) {
        await api.requests.update(editId, body);
        return { id: editId };
      }
      return api.requests.create(body, true);
    });
    if (result) router.replace(`/requests/${result.id}`);
  };

  const errors = { ...action.fields, ...local };
  return (
    <>
      <Stack.Screen options={{ title: editId ? "Edit request" : "New learning request" }} />
      <Screen footer={<Button label={editId ? "Save and send for review" : "Submit for review"} loading={action.busy} onPress={() => void submit()} sticker />}>
        <VStack gap={2}>
          <Txt variant="title" accessibilityRole="header">
            What would you like to learn?
          </Txt>
          <Txt muted>Our team checks every request before verified specialists can see it and send proposals.</Txt>
        </VStack>
        <VerifyEmailBanner />
        {params.talentName && !editId ? (
          <Banner tone="info" title={`Direct request to ${params.talentName}`}>
            Only this specialist will be invited to propose, after the same review as any other request.
          </Banner>
        ) : null}
        {existing && existing.state !== "draft" ? (
          <Banner tone="warning" title="Editing sends the request back to review">
            Proposals you have already received will be closed, because they were written for the earlier version.
          </Banner>
        ) : null}
        <ErrorBanner error={action.error} />

        {requestOrgId ? (
          learners.data === undefined && !learners.error ? (
            <LoadingState label="Loading learner references…" />
          ) : usableLearners.length === 0 ? (
            <Banner tone="warning" title="Add a learner reference first" action={{ label: "Add a learner reference", onPress: () => router.push(`/org/${requestOrgId}/learners`) }}>
              A partner request must be for an adult learner whose authority you have recorded.
            </Banner>
          ) : (
            <Chips
              label="Authorised learner"
              hint="Shown to the specialist only as this reference. No learner identity is shared."
              options={usableLearners.map((l) => ({ value: l.id, label: l.label ? `${l.pseudonym} · ${l.label}` : l.pseudonym }))}
              value={learnerRefId}
              onChange={setLearnerRefId}
              error={errors.learnerRefId}
            />
          )
        ) : null}

        <SubjectPicker value={subject} onChange={setSubject} error={errors.subjectSlug} />
        <Input label="Title" hint="A short summary, such as “Understand regression output in SPSS”." value={title} onChangeText={setTitle} maxLength={120} error={errors.title} />
        <TextArea
          label="What do you want to understand or be able to do?"
          hint="Describe the concepts or skills. Specialists teach and coach; they do not complete assessed work."
          value={goal}
          onChangeText={setGoal}
          maxLength={3000}
          error={errors.learningGoal}
        />
        <Chips label="Level" options={STUDY_LEVELS} value={level} onChange={setLevel} error={errors.level} />
        <TextArea
          label="Your institution's rules"
          hint="For example: “Tutoring and explanation are allowed. I must do my own analysis.” If you are unsure, say so."
          value={rules}
          onChangeText={setRules}
          maxLength={1000}
          error={errors.institutionalRules}
        />
        <Input label="When suits you?" hint="For example: weekday evenings after 6pm UK time." value={times} onChangeText={setTimes} maxLength={300} error={errors.preferredTimes} />
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Input label="Budget (£)" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" error={errors.budgetMinor} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Sessions" value={sessions} onChangeText={(v) => setSessions(v.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" error={errors.sessionCount} />
          </View>
        </View>
        <Txt variant="small" muted>
          A 5% service fee is added to the specialist&apos;s price at checkout. You will see the full breakdown before you commit to anything.
        </Txt>

        {screening.flags.length > 0 ? (
          <Banner tone="warning" title={screening.verdict === "likely_prohibited" ? "This wording describes something we cannot help with" : "A reviewer may ask about this"}>
            <VStack gap={1}>
              {screening.flags.map((flag) => (
                <Txt key={flag.rule} variant="small" color={colors.warningInk}>
                  • {flag.guidance}
                </Txt>
              ))}
              <Txt variant="small" color={colors.warningInk}>
                You can still submit. A person reviews every request and will ask you to clarify if needed.
              </Txt>
            </VStack>
          </Banner>
        ) : null}

        <Card accent="wash">
          <Txt variant="bodyStrong">AfterClass can help with</Txt>
          {PERMITTED_SUPPORT.map((item) => (
            <Txt key={item} variant="small">
              ✓ {item}
            </Txt>
          ))}
          <Txt variant="bodyStrong" style={{ marginTop: 8 }}>
            AfterClass will not arrange
          </Txt>
          {PROHIBITED_SUPPORT.map((item) => (
            <Txt key={item} variant="small">
              ✕ {item}
            </Txt>
          ))}
        </Card>

        {requestOrgId ? (
          <CheckRow
            label="I confirm this adult learner has authorised this support, knows an AfterClass specialist is involved, and that only permitted information is being shared."
            checked={authorityAck}
            onChange={setAuthorityAck}
            error={errors.authority}
          />
        ) : null}
        <CheckRow label="This request is for permitted learning support, not for completing assessed work, exam help or anything my institution does not allow." checked={ack} onChange={setAck} error={errors.integrityAck} />
      </Screen>
    </>
  );
}
