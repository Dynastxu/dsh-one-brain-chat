/** Pure draft parsing and config-form operation builders for the OneBot settings page. */

import {
  DEFAULT_ACCESS_TOKEN,
  DEFAULT_ACTION_DELAY_JITTER_MS,
  DEFAULT_ACTION_DELAY_SECONDS,
  DEFAULT_ALLOWED_GROUPS,
  DEFAULT_ALLOWED_USERS,
  DEFAULT_MAX_SLEEP_SECONDS,
  DEFAULT_MENTION_WINDOW_SECONDS,
  DEFAULT_MESSAGE_WAKE,
  DEFAULT_NOTIFY_DEBOUNCE_MS,
  DEFAULT_POKE_WAKE,
  DEFAULT_RATE_LIMIT_MODE,
  DEFAULT_RATE_LIMIT_SECONDS,
  DEFAULT_RECONNECT_MS,
  DEFAULT_REQUEST_TIMEOUT_MS,
  DEFAULT_SESSION_ID,
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WS_URL,
  MESSAGE_WAKE_MODES,
  POKE_WAKE_MODES,
  RATE_LIMIT_MODES,
  type MessageWakeMode,
  type PokeWakeMode,
  type RateLimitMode,
} from '../defaults.ts'

export const SETTINGS_FIELDS = [
  'wsUrl',
  'accessToken',
  'reconnectMs',
  'requestTimeoutMs',
  'notifyDebounceMs',
  'maxSleepSeconds',
  'allowedGroups',
  'allowedUsers',
  'pokeWake',
  'messageWake',
  'mentionWindowSeconds',
  'rateLimitSeconds',
  'rateLimitMode',
  'actionDelaySeconds',
  'actionDelayJitterMs',
  'sessionId',
  'workspaceId',
] as const

export type SettingsField = typeof SETTINGS_FIELDS[number]

/** Plain runtime settings as resolved by the Host Config schema. */
export interface OneBotSettings {
  readonly wsUrl?: string
  readonly accessToken?: string
  readonly reconnectMs?: number
  readonly requestTimeoutMs?: number
  readonly notifyDebounceMs?: number
  readonly maxSleepSeconds?: number
  readonly allowedGroups?: readonly string[]
  readonly allowedUsers?: readonly string[]
  readonly pokeWake?: PokeWakeMode
  readonly messageWake?: MessageWakeMode
  readonly mentionWindowSeconds?: number
  readonly rateLimitSeconds?: number
  readonly rateLimitMode?: RateLimitMode
  readonly actionDelaySeconds?: number
  readonly actionDelayJitterMs?: number
  readonly sessionId?: string
  readonly workspaceId?: string
}

/** Validated plain values from one editing draft. */
export interface DraftValues {
  readonly wsUrl: string
  readonly accessToken: string
  readonly reconnectMs: number
  readonly requestTimeoutMs: number
  readonly notifyDebounceMs: number
  readonly maxSleepSeconds: number
  readonly allowedGroups: readonly string[]
  readonly allowedUsers: readonly string[]
  readonly pokeWake: PokeWakeMode
  readonly messageWake: MessageWakeMode
  readonly mentionWindowSeconds: number
  readonly rateLimitSeconds: number
  readonly rateLimitMode: RateLimitMode
  readonly actionDelaySeconds: number
  readonly actionDelayJitterMs: number
  readonly sessionId: string
  readonly workspaceId: string
}

/** Text state held by the controlled inputs. */
export interface Draft {
  readonly wsUrl: string
  readonly accessToken: string
  readonly reconnectMs: string
  readonly requestTimeoutMs: string
  readonly notifyDebounceMs: string
  readonly maxSleepSeconds: string
  readonly allowedGroups: string
  readonly allowedUsers: string
  readonly pokeWake: string
  readonly messageWake: string
  readonly mentionWindowSeconds: string
  readonly rateLimitSeconds: string
  readonly rateLimitMode: string
  readonly actionDelaySeconds: string
  readonly actionDelayJitterMs: string
  readonly sessionId: string
  readonly workspaceId: string
}

