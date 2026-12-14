import { useEffect, useRef } from "react";
import { ClientInputThread } from "./ClientInputThread";
import { ClientMessagePreview } from "./ClientMessagePreview";
import { QuestionChecklist } from "./QuestionChecklist";
import type { ClarifyingQuestion, ClientThreadMessage } from "../lib/schemas";
import styles from "./WorkspaceGuide.module.css";

const thread: ClientThreadMessage[] = [
  {
    id: "guide-bakery-request",
    kind: "initial",
    created_at: "2026-12-13",
    raw_text: "Hey! Need a bakery site for pickup orders. Can we launch in February?",
  },
];

const questions: ClarifyingQuestion[] = [
  { id: "guide-pickup", priority: "high", linked_gap: "Pickup", selected: true, question: "Which days and times can customers collect orders?" },
  { id: "guide-menu", priority: "medium", linked_gap: "Menu", selected: false, question: "Who will provide product photos?" },
];

const sampleMessage = "Project Summary\n• Bakery ordering site for pickup\n\nQuestion for you\n1. Which days and times can customers collect orders?";

const steps = [
  {
    label: "Client Input",
    headline: "Start with the client’s own words.",
    note: "Paste their request as-is. Add their replies here later.",
    visual: <ClientInputThread thread={thread} />,
    curve: "M 174 163 C 140 197 81 204 60 176 C 43 153 60 136 78 148 C 97 163 61 197 34 164 C 12 133 19 72 34 30",
    head: "M 23 38 L 34 30 L 38 43",
  },
  {
    label: "Review Scope",
    headline: "Choose what to ask.",
    note: "Only checked questions go into the client message.",
    visual: <QuestionChecklist questions={questions} riskNotes={[]} onChange={() => {}} />,
    curve: "M 175 164 C 144 191 93 207 74 185 C 55 161 89 146 85 171 C 79 198 29 195 19 170 C 5 136 23 67 36 24",
    head: "M 25 33 L 36 24 L 40 38",
  },
  {
    label: "Client Handoff",
    headline: "See what the client will get.",
    note: "Review the brief and your selected questions before sharing.",
    visual: <ClientMessagePreview message={sampleMessage} announce={false} />,
    curve: "M 176 165 C 147 195 87 203 65 178 C 45 155 64 138 81 152 C 97 168 69 192 45 176 C 22 158 19 103 35 76",
    head: "M 24 84 L 35 76 L 39 89",
  },
];

export function WorkspaceGuide() {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list || !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const captions = Array.from(list.querySelectorAll<HTMLElement>("figcaption"));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.intersectionRatio < 0.2) continue;
        const caption = entry.target as HTMLElement;
        caption.dataset.arrow = "draw";
        observer.unobserve(caption);
      }
    }, { threshold: 0.2 });

    for (const caption of captions) {
      caption.dataset.arrow = "ready";
      observer.observe(caption);
    }

    return () => {
      observer.disconnect();
      for (const caption of captions) delete caption.dataset.arrow;
    };
  }, []);

  return (
    <section aria-labelledby="workspace-guide-title" className={styles.guide}>
      <div className={styles.heading}>
        <h2 id="workspace-guide-title">How it works</h2>
        <p>One example: a bakery taking orders for pickup.</p>
      </div>
      <ol ref={listRef} className={styles.steps}>
        {steps.map(({ label, headline, note, visual, curve, head }, index) => (
          <li key={label}>
            <figure className={styles.figure}>
              <div className={styles.label}><span>0{index + 1}</span>{label}</div>
              <div className={styles.snapshot} inert aria-hidden="true">{visual}</div>
              <figcaption className={styles.caption}>
                <svg className={styles.annotation} viewBox="0 0 190 211" fill="none" aria-hidden="true">
                  <path className={styles.arrowLine} pathLength={1} d={curve} stroke="#fffaf9" strokeWidth="7" strokeLinecap="round" />
                  <path className={styles.arrowLine} pathLength={1} d={curve} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                  <path className={styles.arrowHead} d={head} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div className={styles.note}>
                  <strong>{headline}</strong>
                  <p>{note}</p>
                </div>
              </figcaption>
            </figure>
          </li>
        ))}
      </ol>
    </section>
  );
}
