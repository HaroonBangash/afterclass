import type { BookingView } from "@afterclass/api-client";
import { Stack, router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Linking, View } from "react-native";
import { BuyerFeeSummary, DateTimeChooser, TalentFeeSummary } from "@/components/shared";
import {
  Banner,
  Button,
  Card,
  CheckRow,
  Chips,
  ErrorBanner,
  Input,
  KeyValue,
  QueryBoundary,
  RatingInput,
  Row,
  Screen,
  SectionTitle,
  Sheet,
  StatusPill,
  TextArea,
  Txt,
} from "@/components/ui";
import { api } from "@/lib/api";
import { webLink } from "@/lib/config";
import { bookingStatus, deviceTimezone, labelise, money, payoutStatus, when } from "@/lib/format";
import { useAction, useQuery, type Query } from "@/lib/query";

type SheetName = "schedule" | "deliver" | "dispute" | "cancel" | "review" | "link" | null;

/** One line that says what happens next and who needs to act (UX-001 §03 "Interaction principle"). */
function nextStep(booking: BookingView): string {
  const talent = booking.perspective === "talent";
  if (booking.open_case) return "Our team is reviewing this booking. Nobody needs to do anything until they have decided, and the payout is paused meanwhile.";
  switch (booking.state) {
    case "awaiting_payment":
      return talent ? "Waiting for the buyer to pay. The booking is confirmed only when payment goes through." : "Next: complete payment to confirm this booking. You have not been charged yet.";
    case "confirmed":
      return "Next: agree a session time. Either of you can suggest one.";
    case "scheduled":
      return talent ? "The session is scheduled. After it starts you can record it as delivered." : "Your session is scheduled. You will get a reminder beforehand.";
    case "in_progress":
      return talent ? "Next: record the session as delivered with a short summary." : "Your session is under way.";
    case "completion_pending":
      return talent ? "Waiting for the buyer to confirm the session went ahead." : "Next: confirm the session went ahead, or tell us if something was not right.";
    case "completed":
      return talent ? "Completed. Your earnings are shown below." : "Completed. A review helps other learners.";
    case "cancelled":
      return "This booking was cancelled.";
    default:
      return "";
  }
}

export default function BookingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery(() => api.bookings.get(id), [id], { pollMs: 30_000 });
  return (
    <>
      <Stack.Screen options={{ title: "Booking" }} />
      <QueryBoundary query={query} loadingLabel="Loading booking…">
        {(booking) => <BookingBody booking={booking} query={query} />}
      </QueryBoundary>
    </>
  );
}

