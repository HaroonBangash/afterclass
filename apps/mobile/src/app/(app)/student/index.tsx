import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { BookingCard, RequestCard } from "@/components/cards";
import { VerifyEmailBanner } from "@/components/shared";
import { Avatar, Banner, Button, Card, Doodle, EmptyState, ErrorState, LoadingState, Row, Screen, SectionTitle, Stack, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { when } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

const NEEDS_ME = ["awaiting_payment", "completion_pending"];

/** The personalised digital campus: what is next, what needs attention, and a way back into the community. */
export default function StudentHome() {
  const me = useMe();
  const { refresh } = useAuth();
  const home = useQuery(
    async () => {
      const [requests, bookings, pulse] = await Promise.all([
        api.requests.list({ states: ["submitted", "in_review", "clarification", "open"], limit: 5 }),
        api.bookings.list({ as: "student" }, { states: ["awaiting_payment", "confirmed", "scheduled", "in_progress", "completion_pending", "disputed"], limit: 10 }),
        api.community.pulse(),
      ]);
      return { requests, bookings, pulse };
    },
    [],
  );
  const firstName = me.session.displayName.split(" ")[0];

  return (
    <Screen
      refreshing={home.refreshing}
      onRefresh={() => {
        void home.refresh();
        void refresh();
      }}
    >
      <Card accent="grape" outlined style={styles.hero}>
        <Row gap={3} style={styles.heroTop}>
          <View style={styles.heroText}>
            <Txt variant="title" color={colors.white} accessibilityRole="header">
              Hey {firstName}. You&apos;ve got this.
            </Txt>
            <Txt color={colors.white}>Whatever you are learning, you do not have to figure it all out alone.</Txt>
          </View>
          <Avatar name={me.session.displayName} hue={me.profile.avatar_hue} size={56} />
        </Row>
        <Button label="Find your support" variant="lime" onPress={() => router.push("/requests/new")} sticker />
      </Card>
      <VerifyEmailBanner />
      {me.session.status === "suspended" ? (
        <Banner tone="danger" title="Your account is suspended">
          You can still read your records and contact support.
        </Banner>
      ) : null}

      {home.data === undefined ? (
        home.error ? (
          <ErrorState error={home.error} onRetry={() => void home.refresh()} />
        ) : (
          <LoadingState label="Getting your campus ready…" />
        )
      ) : (
        <Stack gap={4}>
          <NextUp bookings={home.data.bookings} />

          <SectionTitle title="Bookings" action={{ label: "See all", onPress: () => router.push("/bookings") }} />
          {home.data.bookings.length === 0 ? (
            <Card>
              <Txt variant="small" muted>
                No bookings yet. When you choose a proposal, the booking and its next step appear here.
              </Txt>
            </Card>
          ) : (
            home.data.bookings.slice(0, 3).map((booking) => <BookingCard key={booking.id} booking={booking} perspective="buyer" />)
          )}

          <SectionTitle title="Your learning requests" action={{ label: "See all", onPress: () => router.push("/requests") }} />
          {home.data.requests.length === 0 ? (
            <EmptyState
              doodle="books"
              title="What would you like to understand?"
              body="Describe a concept or skill you want to learn. Our team checks each request, then verified specialists send you proposals to compare."
              action={{ label: "Post a learning request", onPress: () => router.push("/requests/new") }}
            />
          ) : (
            home.data.requests.map((request) => <RequestCard key={request.id} request={request} />)
          )}

          <SectionTitle title="Your people" />
          <Card accent="peach" outlined onPress={() => router.navigate("/student/community")} accessibilityLabel="Open the community">
            <Row gap={3}>
              <Doodle name="together" size={64} />
              <View style={styles.heroText}>
                <Txt variant="heading">
                  {home.data.pulse.joinedGroups > 0 ? `You are in ${home.data.pulse.joinedGroups} communit${home.data.pulse.joinedGroups === 1 ? "y" : "ies"}` : "Find your people"}
                </Txt>
                <Txt variant="small">
                  {home.data.pulse.unreadReplies > 0
                    ? `${home.data.pulse.unreadReplies} new repl${home.data.pulse.unreadReplies === 1 ? "y" : "ies"} to your posts.`
                    : home.data.pulse.upcomingEvents > 0
                      ? `${home.data.pulse.upcomingEvents} session${home.data.pulse.upcomingEvents === 1 ? "" : "s"} you are attending soon.`
                      : "Free subject communities, study groups and expert office hours."}
                </Txt>
              </View>
            </Row>
          </Card>
          <Row gap={2} wrap>
            <Button label="Saved experts" icon="bookmark" variant="secondary" compact onPress={() => router.navigate({ pathname: "/student/explore", params: { view: "saved" } })} />
            <Button label="Browse services" icon="grid" variant="secondary" compact onPress={() => router.navigate({ pathname: "/student/explore", params: { view: "services" } })} />
          </Row>
        </Stack>
      )}
    </Screen>
  );
}

function NextUp({ bookings }: { bookings: Awaited<ReturnType<typeof api.bookings.list>> }) {
  const needsMe = bookings.find((b) => NEEDS_ME.includes(b.state));
  const next = bookings.filter((b) => b.next_session_at).sort((a, b) => Date.parse(a.next_session_at!) - Date.parse(b.next_session_at!))[0];
  if (needsMe) {
    return (
      <Banner
        tone="warning"
        title={needsMe.state === "awaiting_payment" ? "A booking is waiting for payment" : "Please confirm your session"}
        action={{ label: "Open booking", onPress: () => router.push(`/bookings/${needsMe.id}`) }}
      >
        {needsMe.title}
      </Banner>
    );
  }
  if (next) {
    return (
      <Banner tone="info" title="Your next session" action={{ label: "Open booking", onPress: () => router.push(`/bookings/${next.id}`) }}>
        {`${next.title} with ${next.talent_name} — ${when(next.next_session_at)}`}
      </Banner>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  hero: { gap: space[4], padding: space[5] },
  heroTop: { alignItems: "flex-start" },
  heroText: { flex: 1, gap: space[1] },
});
