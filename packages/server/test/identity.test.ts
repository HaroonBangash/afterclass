import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STAFF_ROLE_PERMISSIONS } from "@afterclass/core";
import { requireStaff } from "../src/context";
import { totpCode, verifyPassword } from "../src/crypto";
import { q } from "../src/db";
import * as identity from "../src/modules/identity";
import * as projects from "../src/modules/projects";
import * as requests from "../src/modules/requests";
import * as talent from "../src/modules/talent";
import {
  PASSWORD,
  REQUEST_INPUT,
  closeAll,
  createApprovedTalent,
  createMember,
  createStaff,
  expectAppError,
  latestMail,
  meta,
  ownerQuery,
  refresh,
  resetDatabase,
  signIn,
  tokenFrom,
  uniqueEmail,
} from "./helpers";

beforeAll(resetDatabase);
afterAll(closeAll);

const registration = (email: string) => ({
  email,
  password: PASSWORD,
  displayName: "Alex Morgan",
  dateOfBirth: "1999-06-01",
  roleIntent: "student" as const,
  acceptPolicies: true as const,
  marketingConsent: false,
  analyticsConsent: false,
});

describe("student registration and authentication", () => {
  it("registers, stores only a password hash, records policy versions and sends a verification link", async () => {
    const email = uniqueEmail("reg");
    await identity.register(registration(email), meta());
    const [account] = await q<{ password_hash: string; email_verified_at: string | null; adult_confirmed_at: string | null; age_assurance_method: string }>(
      "SELECT password_hash, email_verified_at, adult_confirmed_at, age_assurance_method FROM accounts WHERE email = $1",
      [email],
    );
    expect(account!.password_hash).not.toContain(PASSWORD);
    expect(account!.password_hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword(PASSWORD, account!.password_hash)).toBe(true);
    expect(account!.email_verified_at).toBeNull();
    expect(account!.age_assurance_method).toBe("self_declared_dob");
    const acceptances = await q("SELECT policy_key FROM policy_acceptances a JOIN accounts c ON c.id = a.account_id WHERE c.email = $1", [email]);
    expect(acceptances).toHaveLength(4);
    expect((await latestMail(email, "email_verify"))?.body).toContain("/verify-email?token=");
  });

  it("gives the same answer for an email that is already registered, and tells the owner by email instead", async () => {
    const email = uniqueEmail("dupe");
    await identity.register(registration(email), meta());
    const second = await identity.register({ ...registration(email), password: "another-long-password-1" });
    expect(second).toEqual({ ok: true });
    expect(await q("SELECT 1 FROM accounts WHERE email = $1", [email])).toHaveLength(1);
    expect((await latestMail(email, "register_existing"))?.subject).toContain("already have");
    // The second password was not applied.
    await expectAppError(identity.login({ email, password: "another-long-password-1", client: "web" }, meta()), "UNAUTHENTICATED");
  });

  it("rejects wrong passwords and unknown emails with the same error", async () => {
    const member = await createMember();
    await expectAppError(identity.login({ email: member.email, password: "definitely-wrong-password", client: "web" }, meta()), "UNAUTHENTICATED");
    await expectAppError(identity.login({ email: uniqueEmail("ghost"), password: PASSWORD, client: "web" }, meta()), "UNAUTHENTICATED");
  });

  it("throttles repeated sign-in attempts for one email (AUTH-07)", async () => {
    const member = await createMember();
    for (let i = 0; i < 8; i += 1) {
      await identity.login({ email: member.email, password: "definitely-wrong-password", client: "web" }, meta()).catch(() => undefined);
    }
    await expectAppError(identity.login({ email: member.email, password: PASSWORD, client: "web" }, meta()), "RATE_LIMITED");
  });

  it("an unverified account can sign in but cannot publish a request (AUTH-01)", async () => {
    const unverified = await createMember({ verified: false });
    expect(unverified.actor.emailVerified).toBe(false);
    await expectAppError(requests.createRequest(unverified.actor, REQUEST_INPUT, { submit: true }), "FORBIDDEN");
    const mail = await latestMail(unverified.email, "email_verify");
    await identity.verifyEmail(tokenFrom(mail!.body));
    const verified = await refresh(unverified);
    const created = await requests.createRequest(verified.actor, REQUEST_INPUT, { submit: true });
    expect(created.state).toBe("submitted");
  });

  it("verification links are single-use", async () => {
    const email = uniqueEmail("once");
    await identity.register(registration(email), meta());
    const token = tokenFrom((await latestMail(email, "email_verify"))!.body);
    await identity.verifyEmail(token);
    await expectAppError(identity.verifyEmail(token), "VALIDATION");
  });

  it("resets a password with a single-use link and signs out every session", async () => {
    const member = await createMember();
    const otherDevice = await signIn(member.email, "mobile");
    await identity.requestPasswordReset(member.email, meta());
    const token = tokenFrom((await latestMail(member.email, "password_reset"))!.body);
    await identity.resetPassword(token, "a-brand-new-password-42");
    expect(await identity.authenticate(member.token)).toBeNull();
    expect(await identity.authenticate(otherDevice.token)).toBeNull();
    await expectAppError(identity.resetPassword(token, "yet-another-password-43"), "VALIDATION");
    const grant = await identity.login({ email: member.email, password: "a-brand-new-password-42", client: "web" }, meta());
    expect(grant.token).toBeTruthy();
  });

  it("does not reveal whether an email exists when a reset is requested", async () => {
    expect(await identity.requestPasswordReset(uniqueEmail("nobody"), meta())).toEqual({ ok: true });
  });

  it("lets a member list and revoke their own sessions, and nobody else's", async () => {
    const member = await createMember();
    const phone = await signIn(member.email, "mobile");
    const sessions = await identity.listSessions(member.actor);
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);
    const stranger = await createMember();
    await expectAppError(identity.revokeSession(stranger.actor, phone.actor.sessionId!), "NOT_FOUND");
    await identity.revokeSession(member.actor, phone.actor.sessionId!);
    expect(await identity.authenticate(phone.token)).toBeNull();
    expect(await identity.authenticate(member.token)).not.toBeNull();
  });

  it("rejects weak and email-derived passwords", async () => {
    await expectAppError(identity.register({ ...registration(uniqueEmail("weak")), password: "password1234" }), "VALIDATION");
    const email = uniqueEmail("selfname");
    await expectAppError(identity.register({ ...registration(email), password: `${email.split("@")[0]}-2026` }), "VALIDATION");
  });
});

