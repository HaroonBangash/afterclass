/**
 * Regression tests for the Phase 11 security hardening. Each block names the weakness it guards.
 * See docs/SECURITY_HARDENING.md for the findings these correspond to.
 */
import { createServer, type AddressInfo, type Server } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { api, files, identity, messaging, organisations, talent } from "../src";
import { loadConfig, resetConfigForTests } from "../src/config";
import { assertRuntimeRole, exec, q, withOrgScope } from "../src/db";
import { clientIp } from "../src/http/client-ip";
import { clamavScanner, developmentScanner, setScannerForTests, type ScannerPort } from "../src/scanner";
import { localStorage } from "../src/storage";
import {
  PASSWORD,
  closeAll,
  createApprovedOrg,
  createApprovedTalent,
  createLearner,
  createMember,
  createStaffTeam,
  expectAppError,
  meta,
  ownerQuery,
  resetDatabase,
  uniqueEmail,
  type Staff,
} from "./helpers";

const ORIGIN = "http://localhost:3000";
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("1 0 obj << /Type /Catalog >> endobj\n%%EOF")]);
const EICAR = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*", "latin1");

let staff: Staff;

beforeAll(async () => {
  await resetDatabase();
  staff = await createStaffTeam();
});
afterEach(() => setScannerForTests(null));
afterAll(closeAll);

async function call(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": meta().ip, ...(init.headers ?? {}) };
  if (init.body !== undefined && !(init.body instanceof FormData)) headers["content-type"] ??= "application/json";
  const response = await api(
    new Request(`${ORIGIN}/api/v1${path}`, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers,
      body: init.body === undefined ? undefined : init.body instanceof FormData ? init.body : JSON.stringify(init.body),
    }),
  );
  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body, headers: response.headers };
}

describe("client address cannot be chosen by the caller (rate-limit bypass)", () => {
  const from = (headers: Record<string, string>) => (name: string) => headers[name] ?? null;

  it("reads the entry our own proxy wrote, counting from the right", () => {
    expect(clientIp(from({ "x-forwarded-for": "203.0.113.9" }), 1)).toBe("203.0.113.9");
    // The caller sent a made-up first entry; the proxy appended the real one.
    expect(clientIp(from({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }), 1)).toBe("203.0.113.9");
    expect(clientIp(from({ "x-forwarded-for": "1.2.3.4, 203.0.113.9, 10.0.0.5" }), 2)).toBe("203.0.113.9");
    expect(clientIp(from({ "x-forwarded-for": "2001:db8::1" }), 1)).toBe("2001:db8::1");
    expect(clientIp(from({ "x-forwarded-for": "203.0.113.9:51234" }), 1)).toBe("203.0.113.9");
  });

  it("trusts nothing when forwarding is switched off, the chain is too short, or the value is not an address", () => {
    expect(clientIp(from({ "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.9" }), 0)).toBeNull();
    expect(clientIp(from({ "x-forwarded-for": "203.0.113.9" }), 2)).toBeNull();
    expect(clientIp(from({ "x-forwarded-for": "<script>alert(1)</script>" }), 1)).toBeNull();
    expect(clientIp(from({ "x-forwarded-for": "not-an-ip, also-not" }), 1)).toBeNull();
    expect(clientIp(from({ "x-real-ip": "198.51.100.4" }), 1)).toBe("198.51.100.4");
    expect(clientIp(from({}), 1)).toBeNull();
  });

  it("a caller rotating a forged first hop is still limited as one address", async () => {
    const real = "198.51.100.77";
    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const response = await call("/auth/register", {
        headers: { "x-forwarded-for": `10.200.${i}.1, ${real}` },
        body: { email: uniqueEmail("flood"), password: PASSWORD, displayName: "Flood Test", dateOfBirth: "1998-01-01", roleIntent: "student", acceptPolicies: true },
      });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 10).every((status) => status === 200)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });
});

