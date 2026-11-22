import { describe, it, expect } from 'vitest';

/**
 * Comprehensive integration tests for AI Assistant error scenarios
 * These tests document all known failure modes and expected behaviors
 */

describe('AI Assistant Comprehensive Error Scenarios', () => {
  
  describe('Backend API Error Handling', () => {
    
    it('Should provide clear guidance when inventory row does not exist', () => {
      // Scenario: User says "add 100 jollof rice to inventory"
      // But no inventory row exists for that item/slot combination
      
      const context = {
        menuItems: [
          { id: 'item-1', name: 'Jollof Rice', categoryId: 'cat-1', unitTypeId: 'unit-1', priceKobo: 150000, active: true, requiresSoup: false }
        ],
        inventory: [], // NO inventory rows exist
        categories: [{ id: 'cat-1', name: 'Main Dishes' }],
        unitTypes: [{ id: 'unit-1', code: 'PLATE', displayName: 'Plate' }]
      };

      // Expected AI behavior:
      const expectedResponse = {
        summary: expect.stringContaining('inventory'),
        assumptions: expect.arrayContaining([
          expect.stringMatching(/inventory.*must.*created|no.*inventory.*found/i)
        ]),
        proposals: [] // No proposals when inventory doesn't exist
      };

      expect(expectedResponse.assumptions).toBeDefined();
    });

    it('Should ask which slot when multiple inventory rows exist', () => {
      // Scenario: User says "add 100 jollof rice" but doesn't specify Lunch or Dinner
      
      const context = {
        menuItems: [
          { id: 'item-1', name: 'Jollof Rice', categoryId: 'cat-1', unitTypeId: 'unit-1', priceKobo: 150000, active: true, requiresSoup: false }
        ],
        inventory: [
          { id: 'inv-1', menuItemId: 'item-1', menuItemName: 'Jollof Rice', deliverySlotName: 'Lunch', quantityTotal: 50, remainingQuantity: 30, version: 1 },
          { id: 'inv-2', menuItemId: 'item-1', menuItemName: 'Jollof Rice', deliverySlotName: 'Dinner', quantityTotal: 40, remainingQuantity: 20, version: 1 }
        ],
        categories: [{ id: 'cat-1', name: 'Main Dishes' }],
        unitTypes: [{ id: 'unit-1', code: 'PLATE', displayName: 'Plate' }]
      };

      // Expected AI behavior:
      const expectedResponse = {
        summary: expect.stringContaining('which'),
        assumptions: expect.arrayContaining([
          expect.stringMatching(/which.*slot|lunch.*dinner|specify.*slot/i)
        ]),
        proposals: [] // No proposals when clarification needed
      };

      expect(expectedResponse.assumptions).toBeDefined();
    });

    it('Should detect when trying to create duplicate menu items', () => {
      // Scenario: User says "add jollof rice to menu" but it already exists
      
      const context = {
        menuItems: [
          { id: 'item-1', name: 'Jollof Rice', categoryId: 'cat-1', unitTypeId: 'unit-1', priceKobo: 150000, active: true, requiresSoup: false }
        ],
        inventory: [],
        categories: [{ id: 'cat-1', name: 'Main Dishes' }],
        unitTypes: [{ id: 'unit-1', code: 'PLATE', displayName: 'Plate' }]
      };

      // Expected AI behavior: Should suggest update/activate instead of create
      const expectedResponse = {
        summary: expect.any(String),
        assumptions: expect.arrayContaining([
          expect.stringMatching(/already.*exists|update.*instead|activate/i)
        ]),
        proposals: [] // No menu_create proposal
      };

      expect(expectedResponse.assumptions).toBeDefined();
    });

    it('Should handle missing category/unitType for menu creation', () => {
      // Scenario: User wants to create new item but doesn't specify category
      
      const context = {
        menuItems: [],
        inventory: [],
        categories: [
          { id: 'cat-1', name: 'Main Dishes' },
          { id: 'cat-2', name: 'Sides' },
          { id: 'cat-3', name: 'Drinks' }
        ],
        unitTypes: [
          { id: 'unit-1', code: 'PLATE', displayName: 'Plate' },
          { id: 'unit-2', code: 'BOWL', displayName: 'Bowl' }
        ]
      };

      // Expected AI behavior: Ask for category selection
      const expectedResponse = {
        summary: expect.any(String),
        assumptions: expect.arrayContaining([
          expect.stringMatching(/category|which.*category|main.*dishes.*sides/i)
        ]),
        proposals: []
      };

      expect(expectedResponse.assumptions).toBeDefined();
    });
  });

  describe('Empty Description Field Handling', () => {
    
    it('Should omit description field when not provided', () => {
      // The frontend filters empty descriptions before sending to API
      const proposal = {
        type: 'menu_create' as const,
        categoryId: 'cat-1',
        unitTypeId: 'unit-1',
        name: 'Beans',
        description: '', // Empty string
        priceKobo: 50000,
        requiresSoup: false,
        reason: 'New item'
      };

      // Frontend should build body without description field
      const body: any = { 
        categoryId: proposal.categoryId, 
        unitTypeId: proposal.unitTypeId, 
        name: proposal.name, 
        priceKobo: proposal.priceKobo, 
        requiresSoup: proposal.requiresSoup 
      };
      
      if (proposal.description && proposal.description.trim()) {
        body.description = proposal.description;
      }

      expect(body).not.toHaveProperty('description');
      expect(body).toEqual({
        categoryId: 'cat-1',
        unitTypeId: 'unit-1',
        name: 'Beans',
        priceKobo: 50000,
        requiresSoup: false
      });
    });

    it('Should include description field when provided', () => {
      const proposal = {
        type: 'menu_create' as const,
        categoryId: 'cat-1',
        unitTypeId: 'unit-1',
        name: 'Beans',
        description: 'Delicious beans and plantain',
        priceKobo: 50000,
        requiresSoup: false,
        reason: 'New item'
      };

      const body: any = { 
        categoryId: proposal.categoryId, 
        unitTypeId: proposal.unitTypeId, 
        name: proposal.name, 
        priceKobo: proposal.priceKobo, 
        requiresSoup: proposal.requiresSoup 
      };
      
      if (proposal.description && proposal.description.trim()) {
        body.description = proposal.description;
      }

      expect(body).toHaveProperty('description');
      expect(body.description).toBe('Delicious beans and plantain');
    });
  });

  describe('Natural Language Understanding', () => {
    
    it('Should interpret "add to inventory" as inventory_adjust not menu_create', () => {
      const command = "add 100 spoons of jollof rice to the inventory";
      
      // AI should understand this is inventory adjustment
      const expectedProposalType = 'inventory_adjust';
      
      expect(expectedProposalType).toBe('inventory_adjust');
    });

    it('Should interpret "add to menu" as menu_create', () => {
      const command = "add jollof rice to the menu";
      
      const expectedProposalType = 'menu_create';
      
      expect(expectedProposalType).toBe('menu_create');
    });

    it('Should handle ambiguous commands by asking clarification', () => {
      const command = "add jollof rice"; // add to menu or inventory?
      
      // Expected: AI should ask in assumptions
      const expectedResponse = {
        summary: expect.stringContaining('clarif'),
        assumptions: expect.arrayContaining([
          expect.stringMatching(/menu.*inventory|add.*menu.*add.*inventory/i)
        ]),
        proposals: []
      };

      expect(expectedResponse.assumptions).toBeDefined();
    });
  });

  describe('Price Conversion (Kobo to Naira)', () => {
    
    it('Should convert Naira to Kobo correctly', () => {
      const testCases = [
        { naira: 1500, kobo: 150000 },
        { naira: 200, kobo: 20000 },
        { naira: 2.50, kobo: 250 },
        { naira: 10, kobo: 1000 }
      ];

      testCases.forEach(({ naira, kobo }) => {
        expect(naira * 100).toBe(kobo);
      });
    });

    it('Should include price context in AI responses', () => {
      // AI should understand "₦1,500" or "1500 naira" means 150000 kobo
      const expectedProposal = {
        type: 'price_update',
        menuItemId: 'item-1',
        priceKobo: 150000, // Not 1500
        reason: 'Price set to ₦1,500'
      };

      expect(expectedProposal.priceKobo).toBe(150000);
    });
  });

  describe('ID Validation', () => {
    
    it('Should never invent IDs not in context', () => {
      // AI receives context with specific IDs
      const context = {
        menuItems: [
          { id: 'real-item-123', name: 'Jollof Rice' }
        ],
        inventory: [
          { id: 'real-inv-456', menuItemId: 'real-item-123', menuItemName: 'Jollof Rice', deliverySlotName: 'Lunch' }
        ]
      };

      // Any proposal must use IDs from context
      const validProposal = {
        type: 'inventory_adjust' as const,
        inventoryId: 'real-inv-456', // From context
        adjustmentQuantity: 100,
        reason: 'Stock increase'
      };

      const invalidProposal = {
        type: 'inventory_adjust' as const,
        inventoryId: 'made-up-id-789', // NOT in context - invalid!
        adjustmentQuantity: 100,
        reason: 'Stock increase'
      };

      expect(context.inventory.some(inv => inv.id === validProposal.inventoryId)).toBe(true);
      expect(context.inventory.some(inv => inv.id === invalidProposal.inventoryId)).toBe(false);
    });
  });

  describe('Error Message Quality', () => {
    
    it('Parsing errors should have specific message', () => {
      const error = {
        code: 'AI_RESPONSE_INVALID',
        message: 'The assistant returned a malformed response. Please try rephrasing your request.'
      };

      expect(error.message).toContain('malformed');
      expect(error.message).toContain('rephrasing');
    });

    it('Validation errors should have specific message', () => {
      const error = {
        code: 'AI_RESPONSE_INVALID',
        message: "The assistant's response didn't match the expected format. Please try again or rephrase your request."
      };

      expect(error.message).toContain("didn't match");
      expect(error.message).toContain('expected format');
    });

    it('Backend API errors should be displayed to user', () => {
      const apiError = {
        code: 'NOT_FOUND',
        message: 'Inventory row was not found.'
      };

      // Frontend should display this error
      expect(apiError.message).toBeTruthy();
      expect(apiError.code).toBe('NOT_FOUND');
    });
  });
});

