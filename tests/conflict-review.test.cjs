/* eslint-disable @typescript-eslint/no-require-imports -- This CommonJS fixture installs a local TypeScript loader for Node tests. */
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const ts = require("typescript");

// Load the app's actual TypeScript with Node's test runner, without Next or a provider.
require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  module._compile(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText, filename);
};
const { hasOpenConflicts, reviewedAnalysis, ReviewSchema, trackReview } = require("../src/app/lib/conflictReview.ts");

const first = { id: "a", kind: "initial", raw_text: "Launch on January 15. Use Stripe.", created_at: "09:00" };
const second = { id: "b", kind: "followup", raw_text: "Launch on February 1. Switch to Razorpay.", created_at: "09:01" };
const third = { id: "c", kind: "followup", raw_text: "Launch on March 1. We have 40 products.", created_at: "09:02" };
const date = { area: "Launch date", previous_value: "January 15", new_value: "February 1", previous_quote: "Launch on January 15", new_quote: "Launch on February 1", impact_note: "Delivery changes", category: "timeline" };
const payment = { area: "Payment gateway", previous_value: "Stripe", new_value: "Razorpay", previous_quote: "Use Stripe", new_quote: "Switch to Razorpay", impact_note: "Checkout changes", category: "feature" };
const confirmed = (id, requirement, source_quote, category = "timeline") =>
  ({ id, requirement, source_quote, category, quote_verified: true });
const proposal = (conflicts, items = []) => ({
  followup_delta: { shifted_or_conflicts: conflicts, newly_confirmed: [], remains_tbd: [] },
  confirmed: items, unclear: [], missing: [], clarifying_questions: [],
  draft_brief: { project_summary: "Unreviewed draft: February 1 with Razorpay", confirmed_deliverables: [], confirmed_constraints_and_dates: [], to_be_confirmed: [] },
});

test("mixed decisions share only approved values, not the speculative generated summary", () => {
  const draft = proposal([date, payment], [
    confirmed("1", "Launch February 1", date.new_quote),
    confirmed("2", "Use Razorpay", payment.new_quote, "feature"),
    confirmed("3", "40 products", "40 products", "deliverable"),
  ]);
  const review = trackReview(draft, null, [first, second]);
  assert.equal(hasOpenConflicts(review), true);
  assert.equal(review.conflicts[0].previous_quote, date.previous_quote);
  assert.equal(review.conflicts[0].new_quote, date.new_quote);
  const resumed = ReviewSchema.parse(JSON.parse(JSON.stringify(review)));
  resumed.conflicts[0].choice = "keep";
  assert.equal(hasOpenConflicts(resumed), true);
  resumed.conflicts[1].choice = "accept";
  assert.equal(hasOpenConflicts(resumed), false);
  const result = reviewedAnalysis(resumed);
  assert.match(result.draft_brief.project_summary, /January 15/);
  assert.match(result.draft_brief.project_summary, /Razorpay/);
  assert.match(result.draft_brief.project_summary, /40 products/);
  assert.doesNotMatch(result.draft_brief.project_summary, /February 1|Stripe/);
});

test("keeps an open conflict across unrelated updates and preserves the agreed date on supersession", () => {
  const review = trackReview(proposal([date]), null, [first, second]);
  review.conflicts[0].choice = "clarify";
  const carried = trackReview(proposal([]), review, [first, second, third]);
  assert.equal(hasOpenConflicts(carried), true);
  assert.equal(carried.conflicts[0].choice, "clarify");
  const moved = trackReview(proposal([{ ...date, previous_value: "February 1", new_value: "March 1", previous_quote: "Launch on February 1", new_quote: "Launch on March 1" }]), carried, [first, second, third]);
  assert.equal(moved.conflicts[0].choice, "superseded");
  assert.equal(moved.conflicts[1].previous_value, "January 15");
  assert.equal(moved.conflicts[1].new_value, "March 1");
});

test("a proposal without evidence in the newest reply stays open and unverified", () => {
  const review = trackReview(proposal([{ ...date, new_quote: "Launch on March 1", new_value: "March 1" }]), null, [first, second]);
  assert.equal(hasOpenConflicts(review), true);
  assert.equal(review.conflicts[0].new_quote, "");
});

test("an ordinary reply with no conflict keeps the existing analysis path", () => {
  const draft = proposal([]);
  const review = trackReview(draft, null, [first, second]);
  assert.equal(hasOpenConflicts(review), false);
  assert.equal(reviewedAnalysis(review), draft);
});

