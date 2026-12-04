/** Summary cards for the main objects. Each one links to its detail screen. */
import type {
  BookingListItem,
  EventView,
  GroupView,
  OpportunityView,
  PostView,
  ProposalView,
  RequestView,
  TalentCard as TalentCardData,
} from "@afterclass/api-client";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { ago, bookingStatus, money, proposalStatus, requestStatus, when } from "@/lib/format";
import { colors, space, type Accent } from "@/theme";
import { Avatar, Card, Icon, Row, StatusPill, Txt } from "./ui";

export function TalentCard({ talent, note }: { talent: TalentCardData; note?: string | null }) {
  return (
    <Card onPress={() => router.push(`/expert/${talent.account_id}`)} accessibilityLabel={`${talent.display_name}, ${talent.headline}`}>
      <Row gap={3} style={styles.top}>
        <Avatar name={talent.display_name} hue={talent.avatar_hue} size={48} />
        <View style={styles.flex}>
          <Row gap={1}>
            <Txt variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
              {talent.display_name}
            </Txt>
            <Icon name="check-circle" size={16} color={colors.grape} />
          </Row>
          <Txt variant="small" muted numberOfLines={2}>
            {talent.headline}
          </Txt>
        </View>
      </Row>
      <Txt variant="small" numberOfLines={2}>
        {talent.skills.join(" · ") || "Verified specialist"}
      </Txt>
      <Row style={styles.between}>
        <Txt variant="smallStrong">{money(talent.hourly_rate_minor, talent.currency)} / hour</Txt>
        {/* Genuine reviews only. A specialist without reviews is shown as new, never with a made-up score. */}
        {talent.rating_count > 0 ? (
          <Row gap={1}>
            <Icon name="star" size={14} color={colors.grape} />
            <Txt variant="smallStrong">
              {talent.rating_avg?.toFixed(1)} ({talent.rating_count})
            </Txt>
          </Row>
        ) : (
          <StatusPill label="New specialist" tone="info" />
        )}
      </Row>
      {note ? (
        <Txt variant="small" muted>
          Note: {note}
        </Txt>
      ) : null}
    </Card>
  );
}

export function RequestCard({ request }: { request: RequestView }) {
  const status = requestStatus(request.state);
  return (
    <Card onPress={() => router.push(`/requests/${request.id}`)} accessibilityLabel={`${request.title}, ${status.label}`}>
      <Row style={styles.between}>
        <Txt variant="caption">{request.subject.toUpperCase()}</Txt>
        <StatusPill {...status} />
      </Row>
      <Txt variant="bodyStrong" numberOfLines={2}>
        {request.title}
      </Txt>
      <Row style={styles.between}>
        <Txt variant="small" muted>
          Budget {money(request.budget_minor, request.currency)}
          {request.learner_pseudonym ? ` · ${request.learner_pseudonym}` : ""}
        </Txt>
        {request.state === "open" ? (
          <Txt variant="smallStrong" color={colors.grapeDeep}>
            {request.proposal_count} proposal{request.proposal_count === 1 ? "" : "s"}
          </Txt>
        ) : null}
      </Row>
      {request.state === "clarification" ? (
        <Txt variant="small" color={colors.warningInk}>
          We have a question before this can go to specialists.
        </Txt>
      ) : null}
    </Card>
  );
}

export function BookingCard({ booking, perspective }: { booking: BookingListItem; perspective: "buyer" | "talent" }) {
  const status = bookingStatus(booking.state, perspective);
  return (
    <Card onPress={() => router.push(`/bookings/${booking.id}`)} accessibilityLabel={`${booking.title}, ${status.label}`}>
      <Row style={styles.between}>
        <Txt variant="caption">{(booking.subject || "Learning support").toUpperCase()}</Txt>
        <StatusPill label={booking.open_case ? "Under review" : status.label} tone={booking.open_case ? "danger" : status.tone} />
      </Row>
      <Txt variant="bodyStrong" numberOfLines={2}>
        {booking.title}
      </Txt>
      <Txt variant="small" muted>
        {perspective === "buyer" ? `With ${booking.talent_name}` : `For ${booking.buyer_label}${booking.learner_pseudonym ? ` · ${booking.learner_pseudonym}` : ""}`}
      </Txt>
      <Row style={styles.between}>
        <Row gap={1}>
          <Icon name="calendar" size={14} color={colors.mutedInk} />
          <Txt variant="small" muted>
            {booking.next_session_at ? when(booking.next_session_at) : "No session scheduled"}
          </Txt>
        </Row>
        <Txt variant="smallStrong">{perspective === "buyer" ? money(booking.total_minor, booking.currency) : `${money(booking.talent_net_minor, booking.currency)} net`}</Txt>
      </Row>
    </Card>
  );
}

