import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, Card, ListItem, QueryBoundary, Row, Screen, SectionTitle, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { money, verificationStatus } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { space } from "@/theme";

/** Talent dashboard: verification status first, then workload and earnings at a glance. */
export default function TalentDashboard() {
  const me = useMe();
  const { refresh } = useAuth();
  const query = useQuery(async () => ({ overview: await api.talent.overview(), profile: await api.talent.profile() }), []);
  const status = me.session.talentStatus;
  const badge = verificationStatus(status);

  return (
    <QueryBoundary query={query} loadingLabel="Loading your dashboard…">
      {({ overview, profile }) => (
        <Screen
          refreshing={query.refreshing}
          onRefresh={() => {
            void query.refresh();
            void refresh();
          }}
        >
          <Card accent="lavender" outlined>
            <Row style={styles.between}>
              <Txt variant="title" accessibilityRole="header" style={styles.flex}>
                Good to see you, {me.session.displayName.split(" ")[0]}.
              </Txt>
              <StatusPill {...badge} />
            </Row>
            <Txt>Help people learn, and build a reputation on teaching that actually helps.</Txt>
          </Card>
          <VerifyEmailBanner />

          {status === "approved" ? null : status === "pending" ? (
            <Banner tone="info" title="Your application is with our verification team">
              A trained reviewer checks your evidence. We cannot promise how long it takes; we will notify you as soon as there is a decision. You cannot see opportunities until then.
            </Banner>
          ) : status === "clarification" ? (
            <Banner tone="warning" title="We need a little more information" action={{ label: "Open my application", onPress: () => router.push("/talent-setup/apply") }}>
              {profile?.latestCase?.decision_reason ?? "Our verification team has a question about your application."}
            </Banner>
          ) : status === "rejected" ? (
            <Banner tone="danger" title="Your application was not approved" action={{ label: "Review and re-apply", onPress: () => router.push("/talent-setup/apply") }}>
              {profile?.latestCase?.decision_reason ?? "Open your application to read the reason."}
            </Banner>
          ) : status === "suspended" ? (
            <Banner tone="danger" title="Your talent profile is suspended" action={{ label: "Contact support", onPress: () => router.push("/support/new") }}>
              You cannot send proposals while this is reviewed.
            </Banner>
          ) : (
            <Banner tone="info" title="Finish your application" action={{ label: "Continue", onPress: () => router.push("/talent-setup/profile") }}>
              Complete your profile and add evidence of your expertise. Nobody is shown as verified until our team has reviewed it.
            </Banner>
          )}
          {status === "approved" && profile && !profile.payout_ready ? (
            <Banner tone="warning" title="Set up payouts" action={{ label: "Go to earnings", onPress: () => router.navigate("/talent/earnings") }}>
              Earnings are held until payout details are set up.
            </Banner>
          ) : null}

          <View style={styles.grid}>
            <Stat label="Open opportunities" value={String(overview.opportunities)} onPress={() => router.navigate("/talent/opportunities")} />
            <Stat label="Proposals with buyers" value={String(overview.proposalsOpen)} onPress={() => router.push("/proposals")} />
            <Stat label="Proposals in review" value={String(overview.proposalsAwaitingReview)} onPress={() => router.push("/proposals")} />
            <Stat label="Active bookings" value={String(overview.activeBookings)} onPress={() => router.navigate("/talent/bookings")} />
            <Stat label="Awaiting buyer confirmation" value={String(overview.awaitingConfirmation)} onPress={() => router.navigate("/talent/bookings")} />
            <Stat label="Paid out" value={money(overview.earnedMinor)} onPress={() => router.navigate("/talent/earnings")} />
          </View>
          <Card>
            <Txt variant="bodyStrong">Reviews</Txt>
            <Txt variant="small" muted>
              {overview.ratingCount > 0 ? `${overview.ratingAvg?.toFixed(1)} average from ${overview.ratingCount} review${overview.ratingCount === 1 ? "" : "s"}.` : "No reviews yet. They come only from buyers who completed a paid session with you."}
            </Txt>
          </Card>

          <SectionTitle title="Your talent profile" />
          <ListItem icon="user" title="Profile, skills and rate" subtitle={profile?.headline || "Not written yet"} onPress={() => router.push("/talent-setup/profile")} />
          <ListItem icon="clock" title="Availability and background" subtitle={`${profile?.availability.length ?? 0} weekly slot${profile?.availability.length === 1 ? "" : "s"} · ${profile?.portfolio.length ?? 0} background item${profile?.portfolio.length === 1 ? "" : "s"}`} onPress={() => router.push("/talent-setup/availability")} />
          <ListItem icon="shield" title="Verification" subtitle={badge.label} onPress={() => router.push("/talent-setup/apply")} />
          <ListItem icon="send" title="My proposals" onPress={() => router.push("/proposals")} />
          <ListItem icon="bar-chart-2" title="Reviews and performance" onPress={() => router.push("/talent-setup/reviews")} />
          <ListItem icon="users" title="Community" subtitle="Host office hours and join discussions" onPress={() => router.push("/community")} />
          <ListItem icon="settings" title="Account and workspaces" onPress={() => router.push("/settings")} />
          {status === "approved" ? (
            <Button label="Find opportunities" onPress={() => router.navigate("/talent/opportunities")} sticker />
          ) : null}
        </Screen>
      )}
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
