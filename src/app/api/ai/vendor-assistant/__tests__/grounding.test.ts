import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../route';

const context = {
  date: '2026-11-29',
  menuItems: [],
  inventory: [{
    id: 'lunch-jollof', menuItemId: 'jollof', menuItemName: 'Jollof Rice',
    deliverySlotName: 'Lunch', quantityTotal: 15, remainingQuantity: 12, version: 3,
  }],
  categories: [],
  unitTypes: [],
};

function request() {
  return new NextRequest('https://vendor.example.com/api/ai/vendor-assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: 'md_vendor_access=test-session' },
    body: JSON.stringify({ command: 'Set jollof lunch to 20', context }),
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('assistant proposal targets', () => {
  it.each([
    { inventoryId: 'lunch-jollof', expectedVersion: 3, status: 200 },
    { inventoryId: 'unknown-row', expectedVersion: 3, status: 502 },
    { inventoryId: 'lunch-jollof', expectedVersion: 2, status: 502 },
  ])('returns $status for $inventoryId at version $expectedVersion', async ({ inventoryId, expectedVersion, status }) => {
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    const plan = {
      summary: 'Set Jollof Rice to 20 portions.',
      proposals: [{ type: 'inventory_set', inventoryId, quantityTotal: 20, expectedVersion, reason: 'Requested by vendor' }],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      choices: [{ message: { content: JSON.stringify(plan) } }],
    })));

    const response = await POST(request());
    expect(response.status).toBe(status);
    if (status === 502) {
      expect(await response.json()).toMatchObject({ error: { code: 'AI_RESPONSE_INVALID' } });
    }
  });
});