export function OpportunityCard({ opportunity }: { opportunity: OpportunityView }) {
  const mine = opportunity.my_proposal_state ? proposalStatus(opportunity.my_proposal_state, opportunity.my_proposal_moderation ?? "pending") : null;
  return (
    <Card onPress={() => router.push(`/opportunities/${opportunity.id}`)} accessibilityLabel={opportunity.title}>
      <Row style={styles.between}>
        <Txt variant="caption">{opportunity.subject.toUpperCase()}</Txt>
        {opportunity.direct ? <StatusPill label="Direct request" tone="positive" /> : mine ? <StatusPill label={`You: ${mine.label}`} tone={mine.tone} /> : null}
      </Row>
      <Txt variant="bodyStrong" numberOfLines={2}>
        {opportunity.title}
      </Txt>
      <Txt variant="small" muted numberOfLines={2}>
        {opportunity.learning_goal}
      </Txt>
      <Row style={styles.between}>
        <Txt variant="smallStrong">Budget {money(opportunity.budget_minor, opportunity.currency)}</Txt>
        <Txt variant="small" muted>
          {opportunity.buyer_type === "partner" ? "Partner organisation" : "Student"} · {opportunity.competing_proposals} proposal{opportunity.competing_proposals === 1 ? "" : "s"}
        </Txt>
      </Row>
    </Card>
  );
}

export function ProposalCard({ proposal, onWithdraw }: { proposal: ProposalView; onWithdraw?: () => void }) {
  const status = proposalStatus(proposal.state, proposal.moderation_state);
  return (
    <Card onPress={() => router.push(`/opportunities/${proposal.request_id}`)} accessibilityLabel={`Proposal for ${proposal.request_title}, ${status.label}`}>
      <Row style={styles.between}>
        <Txt variant="caption">{proposal.subject.toUpperCase()}</Txt>
        <StatusPill {...status} />
      </Row>
      <Txt variant="bodyStrong" numberOfLines={2}>
        {proposal.request_title}
      </Txt>
      <Txt variant="small" muted>
        {money(proposal.base_minor, proposal.currency)} · {proposal.session_count} × {proposal.session_minutes} min · sent {ago(proposal.created_at)}
      </Txt>
      {proposal.moderation_reason && proposal.state === "rejected" ? (
        <Txt variant="small" color={colors.dangerInk}>
          {proposal.moderation_reason}
        </Txt>
      ) : null}
      {onWithdraw && proposal.state === "submitted" ? (
        <Txt variant="smallStrong" color={colors.dangerInk} onPress={onWithdraw} accessibilityRole="button" style={styles.inlineAction}>
          Withdraw proposal
        </Txt>
      ) : null}
    </Card>
  );
}

const ACCENTS: Record<string, Accent> = { grape: "lavender", lime: "lime", peach: "peach", blue: "blue", lavender: "lavender" };

export function GroupCard({ group, compact }: { group: GroupView; compact?: boolean }) {
  return (
    <Card accent={ACCENTS[group.accent] ?? "lavender"} outlined onPress={() => router.push(`/community/group/${group.slug}`)} accessibilityLabel={`${group.name} community`} style={compact ? styles.groupCompact : undefined}>
      <Txt variant="heading" numberOfLines={2}>
        {group.name}
      </Txt>
      {compact ? null : (
        <Txt variant="small" numberOfLines={3}>
          {group.description}
        </Txt>
      )}
      <Txt variant="caption" color={colors.ink}>
        {group.joined ? "JOINED · " : ""}
        {group.kind === "study_group" && group.capacity ? `${group.member_count} OF ${group.capacity} PLACES` : `${group.post_count} DISCUSSION${group.post_count === 1 ? "" : "S"}`}
      </Txt>
    </Card>
  );
}

