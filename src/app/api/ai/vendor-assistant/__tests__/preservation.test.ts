import { describe, it, expect } from 'vitest';
import { z } from 'zod';

// Copy the schemas from route.ts to test preservation of existing behavior
const proposalSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('price_update'), menuItemId: z.string().min(1), priceKobo: z.number().int().min(0).max(10_000_000), reason: z.string().min(1).max(300) }),
  z.object({ type: z.literal('inventory_set'), inventoryId: z.string().min(1), quantityTotal: z.number().int().min(0).max(100_000), expectedVersion: z.number().int().min(0), reason: z.string().min(1).max(300) }),
  z.object({ type: z.literal('inventory_adjust'), inventoryId: z.string().min(1), adjustmentQuantity: z.number().int().min(-100_000).max(100_000).refine((value) => value !== 0), reason: z.string().min(1).max(200) }),
  z.object({ type: z.literal('menu_create'), categoryId: z.string().min(1), unitTypeId: z.string().min(1), name: z.string().min(2).max(100), description: z.string().max(500).optional(), priceKobo: z.number().int().min(0).max(10_000_000), requiresSoup: z.boolean().default(false), reason: z.string().min(1).max(300) }),
  z.object({ type: z.literal('menu_update'), menuItemId: z.string().min(1), name: z.string().min(2).max(100).optional(), description: z.string().max(500).optional(), categoryId: z.string().min(1).optional(), priceKobo: z.number().int().min(0).max(10_000_000).optional(), requiresSoup: z.boolean().optional(), reason: z.string().min(1).max(300) }).refine((proposal) => Object.keys(proposal).some((key) => !['type', 'menuItemId', 'reason'].includes(key)), 'menu_update must include at least one change'),
  z.object({ type: z.literal('menu_status'), menuItemId: z.string().min(1), active: z.boolean(), reason: z.string().min(1).max(300) }),
]);

const responseSchema = z.object({ 
  summary: z.string().min(1).max(500), 
  assumptions: z.array(z.string().max(240)).max(5).default([]), 
  proposals: z.array(proposalSchema).max(12) 
});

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