test("a newly quoted restatement can reopen a rejected change", () => {
  const firstReview = trackReview(proposal([date]), null, [first, second]);
  firstReview.conflicts[0].choice = "keep";
  const restatement = { ...third, raw_text: "February 1 is mandatory." };
  const reopened = trackReview(proposal([{ ...date, new_quote: "February 1 is mandatory" }]), firstReview, [first, second, restatement]);
  assert.equal(hasOpenConflicts(reopened), true);
  assert.equal(reopened.conflicts.length, 2);
  assert.equal(reopened.conflicts[1].previous_value, "January 15");
  assert.equal(reopened.conflicts[1].new_quote, "February 1 is mandatory");
});

test("carries quote-backed scope omitted from an additive follow-up", () => {
  const original = { ...first, raw_text: "Build an e-commerce store." };
  const reply = { ...second, raw_text: "Use Razorpay. The maximum budget is 1000." };
  const initial = trackReview(proposal([], [
    confirmed("c1", "Build an e-commerce store", "Build an e-commerce store", "deliverable"),
  ]), null, [original]);
  const result = reviewedAnalysis(trackReview(proposal([], [
    confirmed("c1", "Use Razorpay", "Use Razorpay", "feature"),
    confirmed("c2", "Maximum budget: 1000", "The maximum budget is 1000", "constraint"),
  ]), initial, [original, reply]));
  assert.deepEqual(result.confirmed.map(item => item.requirement), [
    "Build an e-commerce store", "Use Razorpay", "Maximum budget: 1000",
  ]);
  assert.equal(new Set(result.confirmed.map(item => item.id)).size, 3);
  assert.match(result.draft_brief.project_summary, /e-commerce store/);
  assert.match(result.draft_brief.project_summary, /Razorpay/);
});

test("keeps unrelated scope after accepting a real conflict without restoring the rejected value", () => {
  const original = { ...first, raw_text: "Build an e-commerce store. Use Stripe." };
  const initial = trackReview(proposal([], [
    confirmed("c1", "Build an e-commerce store", "Build an e-commerce store", "deliverable"),
    confirmed("c2", "Use Stripe", "Use Stripe", "feature"),
  ]), null, [original]);
  const review = trackReview(proposal([payment], [
    confirmed("c1", "Use Razorpay", payment.new_quote, "feature"),
  ]), initial, [original, second]);
  assert.equal(hasOpenConflicts(review), true);
  review.conflicts[0].choice = "accept";
  const result = reviewedAnalysis(review);
  assert.deepEqual(result.confirmed.map(item => item.requirement), [
    "Build an e-commerce store", "Payment gateway: Razorpay",
  ]);
  assert.doesNotMatch(result.draft_brief.project_summary, /Stripe/);
});


test("does not duplicate an earlier fact when a later analysis rephrases it", () => {
  const original = { ...first, raw_text: "The maximum budget is 1000." };
  const initial = trackReview(proposal([], [
    confirmed("c1", "The maximum budget is 1000", "The maximum budget is 1000", "constraint"),
  ]), null, [original]);
  const result = reviewedAnalysis(trackReview(proposal([], [
    confirmed("c1", "Maximum budget: 1000", "The maximum budget is 1000", "constraint"),
  ]), initial, [original, second]));
  assert.equal(result.confirmed.length, 1);
  assert.equal(result.confirmed[0].requirement, "Maximum budget: 1000");
});

test("replaces a generic payment requirement with the verified provider, not independent payment features", () => {
  const initialMessage = { ...first, raw_text: "Add payment integration. Enable recurring payments." };
  const reply = { ...second, raw_text: "Use Razorpay." };
  const initial = trackReview(proposal([], [
    confirmed("1", "Payment integration", "Add payment integration", "feature"),
    confirmed("2", "Enable recurring payments", "Enable recurring payments", "feature"),
  ]), null, [initialMessage]);
  const followup = proposal([], [confirmed("3", "Razorpay payment integration", "Use Razorpay", "feature")]);
  followup.clarifying_questions = [
    { id: "q1", question: "Which payment gateway should we use?", priority: "high", linked_gap: "payment", selected: true },
    { id: "q2", question: "Which payment gateway and refund workflow should we use?", priority: "high", linked_gap: "payment", selected: true },
  ];
  const result = reviewedAnalysis(trackReview(followup, initial, [initialMessage, reply]));
  assert.deepEqual(result.confirmed.map(item => item.requirement), ["Payment integration: Razorpay", "Enable recurring payments"]);
  assert.equal(result.confirmed[0].source_quote, "Use Razorpay");
  assert.deepEqual(result.clarifying_questions.map(q => q.id), ["q2"]);
});

