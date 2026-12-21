/** Loader-facing volatile configuration schema and plain-value resolution. */

import Schema from '@deepseek-ai/schemastery'
import { normalizeAllowedGroups, normalizeAllowedUsers } from './chat-id.ts'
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
} from './defaults.ts'

/** Editable plugin configuration as plain values. */
export interface ConfigValues {
  /** OneBot v11 forward WebSocket URL. */
  wsUrl?: string
  /** Optional bearer token sent in the WebSocket Authorization header. */
  accessToken?: string
  /** Delay before reconnecting after a disconnect. */
  reconnectMs?: number
  /** Timeout for each OneBot action request. */
  requestTimeoutMs?: number
  /** Coalescing delay for new-event count notices. */
  notifyDebounceMs?: number
  /** Maximum accepted sleep duration in seconds; `0` removes the sleep tool. */
  maxSleepSeconds?: number
  /** Optional Session id to keep as the single brain; takes precedence over workspace. */
  sessionId?: string
  /** Optional Workspace id used to create and bind a Session when `sessionId` is empty. */
  workspaceId?: string
  /** Group keys allowed to exchange events; empty denies every group. */
  allowedGroups?: string[]
  /** Private user ids allowed to exchange events; empty denies every private chat. */
  allowedUsers?: string[]
  /** Poke wake policy, independent of message wake policy. */
  pokeWake?: PokeWakeMode
  /** Group message wake policy; private messages are always wake-eligible. */
  messageWake?: MessageWakeMode
  /** Seconds a self-mention keeps waking later messages from the same sender in the same group. */
  mentionWindowSeconds?: number
  /** Minimum seconds between outbound message admissions; `0` disables rate limiting. */
  rateLimitSeconds?: number
  /** Whether outbound sends wait for a slot (`queue`) or fail fast (`error`). */
  rateLimitMode?: RateLimitMode
  /** Base human-like delay before each outbound send, in seconds; `0` disables it. */
  actionDelaySeconds?: number
  /** Uniform jitter in milliseconds applied around the outbound delay. */
  actionDelayJitterMs?: number
}

/**
 * Loader-facing Config schema. Every field is volatile so the DSH Settings
 * page can persist it through `configForms` and commit it into the running
 * plugin without remounting the Host service.
 */
