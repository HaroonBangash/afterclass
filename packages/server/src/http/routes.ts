/**
 * v1 API route table. Handlers are deliberately thin: parse → call a domain
 * service with the authenticated actor → return its result. All authorisation
 * lives in the services, so the web app (which calls them in-process) and
 * this API can never disagree about who may do what.
 */
import {
  AppError,
  SUBJECT_CATEGORIES,
  accountDeletionSchema,
  availabilitySchema,
  calculateFees,
  cancelBookingSchema,
  changePasswordSchema,
  commentSchema,
  consentSchema,
  deliverySchema,
  disputeResolutionSchema,
  disputeSchema,
  eventSchema,
  idSchema,
  learnerRefSchema,
  loginSchema,
  mfaCodeSchema,
  messageSchema,
  moderationActionSchema,
  moderationDecisionSchema,
  notificationPreferencesSchema,
  orgApplicationSchema,
  orgInviteSchema,
  orgMemberRoleSchema,
  orgSettingsSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  portfolioItemSchema,
  postSchema,
  profileUpdateSchema,
  projectPostSchema,
  proposalSchema,
  reactionSchema,
  reasonSchema,
  registerSchema,
  reportSchema,
  requestSchema,
  reviewSchema,
  scheduleSessionSchema,
  serviceListingSchema,
  studyGroupSchema,
  supportTicketSchema,
  talentApplicationSubmitSchema,
  talentProfileSchema,
  ticketReplySchema,
  tokenSchema,
  verificationDecisionSchema,
  workspacePath,
  type Workspace,
} from "@afterclass/core";
import { z } from "zod";
import type { Actor } from "../context";
import { assertRuntimeRole, one } from "../db";
import * as admin from "../modules/admin";
import * as automation from "../modules/automation";
import * as bookings from "../modules/bookings";
import * as community from "../modules/community";
import { currentFeeRates } from "../modules/fees";
import * as files from "../modules/files";
import * as identity from "../modules/identity";
import * as messaging from "../modules/messaging";
import * as moderation from "../modules/moderation";
import * as organisations from "../modules/organisations";
import * as payments from "../modules/payments";
import * as projects from "../modules/projects";
import * as requests from "../modules/requests";
import * as support from "../modules/support";
import * as talent from "../modules/talent";
import * as verification from "../modules/verification";
import * as notifications from "../notify";
import { SIMULATED_SIGNATURE_HEADER } from "../providers/simulated";
import { HttpReply, assertSameOrigin, clearSessionCookie, jsonResponse, route, sessionCookie, type Ctx } from "./router";

const optionalString = (ctx: Ctx, key: string): string | undefined => {
  const value = ctx.query.get(key)?.trim();
  return value ? value : undefined;
};
const optionalInt = (ctx: Ctx, key: string): number | undefined => {
  const value = ctx.query.get(key);
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
};
const optionalId = (ctx: Ctx, key: string): string | undefined => {
  const value = optionalString(ctx, key);
  if (value === undefined) return undefined;
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new AppError("VALIDATION", `${key} is not a valid id.`);
  return parsed.data;
};

/** The workspaces this account can switch between, for the web switcher and mobile tab sets. */
export function workspacesFor(actor: Actor): Array<{ workspace: Workspace; label: string; path: string; status: string }> {
  const list: Array<{ workspace: Workspace; label: string; path: string; status: string }> = [];
  if (actor.kind === "staff") {
    list.push({ workspace: { kind: "ops" }, label: "Operations", path: "/ops", status: "active" });
    return list;
  }
  // D-044: a client account has the client workspace (and any organisations); an expert account has the expert workspace.
  if (actor.isStudent && actor.accountType === "client") list.push({ workspace: { kind: "student" }, label: "Client", path: "/app/student", status: "active" });
  if (actor.talentStatus) list.push({ workspace: { kind: "talent" }, label: "Expert", path: "/app/talent", status: actor.talentStatus });
  for (const membership of actor.memberships) {
    const workspace: Workspace = { kind: "partner", orgId: membership.orgId };
    list.push({ workspace, label: membership.orgName, path: workspacePath(workspace), status: membership.orgStatus });
  }
  return list;
}

export function sessionSummary(actor: Actor) {
  return {
    accountId: actor.accountId,
    kind: actor.kind,
    email: actor.email,
    displayName: actor.displayName,
    status: actor.status,
    emailVerified: actor.emailVerified,
    timezone: actor.timezone,
    isStudent: actor.isStudent,
    accountType: actor.accountType,
    talentStatus: actor.talentStatus,
    staffRoles: actor.staffRoles,
    memberships: actor.memberships,
    mfaEnrolled: actor.mfaEnrolled,
    mfaVerified: actor.mfaVerified,
    workspaces: workspacesFor(actor),
  };
}

let registered = false;
let runtimeRoleCheck: Promise<boolean> | null = null;

