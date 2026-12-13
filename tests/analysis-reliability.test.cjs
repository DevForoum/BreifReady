/* eslint-disable @typescript-eslint/no-require-imports -- Load the actual Next route with a test-local TypeScript loader. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  const resolved = name.startsWith("@/") ? path.join(__dirname, "../src", name.slice(2)) : name;
  return originalResolve.call(this, resolved, ...args);
};
require.extensions[".ts"] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText, filename);
};
const { NextRequest } = require("next/server");
const { POST } = require("../src/app/api/analyze/route.ts");
const { parseInputMessage } = require("../src/app/lib/followupParser.ts");
const vars = {
  GEMINI_API_KEY: "fixture-primary", GEMINI_FALLBACK_API_KEY: "fixture-backup",
  GEMINI_MODEL: "fixture-model", FALLBACK_LLM_API_KEY: "fixture-separate",
  FALLBACK_LLM_BASE_URL: "https://fixture.invalid/v1", FALLBACK_LLM_MODEL: "fixture-fallback",
};
const msg = (raw_text, kind = "initial", id = "1") => ({ id, raw_text, kind, created_at: "09:00" });
const req = (thread) => new NextRequest("http://localhost/api/analyze", { method: "POST", body: JSON.stringify({ thread }) });
const baseAnalysis = (quote = "Use Razorpay.", requirement = "Use Razorpay") => ({
  confirmed: [{ id: "yes", requirement, category: "feature", source_quote: quote }],
  unclear: [], missing: [], clarifying_questions: [], followup_delta: null,
  draft_brief: { project_summary: requirement, confirmed_deliverables: [requirement], confirmed_constraints_and_dates: [], to_be_confirmed: [] },
});
const gemini = (value) => Response.json({ candidates: [{ content: { parts: [{ text: typeof value === "string" ? value : JSON.stringify(value) }] } }] });
const fallback = (value) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
const bad = (status) => new Response("fixture only", { status });
const get = (url) => new URL(url);
const geminiKey = (url) => get(url).searchParams.get("key");
const isIndependent = (url) => get(url).hostname === "fixture.invalid";
function fixture(t, respond, overrides = {}) {
  const saved = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
  const originalFetch = global.fetch;
  Object.assign(process.env, vars, overrides);
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    assert.ok(init.signal instanceof AbortSignal);
    assert.ok(isIndependent(url) || get(url).hostname === "generativelanguage.googleapis.com");
    return respond(String(url), init);
  };
  t.after(() => {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  return calls;
}

test("messy WhatsApp input and follow-up command preserve the exact quote", async (t) => {
  const raw = "[12/12, 9:14 am] Dev: Hey!\r\n\r\nUse Razorpay.\nRest TBD.";
  const calls = fixture(t, () => gemini(baseAnalysis()));
  const parsed = parseInputMessage("  /follow-up reply:\n Use Stripe instead. ", true);
  assert.deepEqual(parsed, { kind: "followup", cleanedText: "Use Stripe instead." });
  const res = await POST(req([msg(raw), msg(parsed.cleanedText, parsed.kind, "2")]));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).analysis.confirmed[0].source_quote, "Use Razorpay.");
  assert.match(JSON.parse(calls[0].init.body).contents[0].parts[0].text, /Hey!\r\n\r\nUse Razorpay/);
});

test("blank and malformed requests get a clear 400 without calling AI", async (t) => {
  const calls = fixture(t, () => { throw new Error("unexpected provider call"); });
  const cases = [
    req([]), req([msg("   ")]), req([msg("first shape okay"), { raw_text: 42 }]),
    new NextRequest("http://localhost/api/analyze", { method: "POST", body: "{" }),
  ];
  const actual = [];
  for (const input of cases) actual.push((await POST(input)).status);
  assert.deepEqual(actual, [400, 400, 400, 400]);
  assert.equal(calls.length, 0);
});

test("429 from the primary key reaches the Gemini backup key", async (t) => {
  const calls = fixture(t, (url) => geminiKey(url) === "fixture-primary" ? bad(429) : gemini(baseAnalysis()));
  const res = await POST(req([msg("Use Razorpay.")]));
  assert.equal(res.status, 200);
  assert.equal(geminiKey(calls[0].url), "fixture-primary");
  assert.equal(geminiKey(calls.at(-1).url), "fixture-backup");
  assert.equal(calls.some(({ url }) => isIndependent(url)), false);
});

test("Gemini timeouts reach the separate provider without real credentials", async (t) => {
  const calls = fixture(t, (url, init) => {
    if (!isIndependent(url)) throw new DOMException("Synthetic timeout", "TimeoutError");
    assert.equal(init.headers.Authorization, "Bearer fixture-separate");
    assert.equal(get(url).pathname, "/v1/chat/completions");
    return fallback(baseAnalysis());
  });
  const res = await POST(req([msg("Use Razorpay.")]));
  assert.equal(res.status, 200);
  assert.equal(isIndependent(calls.at(-1).url), true);
});

test("exhausted providers produce a reusable, secret-free 503", async (t) => {
  const calls = fixture(t, (url) => bad(isIndependent(url) ? 503 : 429));
  const res = await POST(req([msg("Use Razorpay.")]));
  assert.equal(res.status, 503);
  const result = await res.json();
  assert.match(result.error, /try again/i);
  assert.doesNotMatch(result.error, /fixture-primary|fixture-backup|fixture-separate/);
  assert.ok(calls.some(({ url }) => isIndependent(url)));
});

test("malformed Gemini output reaches the valid independent provider", async (t) => {
  const calls = fixture(t, (url) => isIndependent(url) ? fallback(baseAnalysis()) : gemini("{not json"));
  const res = await POST(req([msg("Use Razorpay.")]));
  assert.equal(res.status, 200);
  assert.equal(isIndependent(calls.at(-1).url), true);
});

test("provider-only text and fake message labels cannot appear as confirmed or in the draft summary", async (t) => {
  const data = baseAnalysis("[INITIAL CLIENT REQUEST]", "Add a free mobile app");
  fixture(t, () => gemini(data));
  const res = await POST(req([msg("Use Razorpay.")]));
  assert.equal(res.status, 200);
  const { analysis } = await res.json();
  assert.equal(analysis.confirmed.length, 0);
  assert.equal(analysis.unclear[0].id, "unverified-yes");
  assert.doesNotMatch(JSON.stringify(analysis.draft_brief), /free mobile app/i);
});
