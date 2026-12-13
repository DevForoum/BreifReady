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

function canonicalArea(text: string) {
  const area = normalize(text);
  return /^(?:overall |project |maximum |total )?budget(?: cap| limit)?$/.test(area) ? "budget" : area;
}

function isOverallBudget(item: ConfirmedItem) {
  return item.category === "constraint" &&
    /^(?:the )?(?:(?:overall|project|maximum|total) )?budget(?: cap| limit)?(?: is| of| capped at| up to| must not exceed)? (?:(?:inr|usd|eur|gbp) )?\d/.test(normalize(item.requirement));
}

function isTentativeApproval(previousQuote: string, area: string, previousText: string[], currentText: string) {
  // A verified "not yet approved" is different from an agreed exclusion.
  const old = normalize(previousQuote);
  if (!old || !previousText.some((text) => text.includes(previousQuote))) return false;
  if (!/\b(?:not (?:yet approved|approved yet|decided yet)|not yet decided|pending approval|still undecided|to be decided)\b/.test(old)) return false;
  if (/\b(?:do not (?:add|include|support)|must not|out of scope|excluded|explicitly rejected)\b/.test(old)) return false;
  const focus = normalize(area).split(" ").filter((word) => !/^(?:feature|functionality|option|requirement|support)$/.test(word));
  const now = normalize(currentText);
  return focus.length > 0 && focus.every((word) => contains(now, word)) &&
    /\b(?:approved|go ahead|confirmed|please include)\b/.test(now) &&
    !/\b(?:not approved|not yet approved|not confirmed|do not include)\b/.test(now);
}

const commonWords = /\b(?:a|an|the|and|for|from|with|to|of|is|are|as|in|by|on|be|my|our|client s|capability|functionality|function|feature|that|include|includes|included|including|add|added|provide|provided)\b/g;
function factWords(text: string) {
  return normalize(text)
    .replace(/^(?:build|create|develop|make) /, "")
    .replace(/\b(?:showing|displaying|display|showcasing|showcase)\b/g, "show")
    .replace(/\b(?:photographs|photos|images)\b/g, "image")
    .replace(/\b(?:website|site)\b/g, "site")
    .replace(/\bsite development\b/g, "site")
    .replace(/\bportfolio site\b/g, "portfolio")
    .replace(/\bdo not\b/g, "no")
    .replace(/\b(?:not|without)\b/g, "no")
    .replace(commonWords, "")
    .split(/\s+/).filter(Boolean);
}

function evidenceWords(text: string) {
  // "Admin panel to update..." and "Admin can update..." may repeat the
  // same quoted capability. Only equate them when their evidence overlaps.
  const normalized = normalize(text)
    .replace(/\badmin (?:panel (?:to )?|can )update\b/g, "admin update")
    .replace(/\b(?:premium|lightning fast|modern|simple|fast) (?=(?:(?:premium|lightning fast|modern|simple|fast) )*(?:portfolio|website|site)\b)/g, "");
  return factWords(normalized);
}

function exactRefinement(item: ConfirmedItem) {
  const words = factWords(item.requirement);
  const wordSet = new Set(words);
  const count = words.find((word) => /^\d+$/.test(word));
  const qualifierCount = words.filter((word) => /^\d+$/.test(word)).length;
  if (!count || qualifierCount !== 1) return null;
  if (wordSet.has("gallery") && wordSet.has("image") &&
      words.every((word) => word === count || /^(?:gallery|image|will|start|starts|starting|contain|contains|has|have)$/.test(word))) {
    return { group: "gallery", count };
  }
  if (wordSet.has("menu") && wordSet.has("products") &&
      words.every((word) => word === count || /^(?:menu|products|show|contain|contains|has|have|start|starts|starting)$/.test(word))) {
    return { group: "menu", count };
  }
  return null;
}

function describedSite(item: ConfirmedItem) {
  const words = factWords(item.requirement);
  if (words.slice(-2).join(" ") === "show menu" && words.slice(0, -2).at(-1) === "site") return words.slice(0, -2).join(" ");
  if (words.at(-1) === "gallery" && words[0] === "portfolio") return words.slice(0, -1).join(" ");
  return null;
}

