/**
 * Verifies a DEPLOYED staging site from the outside. Read-mostly: it signs in with demo
 * accounts, uploads two tiny test files, and reads. It never touches money.
 *
 *   STAGING_URL=https://… SITE_USER=afterclass SITE_PASSWORD=… DEMO_PASSWORD=… \
 *   INFECTED_FILE=path/to/eicar-in-docx.docx node deploy/staging/verify-remote.mjs [--scanner-down]
 *
 * INFECTED_FILE must be a .docx (zip) whose only payload is the harmless EICAR antivirus
 * test string, compressed so that only a real scanner that unpacks archives can find it.
 * With --scanner-down it checks the outage behaviour instead (run it while ClamAV is stopped).
 */
import { readFileSync } from "node:fs";

const BASE = (process.env.STAGING_URL ?? "").replace(/\/+$/, "");
const SITE = process.env.SITE_USER && process.env.SITE_PASSWORD ? `Basic ${Buffer.from(`${process.env.SITE_USER}:${process.env.SITE_PASSWORD}`).toString("base64")}` : null;
const PASSWORD = process.env.DEMO_PASSWORD;
const scannerDown = process.argv.includes("--scanner-down");
if (!BASE || !PASSWORD) throw new Error("Set STAGING_URL and DEMO_PASSWORD.");
const API = `${BASE}/api/v1`;

let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const status = async (url, init) => (await fetch(url, { redirect: "manual", ...init })).status;

async function login(email, client = "mobile") {
  const response = await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD, client }) });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, token: json?.data?.token, bearer: { authorization: `Bearer ${json?.data?.token}` } };
}
const get = async (path, headers) => {
  const response = await fetch(`${API}${path}`, { headers });
  return { status: response.status, json: await response.json().catch(() => ({})) };
};