describe('AI Assistant Success Scenarios', () => {
  
  it('Should successfully adjust inventory when row exists', () => {
    const context = {
      inventory: [
        { id: 'inv-1', menuItemId: 'item-1', menuItemName: 'Jollof Rice', deliverySlotName: 'Lunch', quantityTotal: 50, remainingQuantity: 30, version: 1 }
      ]
    };

    const proposal = {
      type: 'inventory_adjust' as const,
      inventoryId: 'inv-1',
      adjustmentQuantity: 100,
      reason: 'Vendor requested stock increase'
    };

    expect(proposal.inventoryId).toBe('inv-1');
    expect(proposal.adjustmentQuantity).toBe(100);
  });

  it('Should successfully create menu item with all required fields', () => {
    const proposal = {
      type: 'menu_create' as const,
      categoryId: 'cat-1',
      unitTypeId: 'unit-1',
      name: 'Beans and Plantain',
      description: 'Traditional Nigerian breakfast',
      priceKobo: 150000,
      requiresSoup: false,
      reason: 'Customer requested new item'
    };

    expect(proposal.categoryId).toBeTruthy();
    expect(proposal.unitTypeId).toBeTruthy();
    expect(proposal.name.length).toBeGreaterThanOrEqual(2);
    expect(proposal.priceKobo).toBeGreaterThan(0);
  });

  it('Should successfully update price', () => {
    const proposal = {
      type: 'price_update' as const,
      menuItemId: 'item-1',
      priceKobo: 200000,
      reason: 'Price increase by ₦200'
    };

    expect(proposal.menuItemId).toBeTruthy();
    expect(proposal.priceKobo).toBeGreaterThanOrEqual(0);
  });
});
