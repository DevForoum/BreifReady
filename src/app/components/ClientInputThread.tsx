"use client";

import { ClientThreadMessage } from "@/app/lib/schemas";

interface ClientInputThreadProps {
  thread: ClientThreadMessage[];
  onClearThread: () => void;
}

export function ClientInputThread({
  thread,
  onClearThread,
}: ClientInputThreadProps) {
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Client Input Thread
          </h2>
          <p className="text-xs text-zinc-400">
            Initial request first, followed by stacked /followup reply updates.
          </p>
        </div>
        {thread.length > 0 && (
          <button
            type="button"
            onClick={onClearThread}
            className="rounded border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Clear Session
          </button>
        )}
      </div>

      {thread.length === 0 ? (
        <p className="rounded border border-dashed border-zinc-800 p-4 text-xs text-zinc-500">
          No client messages yet. Paste an initial request below, or type{" "}
          <code className="text-zinc-300">/followup reply ...</code> for updates.
        </p>
      ) : (
        <div className="space-y-2.5">
          {thread.map((msg, index) => (
            <div
              key={msg.id}
              className={`rounded-md border p-3 text-sm ${
                msg.kind === "initial"
                  ? "border-sky-800/60 bg-sky-950/20"
                  : "border-amber-800/50 bg-amber-950/15"
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">
                  {msg.kind === "initial"
                    ? "Initial Client Request"
                    : `Follow-Up Reply #${index}`}
                </span>
                <span className="text-zinc-400">{msg.created_at}</span>
              </div>
              <p className="whitespace-pre-wrap text-zinc-200">{msg.raw_text}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}