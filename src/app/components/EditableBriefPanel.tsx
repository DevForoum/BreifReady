"use client";

import { useState } from "react";
import { EditableBrief } from "@/app/lib/schemas";

interface EditableBriefPanelProps {
  brief: EditableBrief;
  onChange: (updated: EditableBrief) => void;
}

export function EditableBriefPanel({
  brief,
  onChange,
}: EditableBriefPanelProps) {
  const [copiedBrief, setCopiedBrief] = useState(false);

  const updateListItem = (
    field:
      | "confirmed_deliverables"
      | "confirmed_constraints_and_dates"
      | "to_be_confirmed",
    index: number,
    value: string
  ) => {
    const next = [...brief[field]];
    next[index] = value;
    onChange({ ...brief, [field]: next });
  };

  const addListItem = (
    field:
      | "confirmed_deliverables"
      | "confirmed_constraints_and_dates"
      | "to_be_confirmed"
  ) => {
    onChange({ ...brief, [field]: [...brief[field], ""] });
  };

  const removeListItem = (
    field:
      | "confirmed_deliverables"
      | "confirmed_constraints_and_dates"
      | "to_be_confirmed",
    index: number
  ) => {
    onChange({
      ...brief,
      [field]: brief[field].filter((_, i) => i !== index),
    });
  };

  const handleCopyBrief = async () => {
    const lines = [
      "PROJECT BRIEF",
      "",
      "1. Project Summary",
      brief.project_summary || "To be confirmed",
      "",
      "2. Confirmed Deliverables",
      ...(brief.confirmed_deliverables.length
        ? brief.confirmed_deliverables.map((item) => `- ${item}`)
        : ["- To be confirmed"]),
      "",
      "3. Confirmed Constraints & Timeline",
      ...(brief.confirmed_constraints_and_dates.length
        ? brief.confirmed_constraints_and_dates.map((item) => `- ${item}`)
        : ["- To be confirmed"]),
      "",
      "4. Open / To be confirmed",
      ...(brief.to_be_confirmed.length
        ? brief.to_be_confirmed.map((item) => `- [To be confirmed] ${item}`)
        : ["- [To be confirmed]"]),
    ];

    await navigator.clipboard.writeText(lines.join("\n"));
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 2000);
  };

  const renderEditableList = (
    title: string,
    field:
      | "confirmed_deliverables"
      | "confirmed_constraints_and_dates"
      | "to_be_confirmed",
    badge?: string
  ) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-800">{title}</span>
        <button
          type="button"
          onClick={() => addListItem(field)}
          className="shrink-0 text-xs font-medium text-zinc-700 hover:text-red-700 hover:underline"
        >
          + Add line
        </button>
      </div>
      <div className="space-y-1.5">
        {brief[field].map((item, index) => (
          <div key={index} className="flex items-start gap-1.5">
            {badge && (
              <span className="mt-2 shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                {badge}
              </span>
            )}
            <textarea
              rows={2}
              value={item}
              onChange={(event) =>
                updateListItem(field, index, event.target.value)
              }
              aria-label={`${title} item ${index + 1}`}
              className="control-field min-h-12 min-w-0 flex-1 resize-y whitespace-pre-wrap px-2.5 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]"
            />
            <button
              type="button"
              onClick={() => removeListItem(field, index)}
              className="mt-1 rounded px-1.5 py-1 text-xs text-zinc-500 hover:bg-red-50 hover:text-red-700"
              title="Remove line"
              aria-label={`Remove ${title} item ${index + 1}`}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <section className="glass-panel min-w-0 space-y-4 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Project details
          </p>
          <h2 className="mt-1 text-sm font-semibold text-zinc-900">
            Editable Brief
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">
            Update confirmed scope and open items here.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopyBrief}
          className="shrink-0 rounded-lg border border-zinc-900/20 bg-white/80 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-white"
        >
          {copiedBrief ? "Copied!" : "Copy Brief"}
        </button>
      </div>

      <div>
        <label
          className="mb-1.5 block text-xs font-semibold text-zinc-800"
          htmlFor="brief-project-summary"
        >
          Project Summary
        </label>
        <textarea
          id="brief-project-summary"
          rows={2}
          value={brief.project_summary}
          onChange={(event) =>
            onChange({ ...brief, project_summary: event.target.value })
          }
          className="control-field w-full resize-y p-2.5 text-xs leading-relaxed"
        />
      </div>

      <div className="space-y-4">
        {renderEditableList("Confirmed Deliverables", "confirmed_deliverables")}
        {renderEditableList(
          "Confirmed Constraints & Dates",
          "confirmed_constraints_and_dates"
        )}
        {renderEditableList(
          "To be confirmed / Open Items",
          "to_be_confirmed",
          "To be confirmed"
        )}
      </div>
    </section>
  );
}