function compactConfirmed(items: ConfirmedItem[]) {
  const kept: ConfirmedItem[] = [];
  const keys = new Set<string>();
  const siteDescriptions = new Set(items.filter(({ quote_verified }) => quote_verified).map(describedSite).filter(Boolean));
  const refinements = items.filter(({ quote_verified }) => quote_verified).map(exactRefinement);
  for (const item of items) {
    const evidence = normalize(item.source_quote);
    const words = factWords(item.requirement);
    if (item.quote_verified && evidence && words.length) {
      if (siteDescriptions.has(words.join(" "))) continue;
      const detail = exactRefinement(item);
      const key = detail ? detail.group + ":" + detail.count : [...new Set(words)].sort().join(" ");
      if (keys.has(key)) continue;
      const group = /^(?:show )?menu$/.test(words.join(" ")) ? "menu" :
        /^(?:show )?gallery$/.test(words.join(" ")) ? "gallery" : null;
      if (group && refinements.some((refinement) => refinement?.group === group)) continue;
      // Drop a new aggregate row if its evidence and wording are fully covered
      // by existing, more atomic confirmations. Numbers and negatives stay significant.
      const sameEvidence = kept.filter((old) => {
        const source = normalize(old.source_quote);
        return old.quote_verified && (source === evidence || contains(evidence, source) || contains(source, evidence));
      });
      const priorWords = new Set(sameEvidence.flatMap((old) => evidenceWords(old.requirement)));
      if (priorWords.size) {
        for (const refinement of refinements) if (refinement) priorWords.add(refinement.group);
        if (evidenceWords(item.requirement).every((word) => priorWords.has(word))) continue;
      }
      keys.add(key);
    }
    kept.push(item);
  }
  return kept;
}

