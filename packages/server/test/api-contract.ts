/**
 * Compile-time API contract (no runtime tests; checked by `tsc`).
 *
 * For every response shape the mobile/web client declares in
 * `@afterclass/api-client`, the type the server actually returns must be
 * assignable to it. If a server view changes in a way that would break a
 * client, `npm run typecheck` fails here.
 *
 * The server is the source of truth: fix the client type, not the server,
 * unless the server change was a mistake.
 */
import type * as Client from "@afterclass/api-client";
import type { sessionSummary } from "../src/http/routes";
import type * as bookings from "../src/modules/bookings";
import type * as community from "../src/modules/community";
import type * as identity from "../src/modules/identity";
import type * as messaging from "../src/modules/messaging";
import type * as moderation from "../src/modules/moderation";
import type * as organisations from "../src/modules/organisations";
import type * as payments from "../src/modules/payments";
import type * as requests from "../src/modules/requests";
import type * as support from "../src/modules/support";
import type * as talent from "../src/modules/talent";
import type * as files from "../src/modules/files";
import type * as notifications from "../src/notify";
import type { TransitionRecord } from "../src/platform";

type Returned<F extends (...args: never[]) => unknown> = Awaited<ReturnType<F>>;
type Item<A> = A extends ReadonlyArray<infer I> ? I : never;

/** Fails to compile unless `Server` is assignable to `ClientType`. */
type Assignable<Server extends ClientType, ClientType> = Server;

export type ApiContract = [
  // Session and account
  Assignable<ReturnType<typeof sessionSummary>, Client.SessionSummary>,
  Assignable<identity.ProfileView, Client.ProfileView>,
  Assignable<identity.SessionView, Client.AuthSessionView>,
  Assignable<notifications.NotificationView, Client.NotificationView>,
  Assignable<Item<Returned<typeof notifications.getNotificationPreferences>>, Client.NotificationPreferenceView>,
  Assignable<Item<Returned<typeof moderation.listMyModerationDecisions>>, Client.ModerationDecisionView>,

  // Catalogue and talent
  Assignable<talent.TalentCard, Client.TalentCard>,
  Assignable<talent.PublicTalentProfile, Client.PublicTalentProfile>,
  Assignable<talent.ListingView, Client.ListingView>,
  Assignable<talent.MyTalentProfile, Client.MyTalentProfile>,
  Assignable<talent.TalentOverview, Client.TalentOverview>,
  Assignable<talent.TalentPerformance, Client.TalentPerformance>,
  Assignable<Returned<typeof payments.completePayoutOnboarding>, Client.PayoutOnboardingResult>,

  // Requests and proposals
  Assignable<requests.RequestView, Client.RequestView>,
  Assignable<requests.OpportunityView, Client.OpportunityView>,
  Assignable<requests.ProposalView, Client.ProposalView>,
  Assignable<requests.ComparableProposal, Client.ComparableProposal>,

  // Bookings
  Assignable<bookings.BookingView, Client.BookingView>,
  Assignable<bookings.SessionView, Client.BookingSessionView>,
  Assignable<bookings.BookingListItem, Client.BookingListItem>,
  Assignable<bookings.ReviewView, Client.ReviewView>,
  Assignable<TransitionRecord, Client.TransitionRecord>,
  Assignable<payments.CheckoutStart, Client.CheckoutStart>,

  // Payments
  Assignable<payments.PaymentHistoryItem, Client.PaymentHistoryItem>,
  Assignable<payments.InvoiceView, Client.InvoiceView>,
  Assignable<payments.EarningView, Client.EarningView>,
  Assignable<Returned<typeof payments.listEarnings>, Client.EarningsResponse>,

  // Partner organisations
  Assignable<Returned<typeof organisations.getOrganisation>, Client.OrganisationView>,
  Assignable<organisations.OrgOverview, Client.OrgOverview>,
  Assignable<Returned<typeof organisations.getOrgSpending>, Client.OrgSpending>,
  Assignable<organisations.MemberView, Client.MemberView>,
  Assignable<organisations.InvitationView, Client.InvitationView>,
  Assignable<Returned<typeof organisations.listTeam>, Client.TeamResponse>,
  Assignable<organisations.LearnerRefView, Client.LearnerRefView>,

  // Messaging and files
  Assignable<messaging.ConversationSummary, Client.ConversationSummary>,
  Assignable<messaging.MessageView, Client.MessageView>,
  Assignable<messaging.ConversationView, Client.ConversationView>,
  Assignable<Returned<typeof files.storeFile>, Client.StoredFile>,
  Assignable<Returned<typeof files.createDownloadLink>, Client.DownloadLink>,

  // Community
  Assignable<community.GroupView, Client.GroupView>,
  Assignable<community.PostView, Client.PostView>,
  Assignable<community.CommentView, Client.CommentView>,
  Assignable<Returned<typeof community.getPost>, Client.PostDetail>,
  Assignable<community.EventView, Client.EventView>,
  Assignable<Returned<typeof community.getMemberCard>, Client.MemberCard>,
  Assignable<Returned<typeof community.getCommunityPulse>, Client.CommunityPulse>,
  Assignable<Item<Returned<typeof community.listBlocked>>, Client.BlockedAccount>,

  // Support
  Assignable<support.TicketView, Client.TicketView>,
  Assignable<support.TicketDetail, Client.TicketDetail>,
];
