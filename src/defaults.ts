/** Plain configuration defaults shared by the Host schema and browser settings form. */

export const DEFAULT_WS_URL = 'ws://127.0.0.1:3001'
export const DEFAULT_ACCESS_TOKEN = ''
export const DEFAULT_RECONNECT_MS = 5_000
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000
export const DEFAULT_NOTIFY_DEBOUNCE_MS = 250
export const DEFAULT_MAX_SLEEP_SECONDS = 28_800
export const DEFAULT_SESSION_ID = ''
export const DEFAULT_WORKSPACE_ID = ''
export const DEFAULT_ALLOWED_GROUPS: readonly string[] = []
export const DEFAULT_ALLOWED_USERS: readonly string[] = []

export const POKE_WAKE_MODES = ['never', 'any', 'self-only'] as const
export type PokeWakeMode = typeof POKE_WAKE_MODES[number]
export const DEFAULT_POKE_WAKE: PokeWakeMode = 'self-only'

export const MESSAGE_WAKE_MODES = ['all', 'mention-only', 'mention-window'] as const
export type MessageWakeMode = typeof MESSAGE_WAKE_MODES[number]
export const DEFAULT_MESSAGE_WAKE: MessageWakeMode = 'all'
export const DEFAULT_MENTION_WINDOW_SECONDS = 300

export const RATE_LIMIT_MODES = ['queue', 'error'] as const
export type RateLimitMode = typeof RATE_LIMIT_MODES[number]
export const DEFAULT_RATE_LIMIT_SECONDS = 5
export const DEFAULT_RATE_LIMIT_MODE: RateLimitMode = 'queue'
export const DEFAULT_ACTION_DELAY_SECONDS = 1
export const DEFAULT_ACTION_DELAY_JITTER_MS = 500

/** Loader entry id and settings namespace of the Host plugin row. */
export const ONE_BRAIN_CHAT_ENTRY_ID = 'one-brain-chat'
