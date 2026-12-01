import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { vendorAssistantPrompt } from '@/src/lib/ai/vendor-assistant-prompt';

import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/src/lib/server/auth-cookies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const proposalSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('price_update'), menuItemId: z.string().min(1), priceKobo: z.number().int().min(0).max(10_000_000), reason: z.string().min(1).max(300) }),
  z.object({ type: z.literal('inventory_set'), inventoryId: z.string().min(1), quantityTotal: z.number().int().min(0).max(100_000), expectedVersion: z.number().int().min(0), reason: z.string().min(1).max(300) }),
  z.object({ type: z.literal('inventory_adjust'), inventoryId: z.string().min(1), adjustmentQuantity: z.number().int().min(-100_000).max(100_000).refine((value) => value !== 0), reason: z.string().min(1).max(200) }),
  z.object({ type: z.literal('menu_create'), categoryId: z.string().min(1), unitTypeId: z.string().min(1), name: z.string().min(2).max(100), description: z.string().max(500).optional(), priceKobo: z.number().int().min(0).max(10_000_000), requiresSoup: z.boolean().default(false), reason: z.string().min(1).max(300) }),
  z.object({ type: z.literal('menu_update'), menuItemId: z.string().min(1), name: z.string().min(2).max(100).optional(), description: z.string().max(500).optional(), categoryId: z.string().min(1).optional(), priceKobo: z.number().int().min(0).max(10_000_000).optional(), requiresSoup: z.boolean().optional(), reason: z.string().min(1).max(300) }).refine((proposal) => Object.keys(proposal).some((key) => !['type', 'menuItemId', 'reason'].includes(key)), 'menu_update must include at least one change'),
  z.object({ type: z.literal('menu_status'), menuItemId: z.string().min(1), active: z.boolean(), reason: z.string().min(1).max(300) }),
]);

const responseSchema = z.object({ summary: z.string().min(1).max(500), assumptions: z.array(z.string().max(240)).max(5).default([]), proposals: z.array(proposalSchema).max(12) });
const requestSchema = z.object({
  command: z.string().trim().min(1).max(1_500),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(1_500) })).max(8).default([]),
  context: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    menuItems: z.array(z.object({ id: z.string().min(1), name: z.string().min(1).max(120), categoryId: z.string().nullable().optional(), categoryName: z.string().nullable().optional(), unitTypeId: z.string().min(1), unitCode: z.string().min(1).max(40), priceKobo: z.number().int().min(0), active: z.boolean(), requiresSoup: z.boolean() })).max(250),
    inventory: z.array(z.object({ id: z.string().min(1), menuItemId: z.string().min(1), menuItemName: z.string().min(1).max(120), deliverySlotName: z.string().min(1).max(100), quantityTotal: z.number().int().min(0), remainingQuantity: z.number().int(), version: z.number().int().min(0) })).max(500),
    categories: z.array(z.object({ id: z.string().min(1), name: z.string().min(1).max(100) })).max(100),
    unitTypes: z.array(z.object({ id: z.string().min(1), code: z.string().min(1).max(40), displayName: z.string().min(1).max(100) })).max(100),
  }),
});

function isForeignOrigin(request: NextRequest): boolean { const origin = request.headers.get('origin'); if (!origin) return false; try { return new URL(origin).host !== request.nextUrl.host; } catch { return true; } }
function modelJson(content: string): unknown { return JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }

function proposalsMatchContext(
  proposals: z.infer<typeof proposalSchema>[],
  context: z.infer<typeof requestSchema>['context']
): boolean {
  return proposals.every((proposal) => {
    if (proposal.type === 'inventory_adjust' || proposal.type === 'inventory_set') {
      const row = context.inventory.find(({ id }) => id === proposal.inventoryId);
      return !!row && (proposal.type !== 'inventory_set' || row.version === proposal.expectedVersion);
    }
    if (proposal.type === 'menu_create') {
      return context.categories.some(({ id }) => id === proposal.categoryId) &&
        context.unitTypes.some(({ id }) => id === proposal.unitTypeId);
    }
    return context.menuItems.some(({ id }) => id === proposal.menuItemId) &&
      (proposal.type !== 'menu_update' || proposal.categoryId === undefined ||
        context.categories.some(({ id }) => id === proposal.categoryId));
  });
}

