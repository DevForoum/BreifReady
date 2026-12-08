"use client";

import { ClarifyingQuestion } from "@/app/lib/schemas";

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
    const linkedById = riskNotes.filter(
      ({ id }) => id.toLowerCase() === linkedGap
    );
    if (linkedById.length > 0) return linkedById;

    const matches = riskNotes.filter(({ gap }) => {
      const riskGap = gap.trim().toLowerCase();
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
            Check or edit questions. Hover over any question to inspect its
            internal developer risk.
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

            return (
              <div
                key={q.id}
                className="group rounded-xl border border-zinc-200 bg-white/85 p-3 shadow-sm transition-colors hover:border-zinc-400/70"
              >
                <div className="relative mb-3 hidden rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-xs text-white shadow-lg group-hover:block group-focus-within:block">
                  <p className="mb-1.5 font-semibold text-red-200">
                    Future Developer Risk if unresolved
                  </p>
                  {risks.length > 0 ? (
                    <ul className="space-y-1.5 leading-relaxed text-zinc-200">
                      {risks.map(({ gap, risk }, riskIndex) => (
                        <li key={`${gap}-${riskIndex}`}>
                          {risks.length > 1 && (
                            <span className="font-semibold text-zinc-400">
                              {gap}:{" "}
                            </span>
                          )}
                          {risk}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="leading-relaxed text-zinc-300">
                      No internal risk note was returned for this question.
                    </p>
                  )}
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1.5 left-5 h-3 w-3 rotate-45 border-b border-r border-zinc-700 bg-zinc-900"
                  />
                </div>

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
                      rows={2}
                      value={q.question}
                      onChange={(e) => editQuestionText(q.id, e.target.value)}
                      className="control-field min-h-16 w-full resize-y break-words whitespace-pre-wrap px-2.5 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]"
                    />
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