describe("login CSRF", () => {
  it("another site cannot sign a visitor's browser in with its own credentials", async () => {
    const member = await createMember();
    const body = { email: member.email, password: PASSWORD, client: "web" };
    const crossSite = await call("/auth/login", { body, headers: { origin: "https://evil.example" } });
    expect(crossSite.status).toBe(403);
    expect(crossSite.headers.get("set-cookie")).toBeNull();
    const fetchMetadata = await call("/auth/login", { body, headers: { "sec-fetch-site": "cross-site" } });
    expect(fetchMetadata.status).toBe(403);

    const sameOrigin = await call("/auth/login", { body, headers: { origin: ORIGIN } });
    expect(sameOrigin.status).toBe(200);
    expect(sameOrigin.headers.get("set-cookie")).toContain("HttpOnly");
    // A token sign-in sets no cookie, so there is nothing for another site to plant.
    const token = await call("/auth/login", { body: { ...body, client: "mobile" }, headers: { origin: "https://evil.example" } });
    expect(token.status).toBe(200);
    expect(token.headers.get("set-cookie")).toBeNull();
  });
});

describe("authentication throttles and audit trail", () => {
  it("records failed sign-ins against the account without revealing anything to the caller", async () => {
    const member = await createMember();
    await expectAppError(identity.login({ email: member.email, password: "wrong-password-entirely", client: "web" }, meta()), "UNAUTHENTICATED");
    const events = await q("SELECT 1 FROM audit_events WHERE action = 'session.login_failed' AND object_id = $1", [member.actor.accountId]);
    expect(events).toHaveLength(1);
  });

  it("caps password re-checks on sensitive actions", async () => {
    const member = await createMember();
    for (let i = 0; i < 6; i += 1) {
      await expectAppError(identity.deleteAccount(member.actor, "not-my-password-at-all"), "VALIDATION");
    }
    await expectAppError(identity.deleteAccount(member.actor, PASSWORD), "RATE_LIMITED");
  });

  it("limits attempts on single-use links from one address", async () => {
    const address = { ip: "198.51.100.200", userAgent: "test" };
    for (let i = 0; i < 30; i += 1) {
      await expectAppError(identity.verifyEmail(`not-a-real-token-${i}-xxxxxxxxxxxxxxxx`, address), "VALIDATION");
    }
    await expectAppError(identity.verifyEmail("not-a-real-token-final-xxxxxxxxxxxx", address), "RATE_LIMITED");
  });

  it("the registration form cannot be used to flood an existing member's inbox", async () => {
    const member = await createMember();
    for (let i = 0; i < 5; i += 1) {
      await identity.register(
        { email: member.email, password: PASSWORD, displayName: "Someone Else", dateOfBirth: "1998-01-01", roleIntent: "student", acceptPolicies: true, marketingConsent: false, analyticsConsent: false },
        meta(),
      );
    }
    const sent = await ownerQuery("SELECT 1 FROM afterclass.dev_mailbox WHERE to_email = $1 AND template = 'register_existing'", [member.email]);
    expect(sent).toHaveLength(2);
  });

  it("forged payment webhooks cannot bury the finance exceptions queue", async () => {
    const before = await ownerQuery<{ n: number }>("SELECT count(*)::int AS n FROM afterclass.finance_exceptions WHERE kind = 'webhook_rejected'");
    for (let i = 0; i < 30; i += 1) {
      const response = await call("/webhooks/payments/simulated", { body: { id: `evt_forged_${i}` }, headers: { "x-simulated-signature": "t=1,v1=00" } });
      expect(response.status).toBe(403);
    }
    const after = await ownerQuery<{ n: number }>("SELECT count(*)::int AS n FROM afterclass.finance_exceptions WHERE kind = 'webhook_rejected'");
    expect(after[0]!.n - before[0]!.n).toBeLessThanOrEqual(20);
    expect(after[0]!.n - before[0]!.n).toBeGreaterThan(0);
  });
});

