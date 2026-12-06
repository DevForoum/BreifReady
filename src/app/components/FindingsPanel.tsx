"use client";

import { BriefAnalysis } from "@/app/lib/schemas";

interface FindingsPanelProps {
  analysis: BriefAnalysis;
}

export function FindingsPanel({ analysis }: FindingsPanelProps) {
  const { confirmed, unclear, missing, followup_delta } = analysis;

  return (
    <div className="space-y-4">
      {followup_delta && (
        <section className="rounded-lg border border-purple-800/60 bg-purple-950/20 p-4 text-sm">
          <h3 className="mb-2 font-semibold text-purple-200">
            Follow-Up Reply Delta
          </h3>
          <div className="space-y-2 text-xs text-zinc-200">
            {followup_delta.newly_confirmed.length > 0 && (
              <div>
                <span className="font-semibold text-emerald-300">
                  Newly Confirmed:{" "}
                </span>
                {followup_delta.newly_confirmed.join("; ")}
              </div>
            )}
            {followup_delta.shifted_or_conflicts.length > 0 && (
              <div>
                <span className="font-semibold text-amber-300">
                  Shifted / Conflicts:{" "}
                </span>
                {followup_delta.shifted_or_conflicts
                  .map(
                    (c) =>
                      `${c.area}: "${c.previous_value}" → "${c.new_value}" (${c.impact_note})`
                  )
                  .join("; ")}
              </div>
            )}
            {followup_delta.remains_tbd.length > 0 && (
              <div>
                <span className="font-semibold text-zinc-300">
                  Remains To be confirmed:{" "}
                </span>
                {followup_delta.remains_tbd.join("; ")}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Confirmed Requirements */}
      <section className="rounded-lg border border-emerald-800/50 bg-emerald-950/15 p-4">
        <h3 className="mb-2.5 text-sm font-semibold text-emerald-300">
          Confirmed ({confirmed.length})
        </h3>
        {confirmed.length === 0 ? (
          <p className="text-xs text-zinc-400">
            No verbatim-verified requirements found yet.
          </p>
        ) : (
          <ul className="space-y-2 text-xs">
            {confirmed.map((item) => (
              <li
                key={item.id}
                className="rounded border border-emerald-900/60 bg-zinc-950/60 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-zinc-100">
                    {item.requirement}
                  </span>
                  <span className="rounded bg-emerald-900/50 px-1.5 py-0.5 text-[10px] uppercase text-emerald-200">
                    {item.category}
                  </span>
                </div>
                <blockquote className="mt-1.5 border-l-2 border-emerald-500/70 pl-2 italic text-zinc-400">
                  &ldquo;{item.source_quote}&rdquo;
                </blockquote>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Unclear Wording + Future Developer Risk */}
      <section className="rounded-lg border border-amber-800/50 bg-amber-950/15 p-4">
        <h3 className="mb-2.5 text-sm font-semibold text-amber-300">
          Unclear Wording ({unclear.length})
        </h3>
        {unclear.length === 0 ? (
          <p className="text-xs text-zinc-400">No ambiguous phrases flagged.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {unclear.map((item) => (
              <li
                key={item.id}
                className="rounded border border-amber-900/60 bg-zinc-950/60 p-2.5"
              >
                <p className="font-medium text-zinc-100">{item.phrase}</p>
                <blockquote className="mt-1 border-l-2 border-amber-500/70 pl-2 italic text-zinc-400">
                  &ldquo;{item.source_quote}&rdquo;
                </blockquote>
                <p className="mt-1 text-zinc-300">{item.reason_unclear}</p>
                <p className="mt-1.5 rounded bg-rose-950/50 px-2 py-1 text-rose-200">
                  <strong>Future Developer Risk:</strong>{" "}
                  {item.future_developer_risk}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Missing Decisions + Future Developer Risk */}
      <section className="rounded-lg border border-rose-800/50 bg-rose-950/15 p-4">
        <h3 className="mb-2.5 text-sm font-semibold text-rose-300">
          Missing Decisions ({missing.length})
        </h3>
        {missing.length === 0 ? (
          <p className="text-xs text-zinc-400">No missing items flagged.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {missing.map((item) => (
              <li
                key={item.id}
                className="rounded border border-rose-900/60 bg-zinc-950/60 p-2.5"
              >
                <p className="font-medium text-zinc-100">{item.topic}</p>
                <p className="mt-1 text-zinc-300">{item.why_needed}</p>
                <p className="mt-1.5 rounded bg-rose-950/50 px-2 py-1 text-rose-200">
                  <strong>Future Developer Risk:</strong>{" "}
                  {item.future_developer_risk}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}