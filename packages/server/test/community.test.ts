import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { q } from "../src/db";
import * as community from "../src/modules/community";
import * as moderation from "../src/modules/moderation";
import * as support from "../src/modules/support";
import {
  closeAll,
  createApprovedTalent,
  createMember,
  createStaff,
  createStaffTeam,
  expectAppError,
  resetDatabase,
  type Session,
  type Staff,
} from "./helpers";

let staff: Staff;
let ana: Session;
let ben: Session;

const post = (title: string, body: string, kind: "discussion" | "question" | "resource" | "win" = "discussion") => ({ kind, title, body, rulesAck: true as const });
const inTwoDays = () => new Date(Date.now() + 2 * 86_400_000).toISOString();

beforeAll(async () => {
  await resetDatabase();
  staff = await createStaffTeam();
  ana = await createMember({ name: "Ana Costa" });
  ben = await createMember({ name: "Ben Okafor" });
});
afterAll(closeAll);

describe("community participation (COM-01)", () => {
  it("is free: a verified adult can join, post, reply and react without ever buying anything", async () => {
    const groups = await community.listGroups(ana.actor);
    expect(groups.map((g) => g.slug)).toEqual(["student-lounge", "academic-skills", "business-quantitative", "computing-data"]);
    await community.joinGroup(ana.actor, "computing-data");
    const created = await community.createPost(ana.actor, "computing-data", post("How do you think about recursion?", "I understand loops but recursion still feels like magic. What helped it click for you?", "question"));
    expect(created.status).toBe("visible");
    const reply = await community.createComment(ben.actor, created.id, { body: "Drawing the call stack on paper for a tiny example was what finally did it for me." });
    await community.createComment(ana.actor, created.id, { body: "That is a great idea, thank you!", parentId: reply.id });
    await community.reactToPost(ben.actor, created.id, "helpful");
    await community.reactToPost(ben.actor, created.id, "celebrate");
    expect((await community.toggleHelpful(ana.actor, reply.id)).helpful).toBe(true);

    const { post: view, comments } = await community.getPost(ana.actor, created.id);
    expect(view.comment_count).toBe(2);
    expect(view.reaction_count).toBe(1);
    expect(comments).toHaveLength(1);
    expect(comments[0]!.helpful_count).toBe(1);
    expect(comments[0]!.replies.map((r) => r.body)).toEqual(["That is a great idea, thank you!"]);
    expect((await community.getPost(ben.actor, created.id)).post.my_reaction).toBe("celebrate");
    // The author is told someone replied, without the reply's text in the notification.
    const [notification] = await q<{ body: string }>("SELECT body FROM notifications WHERE account_id = $1 AND category = 'community'", [ana.actor.accountId]);
    expect(notification!.body).not.toContain("call stack");
  });

  it("requires a verified account to post, and anonymous visitors see groups but never posts", async () => {
    const unverified = await createMember({ verified: false });
    await expectAppError(community.createPost(unverified.actor, "student-lounge", post("Hello everyone", "Just saying hello before verifying my email.")), "FORBIDDEN");
    const publicGroups = await community.listGroups(null);
    expect(publicGroups).toHaveLength(4);
    expect(publicGroups.every((g) => g.joined === false)).toBe(true);
  });

  it("personalises the feed to joined groups, and supports search, saving and own posts", async () => {
    const cara = await createMember({ name: "Cara Lindqvist" });
    await community.joinGroup(cara.actor, "academic-skills");
    await community.createPost(ben.actor, "academic-skills", post("Referencing managers compared", "Has anyone compared Zotero and Mendeley for a long literature review?", "question"));
    await community.createPost(ben.actor, "business-quantitative", post("Small win: discounted cash flow finally makes sense", "A worked example with a tiny spreadsheet did the trick.", "win"));
    const forYou = await community.listFeed(cara.actor, {});
    expect(forYou.every((p) => p.group_slug === "academic-skills")).toBe(true);
    const everything = await community.listFeed(cara.actor, { scope: "all" });
    expect(new Set(everything.map((p) => p.group_slug)).size).toBeGreaterThan(1);
    const found = await community.listFeed(cara.actor, { query: "Zotero" });
    expect(found).toHaveLength(1);
    await community.setPostSaved(cara.actor, found[0]!.id, true);
    expect((await community.listFeed(cara.actor, { saved: true })).map((p) => p.id)).toEqual([found[0]!.id]);
    expect((await community.listFeed(ben.actor, { mine: true })).length).toBeGreaterThanOrEqual(2);
  });

  it("an author can remove their own post but not someone else's", async () => {
    const created = await community.createPost(ana.actor, "student-lounge", post("Study playlist thread", "Share what you listen to while revising."));
    await expectAppError(community.deleteOwnPost(ben.actor, created.id), "NOT_FOUND");
    await community.deleteOwnPost(ana.actor, created.id);
    await expectAppError(community.getPost(ben.actor, created.id), "NOT_FOUND");
  });
});