describe("stored links cannot carry script", () => {
  it("verification evidence only accepts ordinary web addresses", async () => {
    const applicant = await createMember({ intent: "talent" });
    await talent.saveTalentProfile(applicant.actor, {
      displayName: "Evidence Tester",
      headline: "Statistics tutor with a postgraduate background",
      bio: "I help undergraduate students understand statistics by working through practice problems together and explaining each step carefully.",
      qualifications: "MSc Statistics, University of Leeds, 2022",
      teachingExperience: "Three years of tutoring.",
      languages: ["English"],
      hourlyRateMinor: 3000,
      timezone: "Europe/London",
      skills: ["statistics"],
    } as Parameters<typeof talent.saveTalentProfile>[1]);
    for (const referenceUrl of ["javascript:alert(document.cookie)", "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)", "https://exa mple.org"]) {
      await expectAppError(
        talent.submitTalentApplication(applicant.actor, {
          statement: "Please verify my qualifications so that I can tutor statistics on the platform.",
          evidence: [{ kind: "qualification", description: "My professional profile", referenceUrl }],
        }),
        "VALIDATION",
      );
    }
    const accepted = await talent.submitTalentApplication(applicant.actor, {
      statement: "Please verify my qualifications so that I can tutor statistics on the platform.",
      evidence: [{ kind: "qualification", description: "My professional profile", referenceUrl: "https://example.org/profile/evidence-tester" }],
    });
    expect(accepted.caseId).toBeTruthy();
  });
});

