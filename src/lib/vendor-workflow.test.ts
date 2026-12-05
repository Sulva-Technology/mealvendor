import { describe, it, expect } from 'vitest';
import {
  canRunOrderAction,
  isPickupOrder,
  nextOrderAction,
  orderActionLabel,
  orderDestinationLabel,
  orderStageLabel,
  riderAssignmentLabel,
} from './vendor-workflow';
import type { OrderSummary } from './api/types';

const base = { orderStatus: 'ready', fulfillmentType: undefined, locationName: 'Faculty Gate' };
const asOrder = (o: Record<string, unknown>) => o as unknown as OrderSummary;

describe('nextOrderAction', () => {
  it('a paid order is marked ready regardless of fulfilment', () => {
    expect(nextOrderAction('paid')).toBe('ready');
    expect(nextOrderAction('paid', 'pickup')).toBe('ready');
  });

  it('a ready delivery order waits for the rider', () => {
    expect(nextOrderAction('ready')).toBe('confirm_pickup');
    expect(nextOrderAction('ready', 'delivery')).toBe('confirm_pickup');
  });

  it('a ready pickup order is handed to the customer', () => {
    expect(nextOrderAction('ready', 'pickup')).toBe('handover');
  });

  it('a completed pickup order has no further action', () => {
    expect(nextOrderAction('delivered', 'pickup')).toBeNull();
  });
});

describe('canRunOrderAction', () => {
  it('follows the order fulfilment type', () => {
    expect(canRunOrderAction(asOrder({ ...base, fulfillmentType: 'pickup' }), 'handover')).toBe(true);
    expect(canRunOrderAction(asOrder({ ...base, fulfillmentType: 'pickup' }), 'confirm_pickup')).toBe(false);
    expect(canRunOrderAction(asOrder(base), 'confirm_pickup')).toBe(true);
  });
});

describe('pickup labels', () => {
  const pickup = asOrder({ ...base, fulfillmentType: 'pickup', locationName: null });

  it('detects pickup orders', () => {
    expect(isPickupOrder(pickup)).toBe(true);
    expect(isPickupOrder(asOrder(base))).toBe(false);
  });

  it('labels the action, destination and rider', () => {
    expect(orderActionLabel('handover')).toBe('Hand over to customer');
    expect(orderDestinationLabel(pickup)).toBe('Customer pickup');
    expect(orderDestinationLabel(asOrder(base))).toBe('Faculty Gate');
    expect(riderAssignmentLabel(pickup)).toBe('No rider (pickup)');
  });

  it('words the stage for the customer instead of a rider', () => {
    expect(orderStageLabel(pickup)).toBe('Waiting for customer');
    expect(orderStageLabel({ ...pickup, orderStatus: 'delivered' } as OrderSummary)).toBe('Handed to customer');
    expect(orderStageLabel(asOrder(base))).toBe('Ready for pickup');
  });
});