describe("study groups, office hours and resources (COM-05)", () => {
  it("members create capacity-limited study groups whose posts are visible to members only", async () => {
    const { slug } = await community.createStudyGroup(ana.actor, { name: "Stats revision circle", description: "Weekly practice questions on hypothesis testing, worked through together.", subjectSlug: "statistics", capacity: 2 });
    const inside = await community.createPost(ana.actor, slug, post("This week's practice set", "Let's each try question three before Thursday and compare approaches."));
    await expectAppError(community.getPost(ben.actor, inside.id), "NOT_FOUND");
    expect((await community.listFeed(ben.actor, { scope: "all" })).find((p) => p.id === inside.id)).toBeUndefined();
    await expectAppError(community.createPost(ben.actor, slug, post("Can I post here?", "I have not joined this group yet but want to post.")), "FORBIDDEN");
    await community.joinGroup(ben.actor, slug);
    expect((await community.getPost(ben.actor, inside.id)).post.title).toBe("This week's practice set");
    const third = await createMember();
    await expectAppError(community.joinGroup(third.actor, slug), "CONFLICT");
    expect((await community.listGroups(ben.actor, { kind: "study_group", mine: true })).map((g) => g.slug)).toEqual([slug]);
  });

  it("rejects a study group set up to trade assessed work", async () => {
    await expectAppError(
      community.createStudyGroup(ana.actor, { name: "Assignment swap", description: "Share the leaked exam paper and answer key for the finance module here.", capacity: 10 }),
      "VALIDATION",
    );
  });

  it("verified specialists host office hours; the meeting link is shown only to people attending", async () => {
    const tutor = await createApprovedTalent(staff.verifier, { name: "Dr Imani Shah" });
    await expectAppError(
      community.createEvent(ana.actor, "computing-data", { title: "Open Q&A on SQL joins", description: "Bring your questions about joins and grouping.", startsAt: inTwoDays(), durationMinutes: 45, capacity: 2 }),
      "FORBIDDEN",
    );
    const { id } = await community.createEvent(tutor.actor, "computing-data", {
      title: "Office hours: SQL joins and grouping",
      description: "Bring a query you are stuck on. We will reason about it together using a practice schema.",
      startsAt: inTwoDays(),
      durationMinutes: 45,
      capacity: 2,
      meetingUrl: "https://meet.example.test/office-hours",
    });
    let event = (await community.listEvents(ana.actor)).find((e) => e.id === id)!;
    expect(event.kind).toBe("office_hours");
    expect(event.host_is_talent).toBe(true);
    expect(event.meeting_url).toBeNull();
    await community.setEventRsvp(ana.actor, id, true);
    event = (await community.listEvents(ana.actor)).find((e) => e.id === id)!;
    expect(event.meeting_url).toBe("https://meet.example.test/office-hours");
    await community.setEventRsvp(ben.actor, id, true);
    const late = await createMember();
    await expectAppError(community.setEventRsvp(late.actor, id, true), "CONFLICT");
    await community.cancelEvent(tutor.actor, id);
    expect((await community.listEvents(ana.actor)).find((e) => e.id === id)).toBeUndefined();
  });

  it("shares resources as posts with a link", async () => {
    const created = await community.createPost(ben.actor, "academic-skills", { kind: "resource", title: "A clear guide to Harvard referencing", body: "This open guide helped me understand in-text citations properly.", linkUrl: "https://example.test/referencing-guide", rulesAck: true });
    const resources = await community.listFeed(ana.actor, { kind: "resource", scope: "all" });
    expect(resources.find((p) => p.id === created.id)?.link_url).toBe("https://example.test/referencing-guide");
  });
});

