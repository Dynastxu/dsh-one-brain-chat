/** OneBot v11 WebSocket client and inbound event normalization. */

import WebSocket, { type RawData } from 'ws'
import { parseChatId } from './chat-id.ts'
import { OneBrainError } from './errors.ts'
import type { ChatId, OutgoingMessageContent } from './types.ts'

/** Incoming message rendered from one OneBot `message` event. */
export interface IncomingOneBotMessage {
  readonly kind: 'message'
  readonly chatId: ChatId
  readonly senderUserId: number
  readonly name: string
  readonly msg: string
  readonly externalId?: string
  readonly replyTo?: string
  readonly mentionsSelf: boolean
  readonly mentions: number[]
  readonly receivedAt: number
}

/** Incoming poke rendered from one OneBot notify/poke notice event. */
export interface IncomingOneBotPoke {
  readonly kind: 'poke'
  readonly chatId: ChatId
  readonly senderUserId: number
  readonly name: string
  readonly targetUserId: number
  readonly targetsSelf: boolean
  readonly receivedAt: number
}

/** Normalized inbound OneBot event accepted by the chat service. */
export type IncomingOneBotEvent = IncomingOneBotMessage | IncomingOneBotPoke

/** Logger surface used by the transport without coupling it to Cordis. */
export interface OneBotLogger {
  info(message: string): void
  warn(message: string, error?: unknown): void
}

/** Connection and request policy for one forward WebSocket endpoint. */
export interface OneBotClientOptions {
  readonly url: string
  readonly accessToken: string
  readonly reconnectMs: number
  readonly requestTimeoutMs: number
}

interface PendingRequest {
  readonly resolve: (data: unknown) => void
  readonly reject: (error: Error) => void
  readonly timer: ReturnType<typeof setTimeout>
}

interface RecordValue {
  readonly [key: string]: unknown
}

interface ParsedSegment {
  readonly type: string
  readonly data: RecordValue
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim().length > 0) return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return undefined
}

function numericId(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value
  if (typeof value === 'string' && /^\d+$/u.test(value)) {
    const parsed = Number(value)
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed
  }
  return undefined
}

/** Decode the entity escapes OneBot uses inside CQ code parameters and text. */
function decodeCqEntity(value: string): string {
  return value
    .replace(/&#91;/gu, '[')
    .replace(/&#93;/gu, ']')
    .replace(/&#44;/gu, ',')
    .replace(/&amp;/gu, '&')
}

/** Split a CQ-code string into typed text/at/reply/... segments. */
function parseCqSegments(text: string): ParsedSegment[] {
  const segments: ParsedSegment[] = []
  const pattern = /\[CQ:([A-Za-z0-9_-]+)(?:,([^\]]*))?\]/gu
  let lastIndex = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > lastIndex) {
      segments.push({ type: 'text', data: { text: decodeCqEntity(text.slice(lastIndex, index)) } })
    }
    const type = match[1] ?? 'unknown'
    const data: Record<string, unknown> = {}
    const rawParams = match[2]
    if (rawParams !== undefined) {
      for (const pair of rawParams.split(',')) {
        const equals = pair.indexOf('=')
        if (equals === -1) continue
        data[pair.slice(0, equals)] = decodeCqEntity(pair.slice(equals + 1))
      }
    }
    segments.push({ type, data })
    lastIndex = index + match[0].length
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', data: { text: decodeCqEntity(text.slice(lastIndex)) } })
  }
  return segments
}

/** Normalize either a OneBot segment array or a CQ-code string into segments. */
function parseMessageSegments(message: unknown, rawMessage?: unknown): ParsedSegment[] {
  if (typeof message === 'string') return parseCqSegments(message)
  if (Array.isArray(message)) {
    const segments: ParsedSegment[] = []
    for (const item of message) {
      if (!isRecord(item)) continue
      const type = typeof item.type === 'string' ? item.type : 'unknown'
      const data = isRecord(item.data) ? item.data : {}
      segments.push({ type, data })
    }
    return segments
  }
  if (typeof rawMessage === 'string') return parseCqSegments(rawMessage)
  return []
}

function renderSegmentValue(type: string, data: RecordValue): string {
  switch (type) {
    case 'text':
      return typeof data.text === 'string' ? data.text : ''
    case 'at':
      return `@${nonEmptyString(data.name) ?? nonEmptyString(data.qq) ?? ''}`
    case 'image':
      return '[image]'
    case 'face':
      return '[face]'
    case 'record':
      return '[voice]'
    case 'video':
      return '[video]'
    case 'file':
      return '[file]'
    case 'reply':
      return '[reply]'
    case 'json':
    case 'xml':
      return '[card message]'
    case 'forward':
      return '[forwarded message]'
    case 'poke':
      return '[poke]'
    case 'location':
      return '[location]'
    case 'contact':
      return '[contact card]'
    default:
      return `[${type}]`
  }
}

