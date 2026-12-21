/** Chat-id parsing shared by OneBot events and model-facing tools. */

import { OneBrainError } from './errors.ts'
import type { ChatId } from './types.ts'

const CHAT_ID_PATTERN = /^([gu])-(\d+)$/u

/** Parsed OneBot target rendered from a group key (`g-<number>`) or user id (`u-<number>`). */
export type ParsedChatId =
  | { readonly id: ChatId; readonly kind: 'group'; readonly target: number }
  | { readonly id: ChatId; readonly kind: 'private'; readonly target: number }

/**
 * Parse one chat id into its OneBot conversation kind and numeric target.
 * @param value Candidate chat id.
 * @returns The parsed id, or `undefined` when the format is invalid.
 */
export function parseChatId(value: string): ParsedChatId | undefined {
  const match = CHAT_ID_PATTERN.exec(value)
  if (match === null) return undefined
  const numeric = Number(match[2])
  if (!Number.isSafeInteger(numeric) || numeric <= 0) return undefined
  const kind = match[1] === 'g' ? 'group' : 'private'
  return { id: value as ChatId, kind, target: numeric }
}

/**
 * Validate a tool-supplied chat id.
 * @param value Candidate chat id.
 * @returns The validated branded id.
 * @throws OneBrainError with code `INVALID_CHAT_ID` when malformed.
 */
export function requireChatId(value: string): ChatId {
  const parsed = parseChatId(value)
  if (parsed === undefined) {
    throw new OneBrainError(
      'INVALID_CHAT_ID',
      `Invalid target "${value}": expected a group key (g-<group number>) or a user id (u-<user number>).`,
    )
  }
  return parsed.id
}

/**
 * Validate and canonicalize group-key whitelist entries, preserving first-seen order.
 * @param entries Raw whitelist entries from configuration.
 * @param optionName Configuration key named in validation errors.
 * @returns Canonical, deduplicated group keys.
 * @throws Error when an entry is not a group key (`g-<positive integer>`).
 */
export function normalizeAllowedGroups(entries: readonly string[], optionName = 'allowedGroups'): ChatId[] {
  return normalizeWhitelist(entries, 'group', optionName)
}

/**
 * Validate and canonicalize private user-id whitelist entries, preserving first-seen order.
 * @param entries Raw whitelist entries from configuration.
 * @param optionName Configuration key named in validation errors.
 * @returns Canonical, deduplicated user ids.
 * @throws Error when an entry is not a private user id (`u-<positive integer>`).
 */
export function normalizeAllowedUsers(entries: readonly string[], optionName = 'allowedUsers'): ChatId[] {
  return normalizeWhitelist(entries, 'private', optionName)
}

function normalizeWhitelist(entries: readonly string[], kind: 'group' | 'private', optionName: string): ChatId[] {
  const prefix = kind === 'group' ? 'g' : 'u'
  const label = kind === 'group' ? 'group keys (g-<group number>)' : 'user ids (u-<user number>)'
  const result: ChatId[] = []
  const seen = new Set<ChatId>()
  for (const raw of entries) {
    if (typeof raw !== 'string') {
      throw new Error(`one-brain-chat: ${optionName} 的每一项都必须是字符串形式的 ${label}。`)
    }
    const parsed = parseChatId(raw.trim())
    if (parsed === undefined || parsed.kind !== kind) {
      throw new Error(`one-brain-chat: ${optionName} 包含无效项 "${raw}"；只接受 ${label}。`)
    }
    const canonical = `${prefix}-${parsed.target}`
    if (seen.has(canonical)) continue
    seen.add(canonical)
    result.push(canonical)
  }
  return result
}

/**
 * Validate mention targets as private user ids, deduplicating while preserving order.
 * @param mentions Raw mention entries from a tool call or direct caller.
 * @returns Numeric QQ user ids in first-seen order.
 * @throws OneBrainError `INVALID_CHAT_ID` for malformed ids and `INVALID_ARGS` for group keys.
 */
export function requireMentionUserIds(mentions: readonly string[]): number[] {
  const seen = new Set<number>()
  const result: number[] = []
  for (const value of mentions) {
    if (typeof value !== 'string') {
      throw new OneBrainError('INVALID_ARGS', 'Each mention must be a user id (u-<user number>).')
    }
    const id = requireChatId(value)
    const parsed = parseChatId(id)
    if (parsed?.kind !== 'private') {
      throw new OneBrainError('INVALID_ARGS', `Invalid mention "${value}": expected a user id (u-<user number>), not a group key.`)
    }
    if (seen.has(parsed.target)) continue
    seen.add(parsed.target)
    result.push(parsed.target)
  }
  return result
}