if (!scannerDown) {
  console.log("\n== Edge protection");
  check("pages need the staging password", (await status(`${BASE}/`)) === 401 && (await status(`${BASE}/login`)) === 401);
  check("the ops console needs the staging password", (await status(`${BASE}/ops`)) === 401);
  check("the mail inbox is closed without credentials", (await status(`${BASE}/_mail/`)) === 401);
  if (SITE) {
    const page = await fetch(`${BASE}/login`, { headers: { authorization: SITE } });
    check("pages open with the staging password", page.status === 200);
    check("search engines are told not to index", /noindex/.test(page.headers.get("x-robots-tag") ?? ""));
    check("HSTS is set", /max-age=\d+/.test(page.headers.get("strict-transport-security") ?? ""));
    check("a content security policy is set", (page.headers.get("content-security-policy") ?? "").includes("default-src 'self'"));
    check("plain HTTP redirects to HTTPS", [301, 308].includes(await status(BASE.replace("https://", "http://") + "/")));
    for (const path of ["/", "/explore", "/services", "/pricing", "/how-it-works", "/academic-integrity", "/terms", "/help", "/register"]) {
      check(`page ${path}`, (await status(`${BASE}${path}`, { headers: { authorization: SITE } })) === 200);
    }
    check("the development mailbox page is not available", !/email_verify|Dev mailbox/i.test(await (await fetch(`${BASE}/dev/mailbox`, { headers: { authorization: SITE } })).text()));
  }

  console.log("\n== The API is reachable without the browser password, and still authenticates everything");
  check("health is public", (await status(`${API}/health`)) === 200);
  const zero = "00000000-0000-4000-8000-000000000000";
  for (const path of ["/me", "/requests", "/bookings", "/conversations", "/notifications", "/payments", "/invoices", "/earnings", "/opportunities", `/bookings/${zero}`, `/organisations/${zero}/learners`, `/files/${zero}/link`, "/ops/overview", "/ops/payouts", "/ops/cases", "/ops/audit", "/ops/ledger", "/automation/queues", "/automation/metrics/weekly"]) {
    check(`no credentials → 401 on ${path}`, (await status(`${API}${path}`)) === 401);
  }
  check("the staging password is not an API credential", SITE ? (await status(`${API}/me`, { headers: { authorization: SITE } })) === 401 : true);
  check("a made-up bearer token is refused", (await status(`${API}/me`, { headers: { authorization: "Bearer not-a-real-token" } })) === 401);
  check("a made-up automation key is refused", (await status(`${API}/automation/queues`, { headers: { authorization: "Bearer ack_notarealkey" } })) === 401);
  check("unsafe request without credentials is refused", [401, 403].includes(await status(`${API}/requests`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })));
  check("unsigned payment webhook is refused", [400, 401, 403].includes(await status(`${API}/webhooks/payments/simulated`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"id":"evt_fake","type":"payment.succeeded"}' })));
  check("the README demo password does not work here", (await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "alex@afterclass.example", password: "afterclass-demo-2026", client: "mobile" }) })).status === 401);
  check("cross-site cookie sign-in is refused", (await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: JSON.stringify({ email: "alex@afterclass.example", password: PASSWORD, client: "web" }) })).status === 403);
  check("staff cannot sign in through the mobile client", (await login("admin@afterclass.example")).status === 403);

  console.log("\n== Authorisation and isolation");
  const alex = await login("alex@afterclass.example");
  const priya = await login("priya@afterclass.example");
  const maya = await login("maya@afterclass.example");
  const olivia = await login("olivia@afterclass.example");
  const hana = await login("hana@afterclass.example");
  check("demo accounts sign in with the staging password", [alex, priya, maya, olivia, hana].every((s) => s.status === 200 && s.token));
  for (const path of ["/ops/overview", "/ops/payouts", "/ops/cases", "/ops/audit", "/ops/ledger", "/ops/requests", "/ops/verification"]) {
    const code = (await get(path, alex.bearer)).status;
    check(`a student is refused on ${path}`, code === 403 || code === 404, String(code));
  }
  const priyaBookings = (await get("/bookings?as=student", priya.bearer)).json.data ?? [];
  const priyaRequests = (await get("/requests", priya.bearer)).json.data ?? [];
  if (priyaBookings[0]) check("a student cannot read another student's booking", (await get(`/bookings/${priyaBookings[0].id}`, alex.bearer)).status === 404);
  if (priyaRequests[0]) check("a student cannot read another student's request", (await get(`/requests/${priyaRequests[0].id}`, alex.bearer)).status === 404);
  const northfield = (await get("/auth/session", olivia.bearer)).json.data.memberships[0].orgId;
  const brightside = (await get("/auth/session", hana.bearer)).json.data.memberships[0].orgId;
  check("the owner can read their own organisation", (await get(`/organisations/${northfield}/learners`, olivia.bearer)).status === 200);
  for (const path of ["", "/learners", "/team", "/overview"]) {
    check(`another organisation's owner gets 404 on /organisations/:id${path}`, (await get(`/organisations/${northfield}${path}`, hana.bearer)).status === 404);
    check(`a student gets 404 on /organisations/:id${path}`, (await get(`/organisations/${northfield}${path}`, alex.bearer)).status === 404);
  }
  for (const [name, path] of [["requests", `/requests?orgId=${northfield}`], ["bookings", `/bookings?as=partner&orgId=${northfield}`], ["invoices", `/invoices?orgId=${northfield}`], ["conversations", `/conversations?orgId=${northfield}`]]) {
    const result = await get(path, hana.bearer);
    check(`another organisation cannot list Northfield ${name}`, result.status === 404 || result.status === 403 || (Array.isArray(result.json.data) && result.json.data.length === 0), String(result.status));
  }
  check("Northfield's owner cannot read the other organisation", (await get(`/organisations/${brightside}/learners`, olivia.bearer)).status === 404);
  const opportunities = await get("/opportunities", alex.bearer);
  check("a student who is not talent cannot browse opportunities", opportunities.status === 403 || opportunities.status === 404, String(opportunities.status));
  const mayaBooking = ((await get("/bookings?as=talent", maya.bearer)).json.data ?? [])[0];
  if (mayaBooking) {
    const detail = (await get(`/bookings/${mayaBooking.id}`, maya.bearer)).json.data;
    check("the specialist sees their own figures, not the buyer's total", detail.total_minor === null && typeof detail.talent_net_minor === "number");
  }
}