describe('Preservation Property: Valid Response Handling and Security', () => {
  
  describe('Property Test 1: Well-formed AI responses are accepted', () => {
    
    it('Should accept valid price_update proposal', () => {
      const validResponse = {
        summary: "I will update the price of Jollof Rice",
        assumptions: [],
        proposals: [{
          type: "price_update",
          menuItemId: "item-123",
          priceKobo: 150000,
          reason: "Vendor requested price increase"
        }]
      };

      const result = responseSchema.safeParse(validResponse);
      expect(result.success).toBe(true);
    });

    it('Should accept valid inventory_set proposal', () => {
      const validResponse = {
        summary: "I will set inventory quantities",
        assumptions: [],
        proposals: [{
          type: "inventory_set",
          inventoryId: "inv-456",
          quantityTotal: 50,
          expectedVersion: 2,
          reason: "Restocking for dinner slot"
        }]
      };

      const result = responseSchema.safeParse(validResponse);
      expect(result.success).toBe(true);
    });

    it('Should accept valid menu_create proposal', () => {
      const validResponse = {
        summary: "I will create a new menu item",
        assumptions: ["Using the Main Dishes category"],
        proposals: [{
          type: "menu_create",
          categoryId: "cat-789",
          unitTypeId: "unit-001",
          name: "Jollof Rice",
          description: "Spicy Nigerian rice dish",
          priceKobo: 150000,
          requiresSoup: false,
          reason: "Vendor wants to add new item"
        }]
      };

      const result = responseSchema.safeParse(validResponse);
      expect(result.success).toBe(true);
    });

    it('Should accept multiple proposals in one response', () => {
      const validResponse = {
        summary: "I will update prices and inventory",
        assumptions: [],
        proposals: [
          {
            type: "price_update",
            menuItemId: "item-1",
            priceKobo: 100000,
            reason: "Price adjustment"
          },
          {
            type: "inventory_adjust",
            inventoryId: "inv-1",
            adjustmentQuantity: 10,
            reason: "Adding more stock"
          }
        ]
      };

      const result = responseSchema.safeParse(validResponse);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.proposals).toHaveLength(2);
      }
    });
  });

  describe('Property Test 2: Request validation works correctly', () => {
    
    it('Should accept valid request with all required fields', () => {
      const validRequest = {
        command: "Add Jollof Rice to menu",
        context: {
          date: "2026-11-21",
          menuItems: [{
            id: "item-1",
            name: "Fried Rice",
            categoryId: "cat-1",
            categoryName: "Main Dishes",
            unitTypeId: "unit-1",
            unitCode: "PLATE",
            priceKobo: 120000,
            active: true,
            requiresSoup: false
          }],
          inventory: [{
            id: "inv-1",
            menuItemId: "item-1",
            menuItemName: "Fried Rice",
            deliverySlotName: "Lunch",
            quantityTotal: 30,
            remainingQuantity: 20,
            version: 1
          }],
          categories: [{
            id: "cat-1",
            name: "Main Dishes"
          }],
          unitTypes: [{
            id: "unit-1",
            code: "PLATE",
            displayName: "Plate"
          }]
        }
      };

      const result = requestSchema.safeParse(validRequest);
      expect(result.success).toBe(true);
    });

    it('Should reject request with command too short', () => {
      const invalidRequest = {
        command: "A", // Too short (min 2)
        context: {
          date: "2026-11-21",
          menuItems: [],
          inventory: [],
          categories: [],
          unitTypes: []
        }
      };

      const result = requestSchema.safeParse(invalidRequest);
      expect(result.success).toBe(false);
    });

    it('Should reject request with invalid date format', () => {
      const invalidRequest = {
        command: "Add item",
        context: {
          date: "21-11-2026", // Invalid format
          menuItems: [],
          inventory: [],
          categories: [],
          unitTypes: []
        }
      };

      const result = requestSchema.safeParse(invalidRequest);
      expect(result.success).toBe(false);
    });
  });

  describe('Property Test 3: Discriminated union validation enforces type-specific fields', () => {
    
    it('Should reject price_update without required menuItemId', () => {
      const invalidProposal = {
        type: "price_update",
        // Missing menuItemId
        priceKobo: 150000,
        reason: "Price change"
      };

      const proposalResult = proposalSchema.safeParse(invalidProposal);
      expect(proposalResult.success).toBe(false);
    });

    it('Should reject inventory_adjust with zero adjustment', () => {
      const invalidProposal = {
        type: "inventory_adjust",
        inventoryId: "inv-1",
        adjustmentQuantity: 0, // Must not be zero
        reason: "Adjustment"
      };

      const proposalResult = proposalSchema.safeParse(invalidProposal);
      expect(proposalResult.success).toBe(false);
    });

    it('Should reject menu_update without any changes', () => {
      const invalidProposal = {
        type: "menu_update",
        menuItemId: "item-1",
        reason: "Update item"
        // No actual fields to update
      };

      const proposalResult = proposalSchema.safeParse(invalidProposal);
      expect(proposalResult.success).toBe(false);
    });

    it('Should accept menu_update with at least one change field', () => {
      const validProposal = {
        type: "menu_update",
        menuItemId: "item-1",
        name: "Updated Name",
        reason: "Name correction"
      };

      const proposalResult = proposalSchema.safeParse(validProposal);
      expect(proposalResult.success).toBe(true);
    });
  });

  describe('Property Test 4: Response validation enforces all constraints', () => {
    
    it('Should reject response with summary too long', () => {
      const invalidResponse = {
        summary: "A".repeat(501), // Max 500
        assumptions: [],
        proposals: []
      };

      const result = responseSchema.safeParse(invalidResponse);
      expect(result.success).toBe(false);
    });

    it('Should reject response with too many assumptions', () => {
      const invalidResponse = {
        summary: "Test summary",
        assumptions: ["1", "2", "3", "4", "5", "6"], // Max 5
        proposals: []
      };

      const result = responseSchema.safeParse(invalidResponse);
      expect(result.success).toBe(false);
    });

    it('Should reject response with too many proposals', () => {
      const tooManyProposals = Array(13).fill({
        type: "price_update",
        menuItemId: "item-1",
        priceKobo: 100000,
        reason: "Update"
      });

      const invalidResponse = {
        summary: "Multiple updates",
        assumptions: [],
        proposals: tooManyProposals // Max 12
      };

      const result = responseSchema.safeParse(invalidResponse);
      expect(result.success).toBe(false);
    });
  });
});