export const ConfigSchema = Schema.object({
  wsUrl: Schema.string().default(DEFAULT_WS_URL)
    .description('OneBot v11 正向 WebSocket 地址。')
    .volatile(),
  accessToken: Schema.string().default(DEFAULT_ACCESS_TOKEN)
    .description('可选的 OneBot access token，通过 Authorization: Bearer 请求头发送。')
    .volatile(),
  reconnectMs: Schema.number().step(1).min(1).default(DEFAULT_RECONNECT_MS)
    .description('OneBot 断线后的重连间隔，单位毫秒。')
    .volatile(),
  requestTimeoutMs: Schema.number().step(1).min(1).default(DEFAULT_REQUEST_TIMEOUT_MS)
    .description('单次 OneBot 操作请求的超时时间，单位毫秒。')
    .volatile(),
  notifyDebounceMs: Schema.number().step(1).min(0).default(DEFAULT_NOTIFY_DEBOUNCE_MS)
    .description('合并连续新事件计数的等待时间，单位毫秒。')
    .volatile(),
  maxSleepSeconds: Schema.number().step(1).min(0).default(DEFAULT_MAX_SLEEP_SECONDS)
    .description('sleep 工具允许的最大睡觉时长（秒），默认 28800（8 小时）；设为 0 时不提供 sleep 工具。')
    .volatile(),
  sessionId: Schema.string().default(DEFAULT_SESSION_ID)
    .description('要绑定为单脑的 Session id，优先级高于工作区；留空时在指定或默认工作区创建会话并自动回填。')
    .volatile(),
  workspaceId: Schema.string().default(DEFAULT_WORKSPACE_ID)
    .description('Session id 留空时要创建单脑会话的工作区 id；也留空时使用默认工作区。')
    .volatile(),
  allowedGroups: Schema.array(Schema.string()).default([...DEFAULT_ALLOWED_GROUPS])
    .description('允许参与收发事件的群号白名单，使用群键 g-<群号>；留空表示拒绝所有群聊。')
    .volatile(),
  allowedUsers: Schema.array(Schema.string()).default([...DEFAULT_ALLOWED_USERS])
    .description('允许参与收发事件的私聊用户白名单，使用用户 id u-<QQ号>；留空表示拒绝所有私聊。')
    .volatile(),
  pokeWake: Schema.union([...POKE_WAKE_MODES]).default(DEFAULT_POKE_WAKE)
    .description('戳一戳的唤醒策略：never 从不唤醒，any 任意戳一戳都唤醒，self-only 仅在被戳自己时唤醒。')
    .volatile(),
  messageWake: Schema.union([...MESSAGE_WAKE_MODES]).default(DEFAULT_MESSAGE_WAKE)
    .description('消息唤醒策略：all 全部唤醒，mention-only 仅提及自己时唤醒，mention-window 在提及自己后的时间窗内继续唤醒同群同发送者的消息。')
    .volatile(),
  mentionWindowSeconds: Schema.number().step(1).min(0).default(DEFAULT_MENTION_WINDOW_SECONDS)
    .description('mention-window 模式下，一次提及自己后保持唤醒的秒数；设为 0 表示不延长唤醒窗口。')
    .volatile(),
  rateLimitSeconds: Schema.number().step(1).min(0).default(DEFAULT_RATE_LIMIT_SECONDS)
    .description('两次出站消息发送许可之间的最小间隔（秒）；设为 0 表示关闭限流。')
    .volatile(),
  rateLimitMode: Schema.union([...RATE_LIMIT_MODES]).default(DEFAULT_RATE_LIMIT_MODE)
    .description('触发限流时的行为：queue 排队等待，error 立即返回限流错误。')
    .volatile(),
  actionDelaySeconds: Schema.number().step(1).min(0).default(DEFAULT_ACTION_DELAY_SECONDS)
    .description('每次出站发送前的基础拟人延迟（秒）；设为 0 时不延迟且忽略抖动。')
    .volatile(),
  actionDelayJitterMs: Schema.number().step(1).min(0).default(DEFAULT_ACTION_DELAY_JITTER_MS)
    .description('出站发送延迟的随机抖动范围（毫秒），在 ±该值之间均匀取值。')
    .volatile(),
})

/** Parsed Loader configuration: one stable volatile reference per field. */
export type Config = ReturnType<typeof ConfigSchema>

/** Configuration accepted by runtime helpers: Loader references or plain test values. */
export type ConfigInput = Config | ConfigValues

/** Fully resolved plain configuration used by runtime operations. */
export type ResolvedConfig = Required<ConfigValues>

interface Readable<T> {
  get(): T
}

function isReadable<T>(value: unknown): value is Readable<T> {
  return typeof value === 'object'
    && value !== null
    && 'get' in value
    && typeof (value as { get?: unknown }).get === 'function'
}

function readField<T>(value: T | Readable<T> | undefined): T | undefined {
  return isReadable<T>(value) ? value.get() : value
}

/**
 * Read current plain values from volatile Loader references (or plain values
 * supplied by tests/direct callers), filling schema defaults for absent fields.
 * @param input Loader parsed configuration or plain values.
 * @returns Detached plain values before URL and numeric validation.
 */
