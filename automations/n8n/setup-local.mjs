/**
 * Loads the four AfterClass templates into a LOCAL n8n (2.x) through its REST API and
 * activates them. n8n 2.x no longer activates workflows imported with the CLI, so local
 * validation uses the same API the editor uses.
 *
 *   node automations/n8n/setup-local.mjs            (n8n on http://localhost:5678)
 *
 * It creates a throwaway owner account on a fresh instance. Use only against a disposable
 * local n8n; on a real instance import the JSON files through the editor instead.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.N8N_URL ?? "http://localhost:5678";
const dir = path.dirname(fileURLToPath(import.meta.url));
const owner = { email: "owner@n8n.invalid", firstName: "Local", lastName: "Owner", password: "Local-n8n-Owner-1!" };

let cookie = "";
async function call(method, route, body) {
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), "browser-id": "afterclass-setup" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = response.headers.getSetCookie?.() ?? [];
  const auth = setCookie.find((c) => c.startsWith("n8n-auth="));
  if (auth) cookie = auth.split(";")[0];
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: response.status, json };
}

const setup = await call("POST", "/rest/owner/setup", owner);
if (setup.status !== 200) {
  const login = await call("POST", "/rest/login", { emailOrLdapLoginId: owner.email, password: owner.password });
  if (login.status !== 200) throw new Error(`Could not set up or sign in to n8n: ${setup.status} / ${login.status} ${JSON.stringify(login.json).slice(0, 200)}`);
}

const existing = (await call("GET", "/rest/workflows")).json.data ?? [];
for (const workflow of existing) {
  if (workflow.active) await call("POST", `/rest/workflows/${workflow.id}/deactivate`);
  await call("POST", `/rest/workflows/${workflow.id}/archive`);
  await call("DELETE", `/rest/workflows/${workflow.id}`);
}

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const template = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
  const created = await call("POST", "/rest/workflows", { name: template.name, nodes: template.nodes, connections: template.connections, settings: template.settings ?? {}, active: false });
  if (created.status !== 200) throw new Error(`${file}: create failed ${created.status} ${JSON.stringify(created.json).slice(0, 300)}`);
  const { id, versionId } = created.json.data;
  let activated = await call("POST", `/rest/workflows/${id}/activate`, { versionId });
  if (activated.status !== 200) activated = await call("PATCH", `/rest/workflows/${id}`, { active: true, versionId });
  console.log(`${file}: id=${id} ${activated.status === 200 ? "active" : `NOT ACTIVE (${activated.status} ${JSON.stringify(activated.json).slice(0, 200)})`}`);
}
