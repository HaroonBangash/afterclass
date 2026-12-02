import { describe, expect, it } from "vitest";
import {
  BOOKING_TRANSITIONS,
  STAFF_ROLE_PERMISSIONS,
  ageOn,
  allocateRefund,
  applyBps,
  calculateFees,
  canTransition,
  formatMoney,
  orgCan,
  parseMajorToMinor,
  registerSchema,
  requestSchema,
  screenText,
  staffCan,
} from "../src/index";

const LAUNCH_RATES = { talentFeeBps: 2000, buyerFeeBps: 500 };

describe("fees", () => {
  it("matches the PRD worked example: £50 base → £52.50 buyer / £40 talent / £12.50 platform (PAY-01)", () => {
    const fees = calculateFees(5000, LAUNCH_RATES);
    expect(fees.totalMinor).toBe(5250);
    expect(fees.talentNetMinor).toBe(4000);
    expect(fees.platformFeeMinor).toBe(1250);
    expect(fees.buyerFeeMinor).toBe(250);
    expect(fees.talentFeeMinor).toBe(1000);
  });

  it("matches the master brief: £100 → customer pays £105, talent earns £80, platform £25", () => {
    const fees = calculateFees(10_000, LAUNCH_RATES);
    expect([fees.totalMinor, fees.talentNetMinor, fees.platformFeeMinor]).toEqual([10_500, 8000, 2500]);
  });

  it("matches the partner example in the blueprint: £70 → £73.50 / £56 / £17.50", () => {
    const fees = calculateFees(7000, LAUNCH_RATES);
    expect([fees.totalMinor, fees.talentNetMinor, fees.platformFeeMinor]).toEqual([7350, 5600, 1750]);
  });

  it("always accounts for every penny: buyer total = talent net + platform fees + tax", () => {
    for (const base of [1000, 1001, 1999, 3333, 4567, 9999, 123_457]) {
      for (const rates of [LAUNCH_RATES, { talentFeeBps: 1750, buyerFeeBps: 375 }, { talentFeeBps: 0, buyerFeeBps: 0 }, { talentFeeBps: 2000, buyerFeeBps: 500, taxBps: 2000 }]) {
        const fees = calculateFees(base, rates);
        expect(fees.totalMinor).toBe(fees.talentNetMinor + fees.platformFeeMinor + fees.taxMinor);
        expect(Number.isInteger(fees.totalMinor)).toBe(true);
      }
    }
  });

  it("rounds half up using integers only", () => {
    expect(applyBps(1001, 500)).toBe(50); // 50.05 → 50
    expect(applyBps(1010, 500)).toBe(51); // 50.5 → 51
    expect(applyBps(3333, 2000)).toBe(667); // 666.6 → 667
  });

  it("rejects non-integer and non-positive amounts", () => {
    expect(() => calculateFees(50.5, LAUNCH_RATES)).toThrow();
    expect(() => calculateFees(0, LAUNCH_RATES)).toThrow();
    expect(() => applyBps(100, 10_001)).toThrow();
  });
});

describe("refund allocation", () => {
  it("returns exactly the remaining balances on a full refund", () => {
    expect(allocateRefund({ refundMinor: 5250, remainingTotalMinor: 5250, remainingTalentMinor: 4000 })).toEqual({
      refundMinor: 5250,
      fromTalentMinor: 4000,
      fromPlatformMinor: 1250,
    });
  });

  it("splits a partial refund pro rata and never loses a penny", () => {
    const allocation = allocateRefund({ refundMinor: 2000, remainingTotalMinor: 5250, remainingTalentMinor: 4000 });
    expect(allocation.fromTalentMinor + allocation.fromPlatformMinor).toBe(2000);
    expect(allocation.fromTalentMinor).toBe(1523); // floor(2000 × 4000 / 5250)
  });

  it("refuses to refund more than was paid", () => {
    expect(() => allocateRefund({ refundMinor: 6000, remainingTotalMinor: 5250, remainingTalentMinor: 4000 })).toThrow();
  });
});

describe("money formatting", () => {
  it("formats and parses pounds without floating point", () => {
    expect(formatMoney(5250)).toBe("£52.50");
    expect(formatMoney(123_456_789)).toBe("£1,234,567.89");
    expect(parseMajorToMinor("52.5")).toBe(5250);
    expect(parseMajorToMinor("£1,050")).toBe(105_000);
    expect(parseMajorToMinor("12.345")).toBeNull();
    expect(parseMajorToMinor("abc")).toBeNull();
  });
});

describe("booking lifecycle", () => {
  it("never lets a booking skip payment or jump from disputed to paid-out states", () => {
    expect(canTransition(BOOKING_TRANSITIONS, "awaiting_payment", "scheduled")).toBe(false);
    expect(canTransition(BOOKING_TRANSITIONS, "awaiting_payment", "completed")).toBe(false);
    expect(canTransition(BOOKING_TRANSITIONS, "awaiting_payment", "confirmed")).toBe(true);
    expect(canTransition(BOOKING_TRANSITIONS, "completion_pending", "completed")).toBe(true);
    expect(canTransition(BOOKING_TRANSITIONS, "cancelled", "confirmed")).toBe(false);
  });
});

