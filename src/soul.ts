/** Character SOUL.md loading and per-Agent caching for single-brain chat mode. */

import { open, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'

/** File name loaded from the Session working directory root. */
export const SOUL_FILE_NAME = 'SOUL.md'

/** Maximum accepted SOUL.md size in bytes (64 KiB). */
export const SOUL_MAX_BYTES = 65_536

/** Structured result of reading one Session's SOUL.md file. */
export type SoulLoadResult =
  | { readonly kind: 'content'; readonly text: string; readonly bytes: number }
  | { readonly kind: 'missing' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'too-large'; readonly bytes: number }
  | { readonly kind: 'error'; readonly error: unknown }

/** Logging methods the soul cache consumes from the Host logger. */
export interface SoulLogger {
  /**
   * Record a non-error soul state transition.
   * @param message Human-readable log line.
   */
  info(message: string): void
  /**
   * Record a rejected or unreadable soul file.
   * @param message Human-readable log line.
   * @param error Optional underlying read failure.
   */
  warn(message: string, error?: unknown): void
}

/** Reads one Session working directory's root SOUL.md; injectable for deterministic cache tests. */
export type SoulReader = (cwd: string) => Promise<SoulLoadResult>

/**
 * Whether an unknown thrown value carries one of the given Node error codes.
 * @param error Caught value.
 * @param codes Accepted `code` strings.
 * @returns True when `error.code` matches one of the codes.
 */
function hasErrorCode(error: unknown, ...codes: string[]): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  const { code } = error
  return typeof code === 'string' && codes.includes(code)
}

/**
 * Stable diagnostic identity for an unreadable soul state.
 * @param error Caught value.
 * @returns Compact identity used to suppress repeated identical warnings.
 */
function errorIdentity(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    return error.code
  }
  if (error instanceof Error) return `${error.name}:${error.message}`
  return String(error)
}

/**
 * Read only `<cwd>/SOUL.md`, decoding UTF-8 and removing one leading byte-order mark.
 * Missing files and whitespace-only bodies are reported as structured no-soul results;
 * files above {@link SOUL_MAX_BYTES} are rejected without decoding any content.
 * @param cwd Session working directory; empty values produce a missing result.
 * @returns Structured outcome of the read.
 */
export async function readSoulFile(cwd: string): Promise<SoulLoadResult> {
  const directory = cwd.trim()
  if (directory.length === 0) return { kind: 'missing' }
  const path = join(directory, SOUL_FILE_NAME)
  let handle: FileHandle | undefined
  try {
    handle = await open(path, 'r')
    const stats = await handle.stat()
    if (!stats.isFile()) {
      return { kind: 'error', error: new Error(`${path} is not a regular file.`) }
    }
    if (stats.size > SOUL_MAX_BYTES) return { kind: 'too-large', bytes: stats.size }
    const buffer = Buffer.allocUnsafe(SOUL_MAX_BYTES + 1)
    let total = 0
    while (total < buffer.length) {
      const { bytesRead } = await handle.read(buffer, total, buffer.length - total, null)
      if (bytesRead === 0) break
      total += bytesRead
    }
    if (total > SOUL_MAX_BYTES) {
      return { kind: 'too-large', bytes: Math.max(stats.size, total) }
    }
    let text = buffer.subarray(0, total).toString('utf8')
    if (text.startsWith('\uFEFF')) text = text.slice(1)
    const trimmed = text.trim()
    if (trimmed.length === 0) return { kind: 'empty' }
    return { kind: 'content', text: trimmed, bytes: total }
  } catch (error: unknown) {
    if (hasErrorCode(error, 'ENOENT')) return { kind: 'missing' }
    return { kind: 'error', error }
  } finally {
    if (handle !== undefined) {
      await handle.close().catch((closeError: unknown) => {
        // A close failure cannot change the already determined read result.
        void closeError
      })
    }
  }
}

interface CachedSoul {
  text?: string
  lastDiagnostic?: string
}

/**
 * Per-Session cache of loaded SOUL.md bodies. Refreshes for one key are serialized,
 * missing or empty files clear the entry, and unreadable or oversized files retain
 * the last known good body without emitting repeated warnings for the same failure.
 */
