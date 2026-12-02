/**
 * Booking list and detail, shared by the student, talent and partner
 * workspaces. The `BookingView` returned by the server already reflects the
 * viewer's perspective and what they are allowed to do (`can.*`); this file
 * only presents it. Every button posts to a server action that is authorised
 * again on the server.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { formatBps } from "@afterclass/core";
import type { bookings } from "@afterclass/server";
import { DialogButton } from "@/components/ui/dialog";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, Card, DefinitionList, EmptyState, Notice, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { date, dateTime, money } from "@/lib/format";
import {
  cancelBookingAction,
  confirmCompletionAction,
  markDeliveredAction,
  openDisputeAction,
  proposeSessionAction,
  respondToSessionAction,
  setMeetingLinkAction,
  startCheckoutAction,
  submitReviewAction,
} from "./actions";
import { BookingStatus, BuyerFeeBreakdown, PaymentStatus, PayoutStatus, TalentFeeBreakdown, feesFromBooking } from "./status";

type BookingView = bookings.BookingView;
type BookingListItem = bookings.BookingListItem;

export function BookingList({ items, basePath, perspective, empty }: { items: BookingListItem[]; basePath: string; perspective: "buyer" | "talent"; empty: ReactNode }) {
  if (items.length === 0) return <>{empty}</>;
  return (
    <ul className="space-y-3">
      {items.map((booking) => (
        <li key={booking.id}>
          <Link href={`${basePath}/${booking.id}`} className="card block p-4 no-underline transition-colors hover:border-ink sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold">{booking.title}</h3>
                <p className="mt-0.5 text-sm text-muted-ink">
                  {booking.subject} · {perspective === "talent" ? `for ${booking.buyer_label}${booking.learner_pseudonym ? ` (${booking.learner_pseudonym})` : ""}` : `with ${booking.talent_name}`}
                  {booking.learner_pseudonym && perspective === "buyer" ? ` · learner ${booking.learner_pseudonym}` : ""}
                </p>
                <p className="mt-1 text-sm">
                  {booking.next_session_at ? (
                    <>
                      Next session <strong>{dateTime(booking.next_session_at)}</strong>
                    </>
                  ) : (
                    <span className="text-muted-ink">Booked {date(booking.created_at)}</span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <BookingStatus state={booking.state} perspective={perspective} />
                <span className="font-display font-bold">{money(perspective === "talent" ? booking.talent_net_minor : booking.total_minor)}</span>
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One sentence on where things stand, what happens next and whose move it is. */
function nextStep(booking: BookingView): { tone: "info" | "positive" | "warning" | "danger" | "neutral"; title: string; body: string } {
  const buyer = booking.perspective === "buyer";
  const hasProposed = booking.sessions.some((s) => s.status === "proposed");
  switch (booking.state) {
    case "awaiting_payment":
      return buyer
        ? { tone: "warning", title: "Pay to confirm your booking", body: "Your scope and price are fixed. The booking is confirmed once the payment provider confirms your payment." }
        : { tone: "info", title: "Waiting for the buyer to pay", body: "You do not need to do anything yet. Do not start work until the booking is confirmed." };
    case "confirmed":
      return hasProposed
        ? { tone: "info", title: "A session time has been suggested", body: "The other side needs to accept it, or suggest another." }
        : { tone: "positive", title: "Payment confirmed — agree a session time", body: "Either of you can suggest a time. The other accepts or suggests a different one." };
    case "scheduled":
      return { tone: "positive", title: "Session scheduled", body: buyer ? "Join using the meeting link at the agreed time." : "After the session, record that it took place with a short summary." };
    case "in_progress":
      return { tone: "info", title: "Session under way", body: buyer ? "Your specialist will record the session once it is finished." : "When you finish, record the session with a short summary of what you covered." };
    case "completion_pending":
      return buyer
        ? { tone: "warning", title: "Did the session go ahead as agreed?", body: "Confirm it so your specialist can be paid, or tell us if something was not right." }
        : { tone: "info", title: "Waiting for the buyer to confirm", body: "Your earnings become payable once they confirm. If they do not respond, our team reviews it." };
    case "completed":
      return { tone: "positive", title: "Completed", body: buyer ? "We hope it helped. A short review helps other learners and your specialist." : "Thank you. Your earnings are shown below." };
    case "disputed":
      return { tone: "danger", title: "Under review by our team", body: "This booking is paused while a member of staff looks into it. Payout is on hold until there is a decision." };
    case "cancelled":
      return { tone: "neutral", title: "Cancelled", body: booking.cancel_reason ?? "This booking was cancelled." };
  }
}

