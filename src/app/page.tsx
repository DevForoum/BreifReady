"use client";

import { useEffect, useRef, useState } from "react";
import {
  BriefAnalysisSchema,
  BriefAnalysis,
  ClientThreadMessage,
  EditableBriefSchema,
  EditableBrief,
} from "@/app/lib/schemas";
import {
  createThreadMessage,
  parseInputMessage,
} from "@/app/lib/followupParser";
import { ClientInputThread } from "@/app/components/ClientInputThread";
import { FindingsPanel } from "@/app/components/FindingsPanel";
import { QuestionChecklist } from "@/app/components/QuestionChecklist";
import { buildMailto } from "@/app/lib/mailDraft";
import { ConflictReview } from "@/app/components/ConflictReview";
import { BrandReveal } from "@/app/components/BrandReveal";
import scrollStyles from "@/app/components/WorkspaceScroll.module.css";
import { hasOpenConflicts, reviewedAnalysis, ReviewSchema, trackReview } from "@/app/lib/conflictReview";
import type { ConflictChoice, Review } from "@/app/lib/conflictReview";

const STORAGE_KEY = "briefready_tab_draft_v1";
const LEGACY_STORAGE_KEY = "briefready_session_v1";

const SAMPLE_CLIENT_REQUEST =
  "Hi, I need a modern, fast e-commerce website for my store by next month. Keep the UI simple and add payment integration. How much will it cost?";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isClientThreadMessage(value: unknown): value is ClientThreadMessage {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.kind === "initial" || value.kind === "followup") &&
    typeof value.raw_text === "string" &&
    typeof value.created_at === "string"
  );
}

function isStoredSession(
  value: unknown
): value is {
  thread: ClientThreadMessage[];
  analysis: BriefAnalysis | null;
  brief: EditableBrief | null;
  review?: Review | null;
} {
  return (
    isRecord(value) &&
    Array.isArray(value.thread) &&
    value.thread.every(isClientThreadMessage) &&
    (value.analysis === null ||
      BriefAnalysisSchema.safeParse(value.analysis).success) &&
    (value.brief === null || EditableBriefSchema.safeParse(value.brief).success) &&
    (value.review == null || ReviewSchema.safeParse(value.review).success)
  );
}

