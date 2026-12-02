/**
 * Sends synthetic events to the LOCAL event-router workflow and reports how it answered.
 *   node automations/n8n/validate-local.mjs
 * Needs a local n8n prepared with setup-local.mjs and the development signing secret.
 */
import { createHmac, randomUUID } from "node:crypto";

const URL_ = process.env.N8N_WEBHOOK_URL ?? "http://localhost:5678/webhook/afterclass-events";
const SECRET = process.env.AUTOMATION_SIGNING_SECRET ?? "local_automation_signing_secret_change_me";

const envelope = (type = "booking.confirmed") => ({
  event_id: randomUUID(),
  schema_version: 1,
  event_type: type,
  aggregate_type: "booking",
  aggregate_id: randomUUID(),
  occurred_at: new Date().toISOString(),
  correlation_id: null,
  payload: { booking_id: randomUUID(), buyer_type: "student", total_minor: 5250, currency: "GBP" },
});

async function send(body, { secret = SECRET, at = Math.floor(Date.now() / 1000), sign = true, tamper = false } = {}) {
  const raw = JSON.stringify(body);
  const headers = { "content-type": "application/json", "x-afterclass-event-id": body.event_id, "x-afterclass-timestamp": String(at) };
  if (sign) headers["x-afterclass-signature"] = `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${raw}`).digest("hex")}`;
  const response = await fetch(URL_, { method: "POST", headers, body: tamper ? raw.replace("5250", "1") : raw });
  return { status: response.status, body: (await response.text()).slice(0, 160) };
}

const results = [];
const check = (name, result, expectAccepted) => {
  const accepted = result.status >= 200 && result.status < 300;
  const ok = accepted === expectAccepted;
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: HTTP ${result.status} ${result.body}`);
};

const good = envelope();
check("valid signed event is accepted", await send(good), true);
check("the same event again is acknowledged (duplicate, not reprocessed)", await send(good), true);
check("unsigned event is refused", await send(envelope(), { sign: false }), false);
check("wrong secret is refused", await send(envelope(), { secret: "not-the-secret" }), false);
check("body changed after signing is refused", await send(envelope(), { tamper: true }), false);
check("stale timestamp (10 minutes old) is refused", await send(envelope(), { at: Math.floor(Date.now() / 1000) - 600 }), false);
for (const type of ["account.registered", "request.approved", "session.reminder_due", "booking.completed", "dispute.opened", "payment.captured", "weekly.metrics_ready"]) {
  check(`routes ${type}`, await send(envelope(type)), true);
}
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exitCode = results.every(Boolean) ? 0 : 1;