const SESSION_LABEL: Record<string, [string, "info" | "positive" | "warning" | "neutral" | "danger"]> = {
  proposed: ["Suggested", "warning"],
  scheduled: ["Confirmed", "positive"],
  attended: ["Took place", "positive"],
  cancelled: ["Cancelled", "neutral"],
  declined: ["Declined", "neutral"],
  no_show: ["Did not attend", "danger"],
};

function localInputValue(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}T18:00`;
}

function ProposeSessionForm({ booking, timezone, replaces }: { booking: BookingView; timezone: string; replaces?: string }) {
  const minutes = Number(booking.scope.session_minutes ?? 60);
  return (
    <ActionForm action={proposeSessionAction} className="space-y-4" successMessage="Time suggested.">
      <input type="hidden" name="bookingId" value={booking.id} />
      {replaces ? <input type="hidden" name="replacesSessionId" value={replaces} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="startsAtLocal" label="Date and time" type="datetime-local" required defaultValue={localInputValue(3)} />
        <Select
          name="durationMinutes"
          label="Length"
          required
          defaultValue={String(minutes)}
          options={[30, 45, 60, 90, 120].map((value) => ({ value: String(value), label: `${value} minutes` }))}
        />
      </div>
      <Field name="timezone" label="Time zone" required defaultValue={timezone} hint="The time above is in this zone. The other person sees it in theirs." />
      {booking.perspective === "talent" ? (
        <Field name="meetingUrl" label="Meeting link" type="url" defaultValue={booking.meeting_url ?? ""} placeholder="https://…" hint="Only you and the buyer can see this." />
      ) : null}
      <SubmitButton pendingLabel="Sending…">{replaces ? "Suggest new time" : "Suggest this time"}</SubmitButton>
    </ActionForm>
  );
}

export function BookingDetail({ booking, timezone, messagesBase, requestHref }: { booking: BookingView; timezone: string; messagesBase: string; requestHref?: string }) {
  const step = nextStep(booking);
  const buyer = booking.perspective === "buyer";
  const talent = booking.perspective === "talent";
  const scope = booking.scope as Record<string, string | number | undefined>;
  const upcoming = booking.sessions.filter((s) => s.status === "scheduled" || s.status === "proposed");

  return (
    <div className="space-y-8">
      <Notice tone={step.tone} title={step.title}>
        {step.body}
      </Notice>

      {booking.open_case ? (
        <Notice tone="warning" title={booking.open_case.kind === "refund" ? "Cancellation and refund under review" : "A problem was raised on this booking"}>
          <p className="whitespace-pre-line">{booking.open_case.detail}</p>
          <p className="mt-1 text-sm">Raised {date(booking.open_case.created_at)}. A member of our finance team decides the outcome; we will notify you both.</p>
        </Notice>
      ) : null}
      {!booking.open_case && booking.last_case ? (
        <Notice tone="info" title="Decision on this booking">
          <p>
            Outcome:{" "}
            <strong>
              {booking.last_case.outcome === "full_refund"
                ? "full refund to the buyer"
                : booking.last_case.outcome === "partial_refund"
                  ? "partial refund to the buyer"
                  : booking.last_case.outcome === "declined"
                    ? "request declined; the booking continues"
                    : "no refund; the specialist is paid"}
            </strong>
            {booking.last_case.decided_at ? ` (${date(booking.last_case.decided_at)})` : ""}
          </p>
          {booking.last_case.decision_reason ? <p className="mt-1 whitespace-pre-line">{booking.last_case.decision_reason}</p> : null}
        </Notice>
      ) : null}

      {/* ── Primary action for this state ─────────────────────────────── */}
      {booking.can.pay ? (
        <Card className="space-y-4">
          <BuyerFeeBreakdown fees={feesFromBooking(booking)} heading="Review and pay" />
          {booking.payment?.state === "failed" ? <Notice tone="danger" title="Your last payment did not go through">Nothing was charged. You can try again.</Notice> : null}
          <ActionForm action={startCheckoutAction}>
            <input type="hidden" name="bookingId" value={booking.id} />
            <SubmitButton pendingLabel="Opening checkout…">Continue to payment</SubmitButton>
          </ActionForm>
          <p className="text-sm text-muted-ink">
            Payments are in test mode: you will be taken to a <strong>simulated</strong> payment page. No card details are requested and no money moves.
          </p>
        </Card>
      ) : null}

      {booking.can.confirmCompletion ? (
        <Card tone="lime" className="space-y-4">
          <div>
            <h2 className="text-xl font-bold">Confirm your session</h2>
            {booking.delivery_summary ? (
              <p className="mt-2 whitespace-pre-line">
                <span className="font-bold">Your specialist&rsquo;s summary: </span>
                {booking.delivery_summary}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-3">
            <ActionForm action={confirmCompletionAction} hideSummary={false}>
              <input type="hidden" name="bookingId" value={booking.id} />
              <SubmitButton pendingLabel="Confirming…">Yes, it went ahead as agreed</SubmitButton>
            </ActionForm>
            <DisputeDialog bookingId={booking.id} label="Something was not right" />
          </div>
        </Card>
      ) : null}

      {booking.can.markDelivered ? (
        <Card className="space-y-4">
          <h2 className="text-xl font-bold">Record the session</h2>
          <ActionForm action={markDeliveredAction} className="space-y-4">
            <input type="hidden" name="bookingId" value={booking.id} />
            <TextArea
              name="summary"
              label="Learning summary"
              required
              rows={4}
              hint="What you covered and a suggested next step for the learner. They will see this. Do not include assessed work or anything written for them to submit."
            />
            <Select
              name="attended"
              label="Attendance"
              required
              defaultValue="yes"
              options={[
                { value: "yes", label: "The session took place" },
                { value: "no", label: "The learner did not attend" },
              ]}
            />
            <SubmitButton pendingLabel="Saving…">Record session</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}

      {booking.can.review ? (
        <Card className="space-y-4">
          <h2 className="text-xl font-bold">{buyer ? `How was your session with ${booking.talent_name.split(" ")[0]}?` : "Leave private feedback for the buyer"}</h2>
          <ActionForm action={submitReviewAction} className="space-y-4">
            <input type="hidden" name="bookingId" value={booking.id} />
            <Select
              name="rating"
              label="Rating"
              required
              defaultValue="5"
              options={[5, 4, 3, 2, 1].map((value) => ({ value: String(value), label: `${value} — ${["", "Poor", "Fair", "Good", "Very good", "Excellent"][value]}` }))}
            />
            <TextArea name="body" label="Your review" rows={3} hint={buyer ? "Shown on the specialist's profile with your first name only. Talk about the teaching, not grades." : "Only the buyer sees this."} />
            <SubmitButton pendingLabel="Sending…">Submit review</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}
      {booking.my_review ? (
        <p className="text-muted-ink">
          You rated this booking {booking.my_review.rating} out of 5{booking.my_review.body ? `: “${booking.my_review.body}”` : "."}
        </p>
      ) : null}

      {/* ── Sessions ───────────────────────────────────────────────────── */}
      {booking.state !== "awaiting_payment" && booking.state !== "cancelled" ? (
        <section aria-labelledby="sessions">
          <SectionHeading id="sessions">Sessions</SectionHeading>
          {booking.sessions.length === 0 ? (
            <p className="text-muted-ink">No session time has been agreed yet.</p>
          ) : (
            <ul className="space-y-3">
              {booking.sessions.map((session) => {
                const [label, tone] = SESSION_LABEL[session.status] ?? [session.status, "neutral"];
                const awaitingMe = session.status === "proposed" && !session.proposed_by_me && booking.can.proposeSession;
                return (
                  <li key={session.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <p className="font-bold">{dateTime(session.starts_at, timezone)}</p>
                      <p className="text-sm text-muted-ink">
                        {Math.round((Date.parse(session.ends_at) - Date.parse(session.starts_at)) / 60_000)} minutes
                        {session.status === "proposed" ? ` · suggested by ${session.proposed_by_me ? "you" : buyer ? booking.talent_name : "the buyer"}` : ""}
                        {session.note ? ` · ${session.note}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill tone={tone}>{label}</StatusPill>
                      {awaitingMe ? (
                        <>
                          <ActionForm action={respondToSessionAction} hideSummary={false}>
                            <input type="hidden" name="sessionId" value={session.id} />
                            <SubmitButton size="sm" name="response" value="accept" pendingLabel="…">
                              Accept
                            </SubmitButton>
                          </ActionForm>
                          <ActionForm action={respondToSessionAction} hideSummary>
                            <input type="hidden" name="sessionId" value={session.id} />
                            <SubmitButton size="sm" variant="secondary" name="response" value="decline" pendingLabel="…">
                              Decline
                            </SubmitButton>
                          </ActionForm>
                        </>
                      ) : null}
                      {session.status === "scheduled" && booking.can.proposeSession ? (
                        <DialogButton label="Reschedule" title="Suggest a new time" size="sm" variant="quiet">
                          <p className="mb-4 text-muted-ink">The current time stays in place until the other person accepts the new one.</p>
                          <ProposeSessionForm booking={booking} timezone={timezone} replaces={session.id} />
                        </DialogButton>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {booking.meeting_url && upcoming.length > 0 ? (
            <p className="mt-3">
              Meeting link:{" "}
              <a href={booking.meeting_url} className="link break-all" rel="noreferrer noopener" target="_blank">
                {booking.meeting_url}
              </a>
            </p>
          ) : null}

          {booking.can.proposeSession ? (
            <details className="mt-4 rounded-lg border border-line bg-white p-4">
              <summary className="cursor-pointer font-bold">Suggest a session time</summary>
              <div className="mt-4">
                <ProposeSessionForm booking={booking} timezone={timezone} />
              </div>
            </details>
          ) : null}
          {talent && ["confirmed", "scheduled", "in_progress"].includes(booking.state) ? (
            <details className="mt-3 rounded-lg border border-line bg-white p-4">
              <summary className="cursor-pointer font-bold">{booking.meeting_url ? "Change the meeting link" : "Add a meeting link"}</summary>
              <ActionForm action={setMeetingLinkAction} className="mt-4 space-y-4">
                <input type="hidden" name="bookingId" value={booking.id} />
                <Field name="meetingUrl" label="Meeting link" type="url" required defaultValue={booking.meeting_url ?? ""} placeholder="https://…" />
                <SubmitButton size="sm" pendingLabel="Saving…">
                  Save link
                </SubmitButton>
              </ActionForm>
            </details>
          ) : null}
        </section>
      ) : null}

      {/* ── What was agreed ───────────────────────────────────────────── */}
      <section aria-labelledby="agreed">
        <SectionHeading id="agreed">What was agreed</SectionHeading>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <DefinitionList
              items={[
                { term: buyer ? "Specialist" : "For", value: buyer ? <Link href={`/experts/${booking.talent_id}`} className="link">{booking.talent_name}</Link> : `${booking.buyer_label}${booking.learner_pseudonym ? ` · learner ${booking.learner_pseudonym}` : ""}` },
                ...(buyer && booking.learner_pseudonym ? [{ term: "Learner reference", value: booking.learner_pseudonym }] : []),
                { term: "Subject", value: `${booking.subject}${scope.level ? ` · ${String(scope.level).replace(/_/g, " ")}` : ""}` },
                { term: "Learning goal", value: String(scope.learning_goal ?? "") },
                { term: "Teaching plan", value: String(scope.learning_plan ?? "") },
                { term: "Included", value: String(scope.scope ?? "") },
                { term: "Sessions", value: `${scope.session_count ?? 1} × ${scope.session_minutes ?? 60} minutes` },
                { term: "What the course allows", value: String(scope.institutional_rules ?? "") },
                { term: "Terms version", value: booking.policy_version },
              ]}
            />
            <p className="mt-3 text-sm text-muted-ink">Scope and price were fixed when the proposal was chosen. To change either, cancel and agree a new proposal.</p>
          </Card>
          <div className="space-y-4">
            {buyer || booking.perspective === "staff" ? <BuyerFeeBreakdown fees={feesFromBooking(booking)} heading={buyer ? "What you pay" : "Buyer pays"} /> : null}
            {talent || booking.perspective === "staff" ? (
              <TalentFeeBreakdown baseMinor={booking.base_minor} talentFeeMinor={booking.talent_fee_minor ?? 0} netMinor={booking.talent_net_minor ?? 0} rateBps={booking.fee_rates.talentFeeBps} />
            ) : null}
            {booking.payment && !talent ? (
              <div className="card p-4">
                <p className="mb-1.5 text-sm font-bold text-muted-ink">Payment</p>
                <PaymentStatus state={booking.payment.state} />
                {booking.payment.refunded_minor > 0 ? <p className="mt-2 text-sm">Refunded so far: {money(booking.payment.refunded_minor)}</p> : null}
              </div>
            ) : null}
            {booking.payout ? (
              <div className="card p-4">
                <p className="mb-1.5 text-sm font-bold text-muted-ink">Payout</p>
                <PayoutStatus state={booking.payout.state} />
                <p className="mt-2 text-sm">
                  {money(booking.payout.amount_minor)}
                  {booking.payout.amount_minor !== booking.talent_net_minor ? " after refund adjustment" : ""}
                </p>
                {booking.payout.hold_reason ? <p className="mt-1 text-sm text-warning-ink">{booking.payout.hold_reason}</p> : null}
                {booking.payout.failure_reason ? <p className="mt-1 text-sm text-danger-ink">{booking.payout.failure_reason}</p> : null}
                {talent ? <p className="mt-2 text-sm text-muted-ink">Commission {formatBps(booking.fee_rates.talentFeeBps)}. Paid after the buyer confirms and our finance team releases it.</p> : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* ── Secondary actions ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2.5">
        {booking.conversation_id ? (
          <ButtonLink href={`${messagesBase}/${booking.conversation_id}`} variant="secondary">
            Message {buyer ? booking.talent_name.split(" ")[0] : "the buyer"}
          </ButtonLink>
        ) : null}
        {requestHref && buyer ? (
          <ButtonLink href={requestHref} variant="quiet">
            View the original request
          </ButtonLink>
        ) : null}
        {booking.can.dispute && !booking.can.confirmCompletion ? <DisputeDialog bookingId={booking.id} label="Report a problem" quiet /> : null}
        {booking.can.cancel ? (
          <DialogButton label="Cancel booking" title="Cancel this booking?" variant="danger">
            <ActionForm action={cancelBookingAction} className="space-y-4">
              <input type="hidden" name="bookingId" value={booking.id} />
              <p className="text-muted-ink">
                {booking.state === "awaiting_payment"
                  ? "Nothing has been charged. The request will reopen so another proposal can be chosen."
                  : "Because this booking is paid, cancelling asks our finance team to review a refund under the cancellation policy. They decide the amount; nothing is refunded automatically."}
              </p>
              <TextArea name="reason" label="Reason" required rows={3} />
              <SubmitButton variant="danger" pendingLabel="Cancelling…">
                {booking.state === "awaiting_payment" ? "Cancel booking" : "Request cancellation"}
              </SubmitButton>
            </ActionForm>
          </DialogButton>
        ) : null}
        {talent && !["cancelled", "awaiting_payment"].includes(booking.state) ? (
          <ButtonLink href={`/app/support/new?booking=${booking.id}`} variant="quiet">
            Raise a concern with support
          </ButtonLink>
        ) : null}
      </div>

      {/* ── History ───────────────────────────────────────────────────── */}
      <section aria-labelledby="history">
        <SectionHeading id="history">History</SectionHeading>
        <ol className="space-y-0 border-l-2 border-line pl-5">
          {booking.history.map((entry, index) => (
            <li key={index} className="relative pb-4 last:pb-0">
              <span aria-hidden className="absolute -left-[1.72rem] top-1.5 h-3 w-3 rounded-full border-2 border-ink bg-lime" />
              <p className="font-semibold">
                <BookingStatus state={entry.to_state} perspective={booking.perspective} />
              </p>
              <p className="mt-1 text-sm text-muted-ink">
                {dateTime(entry.created_at, timezone)} ·{" "}
                {entry.actor_kind === "provider" ? "payment provider" : entry.actor_kind === "system" ? "automatic" : (entry.actor_name ?? "AfterClass team")}
                {entry.reason ? ` · ${entry.reason}` : ""}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function DisputeDialog({ bookingId, label, quiet }: { bookingId: string; label: string; quiet?: boolean }) {
  return (
    <DialogButton label={label} title="Tell us what went wrong" variant={quiet ? "quiet" : "secondary"}>
      <ActionForm action={openDisputeAction} className="space-y-4">
        <input type="hidden" name="bookingId" value={bookingId} />
        <p className="text-muted-ink">This pauses the booking and the specialist&rsquo;s payout while a member of our team reviews it. You will both be told the outcome.</p>
        <Select
          name="category"
          label="What happened?"
          required
          placeholder="Choose one"
          options={[
            { value: "not_delivered", label: "The session did not take place" },
            { value: "scope", label: "It was shorter or covered less than agreed" },
            { value: "quality", label: "The teaching was not what was described" },
            { value: "conduct", label: "Unprofessional or inappropriate conduct" },
            { value: "integrity", label: "I was offered something that breaks the integrity policy" },
            { value: "other", label: "Something else" },
          ]}
        />
        <TextArea name="detail" label="What happened, in your own words" required rows={4} />
        <SubmitButton pendingLabel="Sending…">Send to our team</SubmitButton>
      </ActionForm>
    </DialogButton>
  );
}

export function BookingEmpty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <EmptyState title="No bookings here yet" mark="◷" action={action}>
      {children}
    </EmptyState>
  );
}