export function readConfigValues(input: ConfigInput = {}): Required<ConfigValues> {
  const allowedGroups = readField(input.allowedGroups) ?? DEFAULT_ALLOWED_GROUPS
  const allowedUsers = readField(input.allowedUsers) ?? DEFAULT_ALLOWED_USERS
  return {
    wsUrl: readField(input.wsUrl) ?? DEFAULT_WS_URL,
    accessToken: readField(input.accessToken) ?? DEFAULT_ACCESS_TOKEN,
    reconnectMs: readField(input.reconnectMs) ?? DEFAULT_RECONNECT_MS,
    requestTimeoutMs: readField(input.requestTimeoutMs) ?? DEFAULT_REQUEST_TIMEOUT_MS,
    notifyDebounceMs: readField(input.notifyDebounceMs) ?? DEFAULT_NOTIFY_DEBOUNCE_MS,
    maxSleepSeconds: readField(input.maxSleepSeconds) ?? DEFAULT_MAX_SLEEP_SECONDS,
    sessionId: (readField(input.sessionId) ?? DEFAULT_SESSION_ID).trim(),
    workspaceId: (readField(input.workspaceId) ?? DEFAULT_WORKSPACE_ID).trim(),
    allowedGroups: [...allowedGroups],
    allowedUsers: [...allowedUsers],
    pokeWake: readField(input.pokeWake) ?? DEFAULT_POKE_WAKE,
    messageWake: readField(input.messageWake) ?? DEFAULT_MESSAGE_WAKE,
    mentionWindowSeconds: readField(input.mentionWindowSeconds) ?? DEFAULT_MENTION_WINDOW_SECONDS,
    rateLimitSeconds: readField(input.rateLimitSeconds) ?? DEFAULT_RATE_LIMIT_SECONDS,
    rateLimitMode: readField(input.rateLimitMode) ?? DEFAULT_RATE_LIMIT_MODE,
    actionDelaySeconds: readField(input.actionDelaySeconds) ?? DEFAULT_ACTION_DELAY_SECONDS,
    actionDelayJitterMs: readField(input.actionDelayJitterMs) ?? DEFAULT_ACTION_DELAY_JITTER_MS,
  }
}

function assertEnum<Value extends string>(value: Value, allowed: readonly Value[], key: string): void {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`one-brain-chat: ${key} 必须是 ${allowed.join('、')} 之一。`)
  }
}

/**
 * Validate and normalize the current configuration values.
 * @param input Loader parsed configuration or plain values.
 * @returns Validated plain configuration with fresh, canonical whitelist arrays.
 * @throws Error when the URL, whitelist, enum, or numeric bound is invalid.
 */
export function resolveConfig(input: ConfigInput = {}): ResolvedConfig {
  const config = readConfigValues(input)
  let url: URL
  try {
    url = new URL(config.wsUrl)
  } catch (error: unknown) {
    throw new Error(`one-brain-chat: wsUrl 不是有效 URL：${String(config.wsUrl)}`, { cause: error })
  }
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
    throw new Error('one-brain-chat: wsUrl 必须使用 ws:// 或 wss://。')
  }
  for (const key of ['reconnectMs', 'requestTimeoutMs'] as const) {
    if (!Number.isInteger(config[key]) || config[key] < 1) {
      throw new Error(`one-brain-chat: ${key} 必须是正整数。`)
    }
  }
  for (const key of [
    'notifyDebounceMs',
    'maxSleepSeconds',
    'mentionWindowSeconds',
    'rateLimitSeconds',
    'actionDelaySeconds',
    'actionDelayJitterMs',
  ] as const) {
    if (!Number.isInteger(config[key]) || config[key] < 0) {
      throw new Error(`one-brain-chat: ${key} 必须是非负整数。`)
    }
  }
  assertEnum(config.pokeWake, POKE_WAKE_MODES, 'pokeWake')
  assertEnum(config.messageWake, MESSAGE_WAKE_MODES, 'messageWake')
  assertEnum(config.rateLimitMode, RATE_LIMIT_MODES, 'rateLimitMode')
  if (!Array.isArray(config.allowedGroups)) {
    throw new Error('one-brain-chat: allowedGroups 必须是字符串数组。')
  }
  if (!Array.isArray(config.allowedUsers)) {
    throw new Error('one-brain-chat: allowedUsers 必须是字符串数组。')
  }
  return {
    ...config,
    allowedGroups: normalizeAllowedGroups(config.allowedGroups),
    allowedUsers: normalizeAllowedUsers(config.allowedUsers),
  }
}