test("recognizes provider wording from the screenshot and preserves more specific payment requirements", () => {
  const firstMessage = { ...first, raw_text: "Build an e-commerce website with payment integration." };
  const reply = { ...second, raw_text: "Please use razorpay. Include refunds via Razorpay." };
  const initial = trackReview(proposal([], [
    confirmed("c1", "E-commerce website", "e-commerce website", "deliverable"),
    confirmed("c2", "Payment integration", "payment integration", "feature"),
  ]), null, [firstMessage]);
  for (const phrasing of ["Payment integration using Razorpay", "Payment integration via Razorpay", "Payment gateway through Razorpay"]) {
    const result = reviewedAnalysis(trackReview(proposal([], [
      confirmed("c2", "Payment integration", "payment integration", "feature"),
      confirmed("c3", phrasing, "use razorpay", "feature"),
      confirmed("c4", "Refunds via Razorpay", "refunds via Razorpay", "feature"),
    ]), initial, [firstMessage, reply]));
    assert.deepEqual(result.confirmed.map(item => item.requirement), [
      "E-commerce website", "Payment integration: Razorpay", "Refunds via Razorpay",
    ]);
    assert.equal(result.confirmed[1].source_quote, "use razorpay");
  }
});

test("different overall budget labels refer to the same decision without deleting a hosting budget", () => {
  const m1 = { ...first, raw_text: "Maximum budget is INR 40000. Hosting budget is INR 2000." };
  const m2 = { ...second, raw_text: "Raise the budget to INR 55000." };
  const m3 = { ...third, raw_text: "The budget must now be INR 60000." };
  const base = trackReview(proposal([], [
    confirmed("c1", "Maximum budget is INR 40000", "Maximum budget is INR 40000", "constraint"),
    confirmed("c2", "Hosting budget is INR 2000", "Hosting budget is INR 2000", "constraint"),
  ]), null, [m1]);
  const old = { area: "Maximum budget", previous_value: "INR 40000", new_value: "INR 55000", previous_quote: "Maximum budget is INR 40000", new_quote: "Raise the budget to INR 55000", impact_note: "", category: "constraint" };
  const firstChoice = trackReview(proposal([old]), base, [m1, m2]);
  firstChoice.conflicts[0].choice = "keep";
  const next = trackReview(proposal([{ ...old, area: "Budget", new_value: "INR 60000", new_quote: m3.raw_text }], [
    confirmed("c1", "Overall budget: INR 60000", m3.raw_text, "constraint"),
  ]), firstChoice, [m1, m2, m3]);
  next.conflicts.at(-1).choice = "accept";
  const approved = reviewedAnalysis(next);
  assert.match(approved.draft_brief.project_summary, /60000/);
  assert.match(approved.draft_brief.project_summary, /Hosting budget.*2000/);
  assert.doesNotMatch(approved.draft_brief.project_summary, /40000|55000/);
});

test("does not append an aggregate restatement of prior facts but preserves new scope", () => {
  const m1 = { ...first, raw_text: "Bakery website. Display menu. Pickup only, no delivery." };
  const m2 = { ...second, raw_text: "Admin can update the menu every Friday." };
  const old = [
    confirmed("c1", "Bakery website", "Bakery website", "deliverable"),
    confirmed("c2", "Display menu", "Display menu", "feature"),
    confirmed("c3", "Pickup only, no delivery", "Pickup only, no delivery", "constraint"),
  ];
  const initial = trackReview(proposal([], old), null, [m1]);
  const result = reviewedAnalysis(trackReview(proposal([], [
    confirmed("c1", "Bakery website displaying a menu and pickup only with no delivery", m1.raw_text, "deliverable"),
    confirmed("c2", "Admin can update the menu every Friday", m2.raw_text, "feature"),
  ]), initial, [m1, m2]));
  assert.deepEqual(result.confirmed.map(x => x.requirement), [...old.map(x => x.requirement), "Admin can update the menu every Friday"]);
});

test("explicit approval resolves a tentative item but not an explicit exclusion", () => {
  const tentative = { ...first, raw_text: "PDF upload is not approved yet." };
  const exclusion = { ...first, raw_text: "Do not include PDF upload. It is out of scope." };
  const reply = { ...second, raw_text: "PDF upload is now approved. Please include it." };
  const shift = { area: "PDF upload feature", previous_value: "not approved yet", new_value: "now approved", previous_quote: tentative.raw_text, new_quote: reply.raw_text, impact_note: "", category: "feature" };
  const candidate = confirmed("pdf", "Include PDF upload", "PDF upload is now approved", "feature");
  const allowed = trackReview(proposal([shift], [candidate]), null, [tentative, reply]);
  assert.equal(hasOpenConflicts(allowed), false);
  assert.deepEqual(reviewedAnalysis(allowed).confirmed, [candidate]);
  const explicit = trackReview(proposal([{ ...shift, previous_value: "out of scope", previous_quote: exclusion.raw_text }], [candidate]), null, [exclusion, reply]);
  assert.equal(hasOpenConflicts(explicit), true);
});