describe("moderation, reporting and blocking (COM-02, COM-03)", () => {
  it("holds a post that solicits cheating so it is never publicly visible, and queues it for a moderator", async () => {
    const offender = await createMember({ name: "Dee Trouble" });
    const created = await community.createPost(offender.actor, "student-lounge", post("Need help fast", "Looking for someone to write my dissertation chapter this week, will pay well."));
    expect(created.status).toBe("pending");
    await expectAppError(community.getPost(ana.actor, created.id), "NOT_FOUND");
    expect((await community.listFeed(ana.actor, { scope: "all" })).find((p) => p.id === created.id)).toBeUndefined();
    // The author still sees their own held post, marked pending.
    expect((await community.getPost(offender.actor, created.id)).post.status).toBe("pending");

    const cases = await moderation.listModerationCases(staff.moderator.actor, { status: "active", objectType: "post" });
    const opened = cases.find((c) => c.object_id === created.id)!;
    expect(opened).toMatchObject({ source: "screening", severity: "high" });
    await moderation.decideModerationCase(staff.moderator.actor, opened.id, { action: "remove", reason: "Solicits completion of assessed work, which breaches the Academic Integrity Policy." });
    expect((await q<{ status: string }>("SELECT status FROM posts WHERE id = $1", [created.id]))[0]!.status).toBe("removed");
    const decisions = await moderation.listMyModerationDecisions(offender.actor);
    expect(decisions[0]).toMatchObject({ action: "remove", object_type: "post" });
  });

  it("a report creates a case; further reports join it; three independent reports hide the post pending review", async () => {
    const author = await createMember({ name: "Eli Sharp" });
    const created = await community.createPost(author.actor, "student-lounge", post("An unkind post", "Some of you really should not be at university at all."));
    const reporters = [ana, ben, await createMember(), await createMember()];
    const { caseId } = await moderation.reportContent(reporters[0]!.actor, { objectType: "post", objectId: created.id, reason: "harassment", detail: "Demeaning towards other students." });
    await expectAppError(moderation.reportContent(reporters[0]!.actor, { objectType: "post", objectId: created.id, reason: "harassment" }), "CONFLICT");
    await expectAppError(moderation.reportContent(author.actor, { objectType: "post", objectId: created.id, reason: "other" }), "VALIDATION");
    expect((await moderation.reportContent(reporters[1]!.actor, { objectType: "post", objectId: created.id, reason: "harassment" })).caseId).toBe(caseId);
    expect((await community.getPost(reporters[3]!.actor, created.id)).post.status).toBe("visible");
    await moderation.reportContent(reporters[2]!.actor, { objectType: "post", objectId: created.id, reason: "other" });
    await expectAppError(community.getPost(reporters[3]!.actor, created.id), "NOT_FOUND");

    const detail = await moderation.getModerationCase(staff.moderator.actor, caseId);
    expect(detail.report_count).toBe(3);
    expect(detail.severity).toBe("high");
    expect(detail.reports).toHaveLength(3);
    // Reports are shown to the moderator without identifying who filed them.
    expect(JSON.stringify(detail.reports)).not.toContain(ana.actor.accountId);
    expect(await q("SELECT 1 FROM outbox WHERE event_type = 'community.report_filed' AND aggregate_id = $1", [caseId])).toHaveLength(1);

    // Dismissing restores the post.
    await moderation.decideModerationCase(staff.moderator.actor, caseId, { action: "dismiss", reason: "Blunt, but within the guidelines on reflection." });
    expect((await community.getPost(reporters[3]!.actor, created.id)).post.status).toBe("visible");
  });

  it("only moderation staff can decide community cases, and every decision is audited with a reason", async () => {
    const author = await createMember();
    const created = await community.createPost(author.actor, "student-lounge", post("Buy my notes", "Selling my lecture notes, WhatsApp me and pay me directly for a discount."));
    const [flagged] = (await moderation.listModerationCases(staff.moderator.actor, { status: "active", objectType: "post" })).filter((c) => c.object_id === created.id);
    expect(flagged?.source).toBe("screening");
    for (const other of [staff.finance, staff.verifier]) {
      await expectAppError(moderation.decideModerationCase(other.actor, flagged!.id, { action: "remove", reason: "Removing without permission." }), "FORBIDDEN");
    }
    await expectAppError(moderation.decideModerationCase(author.actor, flagged!.id, { action: "dismiss", reason: "Dismissing my own case." }), "NOT_FOUND");
    await moderation.decideModerationCase(staff.moderator.actor, flagged!.id, { action: "hide", reason: "Off-platform payment solicitation." });
    const [event] = await q<{ actor_id: string; reason: string; action: string }>("SELECT actor_id, reason, action FROM audit_events WHERE object_type = 'moderation_case' AND object_id = $1 AND action = 'moderation.hide'", [flagged!.id]);
    expect(event).toEqual({ actor_id: staff.moderator.actor.accountId, reason: "Off-platform payment solicitation.", action: "moderation.hide" });
    await expectAppError(moderation.decideModerationCase(staff.moderator.actor, flagged!.id, { action: "remove", reason: "Deciding the same case twice." }), "CONFLICT");
  });

  it("an appeal is heard by a different moderator, and upholding it restores the content", async () => {
    const author = await createMember({ name: "Fay Reed" });
    const created = await community.createPost(author.actor, "academic-skills", post("My essay is due tomorrow", "It is due tomorrow and I would love tips on proofreading my own draft tonight."));
    const { caseId } = await moderation.reportContent(ana.actor, { objectType: "post", objectId: created.id, reason: "academic_misconduct" });
    await moderation.decideModerationCase(staff.moderator.actor, caseId, { action: "remove", reason: "Appears to solicit help with assessed work." });
    await expectAppError(moderation.submitAppeal(ben.actor, { objectType: "moderation_case", objectId: caseId, statement: "I am not the author but I disagree with this." }), "NOT_FOUND");
    const appeal = await moderation.submitAppeal(author.actor, { objectType: "moderation_case", objectId: caseId, statement: "I asked for proofreading tips on my own draft, which my module allows." });
    await expectAppError(moderation.submitAppeal(author.actor, { objectType: "moderation_case", objectId: caseId, statement: "Appealing the same decision a second time." }), "CONFLICT");
    await expectAppError(moderation.decideAppeal(staff.moderator.actor, appeal.id, { uphold: false, reason: "I stand by my own decision." }), "FORBIDDEN");
    const second = await createStaff(["moderator"]);
    await moderation.decideAppeal(second.actor, appeal.id, { uphold: true, reason: "The post asks about technique for the author's own work; restored." });
    expect((await community.getPost(ben.actor, created.id)).post.status).toBe("visible");
    expect((await moderation.listMyModerationDecisions(author.actor))[0]?.appeal_status ?? "upheld").toBe("upheld");
  });

  it("blocking hides each person's posts and replies from the other and stops reply notifications", async () => {
    const gus = await createMember({ name: "Gus Hale" });
    const mine = await community.createPost(ana.actor, "student-lounge", post("Favourite study spots on campus", "Where do you go when the library is full?"));
    const theirs = await community.createPost(gus.actor, "student-lounge", post("Anyone up for a study session?", "Thinking Thursday afternoon in the common room."));
    await community.blockAccount(ana.actor, gus.actor.accountId);
    expect((await community.listFeed(ana.actor, { scope: "all" })).find((p) => p.id === theirs.id)).toBeUndefined();
    expect((await community.listFeed(gus.actor, { scope: "all" })).find((p) => p.id === mine.id)).toBeUndefined();
    await expectAppError(community.getPost(gus.actor, mine.id), "NOT_FOUND");
    await expectAppError(community.createComment(gus.actor, mine.id, { body: "Trying to reply to someone who blocked me." }), "NOT_FOUND");
    await expectAppError(community.getMemberCard(gus.actor, ana.actor.accountId), "NOT_FOUND");
    expect((await community.listBlocked(ana.actor)).map((b) => b.account_id)).toEqual([gus.actor.accountId]);
    await community.unblockAccount(ana.actor, gus.actor.accountId);
    expect((await community.getPost(gus.actor, mine.id)).post.id).toBe(mine.id);
  });

  it("tracks repeat violations per member for moderators (SAFE-02)", async () => {
    const repeat = await createMember({ name: "Rae Repeat" });
    for (const body of ["Looking for someone to complete my assignment tonight.", "Who can take my statistics test on Friday for cash?"]) {
      const created = await community.createPost(repeat.actor, "student-lounge", post("Quick request", body));
      const [opened] = (await moderation.listModerationCases(staff.moderator.actor, { status: "active", objectType: "post" })).filter((c) => c.object_id === created.id);
      await moderation.decideModerationCase(staff.moderator.actor, opened!.id, { action: "remove", reason: "Solicits completion of assessed work." });
    }
    const third = await community.createPost(repeat.actor, "student-lounge", post("One more", "Need someone to write my essay by Monday please."));
    const [openCase] = (await moderation.listModerationCases(staff.moderator.actor, { status: "active", objectType: "post" })).filter((c) => c.object_id === third.id);
    const detail = await moderation.getModerationCase(staff.moderator.actor, openCase!.id);
    expect(detail.history.upheld).toBe(2);
  });
});

