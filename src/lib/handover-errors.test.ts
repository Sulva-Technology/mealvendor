import { describe, it, expect } from 'vitest';
import { ApiError } from './api/client';
import { handoverErrorMessage } from './handover-errors';

describe('handoverErrorMessage', () => {
  it('explains a wrong code', () => {
    expect(handoverErrorMessage(new ApiError(400, 'VALIDATION_FAILED', 'Incorrect pickup code.'))).toMatch(/Incorrect code/);
  });

  it('explains a locked order', () => {
    expect(handoverErrorMessage(new ApiError(429, 'RATE_LIMITED', 'Too many'))).toMatch(/support/);
  });

  it('passes other API errors through', () => {
    expect(handoverErrorMessage(new ApiError(403, 'FORBIDDEN', 'Vendor access is required.'))).toBe('Vendor access is required.');
  });

  it('has a fallback for non-API errors', () => {
    expect(handoverErrorMessage(new Error('network'))).toMatch(/Try again/);
  });
});
