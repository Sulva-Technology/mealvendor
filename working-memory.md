# Working Memory

## Problem Summary
- Add an OpenRouter-powered vendor assistant that turns plain-language menu, price, and inventory requests into reviewable proposals, available globally as a floating chat launcher.
- Vendor signup and admin-issued owner/staff invite acceptance share an email confirmation step. Older single-use links can report an expired token after redemption.

## Product Goal
- Vendors can safely prepare menu, price, and inventory changes in plain language, then explicitly apply each action.
- The assistant must suit sellers with little technical experience: few buttons, familiar language, one follow-up question, and one visible confirmation at a time.

## Stack And Runtime Assumptions
- Next.js App Router, TypeScript, React Query.
- Vendor API uses JWT bearer auth through `fetchApi`.
- OpenRouter is called only from a Next.js server route using a server-only API key.

## Confirmed Facts
- Existing client APIs cover menu create/update/activate/deactivate and inventory set/adjust.
- `POST /api/ai/vendor-assistant` validates a bounded context and validates the model output before returning it to the browser.
- The assistant only generates proposals; existing authenticated vendor APIs perform mutations after the vendor clicks Yes, save.
- The page and launcher share VendorAssistantConversation. The launcher preserves its draft, conversation and temporary undo while closed; it loads context only after first opening.
- Browser speech recognition is optional (en-NG); typing is always supported. Spoken input is reviewed before sending. Other speech languages have not been validated.
- No stock-creation API exists in this client; missing stock still requires setup on the Stock page.
- Vendor confirmation emails open the portal callback and wait for a button click before the backend redeems the signup token. The callback also supports existing implicit redirects.

## Unknowns
- An OpenRouter key and supported model must be configured at deployment time.
- No OpenRouter key is configured in local .env.local; actual free-model language accuracy and availability could not be tested here.

## Active Files
- `src/app/api/ai/vendor-assistant/route.ts`
- `src/app/(dashboard)/assistant/page.tsx`
- `src/components/shared/FloatingVendorAssistant.tsx`
- `src/components/shared/VendorAppShell.tsx`
- `src/config/navigation.ts`
- `.env.example`
- `src/lib/ai/vendor-assistant-prompt.ts`
- `src/lib/hooks/useVoiceInput.ts`
- `src/app/api/ai/vendor-assistant/__tests__/free-conversation.test.ts`
- `src/components/shared/Modal.tsx`
- `src/config/tutorials.ts`

## Decisions
- Keep the OpenRouter key server-only; no `NEXT_PUBLIC_` prefix.
- Treat model output as untrusted: parse/validate it with Zod and never perform automatic mutations.
- Send only the current menu, inventory, categories, and unit types necessary to map natural language to existing IDs.
- Mount the launcher in the dashboard shell and fetch assistant context only after the vendor opens it.
- Only openrouter/free or an explicitly pinned model ending in :free is accepted. Paid configuration is rejected before making a provider call. No paid fallback or automatic retries.
- Use an explicit compact proposal contract, up to eight bounded history messages, 1600 output tokens, and a 25-second provider timeout. The prompt asks one question at a time and uses a sole matching stock period without another question.
- Clarifications with assumptions never return executable proposals. Corrections disable the pending confirmation until sent. Save operations are guarded against concurrent clicks.
- Restock-like-last-week and recent best-seller shortcuts remain accessible through words, without extra controls/model calls.

## API Contracts
- `POST /api/auth/confirm-email` forwards `{ tokenHash }` to backend `/auth/vendor/confirm-email` and stores the vendor session in HTTP-only cookies. A used or expired token returns HTTP 410.
- `POST /api/ai/vendor-assistant`
- Request: `{ command, history?: [{ role: 'user' | 'assistant', content }], context: { date, menuItems, inventory, categories, unitTypes } }`; history defaults to [] for existing callers, max 8 messages / 1500 characters each. One-character quantity replies are accepted.
- Response: `{ summary, assumptions, proposals }` where every proposal matches a supported vendor mutation.

## Remaining Risks
- The assistant uses client-provided snapshots for planning; actual mutation authorization and concurrency remain enforced by existing backend APIs.
- Free model availability and quotas apply. Prompt instructions for Pidgin, typos, bundle prices, and sold-out intent need real-model evaluation with a configured free provider.
- Best-seller results retain the existing cap of 60 orders per day across seven days, now disclosed in the reply. Undo is temporary; menu detail edits have no automatic undo, and undoing item creation hides the item.
- The hosted Supabase Confirm signup template must be updated after the portal and backend are deployed. Confirm the owner and staff flows with new emails in the target environment.

## Verification (2026-12-01)
- All 117 tests passed across 14 files, including 13 new route tests for free-only configuration, bounded history, single-character replies, provider busy/timeout handling and clarification safety.
- TypeScript passed with --noEmit --incremental false; changed source files passed ESLint. Production build completed successfully.
- Playwright with intercepted synthetic API data verified question/reply context, no stock mutation before confirmation, disabled stale confirmation during corrections, save, inverse undo, retained failed requests, no mobile horizontal overflow, and launcher draft retention after closing/reopening. Mobile and desktop screenshots are in output/playwright/.
- Browser verification used mocks because no OpenRouter key is configured. No real vendor records were changed; real microphone transcription and free-model language accuracy remain unverified.