function renderSegments(segments: readonly ParsedSegment[]): string {
  return segments.map(segment => renderSegmentValue(segment.type, segment.data)).join('')
}

interface MessageMetadata {
  readonly replyTo?: string
  readonly mentionsSelf: boolean
  readonly mentions: number[]
}

function extractMessageMetadata(segments: readonly ParsedSegment[], selfId: number | undefined): MessageMetadata {
  let replyTo: string | undefined
  let mentionsSelf = false
  const mentions: number[] = []
  const seen = new Set<number>()
  for (const segment of segments) {
    if (segment.type === 'reply') {
      if (replyTo === undefined) replyTo = nonEmptyString(segment.data.id)
      continue
    }
    if (segment.type !== 'at') continue
    const mentioned = numericId(segment.data.qq)
    if (mentioned === undefined) continue
    if (selfId !== undefined && mentioned === selfId) {
      mentionsSelf = true
      continue
    }
    if (seen.has(mentioned)) continue
    seen.add(mentioned)
    mentions.push(mentioned)
  }
  return {
    ...(replyTo === undefined ? {} : { replyTo }),
    mentionsSelf,
    mentions,
  }
}

/**
 * Render a OneBot v11 message body into a stable plain-text representation.
 * @param message The event's `message` field (string or segment array).
 * @param rawMessage Fallback raw message string.
 * @returns Plain-text content with readable placeholders for non-text segments.
 */
export function renderOneBotMessage(message: unknown, rawMessage?: unknown): string {
  const text = renderSegments(parseMessageSegments(message, rawMessage))
  return text.length > 0 ? text : '[message]'
}

/**
 * Parse one OneBot v11 event into an incoming chat message.
 * Non-message events, the bot's own messages, and malformed ids return `undefined`.
 * @param event Decoded JSON event frame.
 * @param now Receipt time in Unix epoch milliseconds.
 * @returns Incoming message metadata, when the frame is an eligible chat message.
 */
export function parseOneBotMessage(event: unknown, now: number = Date.now()): IncomingOneBotMessage | undefined {
  if (!isRecord(event) || event.post_type !== 'message') return undefined
  const sender = isRecord(event.sender) ? event.sender : {}
  const userId = numericId(event.user_id) ?? numericId(sender.user_id)
  const selfId = numericId(event.self_id)
  if (userId === undefined) return undefined
  if (selfId !== undefined && userId === selfId) return undefined

  let chatId: ChatId
  if (event.message_type === 'group') {
    const groupId = numericId(event.group_id)
    if (groupId === undefined) return undefined
    chatId = `g-${groupId}`
  } else if (event.message_type === 'private') {
    chatId = `u-${userId}`
  } else {
    return undefined
  }
  if (parseChatId(chatId) === undefined) return undefined

  const name = nonEmptyString(sender.card)
    ?? nonEmptyString(sender.nickname)
    ?? nonEmptyString(sender.user_id)
    ?? nonEmptyString(userId)
    ?? 'Unknown user'
  const externalId = nonEmptyString(event.message_id)
  const segments = parseMessageSegments(event.message, event.raw_message)
  const rendered = renderSegments(segments)
  const metadata = extractMessageMetadata(segments, selfId)
  return {
    kind: 'message',
    chatId,
    senderUserId: userId,
    name,
    msg: rendered.length > 0 ? rendered : '[message]',
    ...(externalId === undefined ? {} : { externalId }),
    ...(metadata.replyTo === undefined ? {} : { replyTo: metadata.replyTo }),
    mentionsSelf: metadata.mentionsSelf,
    mentions: metadata.mentions,
    receivedAt: now,
  }
}

/**
 * Parse one OneBot v11 poke notice into an incoming poke event.
 * Self-originated pokes and malformed ids return `undefined`.
 * @param event Decoded JSON event frame.
 * @param now Receipt time in Unix epoch milliseconds.
 * @returns Incoming poke metadata, when the frame is an eligible poke notice.
 */