export type DraftErrorKey =
  | 'invalidWsUrl'
  | 'invalidReconnectMs'
  | 'invalidRequestTimeoutMs'
  | 'invalidNotifyDebounceMs'
  | 'invalidMaxSleepSeconds'
  | 'invalidAllowedGroups'
  | 'invalidAllowedUsers'
  | 'invalidPokeWake'
  | 'invalidMessageWake'
  | 'invalidMentionWindowSeconds'
  | 'invalidRateLimitSeconds'
  | 'invalidRateLimitMode'
  | 'invalidActionDelaySeconds'
  | 'invalidActionDelayJitterMs'

export type DraftErrors = Partial<Record<SettingsField, DraftErrorKey>>

/** One field operation compatible with `ConfigForm.mutate`. */
export type ConfigPathOp =
  | { readonly op: 'set'; readonly path: readonly string[]; readonly value: string | number | string[] }
  | { readonly op: 'unset'; readonly path: readonly string[] }

export const DEFAULT_VALUES: DraftValues = {
  wsUrl: DEFAULT_WS_URL,
  accessToken: DEFAULT_ACCESS_TOKEN,
  reconnectMs: DEFAULT_RECONNECT_MS,
  requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
  notifyDebounceMs: DEFAULT_NOTIFY_DEBOUNCE_MS,
  maxSleepSeconds: DEFAULT_MAX_SLEEP_SECONDS,
  allowedGroups: [...DEFAULT_ALLOWED_GROUPS],
  allowedUsers: [...DEFAULT_ALLOWED_USERS],
  pokeWake: DEFAULT_POKE_WAKE,
  messageWake: DEFAULT_MESSAGE_WAKE,
  mentionWindowSeconds: DEFAULT_MENTION_WINDOW_SECONDS,
  rateLimitSeconds: DEFAULT_RATE_LIMIT_SECONDS,
  rateLimitMode: DEFAULT_RATE_LIMIT_MODE,
  actionDelaySeconds: DEFAULT_ACTION_DELAY_SECONDS,
  actionDelayJitterMs: DEFAULT_ACTION_DELAY_JITTER_MS,
  sessionId: DEFAULT_SESSION_ID,
  workspaceId: DEFAULT_WORKSPACE_ID,
}

function enumOrDefault<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return value !== undefined && (allowed as readonly string[]).includes(value) ? value as T : fallback
}

/** Empty/default text draft used before the Host's resolved configuration arrives. */
export function defaultDraft(): Draft {
  return {
    wsUrl: DEFAULT_VALUES.wsUrl,
    accessToken: DEFAULT_VALUES.accessToken,
    reconnectMs: String(DEFAULT_VALUES.reconnectMs),
    requestTimeoutMs: String(DEFAULT_VALUES.requestTimeoutMs),
    notifyDebounceMs: String(DEFAULT_VALUES.notifyDebounceMs),
    maxSleepSeconds: String(DEFAULT_VALUES.maxSleepSeconds),
    allowedGroups: DEFAULT_VALUES.allowedGroups.join(', '),
    allowedUsers: DEFAULT_VALUES.allowedUsers.join(', '),
    pokeWake: DEFAULT_VALUES.pokeWake,
    messageWake: DEFAULT_VALUES.messageWake,
    mentionWindowSeconds: String(DEFAULT_VALUES.mentionWindowSeconds),
    rateLimitSeconds: String(DEFAULT_VALUES.rateLimitSeconds),
    rateLimitMode: DEFAULT_VALUES.rateLimitMode,
    actionDelaySeconds: String(DEFAULT_VALUES.actionDelaySeconds),
    actionDelayJitterMs: String(DEFAULT_VALUES.actionDelayJitterMs),
    sessionId: DEFAULT_VALUES.sessionId,
    workspaceId: DEFAULT_VALUES.workspaceId,
  }
}

/**
 * Convert accepted resolved settings into controlled input text.
 * @param value Resolved settings from a config form snapshot, when available.
 * @returns Draft text for the form.
 */