export class SoulCache {
  private readonly entries = new Map<string, CachedSoul>()
  private readonly pending = new Map<string, Promise<void>>()

  /**
   * @param logger Destination for state-change and failure diagnostics.
   * @param reader File reader; defaults to {@link readSoulFile}.
   */
  constructor(
    private readonly logger: SoulLogger,
    private readonly reader: SoulReader = readSoulFile,
  ) {}

  /**
   * Return the cached non-empty SOUL.md body for a Session key.
   * @param key Stable Session cache key.
   * @returns Last known good body, or undefined when no soul is active.
   */
  text(key: string): string | undefined {
    return this.entries.get(key)?.text
  }

  /**
   * Reload the root SOUL.md for one Session key and apply the structured outcome to its cache.
   * Refreshes for one key run in call order. This method never rejects.
   * @param key Stable Session cache key.
   * @param cwd Session working directory, or undefined when no directory is known.
   * @returns Fulfillment after this refresh has been applied.
   */
  async refresh(key: string, cwd: string | undefined): Promise<void> {
    const previous = this.pending.get(key) ?? Promise.resolve()
    const task = previous.catch(() => undefined).then(() => this.apply(key, cwd))
    this.pending.set(key, task)
    try {
      await task
    } finally {
      if (this.pending.get(key) === task) this.pending.delete(key)
    }
  }

  /**
   * Apply one structured read outcome to the cache entry for a key.
   * @param key Stable Session cache key.
   * @param cwd Session working directory, or undefined when no directory is known.
   * @returns Fulfillment after logging and cache updates complete.
   */
  private async apply(key: string, cwd: string | undefined): Promise<void> {
    const previous = this.entries.get(key) ?? {}
    try {
      if (cwd === undefined || cwd.trim().length === 0) {
        if (previous.text !== undefined) {
          this.logger.info('one-brain-chat: 当前 Session 没有可用的工作目录，已清除缓存的 SOUL.md 角色设定。')
        }
        this.entries.delete(key)
        return
      }
      const directory = cwd.trim()
      const path = join(directory, SOUL_FILE_NAME)
      const result = await this.reader(directory)
      switch (result.kind) {
        case 'content': {
          this.entries.set(key, { text: result.text })
          if (previous.text !== result.text) {
            this.logger.info(`one-brain-chat: 已加载角色设定文件 ${path}（${String(result.bytes)} 字节）。`)
          }
          return
        }
        case 'missing':
        case 'empty': {
          this.entries.delete(key)
          if (previous.text !== undefined) {
            const state = result.kind === 'missing' ? '已不存在' : '为空'
            this.logger.info(`one-brain-chat: 角色设定文件 ${path} ${state}，已清除缓存的角色设定。`)
          }
          return
        }
        case 'too-large': {
          const diagnostic = `too-large:${String(result.bytes)}`
          if (previous.lastDiagnostic === diagnostic) return
          this.entries.set(key, { ...previous, lastDiagnostic: diagnostic })
          const kept = previous.text === undefined ? '未注入任何角色设定。' : '继续使用上一次有效的角色设定。'
          this.logger.warn(`one-brain-chat: 角色设定文件 ${path} 为 ${String(result.bytes)} 字节，超过 ${String(SOUL_MAX_BYTES)} 字节上限，已忽略该文件；${kept}`)
          return
        }
        case 'error': {
          const diagnostic = `error:${errorIdentity(result.error)}`
          if (previous.lastDiagnostic === diagnostic) return
          this.entries.set(key, { ...previous, lastDiagnostic: diagnostic })
          const kept = previous.text === undefined ? '未注入任何角色设定。' : '继续使用上一次有效的角色设定。'
          this.logger.warn(`one-brain-chat: 读取角色设定文件 ${path} 失败，已忽略本次读取；${kept}`, result.error)
          return
        }
      }
    } catch (error: unknown) {
      // Unexpected reader or logger failure: keep the last known good soul.
      try {
        this.logger.warn('one-brain-chat: 刷新 SOUL.md 角色设定时发生意外错误；继续使用上一次有效的角色设定。', error)
      } catch (logError: unknown) {
        // Logging must not make a refresh reject.
        void logError
      }
    }
  }
}
