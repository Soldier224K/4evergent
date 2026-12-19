// Kept separate from api.ts and duck-typed on `code` so pages can use it
// without depending on the ApiError class (page tests mock '../api').
const CODE_MESSAGES: Record<string, string> = {
  UNAUTHORIZED: 'Your session has expired or is invalid. Please sign in again.',
  CSRF_FAILED: 'Session security check failed. Refresh the page and try again.',
  NOT_FOUND: 'The requested resource was not found.',
  AGENT_NOT_FOUND: 'This agent does not exist.',
  APPROVAL_NOT_FOUND: 'This approval does not exist.',
  EXECUTION_NOT_FOUND: 'This execution does not exist.',
  SCHEDULE_NOT_FOUND: 'This schedule does not exist.',
  ACTIVITY_NOT_FOUND: 'This activity record does not exist.',
  EXECUTION_QUEUE_DISABLED: 'The execution queue is not enabled on this server.',
  INVALID_PATH_PARAM: 'Invalid identifier in the request URL.',
  INVALID_JSON: 'The request could not be processed because the payload was malformed.',
  POLICY_UNAVAILABLE: 'Policy configuration is temporarily unavailable. Please try again.',
  POLICY_DENIED: 'This action is not permitted by the agent’s current policy.',
  RAW_TRANSACTION_REJECTED: 'Raw transactions are not accepted. Submit a structured intent instead.',
  IDEMPOTENCY_KEY_INVALID: 'Request idempotency key is invalid.',
  IDEMPOTENCY_CONFLICT: 'A different request was already submitted with this idempotency key.',
  AGENT_NOT_ACTIVE: 'This agent is paused or disabled. Reactivate it before submitting new intents.',
  AGENT_STATUS_CONFLICT: 'This agent cannot be moved to the requested status from its current state.',
  AGENT_STATUS_INVALID_TRANSITION: 'This agent cannot be moved to the requested status from its current state.',
  INVALID_EXECUTION_STATE: 'This execution can no longer be changed in its current state.',
  MAX_RETRIES_REACHED: 'This execution has used all of its retry attempts.',
  APPROVAL_INVALID_STATE: 'This approval can no longer be changed in its current state.',
  SCHEDULE_INVALID_TRANSITION: 'This schedule cannot be changed in its current state.',
  EXECUTION_CONFLICT: 'The execution changed while you were viewing it. It has been refreshed.',
  APPROVAL_CONFLICT: 'This approval changed while you were viewing it. Please refresh and try again.',
  APPROVAL_EXPIRED: 'This approval has expired and can no longer be decided.',
  RATE_LIMITED: 'Too many requests. Wait a moment and try again.',
  INTERNAL_ERROR: 'The server encountered an unexpected error. Please try again.',
  TIMEOUT: 'The request timed out. Check that the API server is running and try again.',
};

const NETWORK_ERROR_MESSAGE =
  'Could not reach the API server. Check your network connection and verify the API URL.';

function isNetworkError(error: unknown, message?: string): boolean {
  if (error instanceof TypeError) return true;
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower === 'failed to fetch' ||
    lower === 'load failed' ||
    lower.startsWith('networkerror') ||
    lower.includes('network request failed')
  );
}

function describeHttpStatus(status: number): string | null {
  switch (status) {
    case 401:
      return CODE_MESSAGES.UNAUTHORIZED!;
    case 403:
      return 'You do not have permission to perform this action.';
    case 404:
      return CODE_MESSAGES.NOT_FOUND!;
    case 429:
      return CODE_MESSAGES.RATE_LIMITED!;
    case 500:
      return 'The server encountered an unexpected error (500). Please try again.';
    case 502:
    case 503:
    case 504:
      return `The API server is temporarily unavailable or unreachable (${status}). Please try again shortly.`;
    default:
      if (status >= 500) {
        return `The server encountered an error (${status}). Please try again.`;
      }
      return null;
  }
}

/** Context-appropriate message for an error, falling back to the server message. */
export function describeApiError(error: unknown, fallback: string): string {
  const e = error as { code?: string; status?: number; message?: string } | null;
  if (e?.code && CODE_MESSAGES[e.code]) {
    return CODE_MESSAGES[e.code]!;
  }
  if (e?.code === 'VALIDATION_ERROR' && e?.message === 'Validation failed') {
    return 'Please check your input and try again.';
  }
  if (isNetworkError(error, e?.message)) {
    return NETWORK_ERROR_MESSAGE;
  }
  if (e?.message) {
    const rawStatusMatch = /^API error (\d+)$/.exec(e.message);
    if (rawStatusMatch) {
      const statusMsg = describeHttpStatus(Number(rawStatusMatch[1]));
      if (statusMsg) return statusMsg;
    }
    return e.message;
  }
  if (typeof e?.status === 'number') {
    const statusMsg = describeHttpStatus(e.status);
    if (statusMsg) return statusMsg;
  }
  return fallback;
}