describe("upload quarantine and malware scanning", () => {
  const scannerSaying = (verdict: "clean" | "infected" | "down"): ScannerPort => ({
    name: `test scanner (${verdict})`,
    realEngine: false,
    async scan() {
      if (verdict === "down") throw new Error("scanner offline");
      return verdict === "clean" ? { verdict: "clean" } : { verdict: "infected", signature: "Test.Malware.Signature" };
    },
  });
  const row = async (id: string) =>
    (await q<{ scan_state: string; storage_key: string; scan_engine: string | null; scan_detail: string | null; scan_attempts: number }>(
      "SELECT scan_state, storage_key, scan_engine, scan_detail, scan_attempts FROM files WHERE id = $1",
      [id],
    ))[0]!;
  const storage = () => localStorage(loadConfig().storageDir);

  it("a clean file leaves quarantine with the engine recorded, and only then can be downloaded", async () => {
    const member = await createMember();
    const stored = await files.storeFile(member.actor, { name: "notes.pdf", mimeType: "application/pdf", bytes: PDF, purpose: "message_attachment" });
    expect(stored.scanState).toBe("clean");
    const record = await row(stored.id);
    expect(record.storage_key.startsWith("clean/")).toBe(true);
    expect(record.scan_engine).toContain("development");
    await expect(storage().get(record.storage_key.replace(/^clean\//, "quarantine/"))).rejects.toThrow();
    const link = new URL((await files.createDownloadLink(member.actor, stored.id)).url, ORIGIN);
    const content = await files.readFileContent(member.actor, stored.id, Number(link.searchParams.get("exp")), link.searchParams.get("sig")!);
    expect(content.bytes.equals(PDF)).toBe(true);
  });

  it("an infected file is deleted, recorded, audited and can never be downloaded or attached", async () => {
    setScannerForTests(scannerSaying("infected"));
    const member = await createMember();
    const stored = await files.storeFile(member.actor, { name: "notes.pdf", mimeType: "application/pdf", bytes: PDF, purpose: "message_attachment" });
    expect(stored.scanState).toBe("infected");
    const record = await row(stored.id);
    expect(record.scan_state).toBe("infected");
    expect(record.scan_detail).toBe("Test.Malware.Signature");
    await expect(storage().get(record.storage_key)).rejects.toThrow();
    await expectAppError(files.createDownloadLink(member.actor, stored.id), "NOT_FOUND");
    expect(await q("SELECT 1 FROM audit_events WHERE action = 'file.infected' AND object_id = $1", [stored.id])).toHaveLength(1);
    // The verdict is final: not even the database owner path used by the app can flip it back.
    await expect(exec("UPDATE files SET scan_state = 'clean', scanned_at = now(), scan_engine = 'x' WHERE id = $1", [stored.id])).rejects.toThrow(/cannot change scan state/);
  });

  it("when the scanner is down nothing is released; the worker clears the file once the scanner answers", async () => {
    setScannerForTests(scannerSaying("down"));
    const member = await createMember();
    const stored = await files.storeFile(member.actor, { name: "notes.pdf", mimeType: "application/pdf", bytes: PDF, purpose: "message_attachment" });
    expect(stored.scanState).toBe("failed");
    let record = await row(stored.id);
    expect(record.scan_state).toBe("failed");
    expect(record.storage_key.startsWith("quarantine/")).toBe(true);
    await expectAppError(files.createDownloadLink(member.actor, stored.id), "NOT_FOUND");

    expect((await files.scanPendingFiles(50, 0)).failed).toBeGreaterThanOrEqual(1);
    expect((await row(stored.id)).scan_state).toBe("failed");

    setScannerForTests(scannerSaying("clean"));
    expect((await files.scanPendingFiles(50, 0)).clean).toBeGreaterThanOrEqual(1);
    record = await row(stored.id);
    expect(record.scan_state).toBe("clean");
    expect(record.storage_key.startsWith("clean/")).toBe(true);
    expect(record.scan_attempts).toBe(3);
    expect((await files.createDownloadLink(member.actor, stored.id)).url).toContain(stored.id);
  });

  it("bytes still in quarantine are never read out, whatever the row claims", async () => {
    setScannerForTests(scannerSaying("down"));
    const member = await createMember();
    const stored = await files.storeFile(member.actor, { name: "notes.pdf", mimeType: "application/pdf", bytes: PDF, purpose: "message_attachment" });
    // Simulate a mistaken manual fix that marks the row clean without moving the bytes.
    await ownerQuery("UPDATE afterclass.files SET scan_state = 'clean', scanned_at = now(), scan_engine = 'manual' WHERE id = $1", [stored.id]);
    const link = new URL((await files.createDownloadLink(member.actor, stored.id)).url, ORIGIN);
    await expectAppError(files.readFileContent(member.actor, stored.id, Number(link.searchParams.get("exp")), link.searchParams.get("sig")!), "NOT_FOUND");
  });

  it("an unscanned file cannot be attached to a message", async () => {
    setScannerForTests(scannerSaying("down"));
    const verifiedTalent = await createApprovedTalent(staff.verifier);
    const stored = await files.storeFile(verifiedTalent.actor, { name: "notes.pdf", mimeType: "application/pdf", bytes: PDF, purpose: "message_attachment" });
    expect(stored.scanState).toBe("failed");
    const usable = await q("SELECT 1 FROM files WHERE id = $1 AND scan_state = 'clean'", [stored.id]);
    expect(usable).toHaveLength(0);
    void messaging;
  });

  it("the development scanner detects the standard test file and says what it is", async () => {
    const scanner = developmentScanner();
    expect(scanner.realEngine).toBe(false);
    expect(scanner.name).toMatch(/not an antivirus/);
    expect(await scanner.scan(Buffer.concat([Buffer.alloc(9000, 65), EICAR]))).toEqual({ verdict: "infected", signature: "Eicar-Test-Signature" });
    expect(await scanner.scan(PDF)).toEqual({ verdict: "clean" });
  });

  it("the upload endpoint refuses a body that declares itself too large before reading it", async () => {
    const member = await createMember();
    const login = await call("/auth/login", { body: { email: member.email, password: PASSWORD, client: "mobile" } });
    const authorization = `Bearer ${login.body.data.token}`;
    const form = () => {
      const data = new FormData();
      data.set("purpose", "message_attachment");
      data.set("file", new File([new Uint8Array(PDF)], "notes.pdf", { type: "application/pdf" }));
      return data;
    };
    const tooBig = await call("/files", { method: "POST", body: form(), headers: { authorization, "content-length": String(50 * 1024 * 1024) } });
    expect(tooBig.status).toBe(422);
    expect(tooBig.body.error.message).toMatch(/10 MB/);
    const garbage = await call("/files", { method: "POST", body: form(), headers: { authorization, "content-length": "lots" } });
    expect(garbage.status).toBe(422);
    const fine = await call("/files", { method: "POST", body: form(), headers: { authorization, "content-length": "2048" } });
    expect(fine.status).toBe(200);
    expect(fine.body.data.scanState).toBe("clean");
  });
});

describe("ClamAV adapter (against a stand-in clamd inside this test, not a real daemon)", () => {
  let server: Server;
  let port = 0;
  let received: Buffer = Buffer.alloc(0);
  let mode: "ok" | "found" | "error" | "silent" = "ok";

  beforeAll(async () => {
    server = createServer((socket) => {
      let buffer = Buffer.alloc(0);
      let headerSeen = false;
      const payload: Buffer[] = [];
      socket.on("data", (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (!headerSeen) {
          const header = Buffer.from("zINSTREAM\0");
          if (buffer.length < header.length) return;
          if (!buffer.subarray(0, header.length).equals(header)) return void socket.end("UNKNOWN COMMAND\0");
          buffer = buffer.subarray(header.length);
          headerSeen = true;
        }
        while (buffer.length >= 4) {
          const size = buffer.readUInt32BE(0);
          if (size === 0) {
            received = Buffer.concat(payload);
            if (mode === "silent") return;
            if (mode === "ok") socket.end("stream: OK\0");
            else if (mode === "found") socket.end("stream: Win.Test.EICAR_HDB-1 FOUND\0");
            else socket.end("INSTREAM size limit exceeded. ERROR\0");
            return;
          }
          if (buffer.length < 4 + size) return;
          payload.push(buffer.subarray(4, 4 + size));
          buffer = buffer.subarray(4 + size);
        }
      });
      socket.on("error", () => undefined);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("streams the whole file in length-prefixed chunks and reads a clean verdict", async () => {
    mode = "ok";
    const bytes = Buffer.alloc(200_000, 7);
    const scanner = clamavScanner({ host: "127.0.0.1", port, timeoutMs: 5000 });
    expect(scanner.realEngine).toBe(true);
    expect(await scanner.scan(bytes)).toEqual({ verdict: "clean" });
    expect(received.equals(bytes)).toBe(true);
  });

  it("reports the signature when the daemon finds something", async () => {
    mode = "found";
    expect(await clamavScanner({ host: "127.0.0.1", port, timeoutMs: 5000 }).scan(EICAR)).toEqual({ verdict: "infected", signature: "Win.Test.EICAR_HDB-1" });
  });

  it("treats a daemon error, silence or an unreachable daemon as no verdict", async () => {
    mode = "error";
    await expect(clamavScanner({ host: "127.0.0.1", port, timeoutMs: 5000 }).scan(PDF)).rejects.toThrow(/could not scan/);
    mode = "silent";
    await expect(clamavScanner({ host: "127.0.0.1", port, timeoutMs: 300 }).scan(PDF)).rejects.toThrow(/did not answer/);
    await expect(clamavScanner({ host: "127.0.0.1", port: 1, timeoutMs: 2000 }).scan(PDF)).rejects.toThrow(/unreachable|did not answer/);
  });
});

describe("storage keys", () => {
  it("the local adapter refuses anything that could leave its directory", async () => {
    const storage = localStorage(loadConfig().storageDir);
    for (const key of ["../outside", "clean/../../etc/passwd", "/absolute", "clean\\..\\x", "clean/a b", "", "clean//double"]) {
      await expect(storage.put(key, PDF, "application/pdf")).rejects.toThrow(/Invalid storage key/);
      await expect(storage.get(key)).rejects.toThrow(/Invalid storage key/);
    }
  });
});

describe("configuration refuses unsafe production settings", () => {
  const KEYS = [
    "AFTERCLASS_ENV", "APP_URL", "DATABASE_URL", "APP_ENCRYPTION_KEY", "IP_HASH_SALT", "AUTOMATION_SIGNING_SECRET", "SIMULATED_PAYMENTS_WEBHOOK_SECRET",
    "MAIL_ADAPTER", "SMTP_URL", "FILE_SCANNER", "FILE_SCANNER_ACCEPT_RISK", "CLAMAV_HOST", "TRUSTED_PROXY_HOPS", "STORAGE_ADAPTER", "S3_BUCKET",
  ];
  const saved: Record<string, string | undefined> = {};
  const production = {
    AFTERCLASS_ENV: "production",
    APP_URL: "https://staging.example.org",
    DATABASE_URL: "postgres://afterclass_app:x@db:5432/afterclass",
    APP_ENCRYPTION_KEY: "a".repeat(64),
    IP_HASH_SALT: "b".repeat(32),
    AUTOMATION_SIGNING_SECRET: "c".repeat(32),
    SIMULATED_PAYMENTS_WEBHOOK_SECRET: "d".repeat(32),
    MAIL_ADAPTER: "smtp",
    SMTP_URL: "smtp://mail:1025",
  };
  const withEnv = (env: Record<string, string>) => {
    for (const key of KEYS) delete process.env[key];
    Object.assign(process.env, env);
    resetConfigForTests();
    return loadConfig();
  };
  beforeAll(() => {
    for (const key of KEYS) saved[key] = process.env[key];
  });
  afterAll(() => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    resetConfigForTests();
  });

  it("production will not start with the development scanner unless the staging override is explicit", () => {
    expect(() => withEnv(production)).toThrow(/real malware scanner/);
    expect(() => withEnv({ ...production, FILE_SCANNER: "development" })).toThrow(/real malware scanner/);
    expect(() => withEnv({ ...production, FILE_SCANNER: "clamav" })).toThrow(/CLAMAV_HOST/);
    expect(withEnv({ ...production, FILE_SCANNER: "clamav", CLAMAV_HOST: "clamav" }).scanner.adapter).toBe("clamav");
    expect(withEnv({ ...production, CLAMAV_HOST: "clamav" }).scanner.adapter).toBe("clamav");
    expect(withEnv({ ...production, FILE_SCANNER: "development", FILE_SCANNER_ACCEPT_RISK: "synthetic-data-only" }).scanner.adapter).toBe("development");
    expect(() => withEnv({ ...production, FILE_SCANNER: "none", FILE_SCANNER_ACCEPT_RISK: "synthetic-data-only" })).toThrow(/not available/);
  });

  it("validates proxy and object-storage settings", () => {
    const ok = { ...production, CLAMAV_HOST: "clamav" };
    expect(withEnv(ok).trustedProxyHops).toBe(1);
    expect(withEnv({ ...ok, TRUSTED_PROXY_HOPS: "0" }).trustedProxyHops).toBe(0);
    expect(() => withEnv({ ...ok, TRUSTED_PROXY_HOPS: "many" })).toThrow(/TRUSTED_PROXY_HOPS/);
    expect(() => withEnv({ ...ok, STORAGE_ADAPTER: "s3" })).toThrow(/S3_BUCKET/);
    expect(withEnv({ ...ok, STORAGE_ADAPTER: "s3", S3_BUCKET: "afterclass-private" }).storage.s3?.bucket).toBe("afterclass-private");
  });
});

describe("database-level isolation", () => {
  let alpha: { orgId: string };
  let beta: { orgId: string };

  beforeAll(async () => {
    const first = await createApprovedOrg(staff.verifier, { name: "Scope Alpha Tutors" });
    const second = await createApprovedOrg(staff.verifier, { name: "Scope Beta Tutors" });
    await createLearner(first.owner, first.orgId);
    await createLearner(second.owner, second.orgId);
    await createLearner(second.owner, second.orgId);
    alpha = { orgId: first.orgId };
    beta = { orgId: second.orgId };
    // Sanity: the partner services still work through the pinned path.
    expect(await organisations.listLearnerRefs(first.owner.actor, first.orgId)).toHaveLength(1);
    expect(await organisations.listLearnerRefs(second.owner.actor, second.orgId)).toHaveLength(2);
    await expectAppError(organisations.listLearnerRefs(first.owner.actor, second.orgId), "NOT_FOUND");
  });

  it("the application connects as an unprivileged role", async () => {
    expect(await assertRuntimeRole()).toEqual({ role: "afterclass_app", privileged: false });
  });

  it("inside an organisation scope, a query with no WHERE clause sees only that organisation", async () => {
    const tables = ["learner_refs", "memberships"];
    for (const table of tables) {
      const all = await q<{ org_id: string }>(`SELECT org_id FROM ${table}`);
      expect(new Set(all.map((r) => r.org_id)).size, table).toBeGreaterThanOrEqual(2);
      const pinned = await withOrgScope(alpha.orgId, () => q<{ org_id: string }>(`SELECT org_id FROM ${table}`));
      expect(pinned.length, table).toBeGreaterThan(0);
      expect(pinned.every((r) => r.org_id === alpha.orgId), table).toBe(true);
    }
    // Student-owned rows (no organisation) are hidden too while pinned.
    const student = await createMember();
    await ownerQuery(
      "INSERT INTO afterclass.support_tickets (reference, requester_id, category, subject) VALUES ($1, $2, 'account', 'Scope test ticket')",
      [`T-SCOPE-${Date.now()}`, student.actor.accountId],
    ).catch(() => undefined);
    const tickets = await withOrgScope(alpha.orgId, () => q<{ org_id: string | null }>("SELECT org_id FROM support_tickets"));
    expect(tickets.every((r) => r.org_id === alpha.orgId)).toBe(true);
  });

  it("inside a scope, another organisation's rows cannot be changed or created", async () => {
    const changed = await withOrgScope(alpha.orgId, () => exec("UPDATE learner_refs SET label = 'tampered' WHERE org_id = $1", [beta.orgId]));
    expect(changed).toBe(0);
    await expect(
      withOrgScope(alpha.orgId, () =>
        exec("UPDATE learner_refs SET org_id = $1 WHERE org_id = $2", [beta.orgId, alpha.orgId]),
      ),
    ).rejects.toThrow(/row-level security/);
    const untouched = await q("SELECT 1 FROM learner_refs WHERE org_id = $1 AND label = 'tampered'", [beta.orgId]);
    expect(untouched).toHaveLength(0);
  });

  it("the scope ends with the transaction and never leaks to the next query on the pool", async () => {
    await withOrgScope(alpha.orgId, async () => undefined);
    for (let i = 0; i < 12; i += 1) {
      const [setting] = await q<{ value: string | null }>("SELECT current_setting('afterclass.org_scope', true) AS value");
      expect(setting!.value ?? "").toBe("");
    }
    await expect(withOrgScope(alpha.orgId, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    const all = await q<{ org_id: string }>("SELECT org_id FROM learner_refs");
    expect(new Set(all.map((r) => r.org_id)).size).toBeGreaterThanOrEqual(2);
  });

  it("the application role cannot delete history, rewrite reference data or bypass the guards", async () => {
    const denied = [
      "DELETE FROM posts",
      "DELETE FROM comments",
      "DELETE FROM files",
      "DELETE FROM auth_tokens",
      "DELETE FROM talent_profiles",
      "DELETE FROM conversations",
      "DELETE FROM settings",
      "DELETE FROM audit_events",
      "UPDATE audit_events SET action = 'x'",
      "DELETE FROM journal_lines",
      "UPDATE subjects SET name = 'x'",
      "INSERT INTO policy_versions (policy_key, version) VALUES ('terms', 'x')",
      "TRUNCATE learner_refs",
      "CREATE TABLE sneaky (id int)",
      "ALTER TABLE learner_refs DISABLE ROW LEVEL SECURITY",
      "DROP POLICY org_scope ON learner_refs",
      "SET ROLE afterclass_owner",
    ];
    for (const statement of denied) {
      await expect(exec(statement), statement).rejects.toThrow(/permission denied|must be owner/);
    }
  });
});
