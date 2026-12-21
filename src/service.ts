/** Host service owning OneBot connectivity, unread state, waking, and blocking sleep. */

import { Service, type Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { MessageId, UserMessage } from '@deepseek-ai/dsh-llm'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller'
import type {} from '@deepseek-ai/dsh-api-workspace-controller'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-workspace'
import { ONE_BRAIN_CHAT_ENTRY_ID } from './defaults.ts'
import { oneBrainDomain } from './domain.ts'
import { OneBrainError } from './errors.ts'
import { parseChatId } from './chat-id.ts'
import { extractOneBotMessageId, OneBotClient, type IncomingOneBotEvent, type IncomingOneBotMessage } from './onebot.ts'
import { ConfigSchema, resolveConfig, type ConfigInput, type ResolvedConfig } from './config.ts'
import { abortReason, RateLimiter } from './rate-limit.ts'
import {
  ONE_BRAIN_PRESET_ID,
  type ChatId,
  type OutgoingMessageContent,
  type SendMessageResult,
  type SleepOutcome,
  type StoredUnreadEvent,
  type UnreadEventItem,
} from './types.ts'
import { SoulCache } from './soul.ts'
import { UnreadStore, type UnreadPersistence } from './unread-store.ts'

/** Maximum quoted-message previews retained for `quoted_text`. */
const RECENT_MESSAGE_CACHE_SIZE = 256

interface PendingInjectedNotice {
  readonly agent: Agent
  readonly message: UserMessage
  readonly count: number
}

interface AutoBoundSession {
  readonly sessionId: string
  readonly workspaceId: string
}

/**
 * Host-side runtime for one-brain chat mode. It owns the OneBot connection and
 * durable unread queue, injects or wakes the active preset session, and serves
 * the blocking sleep tool.
 */
export class OneBrainChatService extends Service {
  static inject = ['agents', 'storageDomain']
  static Config = ConfigSchema

  private readonly configSource: ConfigInput
  private config: ResolvedConfig
  private readonly configListeners = new Set<() => void>()
  private readonly soul: SoulCache
  private domain: Domain<typeof oneBrainDomain> | undefined
  private store!: UnreadStore
  private client: OneBotClient | undefined
  private boundAgent: Agent | undefined
  private autoBound: AutoBoundSession | undefined
  private bindingTask: Promise<Agent | undefined> | undefined
  private bindingGeneration = 0
  private pendingNoticeCount = 0
  /** Whether at least one pending notice came from a wake-eligible event (or startup unread). */
  private pendingWakeEligible = false
  private noticeTimer: ReturnType<typeof setTimeout> | undefined
  private noticing = false
  private stopping = false
  private readonly sleepWaiters = new Map<() => void, (error: unknown) => void>()
  private readonly pendingInjected = new Map<MessageId, PendingInjectedNotice>()
  private readonly limiter: RateLimiter
  private readonly recentMessages = new Map<string, string>()
  /** Active mention windows keyed by `${chatId}:${senderUserId}`, valued by expiry epoch ms. */
  private readonly mentionWindows = new Map<string, number>()
  private lastNoTargetNotice = 0

  /**
   * @param ctx Cordis context providing agents and domain storage.
   * @param config Loader volatile configuration references, or plain values.
   */
  constructor(ctx: Context, config: ConfigInput = {}) {
    super(ctx, 'oneBrainChat')
    this.configSource = config
    this.config = resolveConfig(config)
    this.soul = new SoulCache(ctx.logger)
    this.limiter = new RateLimiter({
      rateLimitSeconds: this.config.rateLimitSeconds,
      rateLimitMode: this.config.rateLimitMode,
      actionDelaySeconds: this.config.actionDelaySeconds,
      actionDelayJitterMs: this.config.actionDelayJitterMs,
    })
  }

  /** Open durable unread state, wire agent lifecycle events, and start OneBot. */
  protected async [Service.init](): Promise<void> {
    const ctx = this.ctx
    const domain = await ctx.storageDomain.open(oneBrainDomain)
    this.domain = domain
    const table = domain.table('unread')
    const persistence: UnreadPersistence = {
      put: (key, record) => table.put(key, record),
      deleteMany: keys => table.deleteMany(keys),
    }
    const initial: StoredUnreadEvent[] = [...table.entries()].map(([, record]) => record)
    this.store = new UnreadStore(persistence, initial, (error, record) => {
      ctx.logger.warn(`one-brain-chat: 未能持久化来自 ${record.chatId} 的未读事件，已暂存在内存中。`, error)
    })
    await this.purgeDisallowed()
    ctx.effect(() => async () => {
      await this.stop()
    }, 'one-brain-chat.runtime')

    ctx.on('agent/created', ({ agent }) => {
      this.onAgentCreated(agent)
      if (this.boundAgent === agent) void this.refreshSoul(agent)
    })
    ctx.on('agent/disposed', ({ agent }) => {
      this.onAgentDisposed(agent)
    })
    ctx.on('agent/status', ({ agent, status }) => {
      if (status === 'idle') this.rescueInjectedFor(agent)
    })
    ctx.on('agent/inbox/claimed', ({ message }) => {
      this.pendingInjected.delete(message.id)
    })
    ctx.on('agent/inbox/discarded', ({ message }) => {
      this.pendingInjected.delete(message.id)
    })
    ctx.on('loader/volatile-update', () => {
      this.applyVolatileUpdate()
    })

    // Any persisted unread event from a currently allowed target warrants a wake notice after a plugin reload.
    this.pendingNoticeCount = this.store.totalCount
    this.pendingWakeEligible = this.pendingNoticeCount > 0
    this.startClient()
    if (this.pendingNoticeCount > 0) this.scheduleNotice(0)
  }

  /** Maximum seconds the preset's sleep tool accepts; zero means the tool is omitted. */
  get maxSleepSeconds(): number {
    return this.config.maxSleepSeconds
  }

  /**
   * Observe accepted volatile configuration updates. The preset uses this to
   * add or remove its scoped sleep tool without remounting.
   * @param listener Called after the runtime has adopted a valid new configuration.
   * @returns Disposer that stops observing.
   */
  onConfigChange(listener: () => void): () => void {
    this.configListeners.add(listener)
    return () => { this.configListeners.delete(listener) }
  }

  /**
   * Reload the cached SOUL.md body for one Agent from its Session working directory.
   * Missing or empty files clear the soul; oversized or unreadable files keep the
   * last known good body. The returned promise never rejects.
   * @param agent Agent whose character soul is refreshed.
   * @returns Fulfillment after the cache has been updated.
   */
  async refreshSoul(agent: Agent): Promise<void> {
    try {
      await this.soul.refresh(agent.id, this.resolveSoulDirectory(agent))
    } catch (error: unknown) {
      this.ctx.logger.warn('one-brain-chat: 刷新 SOUL.md 角色设定失败；继续使用上一次有效的角色设定。', error)
    }
  }

  /**
   * Read the cached SOUL.md body for one Agent without filesystem I/O.
   * @param agent Agent whose soul is requested.
   * @returns Cached non-empty body, or undefined when no soul is active.
   */
  soulText(agent: Agent): string | undefined {
    return this.soul.text(agent.id)
  }

  /**
   * Whether a conversation key is currently allowed by the configured whitelist.
   * Empty whitelists deny all targets; groups and private chats are independent.
   * @param chatId Candidate group key (`g-...`) or user id (`u-...`).
   * @returns True only for a valid, whitelisted target.
   */
  isTargetAllowed(chatId: ChatId): boolean {
    const parsed = parseChatId(chatId)
    if (parsed === undefined) return false
    const canonical = `${parsed.kind === 'group' ? 'g' : 'u'}-${parsed.target}`
    return parsed.kind === 'group'
      ? this.config.allowedGroups.includes(canonical)
      : this.config.allowedUsers.includes(canonical)
  }

  /**
   * Whether an Agent is the single currently bound brain.
   * @param agent Candidate Agent, possibly undefined for calls outside a Session.
   * @returns True only when the identity equals the currently bound Agent.
   */
  isBoundAgent(agent: Agent | undefined): boolean {
    return agent !== undefined && this.boundAgent === agent
  }

  /**
   * Count unread events globally or in one whitelisted conversation.
   * @param chatId Optional validated conversation id.
   * @returns Current unread count.
   * @throws OneBrainError `TARGET_NOT_WHITELISTED` for a disallowed target.
   */
  unreadCount(chatId?: ChatId): number {
    this.assertStarted()
    if (chatId !== undefined) {
      this.assertTargetAllowed(chatId)
      return this.store.count(chatId)
    }
    let total = 0
    for (const id of this.store.chatIds()) {
      if (this.isTargetAllowed(id)) total += this.store.count(id)
    }
    return total
  }

  /** List whitelisted conversations that currently have at least one unread event. */
  unreadChatIds(): ChatId[] {
    this.assertStarted()
    return this.store.chatIds().filter(id => this.isTargetAllowed(id))
  }

  /**
   * Read and clear unread events from one whitelisted conversation.
   * @param chatId Conversation id.
   * @param limit Positive item cap, or `0` for all unread events.
   * @returns Removed events in arrival order, with `quoted_text` when cached.
   * @throws OneBrainError `TARGET_NOT_WHITELISTED` for a disallowed target.
   */
  async readUnread(chatId: ChatId, limit = 0): Promise<UnreadEventItem[]> {
    this.assertStarted()
    this.assertTargetAllowed(chatId)
    if (!Number.isInteger(limit) || limit < 0) {
      throw new OneBrainError('INVALID_ARGS', 'limit must be a non-negative integer.')
    }
    const items = await this.store.read(chatId, limit)
    return items.map((item) => {
      if (item.kind !== 'message' || item.reply_to === undefined) return item
      const quoted = this.recentMessages.get(`${chatId}:${item.reply_to}`)
      return quoted === undefined ? item : { ...item, quoted_text: quoted }
    })
  }

  /**
   * Validate and send one semantic text message over the active OneBot connection.
   * Validation and whitelist checks happen before the global limiter and delay.
   * @param chatId Validated conversation id.
   * @param content Semantic text, optional reply target, and numeric mentions.
   * @param signal Optional tool-call cancellation signal.
   * @returns The platform message id when OneBot returned one.
   */
  async sendMessage(chatId: ChatId, content: OutgoingMessageContent, signal?: AbortSignal): Promise<SendMessageResult> {
    this.assertStarted()
    const parsedTarget = parseChatId(chatId)
    if (parsedTarget === undefined) {
      throw new OneBrainError(
        'INVALID_CHAT_ID',
        `Invalid target "${chatId}": expected a group key (g-<group number>) or a user id (u-<user number>).`,
      )
    }
    this.assertTargetAllowed(chatId)
    if (typeof content.text !== 'string' || content.text.trim().length === 0) {
      throw new OneBrainError('INVALID_ARGS', 'Message text must not be empty or whitespace-only.')
    }
    let replyTo: string | undefined
    if (content.replyTo !== undefined) {
      if (typeof content.replyTo !== 'string' || content.replyTo.trim().length === 0) {
        throw new OneBrainError('INVALID_ARGS', 'reply_to must be a non-empty message_id when provided.')
      }
      replyTo = content.replyTo.trim()
    }
    let mentionIds: number[] = []
    if (content.mentions !== undefined) {
      if (!Array.isArray(content.mentions)) {
        throw new OneBrainError('INVALID_ARGS', 'mentions must be an array of user ids.')
      }
      for (const mention of content.mentions) {
        if (typeof mention !== 'number' || !Number.isSafeInteger(mention) || mention <= 0) {
          throw new OneBrainError('INVALID_ARGS', 'Each mention must be a valid user id (u-<user number>).')
        }
      }
      if (parsedTarget.kind === 'private' && content.mentions.length > 0) {
        throw new OneBrainError('INVALID_ARGS', 'Mentions are only allowed in group messages.')
      }
      mentionIds = [...new Set(content.mentions)]
    }
    const client = this.client
    if (client === undefined || client.connected === false) {
      throw new OneBrainError('ONEBOT_DISCONNECTED', 'OneBot is not connected; the message was not sent.')
    }
    const outgoing: OutgoingMessageContent = {
      text: content.text,
      ...(replyTo === undefined ? {} : { replyTo }),
      ...(mentionIds.length === 0 ? {} : { mentions: mentionIds }),
    }
    return this.limiter.run(signal, async () => {
      const data = await client.sendMessage(chatId, outgoing)
      const messageId = extractOneBotMessageId(data)
      if (messageId !== undefined) this.cacheMessage(chatId, messageId, content.text)
      return messageId === undefined ? {} : { messageId }
    })
  }

  /**
   * Put the character to sleep for the requested duration. Sleep is literal
   * rest, not a polling wait: existing unread messages end it immediately, and
   * an incoming message wakes the sleeper early. Nothing runs in the background.
   * @param seconds Positive sleep duration in seconds.
   * @param signal Tool-call cancellation signal.
   * @returns Why sleep ended and the total unread count at that moment.
   */
  async sleep(seconds: number, signal: AbortSignal): Promise<SleepOutcome> {
    this.assertStarted()
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > this.config.maxSleepSeconds) {
      throw new OneBrainError(
        'INVALID_ARGS',
        `Sleep duration must be an integer from 1 to ${String(this.config.maxSleepSeconds)}.`,
      )
    }
    signal.throwIfAborted()
    if (this.store.totalCount > 0) return { reason: 'message', unread: this.store.totalCount }

    const deadline = Date.now() + seconds * 1_000
    return new Promise<SleepOutcome>((resolve, reject) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const cleanup = (): void => {
        if (timer !== undefined) clearTimeout(timer)
        this.sleepWaiters.delete(wake)
        signal.removeEventListener('abort', onAbort)
      }
      const finish = (reason: SleepOutcome['reason']): void => {
        if (settled) return
        settled = true
        cleanup()
        if (reason === 'timeout' && this.pendingNoticeCount > 0 && !this.stopping) {
          this.scheduleNotice(0)
        }
        resolve({ reason, unread: this.store.totalCount })
      }
      const wake = (): void => {
        finish('message')
      }
      const cancel = (error: unknown): void => {
        if (settled) return
        settled = true
        cleanup()
        reject(error)
      }
      const onAbort = (): void => {
        cancel(abortReason(signal))
      }
      const arm = (): void => {
        if (settled) return
        const remaining = deadline - Date.now()
        if (remaining <= 0) {
          finish('timeout')
          return
        }
        timer = setTimeout(arm, Math.min(remaining, 2_147_483_647))
      }
      this.sleepWaiters.set(wake, cancel)
      signal.addEventListener('abort', onAbort, { once: true })
      arm()
      if (signal.aborted) onAbort()
    })
  }

  /**
   * Accept one inbound OneBot event, persist it, wake eligible sleepers, and notify the brain.
   * Disallowed targets are discarded before storage, caches, windows, or notices.
   * @param event Parsed OneBot message or poke event.
   */
  async receiveEvent(event: IncomingOneBotEvent): Promise<void> {
    if (this.stopping) return
    if (!this.isTargetAllowed(event.chatId)) return
    try {
      const record = await this.store.ingest(event)
      if (record === undefined || this.stopping) return
      const now = Date.now()
      if (event.kind === 'message') {
        if (event.externalId !== undefined) this.cacheMessage(event.chatId, event.externalId, event.msg)
        this.updateMentionWindow(event, now)
      }
      const eligible = this.isWakeEligible(event, now)
      this.pendingNoticeCount += 1
      if (eligible) this.pendingWakeEligible = true
      if (eligible) {
        for (const wake of [...this.sleepWaiters.keys()]) wake()
      }
      this.scheduleNotice(this.config.notifyDebounceMs)
    } catch (error: unknown) {
      this.ctx.logger.warn('one-brain-chat: 处理收到的 OneBot 事件失败。', error)
    }
  }

  /**
   * Backward-compatible alias for {@link receiveEvent}.
   * @param event Parsed OneBot message or poke event.
   */
  async receiveMessage(event: IncomingOneBotEvent): Promise<void> {
    return this.receiveEvent(event)
  }

  /** Create and start an OneBot client from the current validated configuration. */
  private startClient(): void {
    const ctx = this.ctx
    this.client = new OneBotClient(
      {
        url: this.config.wsUrl,
        accessToken: this.config.accessToken,
        reconnectMs: this.config.reconnectMs,
        requestTimeoutMs: this.config.requestTimeoutMs,
      },
      {
        info: message => { ctx.logger.info(message) },
        warn: (message, error) => {
          if (error === undefined) ctx.logger.warn(message)
          else ctx.logger.warn(message, error)
        },
      },
      (event: IncomingOneBotEvent) => {
        void this.receiveEvent(event)
      },
    )
    this.client.start()
  }

  /**
   * Adopt a committed volatile configuration update. A changed connection is
   * restarted with the new URL/token policy, a changed Session binding is
   * cleared for rediscovery, and listeners synchronize dependent registrations
   * such as the preset's sleep tool.
   */
  private applyVolatileUpdate(): void {
    if (this.stopping) return
    let next: ResolvedConfig
    try {
      next = resolveConfig(this.configSource)
    } catch (error: unknown) {
      this.ctx.logger.warn('one-brain-chat: 忽略了无效的设置更新，继续使用上一个有效配置。', error)
      return
    }
    const previous = this.config
    this.config = next
    this.limiter.updatePolicy({
      rateLimitSeconds: next.rateLimitSeconds,
      rateLimitMode: next.rateLimitMode,
      actionDelaySeconds: next.actionDelaySeconds,
      actionDelayJitterMs: next.actionDelayJitterMs,
    })
    if (next.messageWake !== 'mention-window' || next.mentionWindowSeconds <= 0) {
      this.mentionWindows.clear()
    }
    const whitelistChanged = previous.allowedGroups.join('\u0000') !== next.allowedGroups.join('\u0000')
      || previous.allowedUsers.join('\u0000') !== next.allowedUsers.join('\u0000')
    if (whitelistChanged) void this.purgeDisallowed()
    const connectionChanged = previous.wsUrl !== next.wsUrl
      || previous.accessToken !== next.accessToken
      || previous.reconnectMs !== next.reconnectMs
      || previous.requestTimeoutMs !== next.requestTimeoutMs
    if (connectionChanged) {
      this.client?.stop()
      this.client = undefined
      this.startClient()
    }
    const sessionChanged = previous.sessionId !== next.sessionId
    const workspaceChanged = previous.workspaceId !== next.workspaceId
    let bindingChanged = false
    if (sessionChanged) {
      const autoId = this.autoBound?.sessionId
      if (autoId !== undefined && next.sessionId === autoId) {
        // Settings echoed the Session ID created and bound by this runtime.
      } else {
        this.boundAgent = undefined
        this.autoBound = undefined
        bindingChanged = true
      }
    } else if (workspaceChanged && next.sessionId.length === 0) {
      // An explicit Session ID always wins; workspace only matters while unbound.
      this.boundAgent = undefined
      this.autoBound = undefined
      bindingChanged = true
    }
    if (bindingChanged) {
      this.bindingGeneration += 1
      this.lastNoTargetNotice = 0
      if (this.pendingNoticeCount > 0) this.scheduleNotice(0)
    }
    for (const listener of [...this.configListeners]) {
      try {
        listener()
      } catch (error: unknown) {
        this.ctx.logger.warn('one-brain-chat: 应用设置变更的监听器失败。', error)
      }
    }
  }

  /** Stop timers, sockets, sleepers, and the storage domain. */
  private async stop(): Promise<void> {
    if (this.stopping) return
    this.stopping = true
    if (this.noticeTimer !== undefined) {
      clearTimeout(this.noticeTimer)
      this.noticeTimer = undefined
    }
    this.client?.stop()
    this.client = undefined
    for (const cancel of [...this.sleepWaiters.values()]) {
      cancel(new OneBrainError('SERVICE_STOPPED', 'Single-brain chat service has stopped.'))
    }
    this.sleepWaiters.clear()
    this.mentionWindows.clear()
    this.recentMessages.clear()
    const domain = this.domain
    this.domain = undefined
    if (domain !== undefined) await domain.close()
  }

  /** Require an initialized, non-stopping runtime for tool-facing operations. */
  private assertStarted(): void {
    if (this.stopping || this.store === undefined) {
      throw new OneBrainError('SERVICE_STOPPED', 'Single-brain chat service is not ready or has stopped.')
    }
  }

  /** Require a whitelisted conversation target for tool-facing operations. */
  private assertTargetAllowed(chatId: ChatId): void {
    if (!this.isTargetAllowed(chatId)) {
      throw new OneBrainError('TARGET_NOT_WHITELISTED', `Target "${chatId}" is not in the OneBot whitelist.`)
    }
  }

  /** Discard persisted unread events whose target is no longer whitelisted. */
  private async purgeDisallowed(): Promise<void> {
    if (this.stopping || this.store === undefined) return
    try {
      await this.store.purgeWhere(record => !this.isTargetAllowed(record.chatId))
    } catch (error: unknown) {
      this.ctx.logger.warn('one-brain-chat: 清理不在白名单内的未读事件失败。', error)
      return
    }
    for (const key of [...this.mentionWindows.keys()]) {
      const chatId = key.slice(0, key.indexOf(':'))
      if (!this.isTargetAllowed(chatId)) this.mentionWindows.delete(key)
    }
    if (this.pendingNoticeCount > this.store.totalCount) {
      this.pendingNoticeCount = this.store.totalCount
    }
    if (this.pendingNoticeCount <= 0) {
      this.pendingNoticeCount = 0
      this.pendingWakeEligible = false
    }
  }

  /** Remember one message's text for best-effort quoted-message previews. */
  private cacheMessage(chatId: ChatId, messageId: string, text: string): void {
    const key = `${chatId}:${messageId}`
    this.recentMessages.delete(key)
    this.recentMessages.set(key, text)
    while (this.recentMessages.size > RECENT_MESSAGE_CACHE_SIZE) {
      const oldest = this.recentMessages.keys().next().value
      if (oldest === undefined) break
      this.recentMessages.delete(oldest)
    }
  }

  /** Open or refresh the mention wake window for a group message that mentions self. */
  private updateMentionWindow(event: IncomingOneBotMessage, now: number): void {
    if (this.config.messageWake !== 'mention-window') return
    if (!event.mentionsSelf || !event.chatId.startsWith('g-')) return
    this.pruneMentionWindows(now)
    const seconds = this.config.mentionWindowSeconds
    if (seconds <= 0) return
    this.mentionWindows.set(`${event.chatId}:${event.senderUserId}`, now + seconds * 1_000)
  }

  /** Drop expired mention windows. */
  private pruneMentionWindows(now: number): void {
    for (const [key, expiresAt] of this.mentionWindows) {
      if (expiresAt <= now) this.mentionWindows.delete(key)
    }
  }

  /** Whether a still-active mention window exists for one group sender. */
  private isMentionWindowActive(chatId: ChatId, senderUserId: number, now: number): boolean {
    if (!chatId.startsWith('g-')) return false
    this.pruneMentionWindows(now)
    const expiresAt = this.mentionWindows.get(`${chatId}:${senderUserId}`)
    return expiresAt !== undefined && expiresAt > now
  }

  /** Decide whether one accepted event is allowed to wake an idle or sleeping brain. */
  private isWakeEligible(event: IncomingOneBotEvent, now: number): boolean {
    if (event.kind === 'poke') {
      if (this.config.pokeWake === 'never') return false
      if (this.config.pokeWake === 'any') return true
      return event.targetsSelf
    }
    if (event.chatId.startsWith('u-')) return true
    if (this.config.messageWake === 'all') return true
    if (this.config.messageWake === 'mention-only') return event.mentionsSelf
    return event.mentionsSelf || this.isMentionWindowActive(event.chatId, event.senderUserId, now)
  }

  /** Whether pending notices can currently be delivered to a bound or resolvable brain. */
  private hasDeliverablePending(): boolean {
    if (this.pendingNoticeCount <= 0) return false
    if (this.pendingWakeEligible) return true
    if (this.sleepWaiters.size > 0) return false
    const agent = this.boundAgent
    return agent !== undefined && agent.status === 'running'
  }

  /** Whether one resolved Agent should receive the pending notice batch now. */
  private canDeliverTo(agent: Agent, eligible: boolean): boolean {
    if (this.sleepWaiters.size > 0) return eligible
    if (agent.status === 'running') return true
    return eligible
  }

  /** Bind a newly created matching Agent only when it is the currently targeted Session. */
  private onAgentCreated(agent: Agent): void {
    if (!this.isOneBrainAgent(agent)) return
    const target = this.config.sessionId.length > 0 ? this.config.sessionId : this.autoBound?.sessionId
    if (target === undefined || agent.id !== target) return
    this.boundAgent = agent
    if (this.store.totalCount > this.pendingNoticeCount) {
      this.pendingNoticeCount = this.store.totalCount
    }
    if (this.pendingNoticeCount > 0) this.scheduleNotice(0)
  }

  /** Release the active binding after its Agent is disposed. */
  private onAgentDisposed(agent: Agent): void {
    for (const [id, pending] of this.pendingInjected) {
      if (pending.agent === agent) this.pendingInjected.delete(id)
    }
    if (this.boundAgent === agent) this.boundAgent = undefined
    if (this.pendingNoticeCount > 0 && !this.stopping) {
      this.scheduleNotice(this.config.notifyDebounceMs)
    }
  }

  /** Whether an Agent was composed with the single-brain-chat preset. */
  private isOneBrainAgent(agent: Agent): boolean {
    const presets = this.ctx.get('agentPresets')
    const recorded = presets?.presetForSession(agent.session)
    if (recorded !== undefined && recorded !== null) return recorded === ONE_BRAIN_PRESET_ID
    const composed = presets?.composedPreset(agent.ctx)
    if (composed !== undefined) return composed === ONE_BRAIN_PRESET_ID
    return agent.session.header.agentPreset === ONE_BRAIN_PRESET_ID
  }

  /**
   * Resolve the one Agent that receives new-event notices. An explicit
   * Session ID takes precedence over workspace. With no Session ID, a Session
   * created in the chosen (or default) Workspace is bound and persisted on
   * first use. Concurrent callers share one creation/binding attempt.
   */
  private async resolveBrainAgent(): Promise<Agent | undefined> {
    if (this.bindingTask !== undefined) return this.bindingTask
    const task = this.resolveBrainAgentOnce()
      .then(async (agent) => {
        if (agent !== undefined) await this.refreshSoul(agent)
        return agent
      })
      .finally(() => {
        if (this.bindingTask === task) this.bindingTask = undefined
      })
    this.bindingTask = task
    return task
  }

  /**
   * Resolve the Session working directory whose root supplies SOUL.md. The
   * workingDirectory service is authoritative when present; the Session header's
   * original cwd is the fallback.
   * @param agent Agent whose Session directory is requested.
   * @returns Working directory, or undefined when none is recorded.
   */
  private resolveSoulDirectory(agent: Agent): string | undefined {
    const workingDirectory = this.ctx.get('workingDirectory')
    if (workingDirectory !== undefined) {
      try {
        const cwd = workingDirectory.get(agent.session)
        if (typeof cwd === 'string' && cwd.trim().length > 0) return cwd
      } catch (error: unknown) {
        this.ctx.logger.warn('one-brain-chat: 读取 Session 工作目录失败，将回退到 Session 头部记录的 cwd。', error)
      }
    }
    const cwd = agent.session.header.cwd
    return typeof cwd === 'string' && cwd.trim().length > 0 ? cwd : undefined
  }

  /** Resolve the configured Session, the auto-bound Session, or create a new binding. */
  private async resolveBrainAgentOnce(): Promise<Agent | undefined> {
    const configured = this.config.sessionId
    if (configured.length > 0) {
      const live = this.ctx.agents.get(configured as SessionId)
      if (live !== undefined) {
        if (!this.isOneBrainAgent(live)) {
          this.ctx.logger.warn(`one-brain-chat: Session "${configured}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`)
          return undefined
        }
        this.boundAgent = live
        return live
      }
      return this.resumeSession(configured as SessionId)
    }
    if (this.autoBound !== undefined) {
      if (this.autoBound.workspaceId !== this.config.workspaceId) {
        this.autoBound = undefined
        this.boundAgent = undefined
      } else {
        const sessionId = this.autoBound.sessionId as SessionId
        const live = this.ctx.agents.get(sessionId)
        if (live !== undefined) {
          if (!this.isOneBrainAgent(live)) {
            this.ctx.logger.warn(`one-brain-chat: Session "${sessionId}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`)
            return undefined
          }
          this.boundAgent = live
          return live
        }
        const resumed = await this.resumeSession(sessionId)
        if (resumed === undefined && this.config.sessionId.length === 0) {
          // The runtime-only binding no longer resolves; allow a fresh binding attempt.
          this.autoBound = undefined
          this.boundAgent = undefined
        }
        return resumed
      }
    }
    return this.createAndBindSession()
  }

  /**
   * Create one new single-brain Session in the configured Workspace (or the
   * default/fallback Workspace), bind it, and write its Session ID back into
   * the plugin configuration through the Host settings service.
   */
  private async createAndBindSession(): Promise<Agent | undefined> {
    const controller = this.ctx.get('sessionController')
    if (controller === undefined) {
      this.noteNoTarget('one-brain-chat: 缺少 sessionController，无法创建单脑会话。')
      return undefined
    }
    const generation = this.bindingGeneration
    const configuredWorkspaceId = this.config.workspaceId
    const workspaceId = configuredWorkspaceId.length > 0
      ? configuredWorkspaceId as WorkspaceId
      : await this.resolveDefaultWorkspaceId()
    if (this.stopping) return undefined
    let created
    try {
      created = await controller.create({
        ...(workspaceId === undefined ? {} : { workspaceId }),
        agentPreset: ONE_BRAIN_PRESET_ID,
      })
    } catch (error: unknown) {
      const location = configuredWorkspaceId.length > 0
        ? `工作区 "${configuredWorkspaceId}"`
        : '默认工作区'
      this.ctx.logger.warn(`one-brain-chat: 无法在${location}创建单脑会话。`, error)
      return undefined
    }
    if (this.stopping) return undefined
    if (this.bindingGeneration !== generation
      || this.config.sessionId.length > 0
      || this.config.workspaceId !== configuredWorkspaceId) {
      this.ctx.logger.info(`one-brain-chat: 配置在创建会话 "${created.sessionId}" 期间发生变化，将按新配置重试。`)
      return undefined
    }
    const sessionId = created.sessionId
    const live = this.ctx.agents.get(sessionId)
    const agent = live ?? await this.resumeSession(sessionId)
    if (agent === undefined) return undefined
    if (!this.isOneBrainAgent(agent)) {
      this.ctx.logger.warn(`one-brain-chat: 新建会话 "${sessionId}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`)
      return undefined
    }
    this.boundAgent = agent
    this.autoBound = { sessionId, workspaceId: configuredWorkspaceId }
    await this.persistSessionId(sessionId)
    return this.stopping ? undefined : agent
  }

  /**
   * Resolve the Workspace used when neither Session ID nor workspace is set:
   * DSH's initialized/first-use default Workspace when available, otherwise
   * the first registered Workspace. `undefined` lets SessionController use
   * its own default creation location.
   */
  private async resolveDefaultWorkspaceId(): Promise<WorkspaceId | undefined> {
    const workspaceController = this.ctx.get('workspaceController')
    if (workspaceController !== undefined) {
      try {
        const resolved = await workspaceController.initializeDefault(AbortSignal.timeout(20_000))
        if (resolved !== undefined) return resolved.workspace.workspaceId
      } catch (error: unknown) {
        this.ctx.logger.warn('one-brain-chat: 解析默认工作区失败，将尝试回退到已有工作区。', error)
      }
    }
    const registry = this.ctx.get('workspaceRegistry')
    if (registry !== undefined) {
      const first = registry.list()[0]
      if (first !== undefined) return first.id
    }
    return undefined
  }

  /** Persist an auto-created Session ID so later activations reuse the binding. */
  private async persistSessionId(sessionId: string): Promise<void> {
    const settings = this.ctx.get('settings')
    if (settings === undefined) {
      this.ctx.logger.warn(`one-brain-chat: 已自动创建并绑定会话 "${sessionId}"，但当前 Host 未提供 settings 服务，Session ID 无法回写到配置。`)
      return
    }
    try {
      await settings.update(ONE_BRAIN_CHAT_ENTRY_ID, { sessionId })
    } catch (error: unknown) {
      this.ctx.logger.warn(`one-brain-chat: 已自动创建并绑定会话 "${sessionId}"，但自动回写 Session ID 失败；本次运行仍会使用该会话。`, error)
    }
  }

  /** Resume or resolve one Session through the host SessionController. */
  private async resumeSession(sessionId: SessionId): Promise<Agent | undefined> {
    const controller = this.ctx.get('sessionController')
    if (controller === undefined) {
      this.noteNoTarget('one-brain-chat: 缺少 sessionController，无法唤醒未运行的 Session。')
      return undefined
    }
    let resolved
    try {
      resolved = await controller.resolveAgent(sessionId)
    } catch (error: unknown) {
      this.ctx.logger.warn(`one-brain-chat: 唤醒 Session "${sessionId}" 失败。`, error)
      return undefined
    }
    if ('error' in resolved) {
      this.ctx.logger.warn(`one-brain-chat: 唤醒 Session "${sessionId}" 失败：${resolved.error.message}`)
      return undefined
    }
    if (!this.isOneBrainAgent(resolved.agent)) {
      this.ctx.logger.warn(`one-brain-chat: Session "${sessionId}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`)
      return undefined
    }
    this.boundAgent = resolved.agent
    return resolved.agent
  }

  /** Throttle repeated no-target diagnostics produced by retry loops. */
  private noteNoTarget(message: string): void {
    const now = Date.now()
    if (now - this.lastNoTargetNotice < 60_000) return
    this.lastNoTargetNotice = now
    this.ctx.logger.info(message)
  }

  /** Schedule one coalesced notice drain. */
  private scheduleNotice(delayMs: number): void {
    if (this.stopping || this.pendingNoticeCount <= 0 || this.noticeTimer !== undefined) return
    this.noticeTimer = setTimeout(() => {
      this.noticeTimer = undefined
      void this.drainNotices()
    }, Math.max(0, delayMs))
  }

  /** Deliver the current pending count to a running Agent by injection or to an idle one by follow-up. */
  private async drainNotices(): Promise<void> {
    if (this.noticing) return
    this.noticing = true
    try {
      while (this.pendingNoticeCount > 0 && !this.stopping) {
        if (!this.hasDeliverablePending()) return
        const count = this.pendingNoticeCount
        const wasEligible = this.pendingWakeEligible
        this.pendingNoticeCount = 0
        this.pendingWakeEligible = false
        let agent: Agent | undefined
        try {
          agent = await this.resolveBrainAgent()
        } catch (error: unknown) {
          this.pendingNoticeCount += count
          if (wasEligible) this.pendingWakeEligible = true
          this.ctx.logger.warn('one-brain-chat: 解析目标 Agent 失败。', error)
          this.scheduleNotice(this.config.reconnectMs)
          return
        }
        if (this.stopping) {
          this.pendingNoticeCount += count
          if (wasEligible) this.pendingWakeEligible = true
          return
        }
        if (agent === undefined) {
          this.pendingNoticeCount += count
          if (wasEligible) this.pendingWakeEligible = true
          this.scheduleNotice(this.config.reconnectMs)
          return
        }
        if (!this.canDeliverTo(agent, wasEligible)) {
          this.pendingNoticeCount += count
          if (wasEligible) this.pendingWakeEligible = true
          return
        }
        const message = createUserMessage({
          content: [{ type: 'text', text: `You have ${String(count)} new ${count === 1 ? 'event' : 'events'}.` }],
          source: { kind: 'one-brain-chat' },
        })
        try {
          await this.refreshSoul(agent)
          this.deliverNotice(agent, message, count)
        } catch (error: unknown) {
          this.pendingNoticeCount += count
          if (wasEligible) this.pendingWakeEligible = true
          this.ctx.logger.warn('one-brain-chat: 注入或唤醒新事件计数失败，将重试。', error)
          this.scheduleNotice(Math.max(1_000, this.config.reconnectMs))
          return
        }
      }
    } finally {
      this.noticing = false
      if (!this.stopping && this.noticeTimer === undefined && this.hasDeliverablePending()) {
        this.scheduleNotice(0)
      }
    }
  }

  /**
   * Deliver a count notice: inject into a running Agent for the next step, or
   * follow up to wake an idle/cold Agent. An injected item that loses its
   * driver race is removed and re-delivered as a follow-up.
   */
  private deliverNotice(agent: Agent, message: UserMessage, count: number): void {
    if (agent.status === 'running') {
      agent.inject(message)
      this.pendingInjected.set(message.id, { agent, message, count })
      queueMicrotask(() => {
        this.rescueInjected(message.id)
      })
      return
    }
    agent.followup(message)
  }

  /** Ensure an injected notice still wakes an Agent that became idle before claiming it. */
  private rescueInjected(id: MessageId): void {
    const pending = this.pendingInjected.get(id)
    if (pending === undefined) return
    const { agent } = pending
    if (this.ctx.agents.get(agent.id) !== agent || agent.status !== 'idle') return
    if (!agent.inbox.nextStep.some(message => message.id === id)) {
      this.pendingInjected.delete(id)
      return
    }
    try {
      if (!agent.inbox.remove(id)) {
        this.pendingInjected.delete(id)
        return
      }
      this.pendingInjected.delete(id)
      void this.refreshSoul(pending.agent)
      agent.followup(pending.message)
    } catch (error: unknown) {
      this.pendingInjected.delete(id)
      this.ctx.logger.warn('one-brain-chat: 将未领取的注入提示改为唤醒时失败，将重试。', error)
      this.pendingNoticeCount += pending.count
      this.pendingWakeEligible = true
      this.scheduleNotice(0)
    }
  }

  /** Re-check every injected notice belonging to an Agent that just became idle. */
  private rescueInjectedFor(agent: Agent): void {
    for (const [id, pending] of this.pendingInjected) {
      if (pending.agent === agent) this.rescueInjected(id)
    }
  }
}

export default OneBrainChatService
export { ConfigSchema, resolveConfig }
