"use client";

import { useId, useState } from "react";
import { FindingsPanel } from "./FindingsPanel";
import type { BriefAnalysis, FollowupDelta } from "@/app/lib/schemas";

const views = [
  { id: "confirmed", label: "Confirmed" },
  { id: "unclear", label: "Unclear" },
  { id: "missing", label: "Missing" },
  { id: "delta", label: "Follow-up delta" },
] as const;
type ScopeView = (typeof views)[number]["id"];

const card = "rounded-xl border border-zinc-300/80 bg-white/85 p-3 [overflow-wrap:anywhere]";
const muted = "text-xs leading-relaxed text-zinc-600";

function Empty({ children }: { children: string }) {
  return <p className={muted}>{children}</p>;
}

function InternalRisk({ children }: { children: string }) {
  return (
    <p className="mt-2 border-t border-zinc-200 pt-2 text-zinc-700">
      <strong>Future developer risk (internal):</strong> {children}
    </p>
  );
}

// The API can normalize a delta object to a flat string. Display its
// reader-facing fields instead of exposing identifiers and flags.
function deltaLabel(entry: string): string {
  const parts = entry.split(/;\s+(?=[a-z_][\w]*:\s)/i);
  const fields = new Map(parts.flatMap((part) => {
    const match = /^([a-z_][\w]*):\s+([\s\S]*)$/i.exec(part);
    return match ? [[match[1].toLowerCase(), match[2].trim()] as const] : [];
  }));
  if (!fields.size) return entry;
  for (const key of ["requirement", "topic", "phrase", "question", "item", "summary", "description", "text", "value", "area"]) {
    const value = fields.get(key);
    if (value) return value;
  }
  const internal = /^(id|category|source_quote|quote_verified|internal_only|future_developer_risk)$/;
  return [...fields].filter(([key]) => !internal.test(key))
    .map(([key, value]) => key.replaceAll("_", " ") + ": " + value).join("; ");
}

function DeltaItems({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  const labels = items.map(deltaLabel).filter(Boolean);
  return (
    <div>
      <h3 className="font-semibold text-zinc-900">{title}</h3>
      {labels.length ? (
        <ul className="mt-1 list-disc space-y-1 pl-4">
          {labels.map((label, index) => <li key={index}>{label}</li>)}
        </ul>
      ) : <p className="mt-1 text-zinc-600">{empty}</p>}
    </div>
  );
}

function DeltaDetails({ delta }: { delta: FollowupDelta }) {
  return (
    <section className="glass-panel space-y-3 p-4 text-xs leading-relaxed [overflow-wrap:anywhere]">
      <h2 className="text-sm font-semibold text-zinc-900">Latest Follow-up Delta</h2>
      <p className={muted}>AI-reported changes. Confirmed scope and any decisions are shown separately.</p>
      <DeltaItems title="Newly confirmed" items={delta.newly_confirmed} empty="No new confirmations reported." />
      <div>
        <h3 className="font-semibold text-zinc-900">Changed or conflicting</h3>
        {delta.shifted_or_conflicts.length ? (
          <ul className="mt-1 space-y-2">
            {delta.shifted_or_conflicts.map((item, index) => (
              <li key={index} className={card}>
                <p className="font-semibold">{item.area}</p>
                <p><strong>Previous:</strong> {item.previous_value || "Not previously agreed"}</p>
                <p><strong>Proposed:</strong> {item.new_value}</p>
                {item.impact_note && <p className="mt-1 text-zinc-600">{item.impact_note}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-zinc-600">No changes or conflicts reported.</p>}
      </div>
      <DeltaItems title="Still to confirm" items={delta.remains_tbd} empty="No remaining items reported in this reply." />
    </section>
  );
}

export function ReviewScopeViews({ analysis, delta }: { analysis: BriefAnalysis | null; delta: FollowupDelta | null }) {
  const [selected, setSelected] = useState<ScopeView>("confirmed");
  const active = selected === "delta" && !delta ? "confirmed" : selected;
  const panelId = useId();

  return (
    <div className="min-w-0 space-y-3">
      <div role="group" aria-label="Scope views" className="flex flex-wrap gap-1.5">
        {views.filter(({ id }) => id !== "delta" || delta).map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={active === id}
            aria-controls={panelId}
            onClick={() => setSelected(id)}
            className={`rounded-md border px-2 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-700 ${active === id ? "border-zinc-800 bg-zinc-800 text-white" : "border-zinc-300 bg-white/80 text-zinc-700 hover:border-zinc-500"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div id={panelId} role="region" aria-label={views.find(({ id }) => id === active)?.label}>
        {active === "confirmed" && (analysis ? <FindingsPanel analysis={analysis} /> : (
          <section className="min-h-36">
            <h2 className="text-sm font-semibold text-zinc-900">Confirmed Items</h2>
            <p className={"mt-2 " + muted}>Verified details and their exact source quotes will appear here.</p>
          </section>
        ))}
        {active === "unclear" && (
          <section className="glass-panel space-y-3 p-4 text-xs leading-relaxed">
            <h2 className="text-sm font-semibold text-zinc-900">Unclear Items</h2>
            {analysis?.unclear.length ? (
              <ul className="space-y-2">
                {analysis.unclear.map((item, index) => (
                  <li key={item.id + ":" + index} className={card}>
                    <p className="font-semibold text-zinc-900">{item.phrase}</p>
                    <blockquote className="mt-1 italic text-zinc-600">&ldquo;{item.source_quote}&rdquo;</blockquote>
                    <p className="mt-1"><strong>Why unclear:</strong> {item.reason_unclear}</p>
                    <InternalRisk>{item.future_developer_risk}</InternalRisk>
                  </li>
                ))}
              </ul>
            ) : <Empty>{analysis ? "No unclear items identified." : "Unclear items will appear after analysis."}</Empty>}
          </section>
        )}
        {active === "missing" && (
          <section className="glass-panel space-y-3 p-4 text-xs leading-relaxed">
            <h2 className="text-sm font-semibold text-zinc-900">Missing Decisions</h2>
            {analysis?.missing.length ? (
              <ul className="space-y-2">
                {analysis.missing.map((item, index) => (
                  <li key={item.id + ":" + index} className={card}>
                    <p className="font-semibold text-zinc-900">{item.topic}</p>
                    <p className="mt-1"><strong>Why needed:</strong> {item.why_needed}</p>
                    <InternalRisk>{item.future_developer_risk}</InternalRisk>
                  </li>
                ))}
              </ul>
            ) : <Empty>{analysis ? "No missing decisions identified." : "Missing decisions will appear after analysis."}</Empty>}
          </section>
        )}
        {active === "delta" && delta && <DeltaDetails delta={delta} />}
      </div>
    </div>
  );
}