export function registerRoutes(): void {
  if (registered) return;
  registered = true;

  /* ───────────── Health ───────────── */
  route.get(
    "/health",
    async () => {
      await one("SELECT 1 AS ok");
      // Checked once per process: in production the app refuses to report healthy on a privileged database role.
      runtimeRoleCheck ??= assertRuntimeRole().then(() => true);
      await runtimeRoleCheck.catch((error) => {
        runtimeRoleCheck = null;
        throw error;
      });
      return { status: "ok", time: new Date().toISOString() };
    },
    "public",
  );

  /* ───────────── Authentication ───────────── */
  route.post("/auth/register", async (ctx) => identity.register(await ctx.body(registerSchema), ctx.meta), "public");

  route.post(
    "/auth/login",
    async (ctx) => {
      const input = await ctx.body(loginSchema);
      // A web sign-in sets a cookie, so it must come from our own pages: otherwise another site could
      // post an attacker's credentials and leave the visitor signed in to the attacker's account (login CSRF).
      if (input.client === "web") assertSameOrigin(ctx.req, ctx.url, false);
      const grant = await identity.login(input, ctx.meta);
      const payload = {
        accountId: grant.accountId,
        kind: grant.kind,
        expiresAt: grant.expiresAt,
        mfaRequired: grant.mfaRequired,
        mfaEnrolmentRequired: grant.mfaEnrolmentRequired,
      };
      if (input.client === "web") {
        // Browsers get an HttpOnly cookie; the token itself is never exposed to page scripts.
        return jsonResponse(200, { data: payload }, { "set-cookie": sessionCookie(grant.token, grant.expiresAt) });
      }
      // Native apps hold the token in the device's secure storage.
      return { ...payload, token: grant.token };
    },
    "public",
  );

  route.post(
    "/auth/logout",
    async (ctx) => {
      await identity.logout(ctx.user);
      return jsonResponse(200, { data: { ok: true } }, { "set-cookie": clearSessionCookie() });
    },
    "partial",
  );
  route.get("/auth/session", async (ctx) => sessionSummary(ctx.user), "partial");
  route.post("/auth/verify-email", async (ctx) => identity.verifyEmail((await ctx.body(tokenSchema)).token, ctx.meta).then(() => ({ ok: true })), "public");
  route.post("/auth/resend-verification", async (ctx) => identity.resendVerification(ctx.user).then(() => ({ ok: true })));
  route.post("/auth/password/forgot", async (ctx) => identity.requestPasswordReset((await ctx.body(passwordResetRequestSchema)).email, ctx.meta), "public");
  route.post(
    "/auth/password/reset",
    async (ctx) => {
      const input = await ctx.body(passwordResetConfirmSchema);
      await identity.resetPassword(input.token, input.password, ctx.meta);
      return { ok: true };
    },
    "public",
  );
  route.post("/auth/password/change", async (ctx) => {
    const input = await ctx.body(changePasswordSchema);
    await identity.changePassword(ctx.user, input.currentPassword, input.newPassword);
    return { ok: true };
  });
  route.post("/auth/mfa/enrol", async (ctx) => identity.beginMfaEnrolment(ctx.user), "partial");
  route.post("/auth/mfa/confirm", async (ctx) => identity.confirmMfaEnrolment(ctx.user, (await ctx.body(mfaCodeSchema)).code), "partial");
  route.post("/auth/mfa/verify", async (ctx) => identity.verifyMfa(ctx.user, (await ctx.body(mfaCodeSchema)).code).then(() => ({ ok: true })), "partial");
  route.post("/auth/mfa/disable", async (ctx) =>
    identity.disableMfa(ctx.user, (await ctx.body(z.object({ password: z.string().min(1).max(128) }))).password).then(() => ({ ok: true })),
  );
  route.get("/auth/sessions", async (ctx) => identity.listSessions(ctx.user));
  route.delete("/auth/sessions/:id", async (ctx) => identity.revokeSession(ctx.user, ctx.params.id!).then(() => ({ ok: true })));

  /* ───────────── Me ───────────── */
  route.get("/me", async (ctx) => {
    const [profile, unreadNotifications, unreadMessages] = await Promise.all([
      identity.getProfile(ctx.user),
      notifications.unreadNotificationCount(ctx.user.accountId),
      ctx.user.kind === "member" ? messaging.unreadMessageCount(ctx.user) : Promise.resolve(0),
    ]);
    return { session: sessionSummary(ctx.user), profile, unreadNotifications, unreadMessages };
  });
  route.patch("/me", async (ctx) => identity.updateProfile(ctx.user, await ctx.body(profileUpdateSchema)).then(() => ({ ok: true })));
  route.put("/me/consent", async (ctx) => identity.updateConsent(ctx.user, await ctx.body(consentSchema)).then(() => ({ ok: true })));
  route.get("/me/notification-preferences", async (ctx) => notifications.getNotificationPreferences(ctx.user.accountId));
  route.put("/me/notification-preferences", async (ctx) =>
    notifications.setNotificationPreferences(ctx.user, (await ctx.body(notificationPreferencesSchema)).preferences).then(() => ({ ok: true })),
  );
  route.get("/me/export", async (ctx) => admin.exportAccountData(ctx.user, ctx.user.accountId));
  route.post("/me/delete", async (ctx) => {
    const input = await ctx.body(accountDeletionSchema);
    await identity.deleteAccount(ctx.user, input.password, input.reason);
    return jsonResponse(200, { data: { ok: true } }, { "set-cookie": clearSessionCookie() });
  });
  route.get("/me/moderation", async (ctx) => moderation.listMyModerationDecisions(ctx.user));
  route.post("/appeals", async (ctx) =>
    moderation.submitAppeal(
      ctx.user,
      await ctx.body(
        z.object({
          objectType: z.enum(["moderation_case", "verification_case", "request", "account"]),
          objectId: idSchema,
          statement: z.string().trim().min(20).max(3000),
        }),
      ),
    ),
  );

  route.get("/notifications", async (ctx) => ({
    items: await notifications.listNotifications(ctx.user, ctx.page()),
    unread: await notifications.unreadNotificationCount(ctx.user.accountId),
  }));
  route.post("/notifications/read-all", async (ctx) => notifications.markAllNotificationsRead(ctx.user).then(() => ({ ok: true })));
  route.post("/notifications/:id/read", async (ctx) => notifications.markNotificationRead(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.post("/push-tokens", async (ctx) => {
    const input = await ctx.body(z.object({ token: z.string().min(10).max(300), platform: z.enum(["ios", "android"]) }));
    await notifications.registerPushToken(ctx.user, input.token, input.platform);
    return { ok: true };
  });

  /* ───────────── Public catalogue ───────────── */
  route.get("/catalog/subjects", async () => SUBJECT_CATEGORIES, "public");
  route.get(
    "/talent",
    async (ctx) =>
      talent.searchTalent(
        {
          subjectSlug: optionalString(ctx, "subject"),
          categorySlug: optionalString(ctx, "category"),
          query: optionalString(ctx, "q"),
          maxRateMinor: optionalInt(ctx, "maxRateMinor"),
          language: optionalString(ctx, "language"),
          weekday: optionalInt(ctx, "weekday"),
          sort: z.enum(["recommended", "rate_low", "rating", "newest"]).optional().parse(optionalString(ctx, "sort")),
        },
        ctx.page(),
      ),
    "public",
  );
  route.get("/talent/:id", async (ctx) => talent.getPublicTalent(ctx.params.id!), "public");
  route.get(
    "/services",
    async (ctx) =>
      talent.listListings({
        publicOnly: true,
        subjectSlug: optionalString(ctx, "subject"),
        categorySlug: optionalString(ctx, "category"),
        query: optionalString(ctx, "q"),
        page: ctx.page(),
      }),
    "public",
  );
  route.get("/services/:id", async (ctx) => talent.getPublicListing(ctx.params.id!), "public");
  route.get("/community/groups", async (ctx) => community.listGroups(ctx.actor, { kind: z.enum(["subject", "lounge", "study_group"]).optional().parse(optionalString(ctx, "kind")), mine: ctx.query.get("mine") === "1" && !!ctx.actor }), "public");
  route.get(
    "/fees/preview",
    async (ctx) => {
      const baseMinor = optionalInt(ctx, "baseMinor");
      if (!baseMinor || baseMinor <= 0 || baseMinor > 5_000_000) throw new AppError("VALIDATION", "baseMinor must be a positive amount in pence.");
      const buyerType = ctx.query.get("buyerType") === "partner" ? "partner" : "student";
      return calculateFees(baseMinor, await currentFeeRates(buyerType));
    },
    "public",
  );

  /* ───────────── Saved specialists ───────────── */
  route.get("/saved-talent", async (ctx) => talent.listTalentCardsByIds(await talent.listSavedTalentIds(ctx.user)));
  route.put("/saved-talent/:talentId", async (ctx) => talent.saveTalent(ctx.user, ctx.params.talentId!).then(() => ({ ok: true })));
  route.delete("/saved-talent/:talentId", async (ctx) => talent.unsaveTalent(ctx.user, ctx.params.talentId!).then(() => ({ ok: true })));

  /* ───────────── Requests and proposals (buyers) ───────────── */
  route.get("/requests", async (ctx) =>
    requests.listMyRequests(ctx.user, { orgId: optionalId(ctx, "orgId"), states: optionalString(ctx, "states")?.split(",") }, ctx.page()),
  );
  route.post("/requests", async (ctx) => {
    const input = await ctx.body(requestSchema.extend({ submit: z.boolean().default(true) }));
    const { submit, ...request } = input;
    return requests.createRequest(ctx.user, request, { submit });
  });
  route.get("/requests/:id", async (ctx) => requests.getRequest(ctx.user, ctx.params.id!));
  route.patch("/requests/:id", async (ctx) => requests.updateRequest(ctx.user, ctx.params.id!, await ctx.body(requestSchema)));
  route.post("/requests/:id/submit", async (ctx) => requests.submitRequest(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.post("/requests/:id/cancel", async (ctx) => requests.cancelRequest(ctx.user, ctx.params.id!, (await ctx.body(reasonSchema)).reason).then(() => ({ ok: true })));
  route.get("/requests/:id/proposals", async (ctx) => requests.listProposalsForRequest(ctx.user, ctx.params.id!));
  route.get("/proposals/:id", async (ctx) => requests.getProposal(ctx.user, ctx.params.id!));
  route.post("/proposals/:id/select", async (ctx) => bookings.selectProposal(ctx.user, ctx.params.id!));
  route.post("/proposals/:id/conversation", async (ctx) => messaging.openProposalConversation(ctx.user, ctx.params.id!));
  route.post("/proposals/:id/withdraw", async (ctx) => requests.withdrawProposal(ctx.user, ctx.params.id!).then(() => ({ ok: true })));

  /* ───────────── Talent workspace ───────────── */
  route.get("/talent-workspace/overview", async (ctx) => talent.getTalentOverview(ctx.user));
  route.get("/talent-workspace/profile", async (ctx) => talent.getMyTalentProfile(ctx.user));
  route.post("/talent-workspace/start", async (ctx) => talent.startTalentApplication(ctx.user).then(() => ({ ok: true })));
  route.put("/talent-workspace/profile", async (ctx) => talent.saveTalentProfile(ctx.user, await ctx.body(talentProfileSchema)).then(() => ({ ok: true })));
  route.put("/talent-workspace/availability", async (ctx) => talent.setAvailability(ctx.user, (await ctx.body(availabilitySchema)).slots).then(() => ({ ok: true })));
  route.post("/talent-workspace/portfolio", async (ctx) => talent.addPortfolioItem(ctx.user, await ctx.body(portfolioItemSchema)));
  route.delete("/talent-workspace/portfolio/:id", async (ctx) => talent.removePortfolioItem(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.post("/talent-workspace/submit", async (ctx) => {
    const input = await ctx.body(
      talentApplicationSubmitSchema.extend({
        evidence: z
          .array(
            z.object({
              kind: z.enum(["identity", "qualification", "teaching", "other"]),
              description: z.string().trim().min(5).max(500),
              referenceUrl: z.string().trim().url().max(300).optional(),
              fileId: idSchema.optional(),
            }),
          )
          .min(1)
          .max(8),
      }),
    );
    return talent.submitTalentApplication(ctx.user, { statement: input.statement, evidence: input.evidence });
  });
  route.get("/talent-workspace/performance", async (ctx) => talent.getTalentPerformance(ctx.user));
  route.post("/talent-workspace/payouts/onboard", async (ctx) => payments.completePayoutOnboarding(ctx.user));
  route.get("/talent-workspace/services", async (ctx) => talent.listListings({ talentId: ctx.user.accountId }));
  route.post("/talent-workspace/services", async (ctx) => talent.saveListing(ctx.user, await ctx.body(serviceListingSchema)));
  route.patch("/talent-workspace/services/:id", async (ctx) => talent.saveListing(ctx.user, await ctx.body(serviceListingSchema), ctx.params.id!));
  route.delete("/talent-workspace/services/:id", async (ctx) => talent.archiveListing(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.get("/opportunities", async (ctx) =>
    requests.listOpportunities(
      ctx.user,
      {
        subjectSlug: optionalString(ctx, "subject"),
        categorySlug: optionalString(ctx, "category"),
        query: optionalString(ctx, "q"),
        minBudgetMinor: optionalInt(ctx, "minBudgetMinor"),
        maxBudgetMinor: optionalInt(ctx, "maxBudgetMinor"),
        unanswered: ctx.query.get("unanswered") === "1",
      },
      ctx.page(),
    ),
  );
  route.get("/opportunities/:id", async (ctx) => requests.getOpportunity(ctx.user, ctx.params.id!));
  route.post("/opportunities/:id/proposals", async (ctx) => requests.submitProposal(ctx.user, ctx.params.id!, await ctx.body(proposalSchema)));
  route.get("/my-proposals", async (ctx) => requests.listMyProposals(ctx.user, ctx.page()));
  route.get("/earnings", async (ctx) => payments.listEarnings(ctx.user, ctx.page()));
  route.get("/reviews/about-me", async (ctx) =>
    bookings.listReviewsAboutMe(ctx.user, ctx.query.get("direction") === "talent_to_buyer" ? "talent_to_buyer" : "buyer_to_talent"),
  );

  /* ───────────── Bookings ───────────── */
  route.get("/bookings", async (ctx) => {
    const as = z.enum(["student", "talent", "partner"]).default("student").parse(optionalString(ctx, "as"));
    const states = optionalString(ctx, "states")?.split(",");
    if (as === "partner") {
      const orgId = optionalId(ctx, "orgId");
      if (!orgId) throw new AppError("VALIDATION", "orgId is required for partner bookings.");
      return bookings.listBookings(ctx.user, { as: "partner", orgId }, { states }, ctx.page());
    }
    return bookings.listBookings(ctx.user, { as }, { states }, ctx.page());
  });
  route.get("/bookings/:id", async (ctx) => bookings.getBooking(ctx.user, ctx.params.id!));
  route.post("/bookings/:id/checkout", async (ctx) => payments.startCheckout(ctx.user, ctx.params.id!));
  route.post("/bookings/:id/sessions", async (ctx) =>
    bookings.proposeSession(ctx.user, ctx.params.id!, await ctx.body(scheduleSessionSchema.extend({ replacesSessionId: idSchema.optional() }))),
  );
  route.post("/sessions/:sessionId/respond", async (ctx) =>
    bookings.respondToSession(ctx.user, ctx.params.sessionId!, (await ctx.body(z.object({ accept: z.boolean() }))).accept).then(() => ({ ok: true })),
  );
  route.put("/bookings/:id/meeting-link", async (ctx) =>
    bookings.setMeetingLink(ctx.user, ctx.params.id!, (await ctx.body(z.object({ meetingUrl: z.string().trim().max(300) }))).meetingUrl).then(() => ({ ok: true })),
  );
  route.post("/bookings/:id/deliver", async (ctx) => bookings.markDelivered(ctx.user, ctx.params.id!, await ctx.body(deliverySchema)).then(() => ({ ok: true })));
  route.post("/bookings/:id/complete", async (ctx) => bookings.confirmCompletion(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.post("/bookings/:id/cancel", async (ctx) => bookings.cancelBooking(ctx.user, ctx.params.id!, (await ctx.body(cancelBookingSchema)).reason));
  route.post("/bookings/:id/disputes", async (ctx) => bookings.openDispute(ctx.user, ctx.params.id!, await ctx.body(disputeSchema)));
  route.post("/bookings/:id/reviews", async (ctx) => bookings.submitReview(ctx.user, ctx.params.id!, await ctx.body(reviewSchema)));

  /* ───────────── Payments and invoices ───────────── */
  route.get("/payments", async (ctx) => payments.listPaymentHistory(ctx.user, { orgId: optionalId(ctx, "orgId") }, ctx.page()));
  route.get("/invoices", async (ctx) => payments.listInvoices(ctx.user, { orgId: optionalId(ctx, "orgId") }, ctx.page()));
  route.get("/invoices/:id", async (ctx) => payments.getInvoice(ctx.user, ctx.params.id!));

  /* ───────────── Partner organisations ───────────── */
  route.post("/organisations", async (ctx) => organisations.applyAsOrganisation(ctx.user, await ctx.body(orgApplicationSchema)));
  route.get("/organisations/:orgId", async (ctx) => organisations.getOrganisation(ctx.user, ctx.params.orgId!));
  route.patch("/organisations/:orgId", async (ctx) => organisations.updateOrganisationSettings(ctx.user, ctx.params.orgId!, await ctx.body(orgSettingsSchema)).then(() => ({ ok: true })));
  route.post("/organisations/:orgId/clarification", async (ctx) =>
    organisations.respondToOrgClarification(ctx.user, ctx.params.orgId!, (await ctx.body(z.object({ statement: z.string().trim().min(20).max(3000) }))).statement).then(() => ({ ok: true })),
  );
  route.get("/organisations/:orgId/overview", async (ctx) => organisations.getOrgOverview(ctx.user, ctx.params.orgId!));
  route.get("/organisations/:orgId/spending", async (ctx) => organisations.getOrgSpending(ctx.user, ctx.params.orgId!));
  route.get("/organisations/:orgId/team", async (ctx) => organisations.listTeam(ctx.user, ctx.params.orgId!));
  route.post("/organisations/:orgId/team/invitations", async (ctx) => {
    const result = await organisations.inviteMember(ctx.user, ctx.params.orgId!, await ctx.body(orgInviteSchema));
    // The token travels by email only; it is never returned to the inviter.
    return { invitationId: result.invitationId };
  });
  route.delete("/organisations/:orgId/team/invitations/:id", async (ctx) => organisations.revokeInvitation(ctx.user, ctx.params.orgId!, ctx.params.id!).then(() => ({ ok: true })));
  route.patch("/organisations/:orgId/team/members/:accountId", async (ctx) =>
    organisations.changeMemberRole(ctx.user, ctx.params.orgId!, ctx.params.accountId!, (await ctx.body(orgMemberRoleSchema)).role).then(() => ({ ok: true })),
  );
  route.delete("/organisations/:orgId/team/members/:accountId", async (ctx) => organisations.revokeMember(ctx.user, ctx.params.orgId!, ctx.params.accountId!).then(() => ({ ok: true })));
  route.get("/organisations/:orgId/learners", async (ctx) => organisations.listLearnerRefs(ctx.user, ctx.params.orgId!));
  route.post("/organisations/:orgId/learners", async (ctx) => organisations.createLearnerRef(ctx.user, ctx.params.orgId!, await ctx.body(learnerRefSchema)));
  route.post("/organisations/:orgId/learners/:id/revoke", async (ctx) =>
    organisations.revokeLearnerRef(ctx.user, ctx.params.orgId!, ctx.params.id!, (await ctx.body(reasonSchema)).reason).then(() => ({ ok: true })),
  );
  route.get("/organisations/:orgId/preferred-talent", async (ctx) => {
    const preferred = await organisations.listPreferredTalentIds(ctx.user, ctx.params.orgId!);
    const cards = await talent.listTalentCardsByIds(preferred.map((p) => p.talent_id));
    return cards.map((card) => ({ ...card, note: preferred.find((p) => p.talent_id === card.account_id)?.note ?? null }));
  });
  route.put("/organisations/:orgId/preferred-talent/:talentId", async (ctx) =>
    organisations
      .addPreferredTalent(ctx.user, ctx.params.orgId!, ctx.params.talentId!, (await ctx.body(z.object({ note: z.string().trim().max(300).optional() }))).note)
      .then(() => ({ ok: true })),
  );
  route.delete("/organisations/:orgId/preferred-talent/:talentId", async (ctx) =>
    organisations.removePreferredTalent(ctx.user, ctx.params.orgId!, ctx.params.talentId!).then(() => ({ ok: true })),
  );
  route.post("/invitations/accept", async (ctx) => organisations.acceptInvitation(ctx.user, (await ctx.body(tokenSchema)).token));

  /* ───────────── Messaging ───────────── */
  route.get("/conversations", async (ctx) => messaging.listConversations(ctx.user, { orgId: optionalId(ctx, "orgId") }, ctx.page()));
  route.get("/conversations/:id", async (ctx) => messaging.getConversation(ctx.user, ctx.params.id!, { after: optionalString(ctx, "after") }));
  route.post("/conversations/:id/messages", async (ctx) => messaging.sendMessage(ctx.user, ctx.params.id!, await ctx.body(messageSchema)));

  /* ───────────── Files ───────────── */
  route.post("/files", async (ctx) => {
    // Refuse oversized bodies before buffering them: the multipart parser would otherwise read everything into memory.
    // Clients that stream without declaring a size (some native HTTP stacks) are bounded by the reverse proxy's
    // body limit instead, which every deployment must set (see docs/SECURITY_HARDENING.md).
    const declared = ctx.req.headers.get("content-length");
    if (declared !== null && !(Number(declared) <= files.MAX_FILE_BYTES + 64 * 1024)) throw new AppError("VALIDATION", "Files can be up to 10 MB.");
    const form = await ctx.req.formData();
    const file = form.get("file");
    const purpose = z.enum(["verification_evidence", "message_attachment", "request_attachment"]).parse(form.get("purpose"));
    if (!(file instanceof File)) throw new AppError("VALIDATION", "Attach a file.");
    if (file.size > files.MAX_FILE_BYTES) throw new AppError("VALIDATION", "Files can be up to 10 MB.");
    const orgId = form.get("orgId");
    return files.storeFile(ctx.user, {
      name: file.name,
      mimeType: file.type,
      bytes: Buffer.from(await file.arrayBuffer()),
      purpose,
      orgId: typeof orgId === "string" && orgId ? idSchema.parse(orgId) : null,
    });
  });
  route.get("/files/:id/link", async (ctx) => files.createDownloadLink(ctx.user, ctx.params.id!));
  route.get("/files/:id/content", async (ctx) => {
    const file = await files.readFileContent(ctx.user, ctx.params.id!, Number(ctx.query.get("exp")), ctx.query.get("sig") ?? "");
    return new HttpReply(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        "content-type": file.mimeType,
        // Always downloaded, never rendered inline in our origin.
        "content-disposition": `attachment; filename="${file.name.replace(/"/g, "")}"`,
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  });

  /* ───────────── Community ───────────── */
  /* ── Project board (D-043) ── */
  route.get("/projects", async (ctx) =>
    projects.listProjectBoard(
      ctx.user,
      {
        category: optionalString(ctx, "category"),
        search: optionalString(ctx, "search"),
        mine: ["1", "true"].includes(ctx.query.get("mine") ?? ""),
      },
      ctx.page(),
    ),
  );
  route.post("/projects", async (ctx) => projects.createProjectPost(ctx.user, await ctx.body(projectPostSchema)));
  route.get("/projects/:id", async (ctx) => projects.getProjectPost(ctx.user, ctx.params.id!));
  route.post("/projects/:id/message", async (ctx) => projects.messageProjectPoster(ctx.user, ctx.params.id!));
  route.post("/projects/:id/close", async (ctx) => projects.setProjectPostOpen(ctx.user, ctx.params.id!, false).then(() => ({ ok: true })));
  route.post("/projects/:id/reopen", async (ctx) => projects.setProjectPostOpen(ctx.user, ctx.params.id!, true).then(() => ({ ok: true })));

  route.get("/community/feed", async (ctx) =>
    community.listFeed(
      ctx.user,
      {
        groupSlug: optionalString(ctx, "group"),
        kind: optionalString(ctx, "kind"),
        query: optionalString(ctx, "q"),
        saved: ctx.query.get("saved") === "1",
        mine: ctx.query.get("mine") === "1",
        scope: ctx.query.get("scope") === "all" ? "all" : "for_you",
      },
      ctx.page(),
    ),
  );
  route.get("/community/pulse", async (ctx) => community.getCommunityPulse(ctx.user));
  route.get("/community/groups/:slug", async (ctx) => community.getGroup(ctx.actor, ctx.params.slug!), "public");
  route.post("/community/groups/:slug/join", async (ctx) => community.joinGroup(ctx.user, ctx.params.slug!).then(() => ({ ok: true })));
  route.post("/community/groups/:slug/leave", async (ctx) => community.leaveGroup(ctx.user, ctx.params.slug!).then(() => ({ ok: true })));
  route.post("/community/groups/:slug/posts", async (ctx) => community.createPost(ctx.user, ctx.params.slug!, await ctx.body(postSchema)));
  route.post("/community/groups/:slug/events", async (ctx) => community.createEvent(ctx.user, ctx.params.slug!, await ctx.body(eventSchema)));
  route.post("/community/study-groups", async (ctx) => community.createStudyGroup(ctx.user, await ctx.body(studyGroupSchema)));
  route.get("/community/posts/:id", async (ctx) => community.getPost(ctx.user, ctx.params.id!));
  route.delete("/community/posts/:id", async (ctx) => community.deleteOwnPost(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.post("/community/posts/:id/comments", async (ctx) => community.createComment(ctx.user, ctx.params.id!, await ctx.body(commentSchema)));
  route.put("/community/posts/:id/reaction", async (ctx) =>
    community.reactToPost(ctx.user, ctx.params.id!, (await ctx.body(z.object({ kind: reactionSchema.shape.kind.nullable() }))).kind).then(() => ({ ok: true })),
  );
  route.put("/community/posts/:id/saved", async (ctx) =>
    community.setPostSaved(ctx.user, ctx.params.id!, (await ctx.body(z.object({ saved: z.boolean() }))).saved).then(() => ({ ok: true })),
  );
  route.delete("/community/comments/:id", async (ctx) => community.deleteOwnComment(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.post("/community/comments/:id/helpful", async (ctx) => community.toggleHelpful(ctx.user, ctx.params.id!));
  route.get("/community/events", async (ctx) => community.listEvents(ctx.user, { groupSlug: optionalString(ctx, "group"), mine: ctx.query.get("mine") === "1" }));
  route.put("/community/events/:id/rsvp", async (ctx) =>
    community.setEventRsvp(ctx.user, ctx.params.id!, (await ctx.body(z.object({ going: z.boolean() }))).going).then(() => ({ ok: true })),
  );
  route.get("/community/members/:accountId", async (ctx) => community.getMemberCard(ctx.user, ctx.params.accountId!));
  route.post("/reports", async (ctx) => moderation.reportContent(ctx.user, await ctx.body(reportSchema)));
  route.get("/blocks", async (ctx) => community.listBlocked(ctx.user));
  route.put("/blocks/:accountId", async (ctx) => community.blockAccount(ctx.user, ctx.params.accountId!).then(() => ({ ok: true })));
  route.delete("/blocks/:accountId", async (ctx) => community.unblockAccount(ctx.user, ctx.params.accountId!).then(() => ({ ok: true })));

  /* ───────────── Support ───────────── */
  route.get("/support/tickets", async (ctx) => support.listMyTickets(ctx.user, { orgId: optionalId(ctx, "orgId") }));
  route.post("/support/tickets", async (ctx) => support.createTicket(ctx.user, await ctx.body(supportTicketSchema)));
  route.get("/support/tickets/:id", async (ctx) => support.getTicket(ctx.user, ctx.params.id!));
  route.post("/support/tickets/:id/replies", async (ctx) => support.replyToTicket(ctx.user, ctx.params.id!, await ctx.body(ticketReplySchema)).then(() => ({ ok: true })));

  /* ───────────── Payment provider webhooks ───────────── */
  route.post(
    "/webhooks/payments/:provider",
    async (ctx) => {
      // Signature is verified over the raw bytes, before any parsing.
      const raw = await ctx.rawBody();
      const result = await payments.processPaymentWebhook(ctx.params.provider!, raw, ctx.req.headers.get(SIMULATED_SIGNATURE_HEADER));
      return { received: true, ...result };
    },
    "public",
  );

  /* ───────────── Automation (scoped API key, read-mostly) ───────────── */
  const automationRoute = (path: string, scope: automation.AutomationScope, handler: (ctx: Ctx, principal: automation.AutomationPrincipal) => Promise<unknown>, method: "get" | "post" = "get") =>
    route[method](
      path,
      async (ctx) => {
        const principal = await automation.authenticateAutomationKey(ctx.req.headers.get("authorization"));
        automation.requireScope(principal, scope);
        return handler(ctx, principal);
      },
      "public",
    );
  automationRoute("/automation/metrics/weekly", "metrics:read", async () => automation.weeklyScorecard());
  automationRoute("/automation/queues", "queues:read", async () => automation.queueDepths());
  automationRoute("/automation/reminders/due", "reminders:read", async (ctx) => automation.remindersDue(optionalInt(ctx, "hours") ?? 24));
  automationRoute("/automation/community/summary", "community:read", async () => automation.communitySummary());
  automationRoute("/automation/partners/engagement", "partners:read", async () => automation.partnerEngagement());
  automationRoute("/automation/retention/candidates", "retention:read", async () => automation.retentionCandidates());
  automationRoute("/automation/events/:id", "events:read", async (ctx) => automation.getEventEnvelope(ctx.params.id!));
  automationRoute(
    "/automation/errors",
    "errors:write",
    async (ctx, principal) => {
      const input = await ctx.body(z.object({ workflow: z.string().trim().min(1).max(120), message: z.string().trim().min(1).max(500), eventId: idSchema.optional() }));
      await automation.reportAutomationError(principal, input);
      return { ok: true };
    },
    "post",
  );

  /* ───────────── Operations (staff, MFA-verified session) ───────────── */
  route.get("/ops/overview", async (ctx) => admin.getOpsOverview(ctx.user));
  route.get("/ops/requests", async (ctx) => requests.listRequestsForReview(ctx.user, { state: optionalString(ctx, "state") }, ctx.page()));
  route.post("/ops/requests/:id/decision", async (ctx) => requests.decideRequest(ctx.user, ctx.params.id!, await ctx.body(moderationDecisionSchema)).then(() => ({ ok: true })));
  route.get("/ops/requests/:id/suggestions", async (ctx) => automation.suggestTalentForRequest(ctx.user, ctx.params.id!));
  route.get("/ops/proposals", async (ctx) => requests.listProposalsForReview(ctx.user, ctx.page()));
  route.post("/ops/proposals/:id/decision", async (ctx) =>
    requests
      .decideProposal(ctx.user, ctx.params.id!, await ctx.body(z.object({ decision: z.enum(["approve", "reject"]), reason: reasonSchema.shape.reason })))
      .then(() => ({ ok: true })),
  );
  route.get("/ops/verification", async (ctx) => verification.listVerificationCases(ctx.user, { status: optionalString(ctx, "status"), kind: optionalString(ctx, "kind") }, ctx.page()));
  route.get("/ops/verification/:id", async (ctx) => verification.getVerificationCase(ctx.user, ctx.params.id!));
  route.post("/ops/verification/:id/decision", async (ctx) =>
    verification
      .decideVerification(ctx.user, ctx.params.id!, await ctx.body(verificationDecisionSchema.extend({ verifiedSkills: z.array(z.string().max(60)).max(20).optional() })))
      .then(() => ({ ok: true })),
  );
  route.get("/ops/moderation", async (ctx) => moderation.listModerationCases(ctx.user, { status: optionalString(ctx, "status") ?? "active", objectType: optionalString(ctx, "type") }, ctx.page()));
  route.get("/ops/moderation/:id", async (ctx) => moderation.getModerationCase(ctx.user, ctx.params.id!));
  route.post("/ops/moderation/:id/decision", async (ctx) => moderation.decideModerationCase(ctx.user, ctx.params.id!, await ctx.body(moderationActionSchema)).then(() => ({ ok: true })));
  route.get("/ops/cases", async (ctx) => payments.listCases(ctx.user, { state: optionalString(ctx, "state") ?? "active", kind: optionalString(ctx, "kind") }, ctx.page()));
  route.get("/ops/cases/:id", async (ctx) => payments.getCase(ctx.user, ctx.params.id!));
  route.post("/ops/cases/:id/decision", async (ctx) => payments.resolveCase(ctx.user, ctx.params.id!, await ctx.body(disputeResolutionSchema)).then(() => ({ ok: true })));
  route.get("/ops/payouts", async (ctx) => payments.listTransfers(ctx.user, { state: optionalString(ctx, "state") }, ctx.page()));
  route.post("/ops/payouts/:id/release", async (ctx) => payments.releaseTransfer(ctx.user, ctx.params.id!).then(() => ({ ok: true })));
  route.post("/ops/bookings/:id/confirm-completion", async (ctx) =>
    bookings.confirmCompletionByStaff(ctx.user, ctx.params.id!, (await ctx.body(reasonSchema)).reason).then(() => ({ ok: true })),
  );
  route.post("/ops/reconciliation", async (ctx) => payments.runReconciliation(ctx.user));
  route.get("/ops/ledger", async (ctx) => payments.getLedgerSummary(ctx.user));
  route.get("/ops/audit", async (ctx) =>
    admin.listAuditEvents(ctx.user, { action: optionalString(ctx, "action"), objectType: optionalString(ctx, "objectType"), objectId: optionalString(ctx, "objectId") }, ctx.page()),
  );
  route.get("/ops/analytics/marketplace", async (ctx) => admin.getMarketplaceAnalytics(ctx.user, optionalInt(ctx, "days") ?? 30));
}
