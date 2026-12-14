# BriefReady

BriefReady turns messy client messages into a quote-backed project brief and a short list of questions to resolve before kickoff. It separates what the client confirmed from what is unclear or missing, and keeps internal developer-risk notes out of client exports.

**[Open the live demo](https://breif-ready-six.vercel.app/)** · CodeAstra India 2026, Round 3 · Team Astra Rogue · Patil Atharva Satappa, DBIT Mumbai

## Try the Round 3 workflow

1. Open the demo and choose **Load Sample Request**, then **Analyze Request**. You can also paste your own synthetic or anonymized client message.
2. To try a conflict, start a clean session and analyze this initial message: `Build an online store with Stripe for payments. The launch deadline is January 15.`
3. Paste `Switch from Stripe to Razorpay. Move the launch deadline from January 15 to February 1.` in the same input box and choose **Analyze Reply**. No command is needed.
4. Review the old and new values and their source quotes. Keep the original, accept the change, or ask for clarification. Unresolved conflicts cannot be shared as confirmed.
5. Select and edit the questions you want to send. Check the client-facing preview, then use **Copy Text**, **Export PDF**, **Open Mail Draft**, or **Open in Gmail**. No email is sent automatically.

## Run locally

Use **Node.js 26 and npm**. Creating a brief requires a configured AI provider; automated tests do not.

```bash
git clone https://github.com/DevForoum/BreifReady.git
cd BreifReady
npm ci
```

Create `.env.local` in the project root and set a server-side Gemini key:

```dotenv
GEMINI_API_KEY=your_gemini_key
```

| Optional variable | Purpose |
| --- | --- |
| `GEMINI_MODEL` | Override the primary Gemini model. |
| `GEMINI_FALLBACK_API_KEY` | Use a second Gemini key when configured. |
| `FALLBACK_LLM_API_KEY` | Credential for the OpenAI-compatible fallback. |
| `FALLBACK_LLM_BASE_URL` | Fallback API base URL, such as a provider's `/v1` URL. Do not append `/chat/completions`. |
| `FALLBACK_LLM_MODEL` | Model ID enabled for that fallback key. |

Set all three `FALLBACK_LLM_*` values to enable the independent fallback. Never commit `.env.local` or expose keys through `NEXT_PUBLIC_*` variables. For a Vercel deployment, set the same variables in **Project Settings → Environment Variables** and redeploy.

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For a production build, run `npm run build` and then `npm start`.

## Architecture

- **Workspace:** Next.js App Router, React, TypeScript, and Tailwind CSS. The three columns keep the client thread, scope review, and client handoff visible together on desktop.
- **Analysis:** `src/app/api/analyze/route.ts` validates the thread, calls Gemini or the configured fallback, and validates the response with Zod. The server verifies each claimed source quote against the original messages before marking a requirement confirmed.
- **Review and handoff:** `src/app/lib/conflictReview.ts` tracks follow-up decisions. The client formats the reviewed brief and selected questions for copy, print-to-PDF, and email drafts.

## Round 3 improvements

| Round 2 commitment | What changed in Round 3 |
| --- | --- |
| Multi-turn delta tracking and conflict resolution | Compare previous and proposed values with evidence, record a decision, and hold client sharing while conflicts are unresolved. |
| Client handoff | Export selected, edited questions without internal risk notes. Verify browser Gmail and desktop mail drafts without requiring OAuth. |
| Resilience | Add repeatable tests for messy inputs, unsupported quotes, conflicting follow-ups, malformed responses, rate limits, timeouts, and provider fallback. |

## Testing

```bash
npm test
npm run lint
npm run build
```

The regression suite uses simulated provider responses, so it runs without API keys. For a manual release check, run the conflict demo above, refresh the same tab to confirm the draft persists, open a separate fresh tab to confirm it starts empty, and use **Clear Session** to verify the draft and recipient are cleared. Check the exported PDF and mail drafts before sending anything.

## Privacy

The current draft is saved in the active tab so an accidental refresh does not lose it. A separate fresh tab starts empty. Use **Clear Session** before leaving a shared device. This clears the browser copy, not data already sent to an AI provider or saved through an export.

**Analyze Request** sends the pasted thread to Gemini and, if used, the configured fallback provider. Do not paste passwords, personal details, or confidential client information. The optional recipient entered in the email field is not included in the analysis request. For sensitive handoffs, prefer copying approved text into a draft yourself; the Gmail shortcut includes draft content in its compose link.

## Roadmap

After Round 3: add domain presets and dependency checklists, improve project history with explicit retention controls, and add production safeguards for the public analysis endpoint. These are not part of the Round 3 submission.