describe("client and expert accounts are separate (D-044)", () => {
  it("an expert account works but cannot hire, and has no client workspace", async () => {
    const verifier = await createStaff(["verifier"]);
    const expert = await createApprovedTalent(verifier, { skills: ["python"] });
    expect(expert.actor.accountType).toBe("expert");
    expect(expert.actor.isStudent).toBe(false);
    expect(expert.actor.talentStatus).toBe("approved");
    const roles = await q<{ role: string; status: string }>("SELECT role, status FROM account_roles WHERE account_id = $1 ORDER BY role", [expert.actor.accountId]);
    expect(roles).toEqual([{ role: "talent", status: "approved" }]);
    await expectAppError(requests.createRequest(expert.actor, { ...REQUEST_INPUT, subjectSlug: "accounting" }, { submit: true }), "FORBIDDEN");
    await expectAppError(projects.createProjectPost(expert.actor, { body: "Looking for someone to build a dashboard for my shop data." }), "FORBIDDEN");
  });

  it("a client account hires but cannot turn into an expert account", async () => {
    const client = await createMember();
    expect(client.actor.accountType).toBe("client");
    await expectAppError(talent.startTalentApplication(client.actor), "FORBIDDEN");
    expect((await refresh(client)).actor.talentStatus).toBeNull();
  });

  it("an expert who has just registered is pending, not approved, and sees no opportunities", async () => {
    const expert = await createMember({ intent: "talent" });
    expect(expert.actor.accountType).toBe("expert");
    expect(expert.actor.talentStatus).toBe("draft");
    await expectAppError(requests.listOpportunities(expert.actor), "FORBIDDEN");
  });

  it("sign-in through the wrong door is refused with a pointer to the right one, and only after the right password", async () => {
    const client = await createMember();
    await expectAppError(identity.login({ email: client.email, password: PASSWORD, client: "web", as: "expert" }, meta()), "CONFLICT");
    await expectAppError(identity.login({ email: client.email, password: "not-the-password-at-all", client: "web", as: "expert" }, meta()), "UNAUTHENTICATED");
    const grant = await identity.login({ email: client.email, password: PASSWORD, client: "web", as: "client" }, meta());
    expect(grant.token).toBeTruthy();
    const expert = await createMember({ intent: "talent" });
    await expectAppError(identity.login({ email: expert.email, password: PASSWORD, client: "web", as: "client" }, meta()), "CONFLICT");
    // Without a chosen door (the mobile app), sign-in works for both.
    expect((await identity.login({ email: expert.email, password: PASSWORD, client: "mobile" }, meta())).token).toBeTruthy();
  });
});

