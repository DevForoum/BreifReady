"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ClarifyingQuestion } from "@/app/lib/schemas";

function riskPosition(card: DOMRect) {
  const gap = 10;
  const margin = 12;
  const width = Math.min(264, window.innerWidth - 2 * margin);
  const leftSpace = card.left - gap - margin;
  const rightSpace = window.innerWidth - card.right - gap - margin;
  const maxHeight = Math.min(192, window.innerHeight - 2 * margin);
  const sideTop = Math.max(margin, Math.min(card.top, window.innerHeight - maxHeight - margin));

  if (leftSpace >= 160) {
    const sideWidth = Math.min(width, leftSpace);
    return { left: card.left - sideWidth - gap, top: sideTop, width: sideWidth, maxHeight };
  }
  if (rightSpace >= 160) {
    return { left: card.right + gap, top: sideTop, width: Math.min(width, rightSpace), maxHeight };
  }

  // On a single-column viewport keep the note clear of the active question.
  const above = card.top - gap - margin;
  const below = window.innerHeight - card.bottom - gap - margin;
  const placeBelow = below >= above;
  const height = Math.min(maxHeight, placeBelow ? below : above);
  if (height < 48 || width < 100) return null;
  return {
    left: Math.max(margin, Math.min(card.left, window.innerWidth - width - margin)),
    ...(placeBelow ? { top: card.bottom + gap } : { bottom: window.innerHeight - card.top + gap }),
    width,
    maxHeight: height,
  };
}

interface QuestionChecklistProps {
  questions: ClarifyingQuestion[];
  riskNotes: Array<{ id: string; gap: string; risk: string }>;
  onChange: (updated: ClarifyingQuestion[]) => void;
}

export function QuestionChecklist({
  questions,
  riskNotes,
  onChange,
}: QuestionChecklistProps) {
  const [hoveredRisk, setHoveredRisk] = useState<{
    key: string;
    position: NonNullable<ReturnType<typeof riskPosition>>;
  } | null>(null);

  useEffect(() => {
    if (!hoveredRisk) return;
    const hide = () => setHoveredRisk(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", hide);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [hoveredRisk]);

  const toggleQuestion = (id: string) => {
    onChange(
      questions.map((q) => (q.id === id ? { ...q, selected: !q.selected } : q))
    );
  };

  const editQuestionText = (id: string, text: string) => {
    onChange(
      questions.map((q) => (q.id === id ? { ...q, question: text } : q))
    );
  };

  const selectedCount = questions.filter(
    (question) => question.selected && question.question.trim().length > 0
  ).length;

  const findRisksForQuestion = (question: ClarifyingQuestion) => {
    const linkedGap = question.linked_gap.trim().toLowerCase();
    if (!linkedGap) return [];
    const linkedById = riskNotes.filter(
      ({ id, risk }) => id.toLowerCase() === linkedGap && risk.trim()
    );
    if (linkedById.length > 0) return linkedById;

    const matches = riskNotes.filter(({ gap, risk }) => {
      const riskGap = gap.trim().toLowerCase();
      if (!riskGap || !risk.trim()) return false;
      return (
        linkedGap === riskGap ||
        linkedGap.includes(riskGap) ||
        riskGap.includes(linkedGap)
      );
    });

    return matches;
  };

  return (
    <section className="glass-panel space-y-3 p-4 pb-6 sm:p-5 sm:pb-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Scope discovery
          </p>
          <h2 className="mt-1 text-sm font-semibold text-zinc-900">
            Client Questions Checklist
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">
            Check or edit questions. Hover over a question to see its internal risk.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-zinc-200 px-2.5 py-1 text-[10px] font-semibold text-zinc-700">
          {selectedCount}/{questions.length} selected
        </span>
      </div>

      {questions.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white/50 p-4 text-xs text-zinc-500">
          No clarifying questions generated yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {questions.map((q, index) => {
            const risks = findRisksForQuestion(q);
            const riskKey = JSON.stringify([q.id, q.linked_gap, risks]);
            const activeRisk = hoveredRisk?.key === riskKey ? hoveredRisk : null;
            const riskId = `question-risk-${q.id}`;

            return (
              <div
                key={q.id}
                onPointerEnter={(event) => {
                  if (event.pointerType === "touch" || risks.length === 0) return;
                  const position = riskPosition(event.currentTarget.getBoundingClientRect());
                  if (position) setHoveredRisk({ key: riskKey, position });
                }}
                onPointerLeave={() =>
                  setHoveredRisk((current) => current?.key === riskKey ? null : current)
                }
                className="rounded-xl border border-zinc-200 bg-white/85 p-3 shadow-sm transition-colors hover:border-zinc-400/70"
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={q.selected}
                    onChange={() => toggleQuestion(q.id)}
                    aria-label={`Include question ${index + 1} in client message`}
                    className="mt-1 h-4 w-4 shrink-0 accent-zinc-800"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[9px] uppercase tracking-wide">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          q.priority === "high"
                            ? "bg-red-100 text-red-800"
                            : q.priority === "medium"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-zinc-200 text-zinc-700"
                        }`}
                      >
                        {q.priority} priority
                      </span>
                      <span className="text-zinc-500">
                        Gap: {q.linked_gap}
                      </span>
                    </div>
                    <label className="sr-only" htmlFor={`question-${q.id}`}>
                      Edit client question {index + 1}
                    </label>
                    <textarea
                      id={`question-${q.id}`}
                      aria-describedby={risks.length ? riskId : undefined}
                      rows={2}
                      value={q.question}
                      onChange={(e) => editQuestionText(q.id, e.target.value)}
                      className="control-field min-h-16 w-full resize-y break-words whitespace-pre-wrap px-2.5 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]"
                    />
                    {risks.length > 0 && (
                      <span id={riskId} className="sr-only">
                        Internal developer risk: {risks.map(({ risk }) => risk).join(" ")}
                      </span>
                    )}
                    {activeRisk && createPortal(
                      <aside
                        aria-hidden="true"
                        data-risk-popup={q.id}
                        className="pointer-events-none fixed z-50 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-xs leading-relaxed text-zinc-100 shadow-lg [overflow-wrap:anywhere]"
                        style={activeRisk.position}
                      >
                        <p className="mb-1 font-semibold text-red-200">Future developer risk</p>
                        <ul className="space-y-1">
                          {risks.map(({ id, gap, risk }, riskIndex) => (
                            <li key={`${id}-${riskIndex}`}>
                              {risks.length > 1 && <strong>{gap}: </strong>}
                              {risk}
                            </li>
                          ))}
                        </ul>
                      </aside>,
                      document.body,
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