export function draftFrom(value: OneBotSettings | undefined): Draft {
  if (value === undefined) return defaultDraft()
  return {
    wsUrl: value.wsUrl ?? DEFAULT_VALUES.wsUrl,
    accessToken: value.accessToken ?? DEFAULT_VALUES.accessToken,
    reconnectMs: String(value.reconnectMs ?? DEFAULT_VALUES.reconnectMs),
    requestTimeoutMs: String(value.requestTimeoutMs ?? DEFAULT_VALUES.requestTimeoutMs),
    notifyDebounceMs: String(value.notifyDebounceMs ?? DEFAULT_VALUES.notifyDebounceMs),
    maxSleepSeconds: String(value.maxSleepSeconds ?? DEFAULT_VALUES.maxSleepSeconds),
    allowedGroups: (value.allowedGroups ?? DEFAULT_VALUES.allowedGroups).join(', '),
    allowedUsers: (value.allowedUsers ?? DEFAULT_VALUES.allowedUsers).join(', '),
    pokeWake: enumOrDefault(value.pokeWake, POKE_WAKE_MODES, DEFAULT_VALUES.pokeWake),
    messageWake: enumOrDefault(value.messageWake, MESSAGE_WAKE_MODES, DEFAULT_VALUES.messageWake),
    mentionWindowSeconds: String(value.mentionWindowSeconds ?? DEFAULT_VALUES.mentionWindowSeconds),
    rateLimitSeconds: String(value.rateLimitSeconds ?? DEFAULT_VALUES.rateLimitSeconds),
    rateLimitMode: enumOrDefault(value.rateLimitMode, RATE_LIMIT_MODES, DEFAULT_VALUES.rateLimitMode),
    actionDelaySeconds: String(value.actionDelaySeconds ?? DEFAULT_VALUES.actionDelaySeconds),
    actionDelayJitterMs: String(value.actionDelayJitterMs ?? DEFAULT_VALUES.actionDelayJitterMs),
    sessionId: value.sessionId ?? DEFAULT_VALUES.sessionId,
    workspaceId: value.workspaceId ?? DEFAULT_VALUES.workspaceId,
  }
}

function parseInteger(
  text: string,
  minimum: number,
  field: SettingsField,
  errorKey: DraftErrorKey,
  errors: DraftErrors,
): number | undefined {
  const normalized = text.trim()
  if (!/^\d+$/u.test(normalized)) {
    errors[field] = errorKey
    return undefined
  }
  const value = Number(normalized)
  if (!Number.isSafeInteger(value) || value < minimum) {
    errors[field] = errorKey
    return undefined
  }
  return value
}

function parseWhitelist(
  text: string,
  prefix: 'g' | 'u',
  field: SettingsField,
  errorKey: DraftErrorKey,
  errors: DraftErrors,
): string[] | undefined {
  const pattern = prefix === 'g' ? /^g-(\d+)$/u : /^u-(\d+)$/u
  const values: string[] = []
  const seen = new Set<string>()
  for (const token of text.split(/[\s,，;；]+/u)) {
    if (token.length === 0) continue
    const match = pattern.exec(token)
    if (match === null) {
      errors[field] = errorKey
      return undefined
    }
    const numeric = Number(match[1])
    if (!Number.isSafeInteger(numeric) || numeric < 1) {
      errors[field] = errorKey
      return undefined
    }
    const canonical = `${prefix}-${numeric}`
    if (!seen.has(canonical)) {
      seen.add(canonical)
      values.push(canonical)
    }
  }
  return values
}

function parseEnum<T extends string>(
  text: string,
  allowed: readonly T[],
  field: SettingsField,
  errorKey: DraftErrorKey,
  errors: DraftErrors,
): T | undefined {
  const normalized = text.trim()
  if ((allowed as readonly string[]).includes(normalized)) {
    return normalized as T
  }
  errors[field] = errorKey
  return undefined
}

/**
 * Validate every controlled input without mutating the draft.
 * @param draft Current input text.
 * @returns Parsed values when valid, plus field-specific error keys.
 */
