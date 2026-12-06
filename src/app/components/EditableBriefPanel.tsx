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
  const [copied, setCopied] = useState(false);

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
        ? brief.confirmed_deliverables.map((d) => `- ${d}`)
        : ["- To be confirmed"]),
      "",
      "3. Confirmed Constraints & Timeline",
      ...(brief.confirmed_constraints_and_dates.length
        ? brief.confirmed_constraints_and_dates.map((c) => `- ${c}`)
        : ["- To be confirmed"]),
      "",
      "4. Open / To be confirmed",
      ...(brief.to_be_confirmed.length
        ? brief.to_be_confirmed.map((t) => `- [To be confirmed] ${t}`)
        : ["- [To be confirmed]"]),
    ];

    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-200">{title}</span>
        <button
          type="button"
          onClick={() => addListItem(field)}
          className="text-xs text-sky-400 hover:underline"
        >
          + Add line
        </button>
      </div>
      <div className="space-y-1.5">
        {brief[field].map((item, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            {badge && (
              <span className="shrink-0 rounded bg-amber-900/60 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                {badge}
              </span>
            )}
            <input
              type="text"
              value={item}
              onChange={(e) => updateListItem(field, idx, e.target.value)}
              className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => removeListItem(field, idx)}
              className="px-1.5 text-xs text-zinc-400 hover:text-rose-400"
              title="Remove line"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Editable Project Brief
          </h2>
          <p className="text-xs text-zinc-400">
            Built from confirmed details; open items stay marked To be confirmed.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopyBrief}
          className="rounded bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
        >
          {copied ? "Copied!" : "Copy Brief"}
        </button>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-zinc-200">
          Project Summary
        </label>
        <textarea
          rows={2}
          value={brief.project_summary}
          onChange={(e) =>
            onChange({ ...brief, project_summary: e.target.value })
          }
          className="w-full rounded border border-zinc-700 bg-zinc-950 p-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
        />
      </div>

      {renderEditableList("Confirmed Deliverables", "confirmed_deliverables")}
      {renderEditableList(
        "Confirmed Constraints & Dates",
        "confirmed_constraints_and_dates"
      )}
      {renderEditableList(
        "Open Decisions (To be confirmed)",
        "to_be_confirmed",
        "To be confirmed"
      )}
    </section>
  );
}