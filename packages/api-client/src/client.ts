/**
 * Typed client for the AfterClass v1 API.
 *
 * Platform-neutral: uses only `fetch`, `FormData` and `URLSearchParams`, so it
 * runs in React Native and in browsers. It holds no secrets. The caller owns
 * token storage (the mobile app keeps it in the device's secure store) and
 * passes a `getToken` function; the client never logs or exposes the token.
 */
import type { ApiErrorBody, ErrorCode, NotificationCategory, OrgRole, ReactionKind, ScreeningResult } from "@afterclass/core";
import type * as T from "./types";

export class ApiError extends Error {
  readonly code: ErrorCode | "NETWORK";
  readonly status: number;
  readonly fields: Record<string, string>;
  readonly details: unknown;

  constructor(code: ErrorCode | "NETWORK", message: string, status: number, fields?: Record<string, string>, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.fields = fields ?? {};
    this.details = details;
  }

  /** Screening flags returned with POLICY_REVIEW, if any. */
  get screening(): ScreeningResult | null {
    const details = this.details as Partial<ScreeningResult> | undefined;
    return details && Array.isArray(details.flags) ? (details as ScreeningResult) : null;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export interface ApiClientOptions {
  /** e.g. https://example.org/api/v1 (no trailing slash needed). */
  baseUrl: string;
  /** Returns the session token, or null when signed out. */
  getToken: () => string | null | Promise<string | null>;
  /** Called when the server rejects the session (401 UNAUTHENTICATED) on an authenticated call. */
  onUnauthenticated?: () => void;
  /** Sent as `x-afterclass-client`. Defaults to "mobile". */
  clientName?: string;
  fetch?: typeof fetch;
  /** Request timeout in milliseconds. Default 20 000. */
  timeoutMs?: number;
}

type Query = Record<string, string | number | boolean | undefined | null>;

interface RequestOptions {
  query?: Query;
  body?: unknown;
  form?: FormData;
  /** Skip the Authorization header (public endpoints called while signed out). */
  anonymous?: boolean;
}

function buildQuery(query?: Query): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    params.append(key, value === true ? "1" : String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function createApiClient(options: ApiClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const clientName = options.clientName ?? "mobile";

  async function request<R>(method: string, path: string, opts: RequestOptions = {}): Promise<R> {
    const headers: Record<string, string> = { accept: "application/json", "x-afterclass-client": clientName };
    const token = opts.anonymous ? null : await options.getToken();
    if (token) headers.authorization = `Bearer ${token}`;
    let body: string | FormData | undefined;
    if (opts.form) {
      body = opts.form; // fetch sets the multipart boundary itself
    } else if (opts.body !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(opts.body);
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}${buildQuery(opts.query)}`, { method, headers, body, signal: controller?.signal });
    } catch {
      throw new ApiError("NETWORK", "We could not reach AfterClass. Check your connection and try again.", 0);
    } finally {
      if (timer) clearTimeout(timer);
    }

    let payload: unknown = null;
    try {
      const text = await response.text();
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const error = (payload as ApiErrorBody | null)?.error;
      const apiError = new ApiError(
        error?.code ?? "INTERNAL",
        error?.message ?? "Something went wrong. Please try again.",
        response.status,
        error?.fields,
        error?.details,
      );
      if (apiError.code === "UNAUTHENTICATED" && token) options.onUnauthenticated?.();
      throw apiError;
    }
    return ((payload as { data?: R } | null)?.data ?? null) as R;
  }

  const get = <R>(path: string, query?: Query) => request<R>("GET", path, { query });
  const post = <R>(path: string, body?: unknown) => request<R>("POST", path, { body: body ?? {} });
  const put = <R>(path: string, body?: unknown) => request<R>("PUT", path, { body: body ?? {} });
  const patch = <R>(path: string, body?: unknown) => request<R>("PATCH", path, { body: body ?? {} });
  const del = <R>(path: string) => request<R>("DELETE", path);
  type Ok = { ok: true };

  return {
    /** Low-level escape hatch for endpoints without a typed wrapper. */
    request,

    auth: {
      register: (input: T.RegisterBody) => request<Ok>("POST", "/auth/register", { body: input, anonymous: true }),
      /** Native sign-in: the response carries the bearer token to keep in secure storage. */
      login: (input: { email: string; password: string; deviceLabel?: string }) =>
        request<T.LoginResult>("POST", "/auth/login", { body: { ...input, client: "mobile" }, anonymous: true }),
      logout: () => post<Ok>("/auth/logout"),
      session: () => get<T.SessionSummary>("/auth/session"),
      verifyEmail: (token: string) => request<Ok>("POST", "/auth/verify-email", { body: { token }, anonymous: true }),
      resendVerification: () => post<Ok>("/auth/resend-verification"),
      forgotPassword: (email: string) => request<Ok>("POST", "/auth/password/forgot", { body: { email }, anonymous: true }),
      resetPassword: (token: string, password: string) => request<Ok>("POST", "/auth/password/reset", { body: { token, password }, anonymous: true }),
      changePassword: (currentPassword: string, newPassword: string) => post<Ok>("/auth/password/change", { currentPassword, newPassword }),
      verifyMfa: (code: string) => post<Ok>("/auth/mfa/verify", { code }),
      sessions: () => get<T.AuthSessionView[]>("/auth/sessions"),
      revokeSession: (id: string) => del<Ok>(`/auth/sessions/${id}`),
    },

    me: {
      get: () => get<T.MeResponse>("/me"),
      update: (input: T.ProfileBody) => patch<Ok>("/me", { interests: [], ...input }),
      setConsent: (input: { marketingConsent: boolean; analyticsConsent: boolean }) => put<Ok>("/me/consent", input),
      notificationPreferences: () => get<T.NotificationPreferenceView[]>("/me/notification-preferences"),
      setNotificationPreferences: (preferences: T.NotificationPreferenceBody[]) => put<Ok>("/me/notification-preferences", { preferences }),
      exportData: () => get<Record<string, unknown>>("/me/export"),
      deleteAccount: (input: { password: string; reason?: string }) => post<Ok>("/me/delete", { ...input, confirm: "DELETE" }),
      moderationDecisions: () => get<T.ModerationDecisionView[]>("/me/moderation"),
      appeal: (input: { objectType: "moderation_case" | "verification_case" | "request" | "account"; objectId: string; statement: string }) =>
        post<{ id: string }>("/appeals", input),
    },

    notifications: {
      list: (page?: T.PageQuery) => get<{ items: T.NotificationView[]; unread: number }>("/notifications", { ...page }),
      markRead: (id: string) => post<Ok>(`/notifications/${id}/read`),
      markAllRead: () => post<Ok>("/notifications/read-all"),
      registerPushToken: (token: string, platform: "ios" | "android") => post<Ok>("/push-tokens", { token, platform }),
    },

    catalog: {
      subjects: () => request<T.SubjectCategory[]>("GET", "/catalog/subjects", { anonymous: true }),
      searchTalent: (query?: T.TalentSearchQuery) => get<{ items: T.TalentCard[]; total: number }>("/talent", { ...query }),
      talent: (id: string) => get<T.PublicTalentProfile>(`/talent/${id}`),
      services: (query?: { subject?: string; category?: string; q?: string } & T.PageQuery) => get<T.ListingView[]>("/services", { ...query }),
      service: (id: string) => get<T.ListingView>(`/services/${id}`),
      feePreview: (baseMinor: number, buyerType: "student" | "partner" = "student") => get<T.FeeBreakdown>("/fees/preview", { baseMinor, buyerType }),
    },

    savedTalent: {
      list: () => get<T.TalentCard[]>("/saved-talent"),
      save: (talentId: string) => put<Ok>(`/saved-talent/${talentId}`),
      remove: (talentId: string) => del<Ok>(`/saved-talent/${talentId}`),
    },

    requests: {
      list: (query?: { orgId?: string; states?: string[] } & T.PageQuery) =>
        get<T.RequestView[]>("/requests", { orgId: query?.orgId, states: query?.states?.join(","), limit: query?.limit, offset: query?.offset }),
      create: (input: T.RequestBody, submit = true) => post<{ id: string; state: string }>("/requests", { ...input, submit }),
      get: (id: string) => get<T.RequestView>(`/requests/${id}`),
      update: (id: string, input: T.RequestBody) => patch<{ state: string }>(`/requests/${id}`, input),
      submit: (id: string) => post<Ok>(`/requests/${id}/submit`),
      cancel: (id: string, reason: string) => post<Ok>(`/requests/${id}/cancel`, { reason }),
      proposals: (id: string) => get<T.ComparableProposal[]>(`/requests/${id}/proposals`),
    },

    proposals: {
      get: (id: string) => get<T.ProposalView>(`/proposals/${id}`),
      select: (id: string) => post<{ bookingId: string }>(`/proposals/${id}/select`),
      openConversation: (id: string) => post<{ id: string }>(`/proposals/${id}/conversation`),
      withdraw: (id: string) => post<Ok>(`/proposals/${id}/withdraw`),
      mine: (page?: T.PageQuery) => get<T.ProposalView[]>("/my-proposals", { ...page }),
    },

    bookings: {
      list: (scope: { as: "student" } | { as: "talent" } | { as: "partner"; orgId: string }, query?: { states?: string[] } & T.PageQuery) =>
        get<T.BookingListItem[]>("/bookings", {
          as: scope.as,
          orgId: scope.as === "partner" ? scope.orgId : undefined,
          states: query?.states?.join(","),
          limit: query?.limit,
          offset: query?.offset,
        }),
      get: (id: string) => get<T.BookingView>(`/bookings/${id}`),
      checkout: (id: string) => post<T.CheckoutStart>(`/bookings/${id}/checkout`),
      proposeSession: (id: string, input: T.SessionProposalBody) => post<{ sessionId: string }>(`/bookings/${id}/sessions`, input),
      respondToSession: (sessionId: string, accept: boolean) => post<Ok>(`/sessions/${sessionId}/respond`, { accept }),
      setMeetingLink: (id: string, meetingUrl: string) => put<Ok>(`/bookings/${id}/meeting-link`, { meetingUrl }),
      markDelivered: (id: string, input: { summary: string; attended: boolean }) => post<Ok>(`/bookings/${id}/deliver`, input),
      confirmCompletion: (id: string) => post<Ok>(`/bookings/${id}/complete`),
      cancel: (id: string, reason: string) => post<{ refundCaseId: string | null }>(`/bookings/${id}/cancel`, { reason }),
      openDispute: (id: string, input: T.DisputeBody) => post<{ caseId: string }>(`/bookings/${id}/disputes`, input),
      review: (id: string, input: { rating: number; body?: string }) => post<{ id: string }>(`/bookings/${id}/reviews`, input),
    },

    payments: {
      history: (query?: { orgId?: string } & T.PageQuery) => get<T.PaymentHistoryItem[]>("/payments", { ...query }),
      invoices: (query?: { orgId?: string } & T.PageQuery) => get<T.InvoiceView[]>("/invoices", { ...query }),
      invoice: (id: string) => get<T.InvoiceView>(`/invoices/${id}`),
    },

    talent: {
      overview: () => get<T.TalentOverview>("/talent-workspace/overview"),
      profile: () => get<T.MyTalentProfile | null>("/talent-workspace/profile"),
      start: () => post<Ok>("/talent-workspace/start"),
      saveProfile: (input: T.TalentProfileBody) => put<Ok>("/talent-workspace/profile", input),
      setAvailability: (slots: Array<{ weekday: number; startMinute: number; endMinute: number }>) => put<Ok>("/talent-workspace/availability", { slots }),
      addPortfolioItem: (input: T.PortfolioItemBody) => post<{ id: string }>("/talent-workspace/portfolio", input),
      removePortfolioItem: (id: string) => del<Ok>(`/talent-workspace/portfolio/${id}`),
      submitApplication: (input: T.TalentApplicationBody) => post<{ caseId: string }>("/talent-workspace/submit", input),
      performance: () => get<T.TalentPerformance>("/talent-workspace/performance"),
      onboardPayouts: () => post<T.PayoutOnboardingResult>("/talent-workspace/payouts/onboard"),
      services: () => get<T.ListingView[]>("/talent-workspace/services"),
      opportunities: (query?: T.OpportunityQuery) => get<T.OpportunityView[]>("/opportunities", { ...query }),
      opportunity: (id: string) => get<T.OpportunityView>(`/opportunities/${id}`),
      propose: (requestId: string, input: T.ProposalBody) => post<{ id: string; moderationState: string }>(`/opportunities/${requestId}/proposals`, input),
      earnings: (page?: T.PageQuery) => get<T.EarningsResponse>("/earnings", { ...page }),
      reviews: (direction: "buyer_to_talent" | "talent_to_buyer" = "buyer_to_talent") => get<T.ReviewView[]>("/reviews/about-me", { direction }),
    },

    organisations: {
      apply: (input: T.OrgApplicationBody) => post<{ orgId: string; caseId: string }>("/organisations", input),
      get: (orgId: string) => get<T.OrganisationView>(`/organisations/${orgId}`),
      update: (orgId: string, input: T.OrgSettingsBody) => patch<Ok>(`/organisations/${orgId}`, input),
      answerClarification: (orgId: string, statement: string) => post<Ok>(`/organisations/${orgId}/clarification`, { statement }),
      overview: (orgId: string) => get<T.OrgOverview>(`/organisations/${orgId}/overview`),
      spending: (orgId: string) => get<T.OrgSpending>(`/organisations/${orgId}/spending`),
      team: (orgId: string) => get<T.TeamResponse>(`/organisations/${orgId}/team`),
      invite: (orgId: string, input: { email: string; role: Exclude<OrgRole, "owner"> }) => post<{ invitationId: string }>(`/organisations/${orgId}/team/invitations`, input),
      revokeInvitation: (orgId: string, invitationId: string) => del<Ok>(`/organisations/${orgId}/team/invitations/${invitationId}`),
      changeMemberRole: (orgId: string, accountId: string, role: OrgRole) => patch<Ok>(`/organisations/${orgId}/team/members/${accountId}`, { role }),
      revokeMember: (orgId: string, accountId: string) => del<Ok>(`/organisations/${orgId}/team/members/${accountId}`),
      learners: (orgId: string) => get<T.LearnerRefView[]>(`/organisations/${orgId}/learners`),
      createLearner: (orgId: string, input: T.LearnerRefBody) => post<T.LearnerRefView>(`/organisations/${orgId}/learners`, input),
      revokeLearner: (orgId: string, learnerId: string, reason: string) => post<Ok>(`/organisations/${orgId}/learners/${learnerId}/revoke`, { reason }),
      preferredTalent: (orgId: string) => get<T.PreferredTalentCard[]>(`/organisations/${orgId}/preferred-talent`),
      addPreferredTalent: (orgId: string, talentId: string, note?: string) => put<Ok>(`/organisations/${orgId}/preferred-talent/${talentId}`, { note }),
      removePreferredTalent: (orgId: string, talentId: string) => del<Ok>(`/organisations/${orgId}/preferred-talent/${talentId}`),
      acceptInvitation: (token: string) => post<{ orgId: string }>("/invitations/accept", { token }),
    },

    messaging: {
      conversations: (query?: { orgId?: string } & T.PageQuery) => get<T.ConversationSummary[]>("/conversations", { ...query }),
      /** `after` is the `created_at` of the newest message already shown; only newer ones are returned. */
      conversation: (id: string, after?: string) => get<T.ConversationView>(`/conversations/${id}`, { after }),
      send: (id: string, input: { body: string; attachmentIds?: string[] }) =>
        post<{ id: string; created_at: string }>(`/conversations/${id}/messages`, { attachmentIds: [], ...input }),
    },

    projects: {
      board: (query?: { category?: string; search?: string; mine?: boolean } & T.PageQuery) => get<T.ProjectPostView[]>("/projects", { ...query }),
      get: (id: string) => get<{ post: T.ProjectPostView; responses: T.ProjectResponse[] }>(`/projects/${id}`),
      create: (input: { body: string; category?: string; budget?: string }) => post<{ id: string; status: "open" | "pending" }>("/projects", input),
      message: (id: string) => post<{ conversationId: string }>(`/projects/${id}/message`, {}),
      setOpen: (id: string, open: boolean) => post<{ ok: true }>(`/projects/${id}/${open ? "reopen" : "close"}`, {}),
    },

    files: {
      upload: (source: T.UploadSource, purpose: "verification_evidence" | "message_attachment" | "request_attachment", orgId?: string) => {
        const form = new FormData();
        // React Native's FormData accepts { uri, name, type } descriptors in place of a Blob.
        form.append("file", source as unknown as Blob);
        form.append("purpose", purpose);
        if (orgId) form.append("orgId", orgId);
        return request<T.StoredFile>("POST", "/files", { form });
      },
      /** A five-minute link bound to this account. The path is relative to the API origin. */
      downloadLink: (id: string) => get<T.DownloadLink>(`/files/${id}/link`),
    },

    community: {
      groups: (query?: { kind?: "subject" | "lounge" | "study_group"; mine?: boolean }) => get<T.GroupView[]>("/community/groups", { ...query }),
      group: (slug: string) => get<T.GroupView>(`/community/groups/${encodeURIComponent(slug)}`),
      join: (slug: string) => post<Ok>(`/community/groups/${encodeURIComponent(slug)}/join`),
      leave: (slug: string) => post<Ok>(`/community/groups/${encodeURIComponent(slug)}/leave`),
      feed: (query?: T.FeedQuery) => get<T.PostView[]>("/community/feed", { ...query }),
      pulse: () => get<T.CommunityPulse>("/community/pulse"),
      post: (id: string) => get<T.PostDetail>(`/community/posts/${id}`),
      createPost: (groupSlug: string, input: T.PostBody) => post<{ id: string; status: string }>(`/community/groups/${encodeURIComponent(groupSlug)}/posts`, input),
      deletePost: (id: string) => del<Ok>(`/community/posts/${id}`),
      comment: (postId: string, input: { body: string; parentId?: string }) => post<{ id: string; status: string }>(`/community/posts/${postId}/comments`, input),
      deleteComment: (id: string) => del<Ok>(`/community/comments/${id}`),
      react: (postId: string, kind: ReactionKind | null) => put<Ok>(`/community/posts/${postId}/reaction`, { kind }),
      setSaved: (postId: string, saved: boolean) => put<Ok>(`/community/posts/${postId}/saved`, { saved }),
      toggleHelpful: (commentId: string) => post<{ helpful: boolean }>(`/community/comments/${commentId}/helpful`),
      events: (query?: { group?: string; mine?: boolean }) => get<T.EventView[]>("/community/events", { ...query }),
      rsvp: (eventId: string, going: boolean) => put<Ok>(`/community/events/${eventId}/rsvp`, { going }),
      createStudyGroup: (input: T.StudyGroupBody) => post<{ slug: string }>("/community/study-groups", input),
      member: (accountId: string) => get<T.MemberCard>(`/community/members/${accountId}`),
      report: (input: T.ReportBody) => post<{ caseId: string }>("/reports", input),
      blocked: () => get<T.BlockedAccount[]>("/blocks"),
      block: (accountId: string) => put<Ok>(`/blocks/${accountId}`),
      unblock: (accountId: string) => del<Ok>(`/blocks/${accountId}`),
    },

    support: {
      tickets: (orgId?: string) => get<T.TicketView[]>("/support/tickets", { orgId }),
      create: (input: T.TicketBody) => post<{ id: string; reference: string }>("/support/tickets", input),
      ticket: (id: string) => get<T.TicketDetail>(`/support/tickets/${id}`),
      reply: (id: string, body: string) => post<Ok>(`/support/tickets/${id}/replies`, { body }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
export type { NotificationCategory };