export async function POST(request: NextRequest) {
  if (isForeignOrigin(request)) return NextResponse.json({ error: { code: 'CSRF_REJECTED', message: 'Cross-origin request rejected.' } }, { status: 403 });
  if (!request.cookies.get(ACCESS_COOKIE)?.value && !request.cookies.get(REFRESH_COOKIE)?.value) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Please sign in before using the assistant.' } }, { status: 401 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { code: 'INVALID_REQUEST', message: 'Provide a short request and valid menu context.' } }, { status: 400 });
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return NextResponse.json({ error: { code: 'AI_NOT_CONFIGURED', message: 'Your shop helper is not ready yet. Please contact support.' } }, { status: 503 });

  // Reject paid model configuration rather than silently spending credits.
  const model = process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free';
  if (model !== 'openrouter/free' && !/^[a-z0-9_.-]+\/[a-z0-9_.:-]+:free$/i.test(model)) {
    return NextResponse.json({ error: { code: 'AI_MODEL_NOT_FREE', message: 'The helper needs a free model configured. Please contact support.' } }, { status: 503 });
  }
  try {
    const { command, context, history } = parsed.data;
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000', 'X-Title': 'Meal Direct Vendor Portal' },
      body: JSON.stringify({
        model, temperature: 0.1, max_tokens: 1600,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: vendorAssistantPrompt }, ...history, { role: 'user', content: JSON.stringify({ command, context }) }],
      }),
      signal: AbortSignal.timeout(25_000),
      cache: 'no-store',
    });
    if (!upstream.ok) {
      const busy = upstream.status === 429 || upstream.status === 503;
      return NextResponse.json({ error: { code: busy ? 'AI_BUSY' : 'AI_PROVIDER_ERROR', message: busy ? 'The helper is busy. Your message is still here. Please try again shortly.' : 'The helper could not answer. Your message is still here. Please try again.' } }, { status: busy ? 503 : 502 });
    }
    const payload = await upstream.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('No assistant content');
    
    // Parse JSON with better error handling
    let parsedContent: unknown;
    try {
      parsedContent = modelJson(content);
    } catch (parseError) {
      console.error('Failed to parse AI response as JSON:', parseError);
      return NextResponse.json({ error: { code: 'AI_RESPONSE_INVALID', message: 'I could not work that out safely. Please try saying it another way.' } }, { status: 502 });
    }

    // Validate with safeParse for better error messages
    const validationResult = responseSchema.safeParse(parsedContent);
    if (!validationResult.success) {
      console.error('AI response validation failed:', validationResult.error.format());
      return NextResponse.json({ error: { code: 'AI_RESPONSE_INVALID', message: 'I could not work that out safely. Please try saying it another way.' } }, { status: 502 });
    }

    if (!proposalsMatchContext(validationResult.data.proposals, parsed.data.context)) {
      return NextResponse.json({
        error: { code: 'AI_RESPONSE_INVALID', message: "The assistant couldn't match a proposed change to your menu or stock. Try using the exact item and delivery slot names." }
      }, { status: 502 });
    }

    // A clarification must never leave an executable change waiting behind it.
    if (validationResult.data.assumptions.length > 0 && validationResult.data.proposals.length > 0) {
      return NextResponse.json({ data: { ...validationResult.data, proposals: [] } });
    }
    return NextResponse.json({ data: validationResult.data });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return NextResponse.json({ error: { code: timedOut ? 'AI_TIMEOUT' : 'AI_RESPONSE_INVALID', message: timedOut ? 'That took too long. Your message is still here. Please try again.' : 'I could not understand that safely. Please try saying it another way.' } }, { status: timedOut ? 504 : 502 });
  }
}