function BookingBody({ booking, query }: { booking: BookingView; query: Query<BookingView> }) {
  const [sheet, setSheet] = useState<SheetName>(null);
  const action = useAction();
  const status = bookingStatus(booking.state, booking.perspective);
  const isTalent = booking.perspective === "talent";
  const id = booking.id;
  const done = async <R,>(task: () => Promise<R>) => {
    const result = await action.run(task);
    if (result !== undefined) {
      setSheet(null);
      await query.reload();
    }
    return result;
  };

  const pay = async () => {
    const checkout = await action.run(() => api.bookings.checkout(id), { alertOnError: true });
    if (!checkout) return;
    // Payment happens on the provider's hosted page, never inside the app. The booking is only
    // confirmed when the server receives the provider's signed confirmation.
    // The simulated provider's page is served by the AfterClass web app itself, so it is opened on the
    // origin this device can reach (a server-side "localhost" link would not resolve on a phone or emulator).
    // `app=1` tells the hosted page to offer a link back into the app instead of the web booking page.
    const url = checkout.simulated ? `${webLink(checkout.checkoutUrl.replace(/^https?:\/\/[^/]+/, ""))}?app=1` : checkout.checkoutUrl;
    await WebBrowser.openBrowserAsync(url);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await query.reload();
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  };

  const proposed = booking.sessions.filter((s) => s.status === "proposed");
  const scheduled = booking.sessions.filter((s) => s.status === "scheduled");
  const scope = booking.scope as Record<string, string | number | undefined>;

  return (
    <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt variant="caption">{(booking.subject || "Learning support").toUpperCase()}</Txt>
          <StatusPill label={booking.open_case ? "Under review" : status.label} tone={booking.open_case ? "danger" : status.tone} />
        </Row>
        <Txt variant="title" accessibilityRole="header">
          {booking.title}
        </Txt>
        <Txt variant="small" muted>
          {isTalent ? `For ${booking.buyer_label}${booking.learner_pseudonym ? ` · learner ${booking.learner_pseudonym}` : ""}` : `With ${booking.talent_name}`}
        </Txt>
        <Txt variant="small">{nextStep(booking)}</Txt>
      </Card>

      {booking.open_case ? (
        <Banner tone="warning" title={booking.open_case.kind === "refund" ? "Cancellation and refund under review" : booking.open_case.kind === "chargeback" ? "Payment dispute under review" : "A problem was raised on this booking"}>
          {`Raised ${when(booking.open_case.created_at)}. A member of our team decides the outcome; you will be notified.`}
        </Banner>
      ) : booking.last_case?.decision_reason ? (
        <Banner tone="info" title={`Outcome: ${labelise(booking.last_case.outcome ?? "decided")}`}>
          {booking.last_case.decision_reason}
        </Banner>
      ) : null}
      {booking.state === "cancelled" && booking.cancel_reason ? <Banner tone="neutral" title="Why it was cancelled">{booking.cancel_reason}</Banner> : null}
      <ErrorBanner error={sheet === null ? action.error : null} />

      {/* Primary actions. The server decides which are available (`booking.can`). */}
      {booking.can.pay ? <Button label={`Pay ${money(booking.total_minor, booking.currency)} securely`} loading={action.busy} onPress={() => void pay()} sticker /> : null}
      {booking.can.confirmCompletion ? <Button label="Confirm the session went ahead" loading={action.busy} onPress={() => void done(() => api.bookings.confirmCompletion(id))} sticker /> : null}
      {booking.can.markDelivered ? <Button label="Record session as delivered" onPress={() => setSheet("deliver")} sticker /> : null}
      {booking.can.review ? <Button label="Leave a review" icon="star" variant="secondary" onPress={() => setSheet("review")} /> : null}
      {booking.conversation_id ? <Button label="Open conversation" icon="message-circle" variant="secondary" onPress={() => router.push(`/conversations/${booking.conversation_id}`)} /> : null}

      <SectionTitle title="Sessions" action={booking.can.proposeSession ? { label: "Suggest a time", onPress: () => setSheet("schedule") } : undefined} />
      {booking.sessions.length === 0 ? (
        <Card>
          <Txt variant="small" muted>
            {booking.state === "awaiting_payment" ? "Sessions can be scheduled once payment is confirmed." : "No time agreed yet."}
          </Txt>
        </Card>
      ) : null}
      {proposed.map((session) => (
        <Card key={session.id} accent="wash">
          <Txt variant="bodyStrong">Suggested: {when(session.starts_at)}</Txt>
          <Txt variant="small" muted>
            {session.proposed_by_me ? "You suggested this. Waiting for the other side to answer." : "Suggested by the other side. Does this time work for you?"}
          </Txt>
          {!session.proposed_by_me && booking.can.proposeSession ? (
            <Row gap={2} wrap>
              <Button label="Accept" compact loading={action.busy} onPress={() => void done(() => api.bookings.respondToSession(session.id, true))} />
              <Button label="Does not work" variant="secondary" compact onPress={() => void done(() => api.bookings.respondToSession(session.id, false))} />
            </Row>
          ) : null}
        </Card>
      ))}
      {booking.sessions
        .filter((s) => s.status !== "proposed")
        .map((session) => (
          <Card key={session.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt variant="bodyStrong" style={{ flex: 1 }}>
                {when(session.starts_at)}
              </Txt>
              <StatusPill label={labelise(session.status)} tone={session.status === "scheduled" ? "info" : session.status === "attended" ? "positive" : "neutral"} />
            </Row>
            {session.note ? (
              <Txt variant="small" muted>
                {session.note}
              </Txt>
            ) : null}
          </Card>
        ))}
      {booking.meeting_url ? (
        <Card accent="blue" onPress={() => void Linking.openURL(booking.meeting_url!)} accessibilityLabel="Open meeting link">
          <Txt variant="bodyStrong">Meeting link</Txt>
          <Txt variant="small" selectable>
            {booking.meeting_url}
          </Txt>
        </Card>
      ) : scheduled.length > 0 && !isTalent ? (
        <Txt variant="small" muted>
          Your specialist will add the meeting link here.
        </Txt>
      ) : null}
      {isTalent && ["confirmed", "scheduled", "in_progress"].includes(booking.state) ? (
        <Button label={booking.meeting_url ? "Change meeting link" : "Add meeting link"} icon="video" variant="secondary" compact onPress={() => setSheet("link")} />
      ) : null}

      <SectionTitle title={isTalent ? "Your earnings" : "Price"} />
      {isTalent ? (
        <TalentFeeSummary baseMinor={booking.base_minor} talentFeeMinor={booking.talent_fee_minor ?? 0} netMinor={booking.talent_net_minor ?? 0} talentFeeBps={booking.fee_rates.talentFeeBps} currency={booking.currency} />
      ) : (
        <BuyerFeeSummary
          fees={{
            baseMinor: booking.base_minor,
            buyerFeeMinor: booking.buyer_fee_minor ?? 0,
            taxMinor: 0,
            totalMinor: booking.total_minor ?? booking.base_minor,
            currency: booking.currency,
            rates: { buyerFeeBps: booking.fee_rates.buyerFeeBps },
          }}
        />
      )}
      {!isTalent && booking.payment ? (
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt variant="bodyStrong">Payment</Txt>
            <StatusPill label={labelise(booking.payment.state)} tone={booking.payment.state === "captured" ? "positive" : booking.payment.state === "failed" ? "danger" : "info"} />
          </Row>
          {booking.payment.state === "failed" ? <Txt variant="small">The last attempt did not go through. Nothing was charged; you can try again.</Txt> : null}
          {booking.payment.refunded_minor > 0 ? <Txt variant="small">Refunded: {money(booking.payment.refunded_minor, booking.currency)}</Txt> : null}
        </Card>
      ) : null}
      {booking.payout ? (
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt variant="bodyStrong">Payout</Txt>
            <StatusPill {...payoutStatus(booking.payout.state)} />
          </Row>
          <Txt variant="small">Payable: {money(booking.payout.amount_minor, booking.currency)}</Txt>
          {booking.payout.hold_reason ? <Txt variant="small">On hold: {booking.payout.hold_reason}</Txt> : null}
          {booking.payout.failure_reason ? <Txt variant="small">Payout issue: {booking.payout.failure_reason}. Our finance team has been alerted.</Txt> : null}
        </Card>
      ) : null}

      <SectionTitle title="What was agreed" />
      <Card>
        <KeyValue label="Learning goal" value={String(scope.learning_goal ?? "")} />
        <KeyValue label="Teaching approach" value={String(scope.learning_plan ?? "")} />
        <KeyValue label="Included" value={String(scope.scope ?? "")} />
        <KeyValue label="Sessions" value={scope.session_count ? `${scope.session_count} × ${scope.session_minutes} minutes` : null} />
        <KeyValue label="Institution's rules" value={String(scope.institutional_rules ?? "")} />
        <Txt variant="caption">POLICY VERSION {booking.policy_version.toUpperCase()}</Txt>
      </Card>
      {booking.delivery_summary ? (
        <Card accent="lime">
          <Txt variant="bodyStrong">Session summary</Txt>
          <Txt variant="small">{booking.delivery_summary}</Txt>
        </Card>
      ) : null}
      {booking.my_review ? (
        <Card>
          <Txt variant="bodyStrong">Your review: {booking.my_review.rating} out of 5</Txt>
          {booking.my_review.body ? <Txt variant="small">{booking.my_review.body}</Txt> : null}
        </Card>
      ) : null}

      <SectionTitle title="History" />
      <Card>
        {booking.history.map((entry, index) => (
          <View key={index}>
            <Txt variant="smallStrong">{bookingStatus(entry.to_state, booking.perspective).label}</Txt>
            <Txt variant="small" muted>
              {when(entry.created_at)}
              {entry.actor_name ? ` · ${entry.actor_name}` : entry.actor_kind === "provider" ? " · payment provider" : entry.actor_kind === "system" ? " · automatic" : ""}
              {entry.reason ? ` · ${entry.reason}` : ""}
            </Txt>
          </View>
        ))}
      </Card>

      {booking.can.dispute ? <Button label="Something was not right" icon="alert-circle" variant="secondary" onPress={() => setSheet("dispute")} /> : null}
      {booking.can.cancel ? <Button label="Cancel booking" variant="danger" onPress={() => setSheet("cancel")} /> : null}
      {isTalent && !booking.open_case && booking.state !== "cancelled" ? (
        <Txt variant="small" muted>
          Have a concern about this booking? Contact support so the same team hears both sides.
        </Txt>
      ) : null}

      <ScheduleSheet visible={sheet === "schedule"} onClose={() => setSheet(null)} booking={booking} action={action} onSubmit={(input) => done(() => api.bookings.proposeSession(id, input))} />
      <DeliverSheet visible={sheet === "deliver"} onClose={() => setSheet(null)} action={action} onSubmit={(input) => done(() => api.bookings.markDelivered(id, input))} />
      <DisputeSheet visible={sheet === "dispute"} onClose={() => setSheet(null)} action={action} onSubmit={(input) => done(() => api.bookings.openDispute(id, input))} />
      <ReasonSheet
        visible={sheet === "cancel"}
        onClose={() => setSheet(null)}
        action={action}
        title="Cancel this booking"
        note={
          booking.state === "awaiting_payment"
            ? "Nothing has been charged. The request will reopen so another proposal can be chosen."
            : "Because this booking is paid, cancelling opens a refund review. Our finance team applies the cancellation policy and confirms the outcome; nothing is refunded automatically."
        }
        confirmLabel="Cancel booking"
        onSubmit={(reason) => done(() => api.bookings.cancel(id, reason))}
      />
      <ReviewSheet visible={sheet === "review"} onClose={() => setSheet(null)} action={action} isTalent={isTalent} onSubmit={(input) => done(() => api.bookings.review(id, input))} />
      <LinkSheet visible={sheet === "link"} onClose={() => setSheet(null)} action={action} initial={booking.meeting_url ?? ""} onSubmit={(url) => done(() => api.bookings.setMeetingLink(id, url))} />
    </Screen>
  );
}

type ActionState = ReturnType<typeof useAction>;

function ScheduleSheet({ visible, onClose, booking, action, onSubmit }: { visible: boolean; onClose: () => void; booking: BookingView; action: ActionState; onSubmit: (input: { startsAt: string; durationMinutes: number; timezone: string; meetingUrl?: string; replacesSessionId?: string }) => Promise<unknown> }) {
  const [start, setStart] = useState<Date | null>(null);
  const [duration, setDuration] = useState<number>(Number((booking.scope as { session_minutes?: number }).session_minutes) || 60);
  const [meetingUrl, setMeetingUrl] = useState("");
  // A booking whose session has started is no longer schedulable, so any scheduled session here is still ahead.
  const current = booking.sessions.find((s) => s.status === "scheduled");
  const isTalent = booking.perspective === "talent";
  return (
    <Sheet visible={visible} onClose={onClose} title={current ? "Suggest a new time" : "Suggest a session time"}>
      <Txt variant="small" muted>
        {current ? `This replaces the session on ${when(current.starts_at)} once the other side accepts. Until then the current time stands.` : "The other side will be asked to accept. Times are shown to each person in their own time zone."}
      </Txt>
      <ErrorBanner error={action.error} />
      <DateTimeChooser value={start} onChange={setStart} />
      <Chips
        label="Length"
        options={[30, 45, 60, 90, 120].map((m) => ({ value: m, label: `${m} min` }))}
        value={duration}
        onChange={(value) => setDuration(value ?? 60)}
        error={action.fields.durationMinutes}
      />
      {isTalent ? <Input label="Meeting link (optional)" hint="A secure https:// link. Only the people on this booking can see it." value={meetingUrl} onChangeText={setMeetingUrl} autoCapitalize="none" keyboardType="url" error={action.fields.meetingUrl} /> : null}
      <Button
        label="Send suggestion"
        loading={action.busy}
        disabled={!start}
        onPress={() => start && void onSubmit({ startsAt: start.toISOString(), durationMinutes: duration, timezone: deviceTimezone(), meetingUrl: meetingUrl.trim() || undefined, replacesSessionId: current?.id })}
      />
    </Sheet>
  );
}

function DeliverSheet({ visible, onClose, action, onSubmit }: { visible: boolean; onClose: () => void; action: ActionState; onSubmit: (input: { summary: string; attended: boolean }) => Promise<unknown> }) {
  const [summary, setSummary] = useState("");
  const [noShow, setNoShow] = useState(false);
  return (
    <Sheet visible={visible} onClose={onClose} title="Record the session">
      <Txt variant="small" muted>
        Summarise what you taught. The buyer is then asked to confirm. Do not attach or describe completed assessed work: that is not a permitted deliverable.
      </Txt>
      <ErrorBanner error={action.error} />
      <TextArea label="What did the session cover?" value={summary} onChangeText={setSummary} maxLength={2000} error={action.fields.summary} />
      <CheckRow label="The learner did not attend" checked={noShow} onChange={setNoShow} />
      <Button label="Record as delivered" loading={action.busy} disabled={summary.trim().length < 30} onPress={() => void onSubmit({ summary: summary.trim(), attended: !noShow })} />
      {summary.trim().length < 30 ? (
        <Txt variant="small" muted>
          Please write at least a couple of sentences.
        </Txt>
      ) : null}
    </Sheet>
  );
}

const DISPUTE_CATEGORIES = [
  { value: "not_delivered", label: "Session did not happen" },
  { value: "quality", label: "Quality of teaching" },
  { value: "scope", label: "Not what was agreed" },
  { value: "conduct", label: "Conduct" },
  { value: "integrity", label: "Academic integrity concern" },
  { value: "other", label: "Something else" },
] as const;

function DisputeSheet({ visible, onClose, action, onSubmit }: { visible: boolean; onClose: () => void; action: ActionState; onSubmit: (input: { category: (typeof DISPUTE_CATEGORIES)[number]["value"]; detail: string }) => Promise<unknown> }) {
  const [category, setCategory] = useState<(typeof DISPUTE_CATEGORIES)[number]["value"] | null>(null);
  const [detail, setDetail] = useState("");
  return (
    <Sheet visible={visible} onClose={onClose} title="Tell us what was not right">
      <Txt variant="small" muted>
        This pauses the booking and the specialist&apos;s payout while a member of our team reviews it. We may contact both of you.
      </Txt>
      <ErrorBanner error={action.error} />
      <Chips label="What happened?" options={DISPUTE_CATEGORIES} value={category} onChange={setCategory} error={action.fields.category} />
      <TextArea label="Describe the problem" value={detail} onChangeText={setDetail} maxLength={3000} error={action.fields.detail} />
      <Button label="Send to our team" loading={action.busy} disabled={!category || detail.trim().length < 30} onPress={() => category && void onSubmit({ category, detail: detail.trim() })} />
    </Sheet>
  );
}

function ReasonSheet({ visible, onClose, action, title, note, confirmLabel, onSubmit }: { visible: boolean; onClose: () => void; action: ActionState; title: string; note: string; confirmLabel: string; onSubmit: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState("");
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Txt variant="small" muted>
        {note}
      </Txt>
      <ErrorBanner error={action.error} />
      <TextArea label="Reason" value={reason} onChangeText={setReason} maxLength={1000} error={action.fields.reason} />
      <Button label={confirmLabel} variant="danger" loading={action.busy} disabled={reason.trim().length < 5} onPress={() => void onSubmit(reason.trim())} />
    </Sheet>
  );
}

function ReviewSheet({ visible, onClose, action, isTalent, onSubmit }: { visible: boolean; onClose: () => void; action: ActionState; isTalent: boolean; onSubmit: (input: { rating: number; body?: string }) => Promise<unknown> }) {
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  return (
    <Sheet visible={visible} onClose={onClose} title="Leave a review">
      <Txt variant="small" muted>
        {isTalent ? "Your feedback is shared privately with the buyer." : "Your review appears on the specialist's profile with your first name. Describe the teaching; reviews cannot promise grades."}
      </Txt>
      <ErrorBanner error={action.error} />
      <RatingInput value={rating} onChange={setRating} />
      <TextArea label="What was it like? (optional)" value={body} onChangeText={setBody} maxLength={1500} error={action.fields.body} />
      <Button label="Submit review" loading={action.busy} disabled={rating === 0} onPress={() => void onSubmit({ rating, body: body.trim() || undefined })} />
    </Sheet>
  );
}

function LinkSheet({ visible, onClose, action, initial, onSubmit }: { visible: boolean; onClose: () => void; action: ActionState; initial: string; onSubmit: (url: string) => Promise<unknown> }) {
  const [url, setUrl] = useState(initial);
  return (
    <Sheet visible={visible} onClose={onClose} title="Meeting link">
      <ErrorBanner error={action.error} />
      <Input label="Secure meeting link" hint="Must start with https://" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" error={action.fields.meetingUrl} />
      <Button label="Save link" loading={action.busy} disabled={!/^https:\/\/\S+$/i.test(url.trim())} onPress={() => void onSubmit(url.trim())} />
    </Sheet>
  );
}
