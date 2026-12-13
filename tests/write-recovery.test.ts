import { describe, expect, it } from 'vitest';
import { writeRecovery } from '../apps/web/src/features/writes/write-recovery.js';

describe('write recovery preserves the original attempt until a definitive rejection', () => {
  it.each([
    { code: 'IDEMPOTENCY_CONFLICT', status: 409 },
    { code: 'IDEMPOTENCY_CONFLICT', status: 409, recovery: 'FIX_REQUEST' },
    { code: 'BARCODE_CONFLICT', status: 400, recovery: 'RECOVER_ORIGINAL_REQUEST' },
  ])('keeps the key on $code and points to the original operation', (error) => {
    expect(writeRecovery(error)).toBe('recover');
  });
  it.each([
    { code: 'NETWORK', status: 408 },
    { code: 'NETWORK', status: 0 },
    { code: 'INTERNAL_ERROR', status: 400 },
    { code: 'UNAUTHORIZED', status: 401 },
    { code: 'BARCODE_CONFLICT', status: 502 },
    { code: 'REVISION_CONFLICT', status: 409, recovery: 'RETRY_SAME_REQUEST' },
  ])('retries $code ($status) without a fresh operation', (error) => {
    expect(writeRecovery(error)).toBe('retry');
  });
  it('keeps the existing conflict review and correction paths', () => {
    expect(writeRecovery({ code: 'REVISION_CONFLICT', status: 409 })).toBe('review');
    expect(writeRecovery({ code: 'POLICY_CONFLICT', status: 409 })).toBe('review');
    expect(writeRecovery({ code: 'BARCODE_CONFLICT', status: 400 })).toBe('edit');
  });
});