export default function HomePage() {
  const [inputText, setInputText] = useState("");
  const [thread, setThread] = useState<ClientThreadMessage[]>([]);
  const [analysis, setAnalysis] = useState<BriefAnalysis | null>(null);
  const [brief, setBrief] = useState<EditableBrief | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(false);
  const analysisInFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [clientEmail, setClientEmail] = useState("");
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      // Drop the previous browser-wide draft without reading or migrating it.
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // Storage may be blocked; the old value is never restored.
      }

      try {
        const saved = sessionStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (!isStoredSession(parsed)) {
            throw new Error("The saved session has an invalid format.");
          }
          setThread(parsed.thread);
          setAnalysis(parsed.analysis);
          setBrief(parsed.brief);
          setReview(parsed.review ? ReviewSchema.parse(parsed.review) : null);
        }
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? `Unable to load the saved draft: ${loadError.message}`
            : "Unable to load the saved draft."
        );
      } finally {
        setSessionLoaded(true);
      }
    }, 0);

    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!sessionLoaded) return;

    let timeout: number | undefined;
    try {
      if (thread.length === 0 && analysis === null && brief === null) {
        sessionStorage.removeItem(STORAGE_KEY);
      } else {
        sessionStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ thread, analysis, brief, review })
        );
      }
    } catch (saveError) {
      timeout = window.setTimeout(() => {
        setError(
          saveError instanceof Error
            ? `Unable to save the draft in this tab: ${saveError.message}`
            : "Unable to save the draft in this tab."
        );
      }, 0);
    }

    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [sessionLoaded, thread, analysis, brief, review]);

  const runAnalysis = async (nextThread: ClientThreadMessage[], submittedInput: string) => {
    if (analysisInFlight.current) return;
    analysisInFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread: nextThread }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to analyze client message. Please try again.");
      }
      const attempt = BriefAnalysisSchema.safeParse(data?.analysis);
      if (!attempt.success) throw new Error("The analysis could not be read. Please try again.");
      const nextReview = trackReview(attempt.data, review, nextThread);
      const nextAnalysis = hasOpenConflicts(nextReview) ? null : reviewedAnalysis(nextReview);
      setThread(nextThread);
      setInputText((current) => current === submittedInput ? "" : current);
      setReview(nextReview);
      if (nextAnalysis) {
        setAnalysis(nextAnalysis);
        setBrief(nextAnalysis.draft_brief);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      analysisInFlight.current = false;
      setLoading(false);
    }
  };

  const handleSubmitInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || analysisInFlight.current) return;

    const hasInitial = thread.some((m) => m.kind === "initial");
    const parsed = parseInputMessage(inputText, hasInitial);
    if (!parsed.cleanedText) {
      setError("Add the client’s reply after the follow-up command.");
      return;
    }
    if (parsed.kind === "followup" && !hasInitial) {
      setError("Submit an initial client request before adding a follow-up.");
      return;
    }

    const newMsg = createThreadMessage(parsed.kind, parsed.cleanedText);
    const nextThread = [...thread, newMsg];

    await runAnalysis(nextThread, inputText);
  };

  const updateChoice = (id: string, choice: ConflictChoice) => {
    if (!review || loading) return;
    const nextReview: Review = {
      ...review,
      conflicts: review.conflicts.map((item) =>
        item.id === id && (choice !== "accept" || item.new_quote) ? { ...item, choice } : item
      ),
    };
    setReview(nextReview);
    if (!hasOpenConflicts(nextReview)) {
      const nextAnalysis = reviewedAnalysis(nextReview);
      setAnalysis(nextAnalysis);
      setBrief(nextAnalysis.draft_brief);
    }
  };

  const handleClearSession = () => {
    setInputText("");
    setThread([]);
    setAnalysis(null);
    setBrief(null);
    setReview(null);
    setClientEmail("");
    setError(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      setError("Unable to clear the saved draft from this tab.");
    }
  };

  const selectedQuestions = (analysis?.clarifying_questions ?? [])
    .filter(
      (question) =>
        question.selected && question.question.trim().length > 0
    )
    .map((question, index) => `${index + 1}. ${question.question.trim()}`);

  const canShare = !loading && !hasOpenConflicts(review) && selectedQuestions.length > 0;
  const questionMessage = [
    "Hi — before we lock in scope and timeline, could you clarify these points?",
    "",
    ...selectedQuestions,
  ].join("\n");
  const projectSummary = brief?.project_summary.trim() ?? "";
  const formattedClientMessage = [
    ...(projectSummary ? [`Project Summary\n${projectSummary}`] : []),
    ...(selectedQuestions.length > 0 ? [questionMessage] : []),
  ].join("\n\n");

  const handleCopyText = async () => {
    if (!canShare) return;
    await navigator.clipboard.writeText(formattedClientMessage);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleExportPdf = () => {
    if (!canShare) return;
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
    const summaryHtml = projectSummary
      ? `<p><strong>Project Summary</strong><br />${projectSummary.replace(
          /[&<>"']/g,
          (char) => {
            const entities: Record<string, string> = {
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;",
            };
            return entities[char];
          }
        )}</p>`
      : "";

    printWin.document.write(`
      <html>
        <head><title>Client Clarifying Questions</title></head>
        <body style="font-family:Arial,sans-serif;padding:28px;line-height:1.5;">
          <h2 style="margin-top:0;">Clarifying Questions Before Kickoff</h2>
          ${summaryHtml}
          <p>Please share your thoughts on the following items so we can confirm scope:</p>
          <ul style="list-style:none;padding-left:0;">${itemsHtml}</ul>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    printWin.print();
  };

  const mailSubject = "Quick Clarifying Questions Before Project Kickoff";
  const mailtoHref = buildMailto(clientEmail, mailSubject, formattedClientMessage);
  const gmailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    clientEmail.trim()
  )}&su=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(
    formattedClientMessage
  )}`;

  return (
    <main className="min-h-screen bg-zinc-100 px-4 py-5 text-zinc-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1600px] space-y-5">
        <header className={scrollStyles.hero}>
          <BrandReveal />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border border-t-0 border-zinc-200/80 bg-white/80 px-5 py-3.5 sm:px-7">
            <div>
              <p className="max-w-xl text-xs leading-relaxed text-zinc-700">
                Turn rough client requests into a clear brief and questions worth asking.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setInputText(SAMPLE_CLIENT_REQUEST)}
                className="rounded-lg border border-zinc-300 bg-white/70 px-3 py-2 text-xs font-medium text-zinc-700 shadow-sm hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-700"
              >
                Load Sample Request
              </button>
              <button
                type="button"
                onClick={handleClearSession}
                disabled={loading}
                className="rounded-lg border border-zinc-300 bg-white/70 px-3 py-2 text-xs font-medium text-zinc-700 shadow-sm hover:border-red-300 hover:bg-red-50 hover:text-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-700"
              >
                Clear Session
              </button>
              <a href="#briefready-workspace" className={scrollStyles.jump}>
                Go to workspace
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 3.5v9m-3.5-3.5L8 12.5 11.5 9" />
                </svg>
              </a>
            </div>
          </div>
        </header>

        <div id="briefready-workspace" className={scrollStyles.sheet} role="region" aria-label="Client brief workspace" tabIndex={-1}>
          <div className={scrollStyles.workspaceBrand}>BriefReady</div>
        <div className="workspace-grid grid min-w-0 grid-cols-1 divide-y divide-zinc-900/20 rounded-2xl border border-zinc-900/25 bg-white/40 backdrop-blur-md lg:h-[calc(100dvh-13rem)] lg:min-h-[32rem] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <section className="flex min-w-0 flex-col gap-3 p-4 lg:h-full lg:min-h-0">
            <p className={scrollStyles.stageLabel}><span aria-hidden="true">01</span> Client input</p>
            <ClientInputThread thread={thread} />

            <form
              onSubmit={handleSubmitInput}
              className="scrollbar-subtle shrink-0 space-y-3 border-t border-zinc-900/20 pt-4 lg:max-h-[58%] lg:overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                    Add to thread
                  </p>
                  <h2 className="mt-1 text-sm font-semibold text-zinc-900">
                    Input Prompt
                  </h2>
                  <p className="mt-1 text-xs text-zinc-600">
                    Paste the initial request or add a{" "}
                    <code className="rounded bg-zinc-200 px-1 py-0.5 font-mono text-[11px] text-zinc-800">
                      /followup reply
                    </code>
                    .
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                    loading
                      ? "bg-amber-100 text-amber-800"
                      : "bg-zinc-200 text-zinc-600"
                  }`}
                >
                  {loading ? "Analyzing" : "Ready"}
                </span>
              </div>
              <textarea
                aria-describedby="analysis-privacy-note"
                rows={4}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  thread.length === 0
                    ? "Paste raw client WhatsApp message, email, or call note..."
                    : "Type /followup reply followed by the client's new message..."
                }
                className="control-field min-h-28 w-full resize-y p-3 text-sm placeholder:text-zinc-400"
              />
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs leading-relaxed text-red-800"
                >
                  {error}
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <p id="analysis-privacy-note" className="text-[11px] leading-relaxed text-zinc-600">
                  Analyze sends this thread to an AI provider. Remove passwords, personal details, and confidential client information.
                </p>
                <button
                  type="submit"
                  disabled={loading || !inputText.trim()}
                  className={"shrink-0 rounded-lg px-4 py-2.5 text-xs font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-40 "+scrollStyles.analyze}
                >
                  {loading ? "Analyzing..." : "Analyze Request"}
                </button>
              </div>
            </form>
          </section>

          <section className="flex min-w-0 flex-col gap-3 p-4 lg:h-full lg:min-h-0">
            <p className={scrollStyles.stageLabel}><span aria-hidden="true">02</span> Review scope</p>
            <div className="scrollbar-subtle min-h-0 space-y-4 overflow-y-auto lg:flex-[3] lg:pr-2">
              {review && <ConflictReview review={review} disabled={loading} onChoice={updateChoice} />}
              {analysis ? (
                <QuestionChecklist
                  questions={analysis.clarifying_questions}
                  riskNotes={[
                    ...analysis.unclear.map((item) => ({
                      id: item.id,
                      gap: item.phrase,
                      risk: item.future_developer_risk,
                    })),
                    ...analysis.missing.map((item) => ({
                      id: item.id,
                      gap: item.topic,
                      risk: item.future_developer_risk,
                    })),
                  ]}
                  onChange={(updatedQuestions) =>
                    setAnalysis({
                      ...analysis,
                      clarifying_questions: updatedQuestions,
                    })
                  }
                />
              ) : (
                <section className="glass-panel min-h-48 p-5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                    Top: Questions
                  </p>
                  <h2 className="mt-1 text-sm font-semibold text-zinc-900">
                    Client Questions Checklist
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                    Editable client questions and their internal risk notes
                    will appear here after analysis.
                  </p>
                </section>
              )}
            </div>
            <div className="scrollbar-subtle min-h-0 overflow-y-auto border-t border-zinc-900/20 pt-4 lg:flex-[2] lg:pr-2">
              {analysis ? (
                <FindingsPanel analysis={analysis} />
              ) : (
                <section className="min-h-36">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                    Bottom: Confirmed
                  </p>
                  <h2 className="mt-1 text-sm font-semibold text-zinc-900">
                    Confirmed Items
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                    Verified details and their exact source quotes will appear
                    here.
                  </p>
                </section>
              )}
            </div>
          </section>

          <section className="flex min-w-0 flex-col gap-3 p-4 lg:h-full lg:min-h-0">
            <p className={scrollStyles.stageLabel}><span aria-hidden="true">03</span> Client handoff</p>
            <section className="glass-panel scrollbar-subtle min-h-64 min-w-0 overflow-y-auto p-4 pb-6 sm:p-5 sm:pb-7 lg:min-h-0 lg:flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                Message preview
              </p>
              <h2 className="mt-1 text-sm font-semibold text-zinc-900">
                Client-Facing Message
              </h2>
              <div
                aria-live="polite"
                className="mt-4 min-h-40 whitespace-pre-wrap break-words rounded-xl border border-zinc-900/15 bg-white/80 p-4 text-sm leading-relaxed text-zinc-800 [overflow-wrap:anywhere]"
              >
                {formattedClientMessage ||
                  "The client-facing brief and selected questions will appear here."}
              </div>
            </section>

            <section className="scrollbar-subtle shrink-0 space-y-3 border-t border-zinc-900/20 pt-4 lg:max-h-[40%] lg:overflow-y-auto">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                  Share & Export
                </p>
                <h3 className="mt-1 text-xs font-semibold text-zinc-800">
                  Share clarifying questions
                </h3>
              </div>
              <label className="sr-only" htmlFor="client-email">
                Optional client email
              </label>
              <input
                id="client-email"
                type="email"
                value={clientEmail}
                onChange={(event) => setClientEmail(event.target.value)}
                placeholder="Optional client email for mail draft"
                className="control-field w-full px-3 py-2 text-xs placeholder:text-zinc-400"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={!canShare}
                  className="rounded-lg border border-zinc-300/80 bg-white/80 px-3 py-2.5 text-xs font-semibold text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-white active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Export PDF
                </button>
                <button
                  type="button"
                  onClick={handleCopyText}
                  disabled={!canShare}
                  aria-live="polite"
                  className={`rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-700 disabled:cursor-not-allowed disabled:opacity-40 ${
                    copiedText
                      ? "border-zinc-400 bg-zinc-100 text-zinc-900"
                      : "border-zinc-300/80 bg-white/80 text-zinc-700 hover:border-zinc-400 hover:bg-white"
                  }`}
                >
                  {copiedText ? "Copied!" : "Copy Text"}
                </button>
                <a
                  href={canShare ? mailtoHref : undefined}
                  aria-disabled={!canShare}
                  className={`rounded-lg border border-zinc-900 bg-zinc-900 px-3 py-2.5 text-center text-xs font-semibold text-white transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-700 ${
                    !canShare
                      ? "pointer-events-none opacity-40"
                      : "hover:bg-zinc-700"
                  }`}
                >
                  Open Mail Draft
                </a>
                <a
                  href={canShare ? gmailHref : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-disabled={!canShare}
                  className={`rounded-lg border border-zinc-900 bg-zinc-900 px-3 py-2.5 text-center text-xs font-semibold text-white transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-700 ${
                    !canShare
                      ? "pointer-events-none opacity-40"
                      : "hover:bg-zinc-700"
                  }`}
                >
                  Open in Gmail
                </a>
              </div>
            </section>
          </section>
        </div>
        </div>
      </div>
    </main>
  );
}