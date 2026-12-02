// k6 load test for an ISOLATED AfterClass environment. See README.md.
// Never point this at the shared staging server or at production.
import http from "k6/http";
import { check, group, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE = (__ENV.BASE_URL || "http://localhost:3100").replace(/\/+$/, "");
const API = `${BASE}/api/v1`;
const PASSWORD = __ENV.DEMO_PASSWORD || "afterclass-demo-2026";
const STUDENTS = ["alex", "priya", "tom", "lina"];
const EXPERTS = ["maya", "sam", "aisha", "leo", "noah", "zara"];

if (/sslip\.io|hstgr\.cloud/.test(BASE) && __ENV.I_KNOW_THIS_IS_ISOLATED !== "yes") {
  throw new Error("Refusing to load-test what looks like the shared staging server.");
}

const SCENARIOS = {
  baseline: { executor: "constant-vus", vus: 20, duration: "5m" },
  ramp: {
    executor: "ramping-vus",
    startVUs: 0,
    stages: [
      { duration: "10m", target: 150 },
      { duration: "5m", target: 150 },
      { duration: "1m", target: 0 },
    ],
  },
  spike: {
    executor: "ramping-vus",
    startVUs: 10,
    stages: [
      { duration: "30s", target: 200 },
      { duration: "2m", target: 200 },
      { duration: "30s", target: 10 },
      { duration: "2m", target: 10 },
    ],
  },
  soak: { executor: "constant-vus", vus: 30, duration: "2h" },
};

export const options = {
  scenarios: { main: SCENARIOS[__ENV.SCENARIO || "baseline"] },
  thresholds: {
    "http_req_duration{kind:api}": ["p(95)<400", "p(99)<1000"],
    "http_req_duration{kind:page}": ["p(95)<600"],
    unexpected_errors: ["count<50"],
  },
};

const rateLimited = new Counter("rate_limited_expected");
const unexpected = new Counter("unexpected_errors");
const searchTime = new Trend("expert_search_ms", true);

const ip = () => `10.200.${__VU % 250}.${1 + (Math.floor(__VU / 250) % 250)}`;
const baseHeaders = () => ({ "x-forwarded-for": ip(), "x-afterclass-client": "loadtest" });

function ok(response, name) {
  if (response.status === 429) {
    rateLimited.add(1);
    return false;
  }
  const passed = check(response, { [`${name} 2xx`]: (r) => r.status >= 200 && r.status < 300 });
  if (!passed) unexpected.add(1, { name, status: String(response.status) });
  return passed;
}

const page = (path) => ok(http.get(`${BASE}${path}`, { headers: baseHeaders(), tags: { kind: "page" } }), `page ${path}`);

function api(path, headers) {
  const response = http.get(`${API}${path}`, { headers: { ...baseHeaders(), ...headers }, tags: { kind: "api" } });
  ok(response, `api ${path.split("?")[0]}`);
  return response;
}

function rows(response) {
  if (response.status !== 200) return [];
  const data = response.json("data");
  if (Array.isArray(data)) return data;
  return (data && data.items) || [];
}

// One sign-in per virtual user, reused for the whole run, as a real session would be.
const sessions = {};
function signIn(name) {
  if (sessions[name]) return sessions[name];
  const response = http.post(`${API}/auth/login`, JSON.stringify({ email: `${name}@afterclass.example`, password: PASSWORD, client: "mobile" }), {
    headers: { ...baseHeaders(), "content-type": "application/json" },
    tags: { kind: "api" },
  });
  if (!ok(response, "login")) return null;
  sessions[name] = { authorization: `Bearer ${response.json("data.token")}` };
  return sessions[name];
}

function anonymous() {
  group("anonymous browsing", () => {
    page("/");
    sleep(1 + Math.random() * 2);
    const filter = Math.random() < 0.5 ? "&subject=statistics" : "&q=writing";
    const search = http.get(`${API}/talent?sort=recommended${filter}`, { headers: baseHeaders(), tags: { kind: "api" } });
    if (ok(search, "api /talent")) {
      searchTime.add(search.timings.duration);
      const experts = rows(search);
      if (experts.length) {
        sleep(1);
        const pick = experts[Math.floor(Math.random() * experts.length)];
        api(`/talent/${pick.account_id || pick.id}`);
      }
    }
    sleep(1 + Math.random() * 2);
    page("/pricing");
  });
}

function student() {
  const auth = signIn(STUDENTS[__VU % STUDENTS.length]);
  if (!auth) return;
  group("student", () => {
    api("/auth/session", auth);
    api("/requests", auth);
    api("/bookings?as=student", auth);
    api("/notifications", auth);
    sleep(1 + Math.random() * 3);
    const posts = rows(api("/community/feed", auth));
    if (posts.length) {
      sleep(1);
      api(`/community/posts/${posts[Math.floor(Math.random() * posts.length)].id}`, auth);
    }
    const conversations = rows(api("/conversations", auth));
    if (conversations.length) {
      api(`/conversations/${conversations[0].id}`, auth);
      if (Math.random() < 0.14) {
        const sent = http.post(`${API}/conversations/${conversations[0].id}/messages`, JSON.stringify({ body: "Load-test message: could we go over the practice set again?" }), {
          headers: { ...baseHeaders(), ...auth, "content-type": "application/json" },
          tags: { kind: "api" },
        });
        ok(sent, "send message");
      }
    }
  });
}

function expert() {
  const auth = signIn(EXPERTS[__VU % EXPERTS.length]);
  if (!auth) return;
  group("expert", () => {
    api("/opportunities", auth);
    api("/bookings?as=talent", auth);
    sleep(1 + Math.random() * 2);
    api("/earnings", auth);
    api("/my-proposals", auth);
  });
}

export default function () {
  const roll = Math.random();
  if (roll < 0.45) anonymous();
  else if (roll < 0.85) student();
  else expert();
  sleep(2 + Math.random() * 4);
}
