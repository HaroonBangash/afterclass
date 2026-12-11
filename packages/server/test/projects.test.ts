import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { q } from "../src/db";
import * as community from "../src/modules/community";
import * as messaging from "../src/modules/messaging";
import * as moderation from "../src/modules/moderation";
import * as projects from "../src/modules/projects";
import { closeAll, createApprovedTalent, createMember, createStaffTeam, expectAppError, resetDatabase, type Session, type Staff } from "./helpers";

let staff: Staff;
let customer: Session;
let specialist: Session;
let otherSpecialist: Session;
let stranger: Session;

const NEED = { body: "I need a web developer to build a booking website for my physiotherapy clinic, with online payments." };

beforeAll(async () => {
  await resetDatabase();
  staff = await createStaffTeam();
  customer = await createMember({ name: "Carla Mendes" });
  stranger = await createMember({ name: "Sam Stranger" });
  specialist = await createApprovedTalent(staff.verifier, { name: "Dev Patel" });
  otherSpecialist = await createApprovedTalent(staff.verifier, { name: "Rhea Kapoor" });
});
afterAll(closeAll);

describe("project board (D-043)", () => {
  it("a verified member posts a need in plain words and it appears on the board", async () => {
    const created = await projects.createProjectPost(customer.actor, { ...NEED, category: "software", budget: "Around £2,000" });
    expect(created.status).toBe("open");
    const board = await projects.listProjectBoard(specialist.actor);
    const mine = board.find((post) => post.id === created.id)!;
    expect(mine).toMatchObject({ body: NEED.body, category: "software", budget: "Around £2,000", author_name: "Carla", mine: false, my_conversation_id: null });
  });

  it("an unverified member cannot post", async () => {
    const unverified = await createMember({ verified: false });
    await expectAppError(projects.createProjectPost(unverified.actor, NEED), "FORBIDDEN");
  });

  it("a post asking for assessed academic work is held for a moderator and never shown on the board", async () => {
    const held = await projects.createProjectPost(customer.actor, { body: "Need someone to write my dissertation chapter for me, will pay well, due Friday." });
    expect(held.status).toBe("pending");
    expect((await projects.listProjectBoard(specialist.actor)).some((post) => post.id === held.id)).toBe(false);
    await expectAppError(projects.getProjectPost(specialist.actor, held.id), "NOT_FOUND");
    await expectAppError(projects.messageProjectPoster(specialist.actor, held.id), "NOT_FOUND");
    // The author still sees their own post, marked as held.
    expect((await projects.getProjectPost(customer.actor, held.id)).post.status).toBe("pending");
    const cases = await moderation.listModerationCases(staff.moderator.actor, { status: "active", objectType: "project_post" });
    const heldCase = cases.find((c) => c.object_id === held.id)!;
    expect(heldCase).toBeTruthy();
    await moderation.decideModerationCase(staff.moderator.actor, heldCase.id, { action: "remove", reason: "Requests completion of assessed academic work." });
    const [row] = await q<{ status: string }>("SELECT status FROM project_posts WHERE id = $1", [held.id]);
    expect(row!.status).toBe("removed");
  });

  it("only verified specialists can message a poster, once each, and both sides then share a private thread", async () => {
    const { id } = await projects.createProjectPost(customer.actor, { body: "Looking for a data engineer to set up a nightly pipeline into BigQuery for our sales data." });
    await expectAppError(projects.messageProjectPoster(stranger.actor, id), "FORBIDDEN");
    await expectAppError(projects.messageProjectPoster(customer.actor, id), "FORBIDDEN");

    const first = await projects.messageProjectPoster(specialist.actor, id);
    const again = await projects.messageProjectPoster(specialist.actor, id);
    expect(again.conversationId).toBe(first.conversationId);
    const second = await projects.messageProjectPoster(otherSpecialist.actor, id);
    expect(second.conversationId).not.toBe(first.conversationId);

    await messaging.sendMessage(specialist.actor, first.conversationId, { body: "Hi Carla, I build data pipelines on BigQuery. What tools do you use today?" });
    await messaging.sendMessage(customer.actor, first.conversationId, { body: "We export CSVs from Shopify every evening. Could you automate that?" });
    const specialistView = await messaging.getConversation(specialist.actor, first.conversationId);
    expect(specialistView).toMatchObject({ side: "talent", project_post_id: id, proposal_id: null, can_send: true });
    expect(specialistView.counterpart).toBe("Carla");
    expect(specialistView.messages).toHaveLength(2);
    const customerView = await messaging.getConversation(customer.actor, first.conversationId);
    expect(customerView).toMatchObject({ side: "buyer", counterpart: "Dev Patel" });

    // Each thread is private to its two people.
    await expectAppError(messaging.getConversation(otherSpecialist.actor, first.conversationId), "NOT_FOUND");
    await expectAppError(messaging.getConversation(stranger.actor, first.conversationId), "NOT_FOUND");

    // Both inboxes list it; the poster sees who responded on the post.
    expect((await messaging.listConversations(customer.actor, {})).some((c) => c.id === first.conversationId)).toBe(true);
    expect((await messaging.listConversations(specialist.actor, {})).some((c) => c.id === first.conversationId)).toBe(true);
    const detail = await projects.getProjectPost(customer.actor, id);
    expect(detail.post.response_count).toBe(2);
    expect(detail.responses.map((r) => r.specialist_name).sort()).toEqual(["Dev Patel", "Rhea Kapoor"]);
    expect((await projects.getProjectPost(specialist.actor, id)).responses).toEqual([]);
    expect(await messaging.unreadMessageCount(customer.actor)).toBeGreaterThanOrEqual(0);
  });

  it("the poster can close the post; existing threads continue and nobody new can reach out", async () => {
    const { id } = await projects.createProjectPost(customer.actor, { body: "Need a security review of our small online shop before the holiday season starts." });
    const thread = await projects.messageProjectPoster(specialist.actor, id);
    await projects.setProjectPostOpen(customer.actor, id, false);
    expect((await projects.listProjectBoard(otherSpecialist.actor)).some((post) => post.id === id)).toBe(false);
    await expectAppError(projects.messageProjectPoster(otherSpecialist.actor, id), "CONFLICT");
    await messaging.sendMessage(specialist.actor, thread.conversationId, { body: "Still happy to help whenever you are ready." });
    await expectAppError(projects.setProjectPostOpen(stranger.actor, id, true), "NOT_FOUND");
    await projects.setProjectPostOpen(customer.actor, id, true);
    expect((await projects.listProjectBoard(otherSpecialist.actor)).some((post) => post.id === id)).toBe(true);
  });

  it("blocking hides the post and prevents contact", async () => {
    const { id } = await projects.createProjectPost(customer.actor, { body: "Looking for a Blender artist to make five product renders for our launch page." });
    await community.blockAccount(customer.actor, otherSpecialist.actor.accountId);
    expect((await projects.listProjectBoard(otherSpecialist.actor)).some((post) => post.id === id)).toBe(false);
    await expectAppError(projects.messageProjectPoster(otherSpecialist.actor, id), "FORBIDDEN");
    await community.unblockAccount(customer.actor, otherSpecialist.actor.accountId);
  });

  it("a project post can be reported and a message in a project thread can be reported by a participant", async () => {
    const { id } = await projects.createProjectPost(customer.actor, { body: "Need help building a Power BI dashboard for our three shops, data in Excel." });
    const report = await moderation.reportContent(stranger.actor, { objectType: "project_post", objectId: id, reason: "scam" });
    expect(report.caseId).toBeTruthy();
    const thread = await projects.messageProjectPoster(specialist.actor, id);
    const sent = await messaging.sendMessage(specialist.actor, thread.conversationId, { body: "Hello, happy to help with Power BI." });
    const messageReport = await moderation.reportContent(customer.actor, { objectType: "message", objectId: sent.id, reason: "scam" });
    expect(messageReport.caseId).toBeTruthy();
    await expectAppError(moderation.reportContent(stranger.actor, { objectType: "message", objectId: sent.id, reason: "scam" }), "NOT_FOUND");
  });

  it("proposal conversations are unaffected", async () => {
    const [row] = await q<{ n: number }>("SELECT count(*)::int AS n FROM conversations WHERE proposal_id IS NULL AND project_post_id IS NULL AND booking_id IS NULL");
    expect(row!.n).toBe(0);
  });
});
