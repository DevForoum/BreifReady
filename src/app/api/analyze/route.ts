import { NextRequest, NextResponse } from "next/server";
import {
  BriefAnalysisSchema,
  ClientThreadMessage,
} from "@/app/lib/schemas";
import { verifyConfirmedQuotes } from "@/app/lib/quoteVerifier";

const SYSTEM_PROMPT = `You are BriefReady, a strict pre-kickoff requirement auditor.
Analyze client messages and return ONLY valid JSON matching this exact shape:
{
  "confirmed": [{ "id": "c1", "requirement": "", "category": "deliverable|feature|timeline|constraint|responsibility", "source_quote": "", "quote_verified": true }],
  "unclear": [{ "id": "u1", "phrase": "", "source_quote": "", "reason_unclear": "", "future_developer_risk": "", "internal_only": true }],
  "missing": [{ "id": "m1", "topic": "", "why_needed": "", "future_developer_risk": "", "internal_only": true }],
  "clarifying_questions": [{ "id": "q1", "priority": "high|medium|low", "question": "", "linked_gap": "", "selected": true }],
  "followup_delta": null | {
    "newly_confirmed": [],
    "shifted_or_conflicts": [{ "area": "", "previous_value": "", "new_value": "", "impact_note": "" }],
    "remains_tbd": []
  },
  "draft_brief": {
    "project_summary": "",
    "confirmed_deliverables": [],
    "confirmed_constraints_and_dates": [],
    "to_be_confirmed": []
  }
}
Rules:
- Never guess or invent requirements not stated in the text.
- Every "confirmed.source_quote" must be an exact substring copied from the client messages.
- Flag vague buzzwords ("modern", "fast", "simple", "ASAP", "clean") under "unclear".
- For every "unclear" and "missing" item, "future_developer_risk" must predict the concrete consequence for the developer later if left unresolved (e.g., unpaid rework, payment gateway/architecture changes, missed deadlines).
- If there are follow-up messages, populate "followup_delta" comparing new replies against the initial request.`;

async function callGemini(apiKey: string, promptText: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: promptText }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty response from Gemini");
  return text;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const thread: ClientThreadMessage[] = Array.isArray(body?.thread) ? body.thread : [];

    if (thread.length === 0 || !thread[0]?.raw_text?.trim()) {
      return NextResponse.json(
        { error: "Please provide an initial client request before analyzing." },
        { status: 400 }
      );
    }

    const primaryKey = process.env.GEMINI_API_KEY;
    const backupKey = process.env.GEMINI_FALLBACK_API_KEY;

    if (!primaryKey && !backupKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured in .env.local." },
        { status: 500 }
      );
    }

    const formattedThread = thread
      .map((m, idx) =>
        m.kind === "initial"
          ? `[INITIAL CLIENT REQUEST]\n${m.raw_text}`
          : `[FOLLOW-UP REPLY #${idx}]\n${m.raw_text}`
      )
      .join("\n\n");

    let rawJsonText = "";
    try {
      rawJsonText = await callGemini(primaryKey!, formattedThread);
    } catch (primaryErr) {
      if (!backupKey) throw primaryErr;
      rawJsonText = await callGemini(backupKey, formattedThread);
    }

    const parsedJson = JSON.parse(rawJsonText);
    const validated = BriefAnalysisSchema.parse(parsedJson);
    const verified = verifyConfirmedQuotes(validated, formattedThread);

    return NextResponse.json({ analysis: verified });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected analysis error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}