/** Expected failures owned by the one-brain-chat plugin. */

export type OneBrainErrorCode =
  | 'INVALID_ARGS'
  | 'INVALID_CHAT_ID'
  | 'TARGET_NOT_WHITELISTED'
  | 'RATE_LIMITED'
  | 'BOUND_SESSION_REQUIRED'
  | 'ONEBOT_DISCONNECTED'
  | 'ONEBOT_ACTION_FAILED'
  | 'ONEBOT_TIMEOUT'
  | 'ONEBOT_PROTOCOL_ERROR'
  | 'SERVICE_STOPPED'

/** Optional structured details carried by a {@link OneBrainError}. */
export interface OneBrainErrorOptions extends ErrorOptions {
  /** Milliseconds to wait before retrying after `RATE_LIMITED`. */
  readonly retryAfterMs?: number
}

/** Structured runtime failure surfaced through tool results and logs. */
export class OneBrainError extends Error {
  override readonly name = 'OneBrainError'

  /** Milliseconds until the next outbound slot is admitted, when known. */
  readonly retryAfterMs: number | undefined

  /**
   * @param code Stable failure classification.
   * @param message Actionable failure summary.
   * @param options Optional original cause and retry hint.
   */
  constructor(
    readonly code: OneBrainErrorCode,
    message: string,
    options?: OneBrainErrorOptions,
  ) {
    super(message, options)
    this.retryAfterMs = options?.retryAfterMs
  }
}
