import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  BriefAnalysis,
  BriefAnalysisSchema,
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
    "shifted_or_conflicts": [{ "area": "", "previous_value": "", "new_value": "", "impact_note": "", "previous_quote": "", "new_quote": "", "category": "deliverable|feature|timeline|constraint|responsibility" }],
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
- For follow-ups, confirmed is the full current snapshot: keep quote-backed requirements from earlier messages unless they were changed or withdrawn. Use followup_delta for what is new or changed.
- Keep one confirmed row per distinct fact. Reuse prior wording when nothing materially changed; do not repeat several existing facts as one new combined row.
- Use the same area label on every turn for the same decision (e.g. Budget or Launch date). A previously tentative option becoming approved is newly confirmed, not a conflict. Only a change to previously agreed scope or a reversal of an explicit exclusion is a conflict.
- Every "confirmed.source_quote" must be an exact substring copied from the client messages.
- Flag vague buzzwords ("modern", "fast", "simple", "ASAP", "clean") under "unclear".
- For every "unclear" and "missing" item, "future_developer_risk" must predict the concrete consequence for the developer later if left unresolved (e.g., unpaid rework, payment gateway/architecture changes, missed deadlines).
- For followup_delta, compare only the latest reply with all earlier messages. Return every contradiction or material scope change separately, including newly proposed scope after an explicit exclusion. Do not report ordinary answers to previously open questions as conflicts. Use a stable area label (such as Launch date, Payment gateway, Admin panel). Copy quotes verbatim from the relevant earlier and latest client messages. Keep value text short and present in its quote; use an empty quote for unavailable evidence. Separate actually new confirmations from tentative or changed terms.`;

const AnalyzeRequestSchema = z.object({
  thread: z.array(z.object({
    id: z.string().min(1),
    kind: z.enum(["initial", "followup"]),
    raw_text: z.string().refine((value) => value.trim().length > 0),
    created_at: z.string(),
  })).min(1).refine((thread) =>
    thread[0]?.kind === "initial" && thread.slice(1).every(({ kind }) => kind === "followup")
  ),
});

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];
const PROVIDER_TIMEOUT_MS = 10_000;
const OVERALL_PROVIDER_BUDGET_MS = 45_000;
const FALLBACK_RESERVE_MS = 12_000;

class ProviderRequestError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number
  ) {
    super(message);
  }
}

function parseProviderAnalysis(text: string, retryable: boolean): BriefAnalysis {
  try {
    return BriefAnalysisSchema.parse(JSON.parse(text));
  } catch {
    throw new ProviderRequestError("AI provider returned an invalid analysis.", retryable, 502);
  }
}

function getAttemptSignal(deadline: number): AbortSignal {
  const remainingMs = deadline - Date.now();
  if (remainingMs <= 0) {
    throw new ProviderRequestError(
      "Provider request budget exhausted.",
      true,
      504
    );
  }
  return AbortSignal.timeout(Math.min(PROVIDER_TIMEOUT_MS, remainingMs));
}

function isModelSpecificFailure(status: number, body: string): boolean {
  return (
    status === 404 ||
    (status === 400 &&
      /(?:MODEL_NOT_FOUND|\bmodels?\b[\s\S]{0,120}\b(?:not found|does not exist|not supported|unavailable)\b)/i.test(
        body
      ))
  );
}

function getGeminiModels(): string[] {
  const primaryModel =
    process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODELS[0];
  return [...new Set([primaryModel, ...DEFAULT_GEMINI_MODELS])];
}

async function callGemini(
  apiKey: string,
  model: string,
  promptText: string,
  deadline: number
): Promise<BriefAnalysis> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      cache: "no-store",
      signal: getAttemptSignal(deadline),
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
      const errorBody = await res.text();
      const modelSpecific = isModelSpecificFailure(res.status, errorBody);
      throw new ProviderRequestError(
        "Gemini returned an unsuccessful response.",
        RETRYABLE_STATUS_CODES.has(res.status) || modelSpecific,
        res.status
      );
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== "string" || !text.trim()) {
      throw new ProviderRequestError("Gemini returned an empty response.", true);
    }
    return parseProviderAnalysis(text, true);
  } catch (error) {
    if (error instanceof ProviderRequestError) throw error;
    throw new ProviderRequestError("Gemini request failed.", true);
  }
}

async function callGeminiChain(
  apiKeys: string[],
  models: string[],
  promptText: string,
  deadline: number
): Promise<BriefAnalysis> {
  let lastError: ProviderRequestError | undefined;

  for (const apiKey of apiKeys) {
    for (const model of models) {
      try {
        return await callGemini(apiKey, model, promptText, deadline);
      } catch (error) {
        if (!(error instanceof ProviderRequestError)) throw error;
        lastError = error;
        if (!error.retryable) break;
      }
    }
  }

  throw (
    lastError ??
    new ProviderRequestError("No Gemini provider is configured.", false)
  );
}

async function callFallbackEndpoint(
  apiKey: string,
  baseUrl: string,
  model: string,
  promptText: string,
  deadline: number
): Promise<BriefAnalysis> {
  try {
    const res = await fetch(
      `${baseUrl.replace(/\/+$/, "")}/chat/completions`,
      {
        method: "POST",
        cache: "no-store",
        signal: getAttemptSignal(deadline),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: promptText },
          ],
          response_format: { type: "json_object" },
          temperature: 0.2,
        }),
      }
    );

    if (!res.ok) {
      await res.text();
      throw new ProviderRequestError(
        "Fallback provider returned an unsuccessful response.",
        RETRYABLE_STATUS_CODES.has(res.status),
        res.status
      );
    }

    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      throw new ProviderRequestError(
        "Fallback provider returned an empty response.",
        false
      );
    }
    return parseProviderAnalysis(text, false);
  } catch (error) {
    if (error instanceof ProviderRequestError) throw error;
    throw new ProviderRequestError("Fallback provider request failed.", true);
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = AnalyzeRequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid initial client request and non-empty follow-up messages." },
        { status: 400 }
      );
    }
    const { thread } = parsed.data;

    const geminiKeys = [
      process.env.GEMINI_API_KEY,
      process.env.GEMINI_FALLBACK_API_KEY,
    ].filter((key): key is string => Boolean(key?.trim()));
    const fallbackKey = process.env.FALLBACK_LLM_API_KEY?.trim();
    const fallbackBaseUrl = process.env.FALLBACK_LLM_BASE_URL?.trim();
    const fallbackModel = process.env.FALLBACK_LLM_MODEL?.trim();
    const hasFallbackEndpoint = Boolean(
      fallbackKey && fallbackBaseUrl && fallbackModel
    );

    if (geminiKeys.length === 0 && !hasFallbackEndpoint) {
      return NextResponse.json(
        {
          error:
            "Configure a Gemini API key or a complete fallback provider in .env.local.",
        },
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

    const overallDeadline = Date.now() + OVERALL_PROVIDER_BUDGET_MS;
    const geminiDeadline = overallDeadline - FALLBACK_RESERVE_MS;
    let analysis: BriefAnalysis;
    try {
      analysis = await callGeminiChain(
        geminiKeys,
        getGeminiModels(),
        formattedThread,
        geminiDeadline
      );
    } catch (geminiError) {
      if (!hasFallbackEndpoint) {
        console.error("BriefReady Gemini model chain exhausted.");
        return NextResponse.json(
          {
            error:
              "All Gemini models are temporarily unavailable. Please try again shortly.",
          },
          { status: 503 }
        );
      }
      try {
        analysis = await callFallbackEndpoint(
          fallbackKey!,
          fallbackBaseUrl!,
          fallbackModel!,
          formattedThread,
          overallDeadline
        );
      } catch {
        console.error(
          "BriefReady provider fallback chain exhausted.",
          geminiError instanceof ProviderRequestError
            ? { geminiStatus: geminiError.status }
            : undefined
        );
        return NextResponse.json(
          {
            error:
              "All configured AI providers are temporarily unavailable. Please try again shortly.",
          },
          { status: 503 }
        );
      }
    }

    const verified = verifyConfirmedQuotes(analysis, thread.map((message) => message.raw_text));
    return NextResponse.json({ analysis: verified });
  } catch {
    console.error("BriefReady analysis request failed.");
    return NextResponse.json(
      { error: "Unable to analyze the request. Please try again." },
      { status: 500 }
    );
  }
}