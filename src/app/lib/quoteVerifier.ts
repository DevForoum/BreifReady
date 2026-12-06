import { BriefAnalysis, ConfirmedItem, UnclearItem } from "./schemas";

function normalizeText(input: string): string {
  return input.toLowerCase().replace(/\s+/g, " ").trim();
}

function predictRiskForDowngradedItem(item: ConfirmedItem): string {
  switch (item.category) {
    case "deliverable":
      return `Treating "${item.requirement}" as agreed without an exact client quote risks scope disputes and unpaid rework if the expected deliverable differs.`;
    case "feature":
      return `Building "${item.requirement}" without a verified client quote risks integration or architecture rework if the requested behavior differs.`;
    case "timeline":
      return `Leaving "${item.requirement}" unverified risks missed deadlines or rushed shortcuts if the client's actual date differs.`;
    case "constraint":
      return `Ignoring "${item.requirement}" without a verified quote risks redesign and rework if the client's actual limits differ.`;
    case "responsibility":
      return `Assuming "${item.requirement}" without a verified quote risks delivery blockers and unplanned developer work if ownership differs.`;
  }
}

export function verifyConfirmedQuotes(
  analysis: BriefAnalysis,
  rawClientText: string
): BriefAnalysis {
  const normalizedSource = normalizeText(rawClientText);

  const verifiedConfirmed: ConfirmedItem[] = [];
  const downgradedUnclear: UnclearItem[] = [...analysis.unclear];

  for (const item of analysis.confirmed) {
    const normalizedQuote = normalizeText(item.source_quote);
    const hasExactMatch =
      normalizedQuote.length > 0 && normalizedSource.includes(normalizedQuote);

    if (hasExactMatch) {
      verifiedConfirmed.push({
        ...item,
        quote_verified: true,
      });
    } else {
      downgradedUnclear.push({
        id: `unverified-${item.id}`,
        phrase: item.requirement,
        source_quote: item.source_quote,
        reason_unclear:
          "Quoted phrase could not be verified verbatim in the client input.",
        future_developer_risk: predictRiskForDowngradedItem(item),
        internal_only: true,
      });
    }
  }

  return {
    ...analysis,
    confirmed: verifiedConfirmed,
    unclear: downgradedUnclear,
  };
}