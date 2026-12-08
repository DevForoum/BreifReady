import { NextRequest, NextResponse } from "next/server";
import {
  BriefAnalysis,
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

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];
const PROVIDER_TIMEOUT_MS = 20_000;

class ProviderRequestError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number
  ) {
    super(message);
  }
}

function getGeminiModels(): string[] {
  const primaryModel =
    process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODELS[0];
  return [...new Set([primaryModel, ...DEFAULT_GEMINI_MODELS])];
}

async function callGemini(
  apiKey: string,
  model: string,
  promptText: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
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
  } catch {
    throw new ProviderRequestError("Gemini request failed.", true);
  }

  if (!res.ok) {
    throw new ProviderRequestError(
      "Gemini returned an unsuccessful response.",
      RETRYABLE_STATUS_CODES.has(res.status),
      res.status
    );
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string" || !text.trim()) {
    throw new ProviderRequestError("Gemini returned an empty response.", true);
  }
  return text;
}

async function callGeminiChain(
  apiKeys: string[],
  models: string[],
  promptText: string
): Promise<string> {
  let lastError: ProviderRequestError | undefined;

  for (const apiKey of apiKeys) {
    for (const model of models) {
      try {
        return await callGemini(apiKey, model, promptText);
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
  promptText: string
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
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
    });
  } catch {
    throw new ProviderRequestError("Fallback provider request failed.", true);
  }

  if (!res.ok) {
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

    let rawJsonText: string;
    try {
      rawJsonText = await callGeminiChain(
        geminiKeys,
        getGeminiModels(),
        formattedThread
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
        rawJsonText = await callFallbackEndpoint(
          fallbackKey!,
          fallbackBaseUrl!,
          fallbackModel!,
          formattedThread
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

    let verified: BriefAnalysis;
    try {
      const parsedJson: unknown = JSON.parse(rawJsonText);
      const validated = BriefAnalysisSchema.parse(parsedJson);
      verified = verifyConfirmedQuotes(validated, formattedThread);
    } catch {
      console.error("BriefReady AI response failed validation.");
      return NextResponse.json(
        { error: "The AI response could not be validated. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ analysis: verified });
  } catch {
    console.error("BriefReady analysis request failed.");
    return NextResponse.json(
      { error: "Unable to analyze the request. Please try again." },
      { status: 500 }
    );
  }
}