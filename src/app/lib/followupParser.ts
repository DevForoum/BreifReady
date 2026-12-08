import { ClientThreadMessage } from "./schemas";

const FOLLOWUP_PREFIX =
  /^\/follow\s*-?\s*up(?=$|[\s:-])(?:\s+reply(?=$|[\s:-]))?(?::\s*|[\s-]*)/i;

export function parseInputMessage(
  rawInput: string,
  hasInitialMessage: boolean
): {
  kind: "initial" | "followup";
  cleanedText: string;
} {
  const trimmed = rawInput.trim();
  const isExplicitFollowup = FOLLOWUP_PREFIX.test(trimmed);

  if (isExplicitFollowup) {
    return {
      kind: "followup",
      cleanedText: trimmed.replace(FOLLOWUP_PREFIX, "").trim(),
    };
  }

  return {
    kind: hasInitialMessage ? "followup" : "initial",
    cleanedText: trimmed,
  };
}

export function createThreadMessage(
  kind: "initial" | "followup",
  cleanedText: string
): ClientThreadMessage {
  return {
    id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    raw_text: cleanedText,
    created_at: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}