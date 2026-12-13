import { domainErrorStatus, errorRecovery } from '../../../../../packages/contracts/src/errors.js';

/** A 4xx alone cannot establish that the server rejected the original operation. */
export function writeRecovery(error: { code: string; status: number; recovery?: string }) {
  const expected = errorRecovery(error.code);
  if (expected === 'RECOVER_ORIGINAL_REQUEST' || error.recovery === 'RECOVER_ORIGINAL_REQUEST')
    return 'recover';
  if (
    error.status < 400 ||
    error.status >= 500 ||
    error.status === 401 ||
    !domainErrorStatus(error.code) ||
    error.recovery === 'RETRY_SAME_REQUEST' ||
    error.recovery === 'REAUTHORIZE' ||
    expected === 'REAUTHORIZE'
  )
    return 'retry';
  if (error.code === 'REVISION_CONFLICT' || error.code === 'POLICY_CONFLICT') return 'review';
  return 'edit';
}
