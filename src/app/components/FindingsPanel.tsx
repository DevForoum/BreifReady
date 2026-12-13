"use client";

import { BriefAnalysis } from "@/app/lib/schemas";

interface FindingsPanelProps {
  analysis: BriefAnalysis;
}

export function FindingsPanel({ analysis }: FindingsPanelProps) {
  const { confirmed } = analysis;

  return (
    <section className="glass-panel overflow-hidden">
      <div className="p-4 pb-6 sm:p-5 sm:pb-7">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              Quote verification
            </p>
            <h2 className="mt-1 text-sm font-semibold text-zinc-900">
              Confirmed Items
            </h2>
          </div>
          <span className="shrink-0 rounded-full bg-zinc-200 px-2.5 py-1 text-[10px] font-semibold text-zinc-700">
            {confirmed.length} confirmed
          </span>
        </div>
        {confirmed.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-300 bg-white/70 p-3 text-xs text-zinc-600">
            No verbatim-verified requirements found yet.
          </p>
        ) : (
          <ul className="space-y-2.5 pr-1 text-xs">
            {confirmed.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-zinc-300/80 bg-white/85 p-3 shadow-sm transition-colors hover:border-zinc-400/80"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium leading-relaxed text-zinc-900">
                    {item.requirement}
                  </span>
                  <span className="shrink-0 rounded-full bg-zinc-200 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-zinc-700">
                    {item.category}
                  </span>
                </div>
                <blockquote className="mt-2 border-l-2 border-zinc-700 pl-2.5 italic leading-relaxed text-zinc-600">
                  &ldquo;{item.source_quote}&rdquo;
                </blockquote>
                <p className="mt-1 text-[10px] font-semibold text-zinc-600">
                  {item.quote_verified ? "Verified source quote" : "Source quote not verified"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
