"use client";

import { ClientThreadMessage } from "@/app/lib/schemas";

interface ClientInputThreadProps {
  thread: ClientThreadMessage[];
}

export function ClientInputThread({ thread }: ClientInputThreadProps) {
  const orderedThread = [...thread].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "initial" ? -1 : 1;
    return Date.parse(a.created_at) - Date.parse(b.created_at);
  });

  return (
    <section className="glass-panel scrollbar-subtle min-h-64 min-w-0 overflow-y-auto p-4 pb-6 sm:p-5 sm:pb-7 lg:min-h-0 lg:flex-1">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Conversation
          </p>
          <h2 className="mt-1 text-sm font-semibold text-zinc-900">
            Client Input Thread
          </h2>
          <p className="mt-1 text-xs text-zinc-600">
            Initial request first, then each follow-up reply in order.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-zinc-200 px-2.5 py-1 text-[10px] font-semibold text-zinc-600">
          {thread.length} {thread.length === 1 ? "message" : "messages"}
        </span>
      </div>

      {thread.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white/50 p-4 text-xs leading-relaxed text-zinc-500">
          No client messages yet. Paste an initial request below, or type{" "}
          <code className="rounded bg-zinc-200 px-1 py-0.5 font-mono text-[11px] text-zinc-700">
            /followup reply ...
          </code>{" "}
          for updates.
        </p>
      ) : (
        <div className="space-y-3 pr-1">
          {orderedThread.map((msg, index) => (
            <div
              key={msg.id}
              className={`relative rounded-xl border p-3 text-sm transition-colors ${
                msg.kind === "initial"
                  ? "border-zinc-300/80 bg-white/85 shadow-sm hover:border-zinc-400/80"
                  : "border-red-200 bg-red-50/60 hover:border-red-300"
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-xs">
                <span className="font-semibold text-zinc-800">
                  {msg.kind === "initial"
                    ? "Initial Client Request"
                    : `Follow-Up Reply #${
                        orderedThread
                          .slice(0, index)
                          .filter((priorMessage) => priorMessage.kind === "followup")
                          .length + 1
                      }`}
                </span>
                <span className="text-[10px] text-zinc-500">
                  {msg.created_at}
                </span>
              </div>
              <p className="whitespace-pre-wrap break-words leading-relaxed text-zinc-700">
                {msg.raw_text}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}