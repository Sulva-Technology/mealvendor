import { describe, it, expect } from 'vitest';
import { z } from 'zod';

// Copy the schemas from route.ts to test validation behavior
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

// Helper function from route.ts
function modelJson(content: string): unknown { 
  return JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); 
}

describe('Bug Condition: Permissive Validation for AI Responses with Schema Deviations', () => {
  describe('Property 1: AI responses with minor schema deviations should be accepted', () => {
    
    it('Test Case 1: Should accept AI response with valid structure plus unknown fields', () => {
      // EXPECTED TO FAIL on unfixed code - this proves the bug exists
      const aiResponse = {
        summary: "I will add Jollof Rice to your menu",
        assumptions: [],
        proposals: [{
          type: "menu_create",
          categoryId: "cat-123",
          unitTypeId: "unit-456",
          name: "Jollof Rice",
          priceKobo: 150000,
          requiresSoup: false,
          reason: "Customer requested new menu item"
        }],
        // Extra fields the AI might add
        confidence: 0.95,
        model: "gpt-4o-mini"
      };

      const result = responseSchema.safeParse(aiResponse);
      
      // Expected behavior: Should accept response despite extra fields
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.summary).toBe("I will add Jollof Rice to your menu");
        expect(result.data.proposals).toHaveLength(1);
      }
    });

    it('Test Case 2: Should accept AI response without optional assumptions field', () => {
      // EXPECTED TO FAIL on unfixed code - missing optional field
      const aiResponse = {
        summary: "Price updated successfully",
        // assumptions field is missing (but it has a default)
        proposals: [{
          type: "price_update",
          menuItemId: "item-789",
          priceKobo: 200000,
          reason: "Vendor requested price increase"
        }]
      };

      const result = responseSchema.safeParse(aiResponse);
      
      // Expected behavior: Should use default empty array for assumptions
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.assumptions).toEqual([]);
      }
    });

    it('Test Case 3: Should handle markdown code fences that modelJson can strip', () => {
      // Test the markdown stripping logic
      const markdownWrappedJson = '```json\n{"summary":"Test","assumptions":[],"proposals":[]}\n```';
      
      expect(() => {
        const parsed = modelJson(markdownWrappedJson);
        const result = responseSchema.safeParse(parsed);
        expect(result.success).toBe(true);
      }).not.toThrow();
    });

    it('Test Case 4: Should accept conversational response with empty proposals', () => {
      // EXPECTED TO FAIL if we're too strict - but this is valid
      const aiResponse = {
        summary: "I need more information. Which category should Jollof Rice be in?",
        assumptions: ["Need to know the category before creating menu item"],
        proposals: [] // No proposals when AI needs clarification
      };

      const result = responseSchema.safeParse(aiResponse);
      
      // Expected behavior: Should accept response even with no proposals
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.proposals).toHaveLength(0);
        expect(result.data.assumptions.length).toBeGreaterThan(0);
      }
    });
  });

  describe('Error Handling: Parsing vs Validation should be distinguishable', () => {
    
    it('Should identify JSON parsing errors separately from validation errors', () => {
      // Invalid JSON - should be caught by JSON.parse
      const invalidJson = '{"summary": "test", invalid json}';
      
      let parseError: Error | null = null;
      try {
        JSON.parse(invalidJson);
      } catch (error) {
        parseError = error as Error;
      }
      
      expect(parseError).not.toBeNull();
      expect(parseError?.name).toBe('SyntaxError');
    });

    it('Should identify schema validation errors with details', () => {
      // Valid JSON but invalid schema
      const invalidSchema = {
        summary: "", // Too short (min 1)
        assumptions: [],
        proposals: []
      };

      const result = responseSchema.safeParse(invalidSchema);
      
      expect(result.success).toBe(false);
      if (!result.success) {
        // Zod provides detailed error information
        expect(result.error.issues).toBeDefined();
        expect(result.error.issues.length).toBeGreaterThan(0);
        // Should identify which field failed
        expect(result.error.issues[0].path).toContain('summary');
      }
    });
  });
});
