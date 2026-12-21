/** Global outbound send limiter with FIFO admission and human-like action delay. */

import type { RateLimitMode } from './defaults.ts'
import { OneBrainError } from './errors.ts'

/** Current limiter behavior derived from validated plugin configuration. */
export interface RateLimitPolicy {
  readonly rateLimitSeconds: number
  readonly rateLimitMode: RateLimitMode
  readonly actionDelaySeconds: number
  readonly actionDelayJitterMs: number
}

/** Injectable time, sleep, and randomness used for deterministic tests. */
export interface RateLimiterDependencies {
  readonly now?: () => number
  readonly sleep?: (milliseconds: number, signal?: AbortSignal) => Promise<void>
  readonly random?: () => number
}

interface QueueWaiter {
  settled: boolean
  resolve: () => void
  reject: (error: unknown) => void
}

/**
 * Construct an abort error without relying on the DOMException constructor.
 * @returns Error named `AbortError`.
 */
export function createAbortError(): Error {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

/**
 * Resolve the rejection reason for one aborted signal.
 * @param signal Aborted signal.
 * @returns `signal.reason` when present, otherwise a fresh `AbortError`.
 */
export function abortReason(signal: AbortSignal | undefined): unknown {
  return signal?.reason ?? createAbortError()
}

function defaultSleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal))
      return
    }
    let settled = false
    const onAbort = (): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(abortReason(signal))
    }
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, Math.max(0, milliseconds))
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Serializes outbound sends across one service instance. Requests acquire a
 * FIFO admission slot, then wait the configured human-like action delay before
 * running the action. Aborts cancel either wait without running the action.
 */
export class RateLimiter {
  private policy: RateLimitPolicy
  private readonly now: () => number
  private readonly sleep: (milliseconds: number, signal?: AbortSignal) => Promise<void>
  private readonly random: () => number
  private nextAllowedAt = 0
  private readonly queue: QueueWaiter[] = []
  private wakeAt: number | undefined
  private wakeAbort: AbortController | undefined

  /**
   * @param policy Initial validated limiter configuration.
   * @param dependencies Optional clock, sleep, and randomness injections.
   */
  constructor(policy: RateLimitPolicy, dependencies: RateLimiterDependencies = {}) {
    this.policy = { ...policy }
    this.now = dependencies.now ?? (() => Date.now())
    this.sleep = dependencies.sleep ?? defaultSleep
    this.random = dependencies.random ?? (() => Math.random())
  }

  /**
   * Adopt a new validated limiter configuration.
   * @param policy Current limiter configuration.
   */
  updatePolicy(policy: RateLimitPolicy): void {
    this.policy = { ...policy }
    if (policy.rateLimitSeconds <= 0) {
      this.nextAllowedAt = 0
      this.pump()
    }
  }

  /**
   * Acquire admission, apply the human-like action delay, then run one action.
   * @param signal Optional cancellation signal for the waiting and delay phases.
   * @param action Outbound send action.
   * @returns The action's result.
   */
  async run<Value>(signal: AbortSignal | undefined, action: () => Promise<Value>): Promise<Value> {
    if (signal?.aborted) throw abortReason(signal)
    await this.acquire(signal)
    await this.delay(signal)
    if (signal?.aborted) throw abortReason(signal)
    return action()
  }

  /** Wait until this request's FIFO admission slot is granted. */
  private acquire(signal: AbortSignal | undefined): Promise<void> {
    if (signal?.aborted) return Promise.reject(abortReason(signal))
    if (this.policy.rateLimitSeconds <= 0) return Promise.resolve()
    const now = this.now()
    if (this.policy.rateLimitMode === 'error') {
      if (now < this.nextAllowedAt) {
        const retryAfterMs = Math.max(1, Math.ceil(this.nextAllowedAt - now))
        return Promise.reject(new OneBrainError(
          'RATE_LIMITED',
          `Outbound rate limit exceeded; retry in ${String(Math.ceil(retryAfterMs / 1_000))} second(s).`,
          { retryAfterMs },
        ))
      }
      this.nextAllowedAt = now + this.policy.rateLimitSeconds * 1_000
      return Promise.resolve()
    }
    if (this.queue.length === 0 && now >= this.nextAllowedAt) {
      this.nextAllowedAt = now + this.policy.rateLimitSeconds * 1_000
      return Promise.resolve()
    }
    return new Promise<void>((resolve, reject) => {
      let settled = false
      const waiter: QueueWaiter = {
        settled: false,
        resolve: () => {
          if (settled) return
          settled = true
          detach()
          resolve()
        },
        reject: (error: unknown) => {
          if (settled) return
          settled = true
          detach()
          reject(error)
        },
      }
      const onAbort = (): void => {
        if (settled) return
        settled = true
        waiter.settled = true
        const index = this.queue.indexOf(waiter)
        if (index !== -1) this.queue.splice(index, 1)
        detach()
        reject(abortReason(signal))
        this.pump()
      }
      const detach = (): void => {
        signal?.removeEventListener('abort', onAbort)
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.queue.push(waiter)
      this.pump()
    })
  }

  /** Admit queued requests in arrival order while slots are available. */
  private pump(): void {
    while (this.queue.length > 0) {
      const now = this.now()
      if (now < this.nextAllowedAt) {
        this.ensureWake()
        return
      }
      const waiter = this.queue.shift()
      if (waiter === undefined) return
      if (waiter.settled) continue
      waiter.settled = true
      this.nextAllowedAt = now + this.policy.rateLimitSeconds * 1_000
      waiter.resolve()
    }
    this.cancelWake()
  }

  /** Schedule one pump at the next admission time. */
  private ensureWake(): void {
    if (this.wakeAt !== undefined) return
    const wait = this.nextAllowedAt - this.now()
    if (wait <= 0) return
    this.wakeAt = this.nextAllowedAt
    const controller = new AbortController()
    this.wakeAbort = controller
    const clear = (): void => {
      if (this.wakeAbort === controller) {
        this.wakeAbort = undefined
        this.wakeAt = undefined
      }
    }
    void this.sleep(wait, controller.signal).then(() => {
      clear()
      this.pump()
    }, () => {
      clear()
      this.pump()
    })
  }

  /** Drop a pending admission timer once no queued request needs it. */
  private cancelWake(): void {
    const controller = this.wakeAbort
    this.wakeAbort = undefined
    this.wakeAt = undefined
    controller?.abort(createAbortError())
  }

  /** Apply the configured action delay with uniform integer jitter. */
  private async delay(signal: AbortSignal | undefined): Promise<void> {
    const { actionDelaySeconds, actionDelayJitterMs } = this.policy
    if (actionDelaySeconds <= 0) return
    const baseMs = actionDelaySeconds * 1_000
    let offset = 0
    if (actionDelayJitterMs > 0) {
      const raw = this.random()
      const bounded = Math.min(Math.max(Number.isFinite(raw) ? raw : 0.5, 0), 1)
      const span = 2 * actionDelayJitterMs + 1
      offset = Math.min(actionDelayJitterMs, Math.max(-actionDelayJitterMs, Math.floor(bounded * span) - actionDelayJitterMs))
    }
    const total = Math.max(0, baseMs + offset)
    if (total <= 0) return
    if (signal?.aborted) throw abortReason(signal)
    await this.sleep(total, signal)
  }
}