export function parseOneBotPoke(event: unknown, now: number = Date.now()): IncomingOneBotPoke | undefined {
  if (!isRecord(event) || event.post_type !== 'notice') return undefined
  if (event.notice_type !== 'notify' || event.sub_type !== 'poke') return undefined
  const userId = numericId(event.user_id)
  const targetId = numericId(event.target_id)
  if (userId === undefined || targetId === undefined) return undefined
  const selfId = numericId(event.self_id)
  if (selfId !== undefined && userId === selfId) return undefined

  let chatId: ChatId
  if (event.group_id !== undefined && event.group_id !== null) {
    const groupId = numericId(event.group_id)
    if (groupId === undefined) return undefined
    chatId = `g-${groupId}`
  } else {
    chatId = `u-${userId}`
  }
  if (parseChatId(chatId) === undefined) return undefined

  const sender = isRecord(event.sender) ? event.sender : {}
  const name = nonEmptyString(sender.card) ?? nonEmptyString(sender.nickname) ?? 'Unknown user'
  return {
    kind: 'poke',
    chatId,
    senderUserId: userId,
    name,
    targetUserId: targetId,
    targetsSelf: selfId !== undefined && targetId === selfId,
    receivedAt: now,
  }
}

/**
 * Parse one OneBot v11 event into a normalized chat message or poke.
 * @param event Decoded JSON event frame.
 * @param now Receipt time in Unix epoch milliseconds.
 * @returns Incoming event metadata, when the frame is an eligible chat event.
 */
export function parseOneBotEvent(event: unknown, now: number = Date.now()): IncomingOneBotEvent | undefined {
  return parseOneBotMessage(event, now) ?? parseOneBotPoke(event, now)
}

/**
 * Extract the platform message id from a OneBot send action response.
 * @param data Raw `data` field of a successful OneBot action response.
 * @returns The non-empty message id as a string, when present.
 */
export function extractOneBotMessageId(data: unknown): string | undefined {
  if (!isRecord(data)) return undefined
  return nonEmptyString(data.message_id)
}

/**
 * OneBot v11 forward WebSocket transport. It reconnects after unexpected
 * disconnects and correlates JSON action responses by `echo`.
 */
export class OneBotClient {
  private socket: WebSocket | undefined
  private stopped = true
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined
  private requestCounter = 0
  private readonly pending = new Map<string, PendingRequest>()

  /**
   * @param options Endpoint, access token, and timing policy.
   * @param logger Plugin logger.
   * @param onMessage Callback for each eligible inbound chat message or poke.
   */
  constructor(
    private readonly options: OneBotClientOptions,
    private readonly logger: OneBotLogger,
    private readonly onMessage: (event: IncomingOneBotEvent) => void,
  ) {}

