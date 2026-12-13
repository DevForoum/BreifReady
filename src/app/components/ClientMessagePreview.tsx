type ClientMessagePreviewProps = {
  message: string;
  announce?: boolean;
};

export function ClientMessagePreview({ message, announce = true }: ClientMessagePreviewProps) {
  return (
    <section className="glass-panel scrollbar-subtle min-h-64 min-w-0 overflow-y-auto p-4 pb-6 sm:p-5 sm:pb-7 lg:min-h-0 lg:flex-1">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
        Message preview
      </p>
      <h2 className="mt-1 text-sm font-semibold text-zinc-900">Client-Facing Message</h2>
      <div
        aria-live={announce ? "polite" : undefined}
        className="mt-4 min-h-40 whitespace-pre-wrap break-words rounded-xl border border-zinc-900/15 bg-white/80 p-4 text-sm leading-relaxed text-zinc-800 [overflow-wrap:anywhere]"
      >
        {message || "The client-facing brief and selected questions will appear here."}
      </div>
    </section>
  );
}
