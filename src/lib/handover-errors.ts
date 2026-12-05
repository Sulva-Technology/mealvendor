import { ApiError } from './api/client';

/** Friendly message for a failed handover: wrong code (400), locked (429), anything else. */
export function handoverErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return 'Too many incorrect codes. Contact Meal Direct support to complete this order.';
    }
    if (error.status === 400) {
      return 'Incorrect code. Ask the customer to check the code on their order.';
    }
    return error.message;
  }
  return 'Could not hand over this order. Try again.';
}