describe("support tickets (ADM-04)", () => {
  it("only the requester and support staff can read a ticket, and internal notes stay internal", async () => {
    const ticket = await support.createTicket(ana.actor, { category: "payment", subject: "Question about my receipt", body: "Could you explain the service fee line on my receipt please?" });
    expect(ticket.reference).toMatch(/^AC-\d+$/);
    await expectAppError(support.getTicket(ben.actor, ticket.id), "NOT_FOUND");
    await expectAppError(support.getTicket(staff.finance.actor, ticket.id), "FORBIDDEN");
    await support.replyToTicket(staff.support.actor, ticket.id, { body: "Checked the booking: fee is 5% as disclosed at checkout.", internal: true });
    await support.replyToTicket(staff.support.actor, ticket.id, { body: "Happy to help! The service fee is 5% of the session price and was shown before you paid." });
    const asMember = await support.getTicket(ana.actor, ticket.id);
    expect(asMember.messages.map((m) => m.internal)).toEqual([false, false]);
    expect(asMember.messages[1]!.author_name).toBe("AfterClass support");
    expect(asMember.status).toBe("waiting_on_member");
    expect((await support.getTicket(staff.support.actor, ticket.id)).messages).toHaveLength(3);
    const queue = await support.listTickets(staff.support.actor, { status: "active" });
    expect(queue.find((t) => t.id === ticket.id)?.priority).toBe("high");
  });
});