export function trackReview(proposal: BriefAnalysis, previous: Review | null, thread: ClientThreadMessage[]): Review {
  const conflicts = [...(previous?.conflicts ?? [])];
  const currentText = thread.at(-1)?.raw_text ?? "";
  const previousText = thread.slice(0, -1).map((message) => message.raw_text);
  for (const issue of proposal.followup_delta?.shifted_or_conflicts ?? []) {
    const area = canonicalArea(issue.area);
    const oldValue = normalize(issue.previous_value);
    const newValue = normalize(issue.new_value);
    if (!area || !newValue || oldValue === newValue) continue;
    const latest = [...conflicts].reverse().find((item) => canonicalArea(item.area) === area);
    if (!latest && isTentativeApproval(issue.previous_quote, issue.area, previousText, currentText)) continue;
    const chosenBefore = latest?.choice === "accept" ? latest.new_value : latest?.previous_value;
    const quoteBefore = latest?.choice === "accept" ? latest.new_quote : latest?.previous_quote;
    const previousValue = chosenBefore ?? issue.previous_value;
    if (normalize(previousValue) === newValue && (!latest || latest.choice === "keep" || latest.choice === "accept")) continue;
    const verifiedNew = findQuote([currentText], issue.new_quote, issue.new_value) ||
      (contains(currentText, issue.new_value) ? findQuote([currentText], proposal.confirmed.find((item) => currentText.includes(item.source_quote) && contains(item.source_quote, issue.new_value))?.source_quote ?? "", issue.new_value) : "");
    if (!verifiedNew && issue.new_quote && previousText.some((text) => text.includes(issue.new_quote)) &&
      !contains(currentText, issue.new_value)) continue;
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
  // A provider can return only the latest additions. Keep earlier verified
  // facts unless the current review identifies them as part of a conflict.
  const factKey = (item: ConfirmedItem) => normalize(item.requirement).replace(/\b(?:a|an|the|is|are)\b/g, "").replace(/\s+/g, " ").trim() || normalize(item.requirement);
  const incomingKeys = new Set(proposal.confirmed.map(factKey));
  const carried = previous ? reviewedAnalysis(previous).confirmed.filter((item) =>
    item.quote_verified && item.source_quote &&
    previousText.some((text) => text.includes(item.source_quote)) &&
    !incomingKeys.has(factKey(item))
  ) : [];
  const combined = [...carried, ...proposal.confirmed];
  const compact = compactConfirmed(combined);
  if (!carried.length && compact.length === combined.length) return { proposal, conflicts };

  const ids = new Set<string>();
  const confirmed = compact.map((item, index) => {
    let id = item.id;
    while (ids.has(id)) id = 'confirmed:' + index + ':' + id;
    ids.add(id);
    return id === item.id ? item : { ...item, id };
  });
  return { proposal: withConfirmed(proposal, confirmed), conflicts };
}

// A provider choice refines a generic integration, but does not replace
// independent requirements such as recurring payments, refunds or webhooks.
const paymentProviders = [
  ["razor ?pay", "Razorpay"], ["stripe", "Stripe"], ["pay ?pal", "PayPal"],
  ["paytm", "Paytm"], ["cashfree", "Cashfree"], ["square", "Square"],
  ["adyen", "Adyen"], ["braintree", "Braintree"],
] as const;
const genericPayment = /^(?:(?:add|enable|support|include|implement|integrate|provide) (?:an? )?)?(?:(?:app|in app|online) )?(?:payment(?:s)? integration|payment gateway(?: integration)?|payment processor|payment provider|payments)$/;
const codeOnlyChoice = /^(?:which|what) (?:online )?payment (?:gateway|provider|processor|integration(?: method)?)(?: (?:do|would) you (?:prefer|want)(?: to use)?| (?:should|will) (?:we|you) (?:use|integrate)| (?:should|will) be (?:used|integrated))?$/;

function consolidatePaymentScope(analysis: BriefAnalysis): BriefAnalysis {
  const matches = analysis.confirmed.flatMap((item) => {
    if (!item.quote_verified) return [];
    const name = normalize(item.requirement);
    for (const [pattern, provider] of paymentProviders) {
      const token = new RegExp("\\b(?:" + pattern + ")\\b");
      if (!token.test(name) || !token.test(normalize(item.source_quote))) continue;
      const wording = name.replace(token, " ").replace(/\s+/g, " ").trim()
        .replace(/ (?:using|via|through|with|powered by)$/, "");
      if (/^(?:|use|integrate|add|enable|support|switch to)$/.test(wording) ||
          /^(?:(?:use|integrate|add|enable|support|switch to) )?(?:for (?:the )?)?(?:online )?(?:payment(?:s)?(?: gateway| integration| processing| provider| processor)?|gateway(?: integration)?)$/.test(wording)) {
        return [{ item, provider }];
      }
    }
    return [];
  });
  const first = matches[0];
  if (!first || matches.some(({ provider }) => provider !== first.provider)) return analysis;

  const placeholders = analysis.confirmed.filter((item) =>
    item.quote_verified && ["feature", "deliverable"].includes(item.category) &&
    genericPayment.test(normalize(item.requirement)) &&
    genericPayment.test(normalize(item.source_quote))
  );
  const questions = analysis.clarifying_questions.filter(({ question }) => !codeOnlyChoice.test(normalize(question)));
  if (!placeholders.length && matches.length === 1) {
    return questions.length === analysis.clarifying_questions.length ? analysis : { ...analysis, clarifying_questions: questions };
  }

  const redundant = new Set([...placeholders, ...matches.map(({ item }) => item)]);
  const replacement = { ...first.item, requirement: "Payment integration: " + first.provider };
  let inserted = false;
  const confirmed = analysis.confirmed.flatMap((item) => {
    if (!redundant.has(item)) return [item];
    if (inserted) return [];
    inserted = true;
    return [replacement];
  });
  return withConfirmed({ ...analysis, clarifying_questions: questions }, confirmed);
}

export function reviewedAnalysis(review: Review): BriefAnalysis {
  const { proposal, conflicts } = review;
  if (!conflicts.length) return consolidatePaymentScope(proposal);
  const byArea = new Map(conflicts.map((item) => [canonicalArea(item.area), item]));
  const unrelated = proposal.confirmed.filter((item) => !conflicts.some((conflict) =>
    (canonicalArea(conflict.area) === "budget" && isOverallBudget(item)) ||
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
  return consolidatePaymentScope(withConfirmed(proposal, [...unrelated, ...reviewed]));
}

function withConfirmed(proposal: BriefAnalysis, confirmed: ConfirmedItem[]): BriefAnalysis {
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