const KIND_LABEL: Record<string, string> = { question: "Question", resource: "Resource", win: "Small win", discussion: "Discussion" };

export function PostCard({ post }: { post: PostView }) {
  return (
    <Card onPress={() => router.push(`/community/post/${post.id}`)} accessibilityLabel={`${post.title}, by ${post.author_name}`}>
      <Row gap={2}>
        <Avatar name={post.author_name} hue={post.author_hue} size={32} />
        <View style={styles.flex}>
          <Row gap={1}>
            <Txt variant="smallStrong" numberOfLines={1} style={styles.shrink}>
              {post.author_name}
            </Txt>
            {post.author_is_talent ? <Icon name="check-circle" size={14} color={colors.grape} /> : null}
          </Row>
          <Txt variant="caption">
            {post.group_name.toUpperCase()} · {ago(post.created_at).toUpperCase()}
          </Txt>
        </View>
        {post.status === "pending" ? <StatusPill label="Held for review" tone="warning" /> : <StatusPill label={KIND_LABEL[post.kind] ?? post.kind} tone={post.kind === "question" ? "info" : "neutral"} />}
      </Row>
      <Txt variant="bodyStrong" numberOfLines={2}>
        {post.title}
      </Txt>
      <Txt variant="small" muted numberOfLines={3}>
        {post.body}
      </Txt>
      <Row gap={4}>
        <Row gap={1}>
          <Icon name="message-circle" size={15} color={colors.mutedInk} />
          <Txt variant="small" muted>
            {post.comment_count}
          </Txt>
        </Row>
        <Row gap={1}>
          <Icon name="heart" size={15} color={post.my_reaction ? colors.grape : colors.mutedInk} />
          <Txt variant="small" muted>
            {post.reaction_count}
          </Txt>
        </Row>
        {post.saved ? <Icon name="bookmark" size={15} color={colors.grape} /> : null}
      </Row>
    </Card>
  );
}

export function EventCard({ event, onToggle, busy }: { event: EventView; onToggle: () => void; busy?: boolean }) {
  const full = event.attending >= event.capacity && !event.going;
  return (
    <Card accent={event.kind === "office_hours" ? "blue" : "lavender"} outlined>
      <Txt variant="caption" color={colors.ink}>
        {event.kind === "office_hours" ? "EXPERT OFFICE HOURS" : "STUDY SESSION"} · {event.group_name.toUpperCase()}
      </Txt>
      <Txt variant="heading">{event.title}</Txt>
      <Txt variant="small">{event.description}</Txt>
      <Txt variant="smallStrong">{when(event.starts_at)}</Txt>
      <Txt variant="small">
        Hosted by {event.host_name}
        {event.host_is_talent ? " (verified specialist)" : ""} · {event.attending} of {event.capacity} places taken
      </Txt>
      {/* The server only returns the link to people who are attending. */}
      {event.meeting_url ? (
        <Txt variant="small" selectable>
          Meeting link: {event.meeting_url}
        </Txt>
      ) : null}
      {event.is_host ? (
        <StatusPill label="You are hosting" tone="positive" />
      ) : (
        <Txt
          variant="smallStrong"
          color={full ? colors.mutedInk : colors.grapeDeep}
          onPress={full || busy ? undefined : onToggle}
          accessibilityRole="button"
          accessibilityState={{ disabled: full || !!busy }}
          style={styles.inlineAction}
        >
          {event.going ? "I can no longer come" : full ? "This session is full" : "I'm coming"}
        </Txt>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  top: { alignItems: "flex-start" },
  between: { justifyContent: "space-between", flexWrap: "wrap", rowGap: space[1], gap: space[2] },
  inlineAction: { paddingVertical: space[3], alignSelf: "flex-start", textDecorationLine: "underline" },
  groupCompact: { width: 190 },
});
