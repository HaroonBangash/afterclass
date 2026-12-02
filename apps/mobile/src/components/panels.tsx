/** Whole-tab content that more than one workspace shows: inbox, bookings, community, account. */
import type { BookingListItem, ConversationSummary, PostView, Workspace } from "@afterclass/api-client";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { api } from "@/lib/api";
import { useAuth, workspaceKey, workspaceRoute } from "@/lib/auth";
import { ago, verificationStatus } from "@/lib/format";
import { confirm, useQuery } from "@/lib/query";
import { colors, space } from "@/theme";
import { BookingCard, GroupCard, PostCard } from "./cards";
import { VerifyEmailBanner } from "./shared";
import { Avatar, Button, Card, EmptyState, ErrorState, ListItem, LoadingState, Row, Screen, SectionTitle, Segmented, StatusPill, Txt } from "./ui";

/* ───────────── Inbox ───────────── */

export function InboxPanel({ orgId }: { orgId?: string }) {
  const query = useQuery(() => api.messaging.conversations({ orgId, limit: 50 }), [orgId], { pollMs: 20_000 });
  if (query.data === undefined) return query.error ? <ErrorState error={query.error} onRetry={() => void query.refresh()} /> : <LoadingState label="Loading your conversations…" />;
  return (
    <FlatList<ConversationSummary>
      data={query.data}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
      ListEmptyComponent={
        <EmptyState
          doodle="bubble"
          title="No conversations yet"
          body="Conversations open when a proposal is approved or a booking is made, so every message has a clear purpose."
        />
      }
      renderItem={({ item }) => (
        <ListItem
          title={item.counterpart}
          subtitle={item.last_message_preview ?? item.subject}
          meta={`${item.subject}${item.last_message_at ? ` · ${ago(item.last_message_at)}` : ""}`.toUpperCase()}
          left={<Avatar name={item.counterpart} size={44} />}
          right={item.unread > 0 ? <StatusPill label={`${item.unread} new`} tone="info" /> : undefined}
          onPress={() => router.push(`/conversations/${item.id}`)}
        />
      )}
    />
  );
}

/* ───────────── Bookings ───────────── */

const ACTIVE = ["awaiting_payment", "confirmed", "scheduled", "in_progress", "completion_pending", "disputed"];
const PAST = ["completed", "cancelled"];

export function BookingsPanel({ scope }: { scope: { as: "student" } | { as: "talent" } | { as: "partner"; orgId: string } }) {
  const [view, setView] = useState<"active" | "past">("active");
  const ready = scope.as !== "partner" || Boolean(scope.orgId);
  const query = useQuery(() => api.bookings.list(scope, { states: view === "active" ? ACTIVE : PAST, limit: 50 }), [scope, view], { enabled: ready });
  const perspective = scope.as === "talent" ? "talent" : "buyer";
  return (
    <View style={styles.flex}>
      <View style={styles.segmentWrap}>
        <Segmented
          options={[
            { value: "active", label: "Active" },
            { value: "past", label: "Past" },
          ]}
          value={view}
          onChange={setView}
        />
      </View>
      {query.data === undefined ? (
        query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refresh()} />
        ) : (
          <LoadingState label="Loading bookings…" />
        )
      ) : (
        <FlatList<BookingListItem>
          data={query.data}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
          ListEmptyComponent={
            <EmptyState
              doodle="calendar"
              title={view === "active" ? "Nothing booked right now" : "No past bookings yet"}
              body={
                perspective === "talent"
                  ? "When a buyer selects one of your proposals and pays, the booking appears here."
                  : "When you choose a proposal and pay, your booking appears here with its next step."
              }
            />
          }
          renderItem={({ item }) => <BookingCard booking={item} perspective={perspective} />}
        />
      )}
    </View>
  );
}

/* ───────────── Community home ───────────── */

type FeedView = "for_you" | "all" | "saved" | "mine";