describe("staff identities and multi-factor authentication (AUTH-07)", () => {
  it("staff cannot use the console until a second factor is enrolled and verified", async () => {
    const staff = await createStaff(["moderator"], { mfa: false });
    expect(() => requireStaff(staff.actor, "requests.moderate")).toThrowError(/two-step/i);
    const enrolment = await identity.beginMfaEnrolment(staff.actor);
    await expectAppError(identity.confirmMfaEnrolment(staff.actor, "000000"), "VALIDATION");
    const { recoveryCodes } = await identity.confirmMfaEnrolment(staff.actor, totpCode(enrolment.secret));
    expect(recoveryCodes).toHaveLength(10);
    const enrolled = await refresh(staff);
    expect(() => requireStaff(enrolled.actor, "requests.moderate")).not.toThrow();

    // A new sign-in is not MFA-verified until the code is entered.
    const next = await signIn(staff.email);
    expect(next.actor.mfaVerified).toBe(false);
    expect(() => requireStaff(next.actor, "requests.moderate")).toThrowError(/verification code/i);
    // The code used at enrolment cannot be replayed in the same time step.
    await expectAppError(identity.verifyMfa(next.actor, totpCode(enrolment.secret)), "VALIDATION");
    // A recovery code works exactly once.
    await identity.verifyMfa(next.actor, recoveryCodes[0]!);
    expect((await refresh(next)).actor.mfaVerified).toBe(true);
    const again = await signIn(staff.email);
    await expectAppError(identity.verifyMfa(again.actor, recoveryCodes[0]!), "VALIDATION");
  });

  it("stores the TOTP secret encrypted, never in plain text", async () => {
    const staff = await createStaff(["finance"]);
    const [factor] = await q<{ secret_encrypted: string }>("SELECT secret_encrypted FROM mfa_factors WHERE account_id = $1", [staff.actor.accountId]);
    expect(factor!.secret_encrypted.startsWith("v1.")).toBe(true);
    expect(factor!.secret_encrypted).not.toContain(staff.totpSecret!);
  });

  it("staff cannot disable their second factor, and staff accounts cannot sign in on mobile", async () => {
    const staff = await createStaff(["support"]);
    await expectAppError(identity.disableMfa(staff.actor, PASSWORD), "FORBIDDEN");
    await expectAppError(identity.login({ email: staff.email, password: PASSWORD, client: "mobile" }, meta()), "FORBIDDEN");
  });

  it("keeps staff and member identities separate at the database level", async () => {
    const staff = await createStaff(["moderator"]);
    const member = await createMember();
    await expect(ownerQuery("INSERT INTO account_roles (account_id, role, status) VALUES ($1, 'student', 'approved')", [staff.actor.accountId])).rejects.toThrow(/cannot be held/);
    await expect(ownerQuery("INSERT INTO account_roles (account_id, role, status) VALUES ($1, 'finance', 'approved')", [member.actor.accountId])).rejects.toThrow(/cannot be held/);
  });

  it("a member cannot reach any staff function, whatever they ask for", async () => {
    const member = await createMember();
    for (const permission of STAFF_ROLE_PERMISSIONS.admin) {
      expect(() => requireStaff(member.actor, permission)).toThrow();
    }
  });
});

describe("profile, consent and account deletion", () => {
  it("keeps marketing consent separate and off by default (AUTH-04)", async () => {
    const member = await createMember();
    let profile = await identity.getProfile(member.actor);
    expect(profile.marketing_consent).toBe(false);
    await identity.updateConsent(member.actor, { marketingConsent: true, analyticsConsent: false });
    profile = await identity.getProfile(member.actor);
    expect(profile.marketing_consent).toBe(true);
    expect(profile.analytics_consent).toBe(false);
  });

  it("only keeps campaign attribution when the person consented to analytics (GROW-01)", async () => {
    const withConsent = uniqueEmail("attr");
    const without = uniqueEmail("noattr");
    const attribution = { source: "campus-society", medium: "referral", campaign: "freshers" };
    await identity.register({ ...registration(withConsent), analyticsConsent: true, attribution });
    await identity.register({ ...registration(without), analyticsConsent: false, attribution });
    const rows = await q<{ email: string; attribution: unknown }>("SELECT email, attribution FROM accounts WHERE email = ANY($1::text[])", [[withConsent, without]]);
    expect(rows.find((r) => r.email === withConsent)!.attribution).toMatchObject({ source: "campus-society" });
    expect(rows.find((r) => r.email === without)!.attribution).toBeNull();
  });

  it("deletes an account: personal details are erased and the login stops working", async () => {
    const member = await createMember({ name: "Jordan Deleteme" });
    await identity.updateProfile(member.actor, { displayName: "Jordan Deleteme", bio: "Second-year economics student.", interests: ["economics"] });
    await expectAppError(identity.deleteAccount(member.actor, "wrong-password-entirely"), "VALIDATION");
    await identity.deleteAccount(member.actor, PASSWORD, "No longer studying");
    const [row] = await q<{ email: string; display_name: string; bio: string; status: string }>("SELECT email, display_name, bio, status FROM accounts WHERE id = $1", [member.actor.accountId]);
    expect(row!.email).toMatch(/@deleted\.invalid$/);
    expect(row!.display_name).toBe("Deleted member");
    expect(row!.bio).toBe("");
    expect(row!.status).toBe("closed");
    expect(await identity.authenticate(member.token)).toBeNull();
    await expectAppError(identity.login({ email: member.email, password: PASSWORD, client: "web" }, meta()), "UNAUTHENTICATED");
    const [request] = await q<{ status: string; retention_note: string }>("SELECT status, retention_note FROM deletion_requests WHERE account_id = $1", [member.actor.accountId]);
    expect(request!.status).toBe("completed");
    expect(request!.retention_note).toContain("retained");
  });
});