test("keeps the specific menu count and avoids repeating a restatement", () => {
  const m1 = { ...first, raw_text: "Bakery website. Display menu. Pickup only." };
  const m2 = { ...second, raw_text: "The menu contains 35 products. Display pickup times on the website." };
  const original = trackReview(proposal([], [
    confirmed("c1", "Bakery website", "Bakery website", "deliverable"),
    confirmed("c2", "Display menu", "Display menu", "feature"),
    confirmed("c3", "Pickup only", "Pickup only", "constraint"),
  ]), null, [m1]);
  const result = reviewedAnalysis(trackReview(proposal([], [
    confirmed("c1", "Bakery website development", "Bakery website", "deliverable"),
    confirmed("c2", "Display menu with 35 products", "The menu contains 35 products", "feature"),
    confirmed("c3", "Menu contains 35 products", "The menu contains 35 products", "feature"),
    confirmed("c4", "Display pickup times on the website", "Display pickup times on the website", "feature"),
  ]), original, [m1, m2]));
  assert.equal(result.confirmed.filter(x => /bakery website/i.test(x.requirement)).length, 1);
  assert.equal(result.confirmed.filter(x => /menu/i.test(x.requirement)).length, 1);
  assert.match(result.draft_brief.project_summary, /35 products/);
  assert.match(result.draft_brief.project_summary, /pickup times/);
  assert.match(result.draft_brief.project_summary, /Pickup only/);
});

test("ignores a historical proposal falsely reported as coming from an unrelated follow-up", () => {
  const old = { ...second, raw_text: "Launch on February 1." };
  const latest = { ...third, raw_text: "Add SMS reminders for appointments." };
  const result = trackReview(proposal([date]), null, [first, old, latest]);
  assert.equal(hasOpenConflicts(result), false);
});

test("keeps one described website and one counted gallery rather than generic duplicates", () => {
  const a1 = { ...first, raw_text: "Portfolio for a photographer that includes a gallery." };
  const a2 = { ...second, raw_text: "Gallery starts with 30 images." };
  const initial = trackReview(proposal([], [
    confirmed("c1", "Portfolio for a photographer", "Portfolio for a photographer", "deliverable"),
    confirmed("c2", "Gallery", "gallery", "feature"),
  ]), null, [a1]);
  const result = reviewedAnalysis(trackReview(proposal([], [
    confirmed("c3", "Portfolio for a photographer that includes a gallery", "Portfolio for a photographer that includes a gallery", "deliverable"),
    confirmed("c4", "Gallery starts with 30 images", "Gallery starts with 30 images", "feature"),
  ]), initial, [a1, a2]));
  assert.equal(result.confirmed.length, 2);
  assert.match(result.draft_brief.project_summary, /30 images/);
  assert.equal(result.confirmed.filter(x => /^portfolio/i.test(x.requirement)).length, 1);
});

test("merges rephrased admin capabilities only when grounded in the same evidence", () => {
  const m1 = { ...first, raw_text: "Admin can update the menu every Friday." };
  const m2 = { ...second, raw_text: "Add a public contact form." };
  const initial = trackReview(proposal([], [
    confirmed("c1", "Admin panel to update the menu every Friday", "Admin can update the menu every Friday", "feature"),
  ]), null, [m1]);
  const result = reviewedAnalysis(trackReview(proposal([], [
    confirmed("c2", "Admin can update the menu every Friday", "Admin can update the menu every Friday", "feature"),
    confirmed("c3", "Add a public contact form", "Add a public contact form", "feature"),
  ]), initial, [m1, m2]));
  assert.equal(result.confirmed.filter(x => /admin.*update/i.test(x.requirement)).length, 1);
  assert.match(result.draft_brief.project_summary, /contact form/);
});

test("does not restore a bundled vague restatement after a gallery count is confirmed", () => {
  const m1 = { ...first, raw_text: "Make a premium, lightning fast portfolio for a photographer. Include a gallery." };
  const m2 = { ...second, raw_text: "The gallery will start with 30 images." };
  const m3 = { ...third, raw_text: "Include a plain contact form." };
  const shown = trackReview(proposal([], [
    confirmed("c1", "Build a portfolio for a photographer", "portfolio for a photographer", "deliverable"),
    confirmed("c2", "Gallery starts with 30 images", "gallery will start with 30 images", "feature"),
  ]), null, [m1, m2]);
  const result = reviewedAnalysis(trackReview(proposal([], [
    confirmed("c1", m1.raw_text, m1.raw_text, "deliverable"),
    confirmed("c2", "The gallery will start with 30 images", "gallery will start with 30 images", "feature"),
    confirmed("c3", "Include a plain contact form", "Include a plain contact form", "feature"),
  ]), shown, [m1, m2, m3]));
  assert.equal(result.confirmed.length, 3);
  assert.equal(result.confirmed.filter(x => /30 images/i.test(x.requirement)).length, 1);
  assert.doesNotMatch(result.draft_brief.project_summary, /premium|lightning fast/);
  assert.match(result.draft_brief.project_summary, /contact form/);
});