export function CommunityPanel() {
  const [view, setView] = useState<FeedView>("for_you");
  const groups = useQuery(() => api.community.groups(), []);
  const feed = useQuery(() => api.community.feed({ scope: view === "all" ? "all" : "for_you", saved: view === "saved", mine: view === "mine", limit: 40 }), [view]);

  const header = (
    <View style={styles.header}>
      <VerifyEmailBanner />
      <Row gap={2} wrap>
        <Button label="Start a discussion" icon="edit-3" compact onPress={() => router.push("/community/new-post")} />
        <Button label="Events" icon="calendar" variant="secondary" compact onPress={() => router.push("/community/events")} />
        <Button label="Study groups" icon="users" variant="secondary" compact onPress={() => router.push("/community/study-groups")} />
      </Row>
      <SectionTitle title="Communities" action={{ label: "See all", onPress: () => router.push("/community/groups") }} />
      {groups.data ? (
        <FlatList
          horizontal
          data={groups.data}
          keyExtractor={(g) => g.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.groupRow}
          renderItem={({ item }) => <GroupCard group={item} compact />}
        />
      ) : groups.error ? (
        <Txt variant="small" muted>
          Communities could not be loaded. Pull down to try again.
        </Txt>
      ) : null}
      <Segmented
        options={[
          { value: "for_you", label: "For you" },
          { value: "all", label: "Everything" },
          { value: "saved", label: "Saved" },
          { value: "mine", label: "Mine" },
        ]}
        value={view}
        onChange={setView}
      />
    </View>
  );

  return (
    <FlatList<PostView>
      data={feed.data ?? []}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={header}
      refreshControl={
        <RefreshControl
          refreshing={feed.refreshing}
          onRefresh={() => {
            void feed.refresh();
            void groups.reload();
          }}
          tintColor={colors.grape}
        />
      }
      ListEmptyComponent={
        feed.data === undefined ? (
          feed.error ? (
            <ErrorState error={feed.error} onRetry={() => void feed.refresh()} />
          ) : (
            <LoadingState label="Loading discussions…" />
          )
        ) : (
          <EmptyState
            doodle="together"
            title={view === "saved" ? "Nothing saved yet" : view === "mine" ? "You have not posted yet" : "It is quiet in here"}
            body={view === "saved" ? "Save a discussion to find it again quickly." : "Ask a question, share a study tip or celebrate a small win. Someone else is wondering the same thing."}
            action={view === "saved" ? undefined : { label: "Start a discussion", onPress: () => router.push("/community/new-post") }}
          />
        )
      }
      renderItem={({ item }) => <PostCard post={item} />}
    />
  );
}

/* ───────────── Account ───────────── */

function workspaceSubtitle(kind: Workspace["kind"], status: string): string {
  if (kind === "talent") return verificationStatus(status).label;
  if (kind === "partner") return status === "approved" ? "Verified organisation" : status === "pending" ? "Verification in review" : status === "clarification" ? "More information needed" : status === "rejected" ? "Not approved" : "Suspended";
  return "Learning, community and bookings";
}

/** Profile summary, workspace switcher and every account setting. Used by the student Profile tab and the shared Account screen. */
export function AccountPanel() {
  const { me, workspaces, workspace, selectWorkspace, signOut, refresh } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  if (!me) return null;
  const { session, profile } = me;
  const hasTalent = session.talentStatus !== null;

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void refresh().finally(() => setRefreshing(false));
      }}
    >
      <Card>
        <Row gap={3}>
          <Avatar name={session.displayName} hue={profile.avatar_hue} size={60} />
          <View style={styles.flex}>
            <Txt variant="heading">{session.displayName}</Txt>
            <Txt variant="small" muted>
              {session.email}
            </Txt>
            {session.status === "suspended" ? <StatusPill label="Account suspended" tone="danger" /> : null}
          </View>
        </Row>
        <Button label="Edit profile" variant="secondary" compact onPress={() => router.push("/settings/profile")} />
      </Card>
      <VerifyEmailBanner />

      <SectionTitle title="Your workspaces" />
      {workspaces.map((option) => {
        const active = workspace !== null && workspaceKey(workspace) === workspaceKey(option.workspace);
        return (
          <ListItem
            key={workspaceKey(option.workspace)}
            icon={option.workspace.kind === "student" ? "book-open" : option.workspace.kind === "talent" ? "award" : "briefcase"}
            title={option.label}
            subtitle={workspaceSubtitle(option.workspace.kind, option.status)}
            right={active ? <StatusPill label="Current" tone="positive" /> : undefined}
            onPress={() => {
              selectWorkspace(option.workspace);
              router.replace(workspaceRoute(option.workspace));
            }}
          />
        );
      })}
      {!hasTalent ? <ListItem icon="award" title="Become an expert" subtitle="Apply to teach, with evidence our team reviews." onPress={() => router.push("/talent-setup/profile")} /> : null}
      <ListItem icon="briefcase" title="Register a partner organisation" subtitle="For tutoring businesses and education providers." onPress={() => router.push("/partner-setup/apply")} />

      <SectionTitle title="Activity" />
      <ListItem icon="message-square" title="Community" onPress={() => router.push("/community")} />
      <ListItem icon="credit-card" title="Payments and receipts" onPress={() => router.push("/payments")} />
      <ListItem icon="bell" title="Notifications" subtitle={me.unreadNotifications > 0 ? `${me.unreadNotifications} unread` : undefined} onPress={() => router.push("/notifications")} />

      <SectionTitle title="Settings" />
      <ListItem icon="sliders" title="Notifications and consent" onPress={() => router.push("/settings/preferences")} />
      <ListItem icon="shield" title="Password and devices" onPress={() => router.push("/settings/security")} />
      <ListItem icon="slash" title="Blocked people" onPress={() => router.push("/settings/blocked")} />
      <ListItem icon="life-buoy" title="Help and support" onPress={() => router.push("/support")} />
      <ListItem icon="trash-2" title="Delete my account" destructive onPress={() => router.push("/settings/delete-account")} />

      <Button
        label="Sign out"
        variant="secondary"
        icon="log-out"
        onPress={() => confirm("Sign out?", "You will need your password to sign in again on this device.", "Sign out", () => void signOut())}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 },
  segmentWrap: { paddingHorizontal: space[4], paddingTop: space[3] },
  header: { gap: space[3], marginBottom: space[1] },
  groupRow: { gap: space[3], paddingVertical: 2 },
});
