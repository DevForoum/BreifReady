"use client";

import { useEffect, useState } from "react";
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
import { EditableBriefPanel } from "@/app/components/EditableBriefPanel";
import { QuestionChecklist } from "@/app/components/QuestionChecklist";

const STORAGE_KEY = "briefready_session_v1";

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
} {
  return (
    isRecord(value) &&
    Array.isArray(value.thread) &&
    value.thread.every(isClientThreadMessage) &&
    (value.analysis === null ||
      BriefAnalysisSchema.safeParse(value.analysis).success) &&
    (value.brief === null || EditableBriefSchema.safeParse(value.brief).success)
  );
}

export default function HomePage() {
  const [inputText, setInputText] = useState("");
  const [thread, setThread] = useState<ClientThreadMessage[]>([]);
  const [analysis, setAnalysis] = useState<BriefAnalysis | null>(null);
  const [brief, setBrief] = useState<EditableBrief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (!isStoredSession(parsed)) {
            throw new Error("The saved session has an invalid format.");
          }
          setThread(parsed.thread);
          setAnalysis(parsed.analysis);
          setBrief(parsed.brief);
        }
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? `Unable to load the saved session: ${loadError.message}`
            : "Unable to load the saved session."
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
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ thread, analysis, brief })
        );
      }
    } catch (saveError) {
      timeout = window.setTimeout(() => {
        setError(
          saveError instanceof Error
            ? `Unable to save the session: ${saveError.message}`
            : "Unable to save the session."
        );
      }, 0);
    }

    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [sessionLoaded, thread, analysis, brief]);

  const runAnalysis = async (nextThread: ClientThreadMessage[]) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread: nextThread }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to analyze client message.");
      }
      setAnalysis(data.analysis);
      setBrief(data.analysis.draft_brief);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || loading) return;

    const hasInitial = thread.some((m) => m.kind === "initial");
    const parsed = parseInputMessage(inputText, hasInitial);
    if (!parsed.cleanedText) return;
    if (parsed.kind === "followup" && !hasInitial) {
      setError("Submit an initial client request before adding a follow-up.");
      return;
    }

    const newMsg = createThreadMessage(parsed.kind, parsed.cleanedText);
    const nextThread = [...thread, newMsg];

    setThread(nextThread);
    setInputText("");
    setError(null);
    await runAnalysis(nextThread);
  };

  const handleClearSession = () => {
    setInputText("");
    setThread([]);
    setAnalysis(null);
    setBrief(null);
    setError(null);
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">BriefReady</h1>
            <p className="text-xs text-zinc-400">
              Turn vague client requests into quote-grounded briefs, developer
              risk notes, and client questions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInputText(SAMPLE_CLIENT_REQUEST)}
            className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            Load Sample Request
          </button>
        </header>

        <form
          onSubmit={handleSubmitInput}
          className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 space-y-3"
        >
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              Paste initial request, or start with{" "}
              <code className="text-amber-300">/followup reply</code> for
              updates
            </span>
            <span>{loading ? "Analyzing..." : "Ready"}</span>
          </div>
          <textarea
            rows={3}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              thread.length === 0
                ? "Paste raw client WhatsApp message, email, or call note..."
                : "Type /followup reply followed by the client's new message..."
            }
            className="w-full rounded border border-zinc-700 bg-zinc-950 p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading || !inputText.trim()}
              className="rounded bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-40"
            >
              {loading ? "Analyzing..." : "Analyze Request"}
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded border border-rose-800 bg-rose-950/40 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Left Column: Client Thread + Findings */}
          <div className="space-y-4">
            <ClientInputThread
              thread={thread}
              onClearThread={handleClearSession}
            />
            {analysis && <FindingsPanel analysis={analysis} />}
          </div>

          {/* Right Column: Editable Brief + Question Checklist */}
          <div className="space-y-4">
            {brief && (
              <EditableBriefPanel brief={brief} onChange={setBrief} />
            )}
            {analysis && (
              <QuestionChecklist
                questions={analysis.clarifying_questions}
                onChange={(updatedQuestions) =>
                  setAnalysis({
                    ...analysis,
                    clarifying_questions: updatedQuestions,
                  })
                }
              />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}