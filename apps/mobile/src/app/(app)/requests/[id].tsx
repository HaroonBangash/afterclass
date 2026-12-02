import type { ComparableProposal } from "@afterclass/api-client";
import { STUDY_LEVELS, formatBps } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { Alert, View } from "react-native";
import { Avatar, Banner, Button, Card, Divider, EmptyState, Icon, KeyValue, MoneyRow, QueryBoundary, Row, Screen, SectionTitle, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, money, requestStatus, when } from "@/lib/format";
import { confirm, useAction, useQuery } from "@/lib/query";
import { colors } from "@/theme";

const NEXT_STEP: Record<string, string> = {
  draft: "This is a draft. Submit it for review when you are ready.",
  submitted: "Our team is reviewing this request. You do not need to do anything yet.",
  in_review: "Our team is reviewing this request. You do not need to do anything yet.",
  clarification: "We need a little more detail from you. Edit the request to answer the question below.",
  open: "Verified specialists can now send proposals. Compare them here and choose one.",
  rejected: "This request was not approved. The reason is below.",
  awarded: "You have chosen an expert. Continue from the booking.",
  closed: "This request is closed.",
  expired: "This request expired before an expert was selected. You can post it again.",
  cancelled: "You cancelled this request.",
};

export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = useQuery(() => api.requests.get(id), [id]);
  const proposals = useQuery(() => api.requests.proposals(id), [id]);
  const action = useAction();

  const select = (proposal: ComparableProposal) =>
    confirm(
      `Choose ${proposal.talent_name}?`,
      `You will pay ${money(proposal.fees.totalMinor, proposal.currency)} in total (${money(proposal.base_minor, proposal.currency)} plus a ${formatBps(proposal.fees.rates.buyerFeeBps)} service fee). Nothing is charged until you complete checkout.`,
      "Choose and continue",
      () =>
        void action
          .run(() => api.proposals.select(proposal.id), { alertOnError: true })
          .then((result) => {
            if (result) router.replace(`/bookings/${result.bookingId}`);
          }),
    );

  const ask = (proposal: ComparableProposal) =>
    void action
      .run(() => api.proposals.openConversation(proposal.id), { alertOnError: true })
      .then((result) => {
        if (result) router.push(`/conversations/${result.id}`);
      });

  const cancel = () =>
    confirm("Cancel this request?", "Any proposals you have received will be closed.", "Cancel request", () => {
      void action
        .run(() => api.requests.cancel(id, "Cancelled by the buyer in the mobile app."), { alertOnError: true })
        .then((ok) => {
          if (ok) void request.refresh();
        });
    }, true);

  return (
    <>
      <Stack.Screen options={{ title: "Learning request" }} />
      <QueryBoundary query={request}>
        {(data) => {
          const status = requestStatus(data.state);
          const editable = ["draft", "clarification", "open"].includes(data.state);
          const cancellable = ["draft", "submitted", "in_review", "clarification", "open"].includes(data.state);
          const level = STUDY_LEVELS.find((l) => l.value === data.level)?.label ?? data.level;
          const list = proposals.data ?? [];
          return (
            <Screen
              refreshing={request.refreshing}
              onRefresh={() => {
                void request.refresh();
                void proposals.reload();
              }}
            >
              <Card>
                <Row style={{ justifyContent: "space-between" }}>
                  <Txt variant="caption">{data.subject.toUpperCase()}</Txt>
                  <StatusPill {...status} />
                </Row>
                <Txt variant="title" accessibilityRole="header">
                  {data.title}
                </Txt>
                <Txt variant="small" muted>
                  {NEXT_STEP[data.state] ?? ""}
                </Txt>
                {data.direct_talent_name ? <Txt variant="small">Direct request to {data.direct_talent_name}.</Txt> : null}
                {data.learner_pseudonym ? <Txt variant="small">For learner reference {data.learner_pseudonym}.</Txt> : null}
                {data.expires_at && data.state === "open" ? (
                  <Txt variant="small" muted>
                    Open for proposals until {when(data.expires_at)}.
                  </Txt>
                ) : null}
              </Card>

              {data.moderation_reason && ["clarification", "rejected"].includes(data.state) ? (
                <Banner tone={data.state === "rejected" ? "danger" : "warning"} title={data.state === "rejected" ? "Why this was not approved" : "What we need to know"}>
                  {data.moderation_reason}
                </Banner>
              ) : null}
              {data.state === "rejected" ? (
                <Button label="Contact support about this decision" variant="secondary" onPress={() => router.push("/support/new")} />
              ) : null}
              {data.state === "draft" ? (
                <Button
                  label="Submit for review"
                  loading={action.busy}
                  onPress={() =>
                    void action
                      .run(() => api.requests.submit(id), { alertOnError: true })
                      .then((ok) => {
                        if (ok) void request.refresh();
                      })
                  }
                  sticker
                />
              ) : null}

              {["open", "awarded", "closed"].includes(data.state) ? (
                <>
                  <SectionTitle title={`Proposals (${list.length})`} />
                  {proposals.data === undefined && !proposals.error ? (
                    <Txt variant="small" muted>
                      Loading proposals…
                    </Txt>
                  ) : list.length === 0 ? (
                    <EmptyState doodle="calendar" title="No proposals yet" body="Each proposal is checked before you see it. We will notify you when the first one arrives." />
                  ) : (
                    list.map((proposal) => (
                      <Card key={proposal.id} outlined={proposal.state === "selected"}>
                        <Row gap={3} style={{ alignItems: "flex-start" }}>
                          <Avatar name={proposal.talent_name} hue={proposal.talent_avatar_hue} />
                          <View style={{ flex: 1 }}>
                            <Txt variant="bodyStrong" onPress={() => router.push(`/expert/${proposal.talent_id}`)} accessibilityRole="link">
                              {proposal.talent_name}
                            </Txt>
                            <Txt variant="small" muted numberOfLines={2}>
                              {proposal.talent_headline}
                            </Txt>
                            <Row gap={1}>
                              <Icon name="check-circle" size={14} color={colors.grape} />
                              <Txt variant="small" muted>
                                {proposal.talent_rating_count > 0 ? `${proposal.talent_rating_avg?.toFixed(1)} from ${proposal.talent_rating_count} reviews` : "New specialist"} ·{" "}
                                {proposal.talent_completed} completed
                              </Txt>
                            </Row>
                          </View>
                          {proposal.state === "selected" ? <StatusPill label="Selected" tone="positive" /> : proposal.state === "declined" ? <StatusPill label="Not selected" tone="neutral" /> : null}
                        </Row>
                        <KeyValue label="Learning approach" value={proposal.learning_plan} />
                        <KeyValue label="What is included" value={proposal.scope} />
                        <KeyValue label="Sessions" value={`${proposal.session_count} × ${proposal.session_minutes} minutes`} />
                        <KeyValue label="Availability" value={proposal.availability_note} />
                        <Divider />
                        <MoneyRow label="Specialist's price" amount={money(proposal.fees.baseMinor, proposal.currency)} />
                        <MoneyRow label={`Service fee (${formatBps(proposal.fees.rates.buyerFeeBps)})`} amount={money(proposal.fees.buyerFeeMinor, proposal.currency)} />
                        <MoneyRow label="You pay" amount={money(proposal.fees.totalMinor, proposal.currency)} strong />
                        <Txt variant="caption">
                          {proposal.expired ? "THIS PROPOSAL HAS EXPIRED" : `VALID UNTIL ${when(proposal.expires_at).toUpperCase()}`} · SENT {ago(proposal.created_at).toUpperCase()}
                        </Txt>
                        {proposal.selectable ? (
                          <>
                            <Button label={`Choose ${proposal.talent_name.split(" ")[0]}`} loading={action.busy} onPress={() => select(proposal)} />
                            <Button label="Ask a question first" variant="secondary" icon="message-circle" onPress={() => ask(proposal)} />
                          </>
                        ) : null}
                      </Card>
                    ))
                  )}
                </>
              ) : null}

              <SectionTitle title="Your request" />
              <Card>
                <KeyValue label="Learning goal" value={data.learning_goal} />
                <KeyValue label="Level" value={level} />
                <KeyValue label="Institution's rules" value={data.institutional_rules} />
                <KeyValue label="Preferred times" value={`${data.preferred_times} (${data.timezone})`} />
                <KeyValue label="Budget" value={`${money(data.budget_minor, data.currency)} for ${data.session_count} session${data.session_count === 1 ? "" : "s"}`} />
                <KeyValue label="Posted" value={when(data.created_at)} />
              </Card>

              {editable ? (
                <Button
                  label="Edit request"
                  variant="secondary"
                  icon="edit-2"
                  onPress={() => {
                    if (data.state === "open" && list.length > 0) {
                      Alert.alert("Editing closes current proposals", "Proposals were written for this version of your request. Editing sends it back to review.", [
                        { text: "Not now", style: "cancel" },
                        { text: "Edit anyway", onPress: () => router.push({ pathname: "/requests/new", params: { editId: id } }) },
                      ]);
                    } else {
                      router.push({ pathname: "/requests/new", params: { editId: id } });
                    }
                  }}
                />
              ) : null}
              {cancellable ? <Button label="Cancel request" variant="danger" onPress={cancel} /> : null}
            </Screen>
          );
        }}
      </QueryBoundary>
    </>
  );
}
