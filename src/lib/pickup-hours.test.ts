import { describe, expect, it } from 'vitest';
import { formatPickupHours, validatePickupHours } from './pickup-hours';

describe('validatePickupHours', () => {
  it('treats two empty fields as no hours', () => {
    expect(validatePickupHours('', '')).toEqual({ ok: true, opensAt: null, closesAt: null });
  });
  it('accepts an opening time before the closing time', () => {
    expect(validatePickupHours('10:00', '18:30')).toEqual({ ok: true, opensAt: '10:00', closesAt: '18:30' });
  });
  it('rejects a half-set window', () => {
    expect(validatePickupHours('10:00', '')).toMatchObject({ ok: false });
    expect(validatePickupHours('', '18:00')).toMatchObject({ ok: false });
  });
  it('rejects closing at or before opening', () => {
    expect(validatePickupHours('18:00', '10:00')).toMatchObject({ ok: false });
    expect(validatePickupHours('10:00', '10:00')).toMatchObject({ ok: false });
  });
});

describe('formatPickupHours', () => {
  it('formats a window and returns null without one', () => {
    expect(formatPickupHours('10:00', '18:00')).toBe('10:00–18:00');
    expect(formatPickupHours(null, null)).toBeNull();
    expect(formatPickupHours('10:00', null)).toBeNull();
  });
});
