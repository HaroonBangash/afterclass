import { ORG_ROLE_LABEL, orgCan } from "@afterclass/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, Card, ErrorBanner, QueryBoundary, Row, Screen, StatusPill, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { money } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";
import { space } from "@/theme";

/** PAR-01: every figure is this organisation's alone. A new organisation shows zeros, not sample data. */
export default function PartnerDashboard() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  const { refresh } = useAuth();
  const query = useQuery(async () => ({ org: await api.organisations.get(orgId), overview: await api.organisations.overview(orgId) }), [orgId]);
  const action = useAction();
  const [answer, setAnswer] = useState("");

  return (
    <QueryBoundary query={query} loadingLabel="Loading your workspace…">
      {({ org, overview }) => {
        const approved = org.status === "approved";
        const canManage = orgCan(org.myRole, "org.requests.manage");
        const seesSpend = org.myRole === "owner" || org.myRole === "billing";
        return (
          <Screen
            refreshing={query.refreshing}
            onRefresh={() => {
              void query.refresh();
              void refresh();
            }}
          >
            <Card accent="blue" outlined>
              <Row style={styles.between}>
                <Txt variant="title" accessibilityRole="header" style={styles.flex}>
                  {org.trading_name ?? org.legal_name}
                </Txt>
                <StatusPill label={approved ? "Verified" : org.status === "pending" ? "In review" : org.status === "clarification" ? "More information needed" : org.status === "rejected" ? "Not approved" : "Suspended"} tone={approved ? "positive" : org.status === "pending" ? "info" : org.status === "clarification" ? "warning" : "danger"} />
              </Row>
              <Txt>Coordinate authorised learning support with verified specialists. Your role: {ORG_ROLE_LABEL[org.myRole]}.</Txt>
            </Card>
            <VerifyEmailBanner />

            {org.status === "pending" ? (
              <Banner tone="info" title="Your organisation is being verified">
                Our team is checking your business identity and the services you offer. You cannot add learners, post requests or pay until this is complete. We cannot promise how long it takes.
              </Banner>
            ) : org.status === "clarification" ? (
              <Card accent="wash">
                <Txt variant="heading">We need a little more information</Txt>
                <Txt>{org.status_reason ?? "Our verification team has a question about your application."}</Txt>
                {org.myRole === "owner" ? (
                  <>
                    <ErrorBanner error={action.error} />
                    <TextArea label="Your reply" value={answer} onChangeText={setAnswer} maxLength={3000} error={action.fields.statement} />
                    <Button
                      label="Send reply"
                      loading={action.busy}
                      disabled={answer.trim().length < 20}
                      onPress={() =>
                        void action.run(() => api.organisations.answerClarification(orgId, answer.trim())).then((ok) => {
                          if (ok) {
                            setAnswer("");
                            void query.refresh();
                            void refresh();
                          }
                        })
                      }
                    />
                  </>
                ) : (
                  <Txt variant="small" muted>
                    The organisation owner can reply to this.
                  </Txt>
                )}
              </Card>
            ) : org.status === "rejected" ? (
              <Banner tone="danger" title="This organisation was not approved" action={{ label: "Contact support", onPress: () => router.push({ pathname: "/support/new", params: { orgId } }) }}>
                {org.status_reason ?? "Contact support to discuss or appeal the decision."}
              </Banner>
            ) : org.status === "suspended" ? (
              <Banner tone="danger" title="This organisation is suspended" action={{ label: "Contact support", onPress: () => router.push({ pathname: "/support/new", params: { orgId } }) }}>
                {org.status_reason ?? "New procurement is paused while our team reviews it. Existing bookings are handled individually."}
              </Banner>
            ) : null}

            <View style={styles.grid}>
              <Stat label="Active bookings" value={String(overview.activeBookings)} onPress={() => router.navigate(`/partner/${orgId}/bookings`)} />
              <Stat label="Open requests" value={String(overview.openRequests)} onPress={() => router.navigate(`/partner/${orgId}/requests`)} />
              <Stat label="Proposals to compare" value={String(overview.proposalsToReview)} onPress={() => router.navigate(`/partner/${orgId}/requests`)} />
              <Stat label="Completed services" value={String(overview.completedBookings)} onPress={() => router.navigate(`/partner/${orgId}/bookings`)} />
              <Stat label="Learner references" value={String(overview.learnerRefs)} onPress={() => router.push(`/org/${orgId}/learners`)} />
              <Stat label={seesSpend ? "Spend with AfterClass" : "Team members"} value={seesSpend ? money(overview.spendMinor) : String(overview.teamSize)} onPress={() => (seesSpend ? router.push({ pathname: "/payments", params: { orgId } }) : router.navigate(`/partner/${orgId}/account`))} />
            </View>

            {approved && canManage ? (
              <>
                {overview.learnerRefs === 0 ? (
                  <Banner tone="info" title="Start by recording a learner's authority" action={{ label: "Add a learner reference", onPress: () => router.push(`/org/${orgId}/learners`) }}>
                    Each request is for an adult learner who has authorised the support. Only a reference is stored, never their identity.
                  </Banner>
                ) : null}
                <Button label="Create a request" onPress={() => router.push({ pathname: "/requests/new", params: { orgId } })} sticker />
              </>
            ) : null}
            <Card>
              <Txt variant="bodyStrong">How partner procurement works</Txt>
              <Txt variant="small">
                You keep your own customer relationship and retail pricing. AfterClass invoices your organisation for the specialist service only, pays the specialist, and applies the same eligibility review to every request as it does for students.
              </Txt>
            </Card>
          </Screen>
        );
      }}
    </QueryBoundary>
  );
}

function Stat({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Card onPress={onPress} accessibilityLabel={`${label}: ${value}`} style={styles.stat}>
      <Txt variant="title">{value}</Txt>
      <Txt variant="small" muted>
        {label}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { justifyContent: "space-between", flexWrap: "wrap", rowGap: space[1], alignItems: "flex-start", gap: space[2] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  stat: { flexBasis: "47%", flexGrow: 1 },
});
