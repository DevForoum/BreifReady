import { z } from "zod";

export const ConfirmedItemSchema = z.object({
  id: z.string(),
  requirement: z.string().min(1),
  category: z.enum(["deliverable", "feature", "timeline", "constraint", "responsibility"]),
  source_quote: z.string().min(1),
  quote_verified: z.boolean().default(true),
});

export const UnclearItemSchema = z.object({
  id: z.string(),
  phrase: z.string().min(1),
  source_quote: z.string().min(1),
  reason_unclear: z.string().min(1),
  future_developer_risk: z.string().min(1),
  internal_only: z.literal(true).default(true),
});

export const MissingItemSchema = z.object({
  id: z.string(),
  topic: z.string().min(1),
  why_needed: z.string().min(1),
  future_developer_risk: z.string().min(1),
  internal_only: z.literal(true).default(true),
});

export const ClarifyingQuestionSchema = z.object({
  id: z.string(),
  priority: z.enum(["high", "medium", "low"]),
  question: z.string().min(1),
  linked_gap: z.string().min(1),
  selected: z.boolean().default(true),
});

const FollowupDeltaEntrySchema = z.union([
  z.string(),
  z.record(z.string(), z.unknown()).transform((item) =>
    Object.entries(item)
      .map(
        ([key, value]) =>
          `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`
      )
      .join("; ")
  ),
]);

export const ScopeConflictSchema = z.object({
  area: z.string().min(1),
  previous_value: z.string(),
  new_value: z.string().min(1),
  impact_note: z.string(),
  previous_quote: z.string().default(""),
  new_quote: z.string().default(""),
  category: ConfirmedItemSchema.shape.category.default("constraint"),
});

export const FollowupDeltaSchema = z.object({
  newly_confirmed: z.array(FollowupDeltaEntrySchema),
  shifted_or_conflicts: z.array(ScopeConflictSchema),
  remains_tbd: z.array(FollowupDeltaEntrySchema),
});

export const EditableBriefSchema = z.object({
  project_summary: z.string(),
  confirmed_deliverables: z.array(z.string()),
  confirmed_constraints_and_dates: z.array(z.string()),
  to_be_confirmed: z.array(z.string()),
});

export const BriefAnalysisSchema = z.object({
  confirmed: z.array(ConfirmedItemSchema),
  unclear: z.array(UnclearItemSchema),
  missing: z.array(MissingItemSchema),
  clarifying_questions: z.array(ClarifyingQuestionSchema),
  followup_delta: FollowupDeltaSchema.nullable().default(null),
  draft_brief: EditableBriefSchema,
});

export type ConfirmedItem = z.infer<typeof ConfirmedItemSchema>;
export type UnclearItem = z.infer<typeof UnclearItemSchema>;
export type MissingItem = z.infer<typeof MissingItemSchema>;
export type ClarifyingQuestion = z.infer<typeof ClarifyingQuestionSchema>;
export type FollowupDelta = z.infer<typeof FollowupDeltaSchema>;
export type EditableBrief = z.infer<typeof EditableBriefSchema>;
export type BriefAnalysis = z.infer<typeof BriefAnalysisSchema>;

export interface ClientThreadMessage {
  id: string;
  kind: "initial" | "followup";
  raw_text: string;
  created_at: string;
}