export function parseDraft(draft: Draft): { readonly values?: DraftValues; readonly errors: DraftErrors } {
  const errors: DraftErrors = {}
  const wsUrl = draft.wsUrl.trim()
  let validUrl = false
  try {
    const parsed = new URL(wsUrl)
    validUrl = parsed.protocol === 'ws:' || parsed.protocol === 'wss:'
  } catch {
    // Invalid URLs are reported through the localized field error below.
  }
  if (!validUrl) errors.wsUrl = 'invalidWsUrl'
  const reconnectMs = parseInteger(draft.reconnectMs, 1, 'reconnectMs', 'invalidReconnectMs', errors)
  const requestTimeoutMs = parseInteger(draft.requestTimeoutMs, 1, 'requestTimeoutMs', 'invalidRequestTimeoutMs', errors)
  const notifyDebounceMs = parseInteger(draft.notifyDebounceMs, 0, 'notifyDebounceMs', 'invalidNotifyDebounceMs', errors)
  const maxSleepSeconds = parseInteger(draft.maxSleepSeconds, 0, 'maxSleepSeconds', 'invalidMaxSleepSeconds', errors)
  const allowedGroups = parseWhitelist(draft.allowedGroups, 'g', 'allowedGroups', 'invalidAllowedGroups', errors)
  const allowedUsers = parseWhitelist(draft.allowedUsers, 'u', 'allowedUsers', 'invalidAllowedUsers', errors)
  const pokeWake = parseEnum(draft.pokeWake, POKE_WAKE_MODES, 'pokeWake', 'invalidPokeWake', errors)
  const messageWake = parseEnum(draft.messageWake, MESSAGE_WAKE_MODES, 'messageWake', 'invalidMessageWake', errors)
  const mentionWindowSeconds = parseInteger(draft.mentionWindowSeconds, 0, 'mentionWindowSeconds', 'invalidMentionWindowSeconds', errors)
  const rateLimitSeconds = parseInteger(draft.rateLimitSeconds, 0, 'rateLimitSeconds', 'invalidRateLimitSeconds', errors)
  const rateLimitMode = parseEnum(draft.rateLimitMode, RATE_LIMIT_MODES, 'rateLimitMode', 'invalidRateLimitMode', errors)
  const actionDelaySeconds = parseInteger(draft.actionDelaySeconds, 0, 'actionDelaySeconds', 'invalidActionDelaySeconds', errors)
  const actionDelayJitterMs = parseInteger(draft.actionDelayJitterMs, 0, 'actionDelayJitterMs', 'invalidActionDelayJitterMs', errors)
  if (Object.keys(errors).length > 0
    || reconnectMs === undefined || requestTimeoutMs === undefined
    || notifyDebounceMs === undefined || maxSleepSeconds === undefined
    || allowedGroups === undefined || allowedUsers === undefined
    || pokeWake === undefined || messageWake === undefined || mentionWindowSeconds === undefined
    || rateLimitSeconds === undefined || rateLimitMode === undefined
    || actionDelaySeconds === undefined || actionDelayJitterMs === undefined) {
    return { errors }
  }
  return {
    values: {
      wsUrl,
      accessToken: draft.accessToken,
      reconnectMs,
      requestTimeoutMs,
      notifyDebounceMs,
      maxSleepSeconds,
      allowedGroups,
      allowedUsers,
      pokeWake,
      messageWake,
      mentionWindowSeconds,
      rateLimitSeconds,
      rateLimitMode,
      actionDelaySeconds,
      actionDelayJitterMs,
      sessionId: draft.sessionId.trim(),
      workspaceId: draft.workspaceId.trim(),
    },
    errors,
  }
}

function sameValue(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => item === right[index])
  }
  return left === right
}

/**
 * Build one atomic operation list for fields whose validated value differs
 * from the Host's current resolved value. Values equal to the schema default
 * are unset so the configuration inherits rather than duplicating defaults.
 * @param values Validated draft values.
 * @param current Current resolved settings snapshot.
 * @returns Ordered atomic config-form operations.
 */
export function draftOps(values: DraftValues, current: OneBotSettings | undefined): ConfigPathOp[] {
  const ops: ConfigPathOp[] = []
  for (const field of SETTINGS_FIELDS) {
    const next: DraftValues[SettingsField] = values[field]
    const fallback: DraftValues[SettingsField] = DEFAULT_VALUES[field]
    const existing: DraftValues[SettingsField] | OneBotSettings[SettingsField] = current?.[field] ?? fallback
    if (sameValue(next, existing)) continue
    if (sameValue(next, fallback)) {
      ops.push({ op: 'unset', path: [field] })
    } else if (Array.isArray(next)) {
      const value: string[] = [...next]
      ops.push({ op: 'set', path: [field], value })
    } else {
      ops.push({ op: 'set', path: [field], value: next as string | number })
    }
  }
  return ops
}

/** Operations that clear every user override and restore schema defaults. */
export const RESET_OPERATIONS: readonly ConfigPathOp[] = SETTINGS_FIELDS.map(field => ({
  op: 'unset',
  path: [field],
}))