  /** Whether the underlying WebSocket is currently open and able to send actions. */
  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN
  }

  /** Start the connection loop. Repeated calls while active are ignored. */
  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.connect()
  }

  /** Stop without reconnecting and reject every in-flight action request. */
  stop(): void {
    if (this.stopped) return
    this.stopped = true
    if (this.reconnectTimer !== undefined) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
    this.rejectPending(new OneBrainError('SERVICE_STOPPED', 'OneBot connection stopped.'))
    const socket = this.socket
    this.socket = undefined
    if (socket !== undefined) {
      socket.removeAllListeners()
      socket.on('error', () => {
        // Closing an already-failing socket can emit one final transport error.
      })
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close()
      }
    }
  }

  /**
   * Send one semantic text message through the OneBot v11 action endpoint.
   * Plain text without a quote or mentions is sent as a string for broad
   * compatibility; quotes and mentions use a OneBot v11 segment array.
   * @param chatId Validated group key (`g-...`) or user id (`u-...`).
   * @param content Semantic message content, or a plain text string.
   * @returns The OneBot action's response data.
   */
  async sendMessage(chatId: ChatId, content: OutgoingMessageContent | string): Promise<unknown> {
    const parsed = parseChatId(chatId)
    if (parsed === undefined) {
      throw new OneBrainError('INVALID_CHAT_ID', `Invalid conversation id "${chatId}".`)
    }
    const normalized: OutgoingMessageContent = typeof content === 'string' ? { text: content } : content
    const replyTo = normalized.replyTo !== undefined && normalized.replyTo.length > 0
      ? normalized.replyTo
      : undefined
    const mentions = normalized.mentions ?? []
    let message: string | Array<{ type: string; data: Record<string, string> }>
    if (replyTo === undefined && mentions.length === 0) {
      message = normalized.text
    } else {
      const segments: Array<{ type: string; data: Record<string, string> }> = []
      if (replyTo !== undefined) segments.push({ type: 'reply', data: { id: replyTo } })
      for (const mention of mentions) segments.push({ type: 'at', data: { qq: String(mention) } })
      segments.push({ type: 'text', data: { text: normalized.text } })
      message = segments
    }
    if (parsed.kind === 'group') {
      return this.callAction('send_group_msg', { group_id: parsed.target, message })
    }
    return this.callAction('send_private_msg', { user_id: parsed.target, message })
  }

  /** Send one JSON action and await its echoed response. */
  private callAction(action: string, params: Record<string, unknown>): Promise<unknown> {
    const socket = this.socket
    if (socket === undefined || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new OneBrainError('ONEBOT_DISCONNECTED', 'OneBot is not connected; the message was not sent.'))
    }
    const echo = `one-brain-${Date.now()}-${++this.requestCounter}`
    const response = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(echo)
        reject(new OneBrainError('ONEBOT_TIMEOUT', `OneBot ${action} request timed out; the delivery result is unknown.`))
      }, this.options.requestTimeoutMs)
      this.pending.set(echo, { resolve, reject, timer })
    })
    socket.send(JSON.stringify({ action, params, echo }), (error?: Error | null) => {
      if (error === undefined || error === null) return
      const pending = this.pending.get(echo)
      if (pending === undefined) return
      this.pending.delete(echo)
      clearTimeout(pending.timer)
      pending.reject(new OneBrainError('ONEBOT_PROTOCOL_ERROR', 'Failed to send the OneBot request.', { cause: error }))
    })
    return response
  }

  /** Open one forward WebSocket endpoint with the configured bearer token. */
  private connect(): void {
    if (this.stopped) return
    let socket: WebSocket
    try {
      socket = new WebSocket(
        this.options.url,
        this.options.accessToken.length === 0
          ? undefined
          : { headers: { Authorization: `Bearer ${this.options.accessToken}` } },
      )
    } catch (error: unknown) {
      this.logger.warn('OneBot WebSocket 创建失败，将重试。', error)
      this.scheduleReconnect()
      return
    }
    this.socket = socket
    socket.on('open', () => {
      if (this.socket !== socket) return
      this.logger.info('OneBot WebSocket 已连接。')
    })
    socket.on('message', (data: RawData) => {
      if (this.socket !== socket) return
      this.handleFrame(data)
    })
    socket.on('error', (error: Error) => {
      if (this.socket !== socket) return
      this.logger.warn('OneBot WebSocket 连接错误。', error)
    })
    socket.on('close', () => {
      if (this.socket !== socket) return
      this.socket = undefined
      this.rejectPending(new OneBrainError('ONEBOT_DISCONNECTED', 'OneBot disconnected; unfinished deliveries have unknown results.'))
      this.scheduleReconnect()
    })
  }

  /** Schedule one reconnection attempt after the configured quiet interval. */
  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== undefined) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined
      this.connect()
    }, this.options.reconnectMs)
  }

  /** Reject and clear every pending action request. */
  private rejectPending(error: Error): void {
    for (const [echo, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
      this.pending.delete(echo)
    }
  }

  /** Decode and route one JSON WebSocket frame. */
  private handleFrame(data: RawData): void {
    let text: string
    try {
      text = Array.isArray(data)
        ? Buffer.concat(data).toString('utf8')
        : Buffer.isBuffer(data)
          ? data.toString('utf8')
          : Buffer.from(data as ArrayBuffer).toString('utf8')
    } catch (error: unknown) {
      this.logger.warn('OneBot 帧解码失败。', error)
      return
    }
    let value: unknown
    try {
      value = JSON.parse(text) as unknown
    } catch (error: unknown) {
      this.logger.warn('OneBot 返回了非 JSON 帧。', error)
      return
    }
    if (!isRecord(value)) return
    const echo = typeof value.echo === 'string' ? value.echo : undefined
    if (echo !== undefined) {
      const pending = this.pending.get(echo)
      if (pending !== undefined) {
        this.pending.delete(echo)
        clearTimeout(pending.timer)
        const failed = value.status === 'failed'
          || (typeof value.retcode === 'number' && value.retcode !== 0 && value.status !== 'async')
        if (failed) {
          const detail = nonEmptyString(value.wording) ?? nonEmptyString(value.message) ?? `retcode=${String(value.retcode)}`
          pending.reject(new OneBrainError('ONEBOT_ACTION_FAILED', `OneBot action failed: ${detail}`))
        } else {
          pending.resolve(value.data)
        }
        return
      }
    }
    const incoming = parseOneBotEvent(value)
    if (incoming !== undefined) this.onMessage(incoming)
  }
}