describe("academic integrity screening (MKT-02, SAFE-01)", () => {
  const prohibited: Array<[string, string]> = [
    ["assessed-work completion", "I need someone to write my dissertation chapter by Friday"],
    ["assessed-work completion", "Please complete my assignment on corporate finance"],
    ["live exam", "Can you help me during my online exam next Tuesday at 10am?"],
    ["live exam", "I need someone to take my statistics test"],
    ["impersonation", "You can log in as me and do the weekly quiz"],
    ["fabricated research", "Could you make up the survey responses for my project"],
    ["ghostwriting", "It should be ready to submit as my own work"],
    ["detection evasion", "It must be undetectable and bypass Turnitin"],
  ];
  for (const [label, text] of prohibited) {
    it(`flags ${label}: "${text.slice(0, 48)}…"`, () => {
      expect(screenText("request", text).verdict).toBe("likely_prohibited");
    });
  }

  it("does not flag genuine tutoring requests", () => {
    for (const text of [
      "I want to understand how to interpret regression output using practice datasets.",
      "Help me learn Python functions and debugging technique with worked examples.",
      "I would like coaching on how to structure an argument and reference sources correctly.",
      "Explain hypothesis testing and walk me through practice questions.",
    ]) {
      expect(screenText("request", text).verdict).toBe("clear");
    }
  });

  it("routes ambiguous wording to human review instead of rejecting it", () => {
    const result = screenText("request", "My essay is due tomorrow and I would like feedback on my own draft, which my module allows.");
    expect(result.verdict).toBe("review");
    expect(result.flags.map((f) => f.rule)).toContain("assessment_context");
  });

  it("blocks specialists from offering completed work or promising grades", () => {
    expect(screenText("proposal", "I will write your essay and deliver it in two days").verdict).toBe("likely_prohibited");
    expect(screenText("proposal", "Guaranteed distinction or your money back").verdict).toBe("likely_prohibited");
    expect(screenText("proposal", "I will explain each concept, then you practise with my feedback.").verdict).toBe("clear");
  });

  it("cannot be dodged by splitting the request across fields", () => {
    expect(screenText("request", "Statistics help", "write my", "assignment please").verdict).toBe("likely_prohibited");
  });

  it("flags off-platform payment and restricted material in the community", () => {
    expect(screenText("community", "Cheaper off the platform, WhatsApp me").verdict).toBe("review");
    expect(screenText("community", "Selling the leaked exam paper for the finance module").verdict).toBe("likely_prohibited");
  });
});

describe("permissions (ACL-02 separation of duties)", () => {
  it("a moderator cannot release payouts, refund or reconcile", () => {
    for (const permission of ["finance.payout", "finance.refund", "finance.reconcile", "finance.commission"] as const) {
      expect(staffCan(["moderator"], permission)).toBe(false);
    }
  });

  it("finance cannot moderate content or decide verification", () => {
    for (const permission of ["requests.moderate", "community.moderate", "verification.review", "users.suspend"] as const) {
      expect(staffCan(["finance"], permission)).toBe(false);
    }
  });

  it("support can triage disputes but cannot move money", () => {
    expect(staffCan(["support"], "disputes.triage")).toBe(true);
    expect(staffCan(["support"], "finance.refund")).toBe(false);
  });

  it("only administrators manage staff and settings", () => {
    for (const [role, permissions] of Object.entries(STAFF_ROLE_PERMISSIONS)) {
      if (role === "admin") continue;
      expect(permissions).not.toContain("staff.manage");
      expect(permissions).not.toContain("settings.manage");
    }
  });

  it("limits partner sub-roles: billing sees no learners, viewers cannot change anything", () => {
    expect(orgCan("billing", "org.learners.view")).toBe(false);
    expect(orgCan("billing", "org.billing.view")).toBe(true);
    expect(orgCan("viewer", "org.requests.manage")).toBe(false);
    expect(orgCan("coordinator", "org.team")).toBe(false);
    expect(orgCan("coordinator", "org.requests.manage")).toBe(true);
    expect(orgCan("owner", "org.team")).toBe(true);
  });
});

describe("validation", () => {
  const base = {
    email: "Sam@Example.com ",
    password: "a-long-enough-password",
    displayName: "Sam Taylor",
    dateOfBirth: "2000-01-15",
    roleIntent: "student",
    acceptPolicies: true,
  };

  it("normalises email and requires policy acceptance", () => {
    expect(registerSchema.parse(base).email).toBe("sam@example.com");
    expect(registerSchema.safeParse({ ...base, acceptPolicies: false }).success).toBe(false);
  });

  it("enforces the adult-only launch (AUTH-02)", () => {
    const today = new Date();
    const seventeen = `${today.getUTCFullYear() - 17}-01-01`;
    expect(registerSchema.safeParse({ ...base, dateOfBirth: seventeen }).success).toBe(false);
    expect(ageOn("2008-12-02", new Date("2026-12-01T00:00:00Z"))).toBe(17);
    expect(ageOn("2008-12-01", new Date("2026-12-01T00:00:00Z"))).toBe(18);
  });

  it("requires the integrity acknowledgement on every request", () => {
    const request = {
      subjectSlug: "python",
      title: "Learn Python functions",
      learningGoal: "I want to understand functions, scope and debugging using practice exercises.",
      level: "undergraduate",
      institutionalRules: "Tutoring is permitted.",
      preferredTimes: "Evenings",
      timezone: "Europe/London",
      budgetMinor: 4000,
    };
    expect(requestSchema.safeParse({ ...request, integrityAck: true }).success).toBe(true);
    expect(requestSchema.safeParse({ ...request, integrityAck: false }).success).toBe(false);
    expect(requestSchema.safeParse({ ...request, integrityAck: true, timezone: "Mars/Olympus" }).success).toBe(false);
  });
});
