"use client";

import { useState } from "react";
import { ClarifyingQuestion } from "@/app/lib/schemas";

interface QuestionChecklistProps {
  questions: ClarifyingQuestion[];
  onChange: (updated: ClarifyingQuestion[]) => void;
}

export function QuestionChecklist({
  questions,
  onChange,
}: QuestionChecklistProps) {
  const [copied, setCopied] = useState(false);
  const [clientEmail, setClientEmail] = useState("");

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

  const selectedQuestions = questions
    .filter((q) => q.selected && q.question.trim().length > 0)
    .map((q, idx) => `${idx + 1}. ${q.question.trim()}`);

  const formattedClientMessage = [
    "Hi — before we lock in scope and timeline, could you clarify these points?",
    "",
    ...selectedQuestions,
  ].join("\n");

  const handleCopy = async () => {
    if (selectedQuestions.length === 0) return;
    await navigator.clipboard.writeText(formattedClientMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportPdf = () => {
    if (selectedQuestions.length === 0) return;
    const printWin = window.open("", "_blank", "width=700,height=800");
    if (!printWin) return;

    const itemsHtml = selectedQuestions
      .map(
        (line) =>
          `<li style="margin-bottom:8px;">${line.replace(/[&<>"']/g, (char) => {
            const entities: Record<string, string> = {
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;",
            };
            return entities[char];
          })}</li>`
      )
      .join("");

    printWin.document.write(`
      <html>
        <head><title>Client Clarifying Questions</title></head>
        <body style="font-family:Arial,sans-serif;padding:28px;line-height:1.5;">
          <h2 style="margin-top:0;">Clarifying Questions Before Kickoff</h2>
          <p>Please share your thoughts on the following items so we can confirm scope:</p>
          <ul style="list-style:none;padding-left:0;">${itemsHtml}</ul>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    printWin.print();
  };

  const mailtoHref = `mailto:${encodeURIComponent(
    clientEmail.trim()
  )}?subject=${encodeURIComponent(
    "Quick Clarifying Questions Before Project Kickoff"
  )}&body=${encodeURIComponent(formattedClientMessage)}`;

  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Client Question Checklist ({selectedQuestions.length}/
            {questions.length} selected)
          </h2>
          <p className="text-xs text-zinc-400">
            Check &amp; edit questions inline. Internal developer risks are
            excluded from client exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={selectedQuestions.length === 0}
            className="rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 hover:bg-zinc-700 disabled:opacity-40"
          >
            {copied ? "Copied!" : "Copy Questions"}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={selectedQuestions.length === 0}
            className="rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 hover:bg-zinc-700 disabled:opacity-40"
          >
            Export PDF
          </button>
          <a
            href={selectedQuestions.length > 0 ? mailtoHref : undefined}
            aria-disabled={selectedQuestions.length === 0}
            className={`rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white ${
              selectedQuestions.length === 0
                ? "pointer-events-none opacity-40"
                : "hover:bg-emerald-500"
            }`}
          >
            Open Mail Draft
          </a>
        </div>
      </div>

      <input
        type="email"
        value={clientEmail}
        onChange={(e) => setClientEmail(e.target.value)}
        placeholder="Optional client email for mailto: draft (e.g. client@example.com)"
        className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
      />

      {questions.length === 0 ? (
        <p className="text-xs text-zinc-500">
          No clarifying questions generated yet.
        </p>
      ) : (
        <div className="space-y-2">
          {questions.map((q) => (
            <div
              key={q.id}
              className="flex items-start gap-2 rounded border border-zinc-800 bg-zinc-950/70 p-2.5"
            >
              <input
                type="checkbox"
                checked={q.selected}
                onChange={() => toggleQuestion(q.id)}
                className="mt-1 h-4 w-4 accent-sky-500"
              />
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2 text-[10px] uppercase">
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">
                    {q.priority} priority
                  </span>
                  <span className="text-zinc-500">Gap: {q.linked_gap}</span>
                </div>
                <input
                  type="text"
                  value={q.question}
                  onChange={(e) => editQuestionText(q.id, e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}