import { hasOpenConflicts } from "@/app/lib/conflictReview";
import type { ConflictChoice, Review } from "@/app/lib/conflictReview";

const status = {
  pending: "Needs your decision",
  keep: "Kept previous",
  accept: "Accepted change",
  clarify: "Awaiting clarification",
  superseded: "Superseded by a newer reply",
};

const actions = [
  ["keep", "Keep previous"],
  ["accept", "Accept change"],
  ["clarify", "Ask client"],
] as const;

export function ConflictReview({ review, disabled, onChoice }: {
  review: Review;
  disabled: boolean;
  onChoice: (id: string, choice: ConflictChoice) => void;
}) {
  const delta = review.proposal.followup_delta;
  if (!review.conflicts.length && !delta) return null;
  return (
    <section aria-label="Follow-up changes" className="glass-panel min-w-0 space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold text-zinc-900">Follow-up changes</h2>
        {hasOpenConflicts(review) && (
          <p role="status" className="mt-1 text-xs text-amber-900">
            The previous brief is still in place. Sharing is paused until these changes are reviewed.
          </p>
        )}
      </div>
      {[...review.conflicts].reverse().map((item) => (
        <article key={item.id} className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs">
          <p className="font-semibold text-zinc-900">{item.area} · {status[item.choice]}</p>
          <div className="grid grid-cols-2 gap-2 [overflow-wrap:anywhere]">
            {[
              ["Previous", item.previous_value, item.previous_quote],
              ["Proposed", item.new_value, item.new_quote],
            ].map(([label, value, quote]) => (
              <div key={label} className="rounded-md bg-white p-2">
                <p className="font-semibold text-zinc-700">{label}</p>
                <p>{value || "Not previously agreed"}</p>
                <p className="mt-1 italic text-zinc-600">{quote ? "“" + quote + "”" : "No verified source quote"}</p>
              </div>
            ))}
          </div>
          {item.impact_note && <p className="text-zinc-700">{item.impact_note}</p>}
          {item.choice === "clarify" && (
            <p>Ask the client to confirm {item.area.toLowerCase()}, then paste their reply into the thread.</p>
          )}
          {item.choice !== "superseded" && item.choice !== "keep" && item.choice !== "accept" && (
            <div className="flex flex-wrap gap-2">
              {actions.map(([choice, label]) => (
                <button key={choice} type="button" aria-pressed={item.choice === choice}
                  disabled={disabled || (choice === "accept" && !item.new_quote)}
                  className="rounded-md border border-zinc-300 bg-white px-2 py-1 font-medium hover:border-zinc-600 focus-visible:outline-2 disabled:opacity-40"
                  onClick={() => onChoice(item.id, choice)}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </article>
      ))}
      {delta && !hasOpenConflicts(review) && ([["Newly confirmed", delta.newly_confirmed], ["Still to confirm", delta.remains_tbd]] as const).map(([title, items]) =>
        items.length > 0 && (
          <div key={title} className="text-xs">
            <h3 className="font-semibold">{title}</h3>
            <ul className="list-disc space-y-1 pl-4">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </div>
        )
      )}
    </section>
  );
}