console.log(`\n== Upload scanning ${scannerDown ? "(scanner stopped)" : "(real ClamAV)"}`);
{
  const maya = await login("maya@afterclass.example");
  const upload = async (name, type, bytes) => {
    const form = new FormData();
    form.set("purpose", "verification_evidence");
    form.set("file", new File([bytes], name, { type }));
    const response = await fetch(`${API}/files`, { method: "POST", headers: maya.bearer, body: form });
    return { status: response.status, data: (await response.json().catch(() => ({}))).data ?? {} };
  };
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
  const clean = await upload("certificate.pdf", "application/pdf", pdf);
  if (scannerDown) {
    check("with the scanner down, an upload is NOT accepted as clean", clean.status === 200 && clean.data.scanState !== "clean", `state=${clean.data.scanState}`);
    check("with the scanner down, the file cannot be downloaded", (await get(`/files/${clean.data.id}/link`, maya.bearer)).status === 404);
    console.log(`HELD_FILE_ID=${clean.data.id}`);
  } else {
    check("a clean PDF is accepted after scanning", clean.status === 200 && clean.data.scanState === "clean", `state=${clean.data.scanState}`);
    const link = await get(`/files/${clean.data.id}/link`, maya.bearer);
    check("the owner gets a short-lived download link for a clean file", link.status === 200 && /sig=/.test(link.json.data?.url ?? ""));
    if (link.json.data?.url) {
      const url = new URL(link.json.data.url, BASE);
      const download = await fetch(`${BASE}${url.pathname}${url.search}`, { headers: maya.bearer });
      check("the clean file downloads as an attachment, never inline", download.status === 200 && /attachment/.test(download.headers.get("content-disposition") ?? ""));
      const tampered = await fetch(`${BASE}${url.pathname}${url.search.replace(/sig=[^&]{4}/, "sig=0000")}`, { headers: maya.bearer });
      check("a tampered download link is refused", tampered.status !== 200, String(tampered.status));
    }
    const alex = await login("alex@afterclass.example");
    check("another member cannot get a link to the file", (await get(`/files/${clean.data.id}/link`, alex.bearer)).status === 404);
    if (process.env.INFECTED_FILE) {
      const infected = await upload("coursework-sample.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", readFileSync(process.env.INFECTED_FILE));
      check("an archive hiding the EICAR test virus is detected by ClamAV", infected.status === 200 && infected.data.scanState === "infected", `state=${infected.data.scanState}`);
      check("the infected file cannot be downloaded", (await get(`/files/${infected.data.id}/link`, maya.bearer)).status === 404);
    } else {
      console.log("SKIP  infected-file check: set INFECTED_FILE");
    }
    const eicar = await upload("notes.txt", "text/plain", Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$" + "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"));
    check("a plain EICAR file is rejected", eicar.data.scanState === "rejected" || eicar.data.scanState === "infected", `state=${eicar.data.scanState}`);
    const exe = await upload("setup.pdf", "application/pdf", Buffer.from("MZ\x90\x00 this is not a pdf"));
    check("an executable renamed to .pdf is rejected", exe.data.scanState === "rejected" || exe.status >= 400, `state=${exe.data.scanState}`);
    if (process.env.HELD_FILE_ID) {
      const held = await get(`/files/${process.env.HELD_FILE_ID}/link`, maya.bearer);
      check("the file held during the outage was scanned and released once the scanner returned", held.status === 200, String(held.status));
    }
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
