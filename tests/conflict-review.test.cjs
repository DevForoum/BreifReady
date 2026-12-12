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
