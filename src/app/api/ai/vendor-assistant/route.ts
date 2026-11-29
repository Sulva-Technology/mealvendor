import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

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
  command: z.string().trim().min(2).max(1_500),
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
  if (!apiKey) return NextResponse.json({ error: { code: 'AI_NOT_CONFIGURED', message: 'The AI assistant is not configured. Add OPENROUTER_API_KEY on the server and restart the app.' } }, { status: 503 });

  const system = `You are Meal Direct Vendor Assistant. You help a food vendor run their kitchen using everyday language. Speak plainly, like a helpful chat assistant — not a form.

UNDERSTANDING COMMANDS (accept any phrasing, typos OK):
- Stock: "add 100 jollof to lunch", "restock jollof", "jollof +100", "set jollof lunch to 25" = inventory_adjust / inventory_set
  * Needs an existing stock row for that item + slot. If none exists, say so in assumptions.
  * If vendor doesn't say which slot (Lunch/Dinner), list the slots in assumptions and return empty proposals.
- Menu: "add jollof to menu", "create jollof rice", "new item: beans ₦1500" = menu_create
- Price: "make jollof ₦1500", "jollof price 1500", "change jollof to ₦2000", "raise jollof by ₦200" = price_update
- Activate/deactivate: "turn on jollof", "hide jollof", "deactivate jollof" = menu_status
- Update details: "change jollof description", "update jollof category" = menu_update
- Questions: "what's my best seller", "top selling item", "most sold this week" = NOT a change. Return empty proposals and say in assumptions that you can only change menu/stock, and they should check Orders.

MATCHING:
- Allow for typos when there is one clear match. If several items could match, list the choices and ask which one the vendor means.
- Propose creating a menu item only when the vendor asks to add it to the menu. For stock, price, status or detail changes, ask for clarification when there is no matching item.
- For a new menu item, require an explicit price and a clear category and unit type. Ask about missing details. Use ₦0 only when the vendor explicitly asks for a free item.
- Never invent IDs. Only use IDs from context arrays.
- Prices in kobo (₦1 = 100 kobo). menu_create: omit description if not provided.

RESPONSE FORMAT (return ONLY valid JSON):
{
  "summary": "Plain-language sentence of what will happen",
  "assumptions": ["questions or clarifications, empty if clear"],
  "proposals": [...]
}

EXAMPLE: Stock with slot
{"summary":"I will add 100 Jollof Rice portions to Lunch stock.","assumptions":[],"proposals":[{"type":"inventory_adjust","inventoryId":"inv-abc123","adjustmentQuantity":100,"reason":"Vendor said add 100 jollof to lunch"}]}

EXAMPLE: Slot missing
{"summary":"I need to know which slot before adding stock.","assumptions":["You said add 100 jollof but didn't say Lunch or Dinner. Pick a slot. Available: Lunch, Dinner."],"proposals":[]}

EXAMPLE: Item missing from a stock request
{"summary":"I couldn't find Jollof Rice on your menu.","assumptions":["What is the item called on your menu?"],"proposals":[]}

EXAMPLE: Question (no change)
{"summary":"I can't change anything from that — it's a question, not an order.","assumptions":["You asked about best sellers. I only edit menu items and stock. Check the Orders page for what sold."],"proposals":[]}

CRITICAL RULES:
1. Search context first — use real IDs from menuItems/inventory/categories/unitTypes.
2. Inventory changes need an existing inventory row. If missing, explain in assumptions.
3. If multiple slots exist and none specified, list slot names in assumptions, return empty proposals.
4. If clarification is needed, return no proposals and ask a specific question. For inventory_set use the exact version from the matching inventory row.
5. Prices in kobo. Never invent IDs.
6. Questions → empty proposals, plain-language assumptions.
7. Return ONLY valid JSON, no markdown fences.`;
  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000', 'X-Title': 'Meal Direct Vendor Portal' }, body: JSON.stringify({ model: process.env.OPENROUTER_MODEL || 'nvidia/nemotron-3.5-lightning:free', temperature: 0.15, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(parsed.data) }] }), cache: 'no-store' });
    if (!upstream.ok) { console.error('OpenRouter request failed', upstream.status, await upstream.text()); return NextResponse.json({ error: { code: 'AI_PROVIDER_ERROR', message: 'The AI provider could not process that request. Please try again.' } }, { status: 502 }); }
    const payload = await upstream.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('No assistant content');
    
    // Parse JSON with better error handling
    let parsedContent: unknown;
    try {
      parsedContent = modelJson(content);
    } catch (parseError) {
      console.error('Failed to parse AI response as JSON:', parseError);
      console.error('AI response content:', content);
      return NextResponse.json({ error: { code: 'AI_RESPONSE_INVALID', message: 'The assistant returned a malformed response. Please try rephrasing your request.' } }, { status: 502 });
    }

    // Validate with safeParse for better error messages
    const validationResult = responseSchema.safeParse(parsedContent);
    if (!validationResult.success) {
      console.error('AI response validation failed:', validationResult.error.format());
      console.error('AI response content:', parsedContent);
      return NextResponse.json({ error: { code: 'AI_RESPONSE_INVALID', message: "The assistant's response didn't match the expected format. Please try again or rephrase your request." } }, { status: 502 });
    }

    if (!proposalsMatchContext(validationResult.data.proposals, parsed.data.context)) {
      return NextResponse.json({
        error: { code: 'AI_RESPONSE_INVALID', message: "The assistant couldn't match a proposed change to your menu or stock. Try using the exact item and delivery slot names." }
      }, { status: 502 });
    }

    return NextResponse.json({ data: validationResult.data });
  } catch (error) { console.error('Unexpected error in vendor assistant:', error); return NextResponse.json({ error: { code: 'AI_RESPONSE_INVALID', message: 'An unexpected error occurred. Please try again.' } }, { status: 502 }); }
}
