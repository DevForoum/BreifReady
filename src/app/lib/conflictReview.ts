import { z } from "zod";
import { BriefAnalysisSchema, ScopeConflictSchema } from "./schemas";
import type { BriefAnalysis, ClientThreadMessage, ConfirmedItem } from "./schemas";

export const ConflictChoiceSchema = z.enum(["pending", "keep", "accept", "clarify", "superseded"]);
export const ReviewSchema = z.object({
  proposal: BriefAnalysisSchema,
  conflicts: z.array(ScopeConflictSchema.extend({ id: z.string(), choice: ConflictChoiceSchema })),
});
export type Review = z.infer<typeof ReviewSchema>;
export type ConflictChoice = z.infer<typeof ConflictChoiceSchema>;

const normalize = (text: string) => text.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function hasOpenConflicts(review: Review | null) {
  return review?.conflicts.some(({ choice }) => choice === "pending" || choice === "clarify") ?? false;
}

function contains(text: string, value: string) {
  const token = normalize(value);
  return token.length > 0 && (" " + normalize(text) + " ").includes(" " + token + " ");
}

function findQuote(raw: string[], suggested: string, value: string) {
  if (!suggested || !contains(suggested, value)) return "";
  return raw.some((text) => text.includes(suggested)) ? suggested : "";
}

export function trackReview(proposal: BriefAnalysis, previous: Review | null, thread: ClientThreadMessage[]): Review {
  const conflicts = [...(previous?.conflicts ?? [])];
  const currentText = thread.at(-1)?.raw_text ?? "";
  const previousText = thread.slice(0, -1).map((message) => message.raw_text);
  for (const issue of proposal.followup_delta?.shifted_or_conflicts ?? []) {
    const area = normalize(issue.area);
    const oldValue = normalize(issue.previous_value);
    const newValue = normalize(issue.new_value);
    if (!area || !newValue || oldValue === newValue) continue;
    const latest = [...conflicts].reverse().find((item) => normalize(item.area) === area);
    const chosenBefore = latest?.choice === "accept" ? latest.new_value : latest?.previous_value;
    const quoteBefore = latest?.choice === "accept" ? latest.new_quote : latest?.previous_quote;
    const previousValue = chosenBefore ?? issue.previous_value;
    if (normalize(previousValue) === newValue && (!latest || latest.choice === "keep" || latest.choice === "accept")) continue;
    const verifiedNew = findQuote([currentText], issue.new_quote, issue.new_value) ||
      (contains(currentText, issue.new_value) ? findQuote([currentText], proposal.confirmed.find((item) => currentText.includes(item.source_quote) && contains(item.source_quote, issue.new_value))?.source_quote ?? "", issue.new_value) : "");
    if (latest && normalize(latest.new_value) === newValue && !verifiedNew) continue;
    const id = JSON.stringify([area, normalize(previousValue), newValue, thread.at(-1)?.id]);
    if (conflicts.some((item) => item.id === id)) continue;
    if (latest && (latest.choice === "pending" || latest.choice === "clarify")) {
      conflicts[conflicts.indexOf(latest)] = { ...latest, choice: "superseded" };
    }
    conflicts.push({
      ...issue, id, choice: "pending",
      previous_value: previousValue,
      previous_quote: quoteBefore ?? findQuote(previousText, issue.previous_quote, previousValue),
      new_quote: verifiedNew,
    });
  }
  return { proposal, conflicts };
}

export function reviewedAnalysis(review: Review): BriefAnalysis {
  const { proposal, conflicts } = review;
  if (!conflicts.length) return proposal;
  const byArea = new Map(conflicts.map((item) => [normalize(item.area), item]));
  const unrelated = proposal.confirmed.filter((item) => !conflicts.some((conflict) =>
    [conflict.previous_quote, conflict.new_quote].some((quote) => quote &&
      (item.source_quote.includes(quote) || quote.includes(item.source_quote))) ||
    [conflict.previous_value, conflict.new_value].some((value) =>
      contains(item.requirement, value) || contains(item.source_quote, value))
  ));
  const reviewed: ConfirmedItem[] = [];
  for (const item of byArea.values()) {
    if (item.choice !== "keep" && item.choice !== "accept") continue;
    const keep = item.choice === "keep";
    const source = keep ? item.previous_quote : item.new_quote;
    const value = keep ? item.previous_value : item.new_value;
    if (!source || !value) continue;
    reviewed.push({
      id: item.id, requirement: item.area + ": " + value, category: item.category,
      source_quote: source, quote_verified: true,
    });
  }
  const confirmed = [...unrelated, ...reviewed];
  return {
    ...proposal, confirmed,
    draft_brief: {
      ...proposal.draft_brief,
      project_summary: confirmed.map((item) => "• " + item.requirement).join("\n"),
      confirmed_deliverables: confirmed.filter((item) => ["deliverable", "feature"].includes(item.category)).map((item) => item.requirement),
      confirmed_constraints_and_dates: confirmed.filter((item) => !["deliverable", "feature"].includes(item.category)).map((item) => item.requirement),
    },
  };
}
