/** Durable unread-event queue with synchronous reads for model tools. */

import { parseChatId } from './chat-id.ts'
import type {
  ChatId,
  StoredUnreadEvent,
  StoredUnreadMessage,
  StoredUnreadPoke,
  UnreadEventItem,
} from './types.ts'

/** Minimal persistence surface needed by the unread store. */
export interface UnreadPersistence {
  put(key: string, record: StoredUnreadEvent): Promise<void>
  deleteMany(keys: readonly string[]): Promise<number>
}

/** Incoming message accepted from OneBot before the plugin assigns its key and sequence. */
export interface IncomingUnreadMessage {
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

/** Incoming poke accepted from OneBot before the plugin assigns its key and sequence. */
export interface IncomingUnreadPoke {
  readonly kind: 'poke'
  readonly chatId: ChatId
  readonly senderUserId: number
  readonly name: string
  readonly targetUserId: number
  readonly targetsSelf: boolean
  readonly receivedAt: number
}

/** Normalized inbound unread event. */
export type IncomingUnreadEvent = IncomingUnreadMessage | IncomingUnreadPoke

/**
 * Loose persisted record accepted on load. Legacy records lack `kind`,
 * `senderUserId`, and message metadata; they are normalized as messages.
 */
export interface PersistedUnreadRecord {
  readonly key: string
  readonly chatId: string
  readonly kind?: 'message' | 'poke'
  readonly senderUserId?: number
  readonly name: string
  readonly msg?: string
  readonly externalId?: string
  readonly replyTo?: string
  readonly mentionsSelf?: boolean
  readonly mentions?: readonly number[]
  readonly targetUserId?: number
  readonly targetsSelf?: boolean
  readonly seq: number
  readonly receivedAt: number
}

/**
 * Normalize one persisted record, migrating legacy private `s-` keys to `u-`
 * user ids and filling message defaults for records written before event kinds.
 * @param record Persisted or legacy unread record.
 * @returns A current stored unread event.
 * @throws Error when a poke record lacks its required poke fields.
 */
export function normalizeStoredUnread(record: PersistedUnreadRecord): StoredUnreadEvent {
  if (record.kind === 'poke') {
    if (record.senderUserId === undefined || record.targetUserId === undefined || record.targetsSelf === undefined) {
      throw new Error(`one-brain-chat: 持久化的戳一戳记录 "${record.key}" 缺少必要字段。`)
    }
    const poke: StoredUnreadPoke = {
      key: record.key,
      kind: 'poke',
      chatId: record.chatId,
      senderUserId: record.senderUserId,
      name: record.name,
      targetUserId: record.targetUserId,
      targetsSelf: record.targetsSelf,
      seq: record.seq,
      receivedAt: record.receivedAt,
    }
    return poke
  }
  const chatId = record.chatId.startsWith('s-') ? `u-${record.chatId.slice(2)}` : record.chatId
  let senderUserId = record.senderUserId
  if (senderUserId === undefined) {
    const parsed = parseChatId(chatId)
    if (parsed?.kind === 'private') senderUserId = parsed.target
  }
  const message: StoredUnreadMessage = {
    key: record.key,
    kind: 'message',
    chatId,
    ...(senderUserId === undefined ? {} : { senderUserId }),
    name: record.name,
    msg: record.msg ?? '',
    ...(record.externalId === undefined ? {} : { externalId: record.externalId }),
    ...(record.replyTo === undefined ? {} : { replyTo: record.replyTo }),
    mentionsSelf: record.mentionsSelf ?? false,
    mentions: [...(record.mentions ?? [])],
    seq: record.seq,
    receivedAt: record.receivedAt,
  }
  return message
}

function senderIdOf(record: StoredUnreadEvent): ChatId {
  return record.senderUserId === undefined ? record.chatId : `u-${record.senderUserId}`
}

/**
 * Convert one stored unread event into its model-facing item form.
 * `quoted_text` is attached later by the service from its recent-message cache.
 * @param record Stored unread event.
 * @returns Model-facing event item.
 */
export function toUnreadItem(record: StoredUnreadEvent): UnreadEventItem {
  if (record.kind === 'poke') {
    return {
      kind: 'poke',
      sender_id: senderIdOf(record),
      sender_name: record.name,
      target: record.targetsSelf ? 'self' : `u-${record.targetUserId}`,
    }
  }
  return {
    kind: 'message',
    sender_id: senderIdOf(record),
    sender_name: record.name,
    ...(record.externalId === undefined ? {} : { message_id: record.externalId }),
    text: record.msg,
    ...(record.replyTo === undefined ? {} : { reply_to: record.replyTo }),
    mentions_self: record.mentionsSelf,
    mentions: record.mentions.map(id => `u-${id}`),
  }
}

/**
 * Serializes all queue mutations, validates durable writes before publishing
 * in-memory state, and keeps a failed persistence write visible without
 * silently dropping an already-received chat event.
 */
export class UnreadStore {
  private readonly records = new Map<string, StoredUnreadEvent>()
  /** Records that could not be persisted and therefore have no table row to delete later. */
  private readonly unsaved = new Set<string>()
  private nextSeq = 1
  private chain: Promise<void> = Promise.resolve()

  /**
   * @param persistence Durable storage for unread records.
   * @param initial Previously persisted unread records loaded at startup.
   * @param onPersistError Called when an incoming event cannot be persisted and is retained in memory.
   */
  constructor(
    private readonly persistence: UnreadPersistence,
    initial: Iterable<PersistedUnreadRecord> = [],
    private readonly onPersistError?: (error: unknown, record: StoredUnreadEvent) => void,
  ) {
    for (const raw of initial) {
      const record = normalizeStoredUnread(raw)
      this.records.set(record.key, record)
      this.nextSeq = Math.max(this.nextSeq, record.seq + 1)
    }
  }

  /** Total unread events across every conversation. */
  get totalCount(): number {
    return this.records.size
  }

  /**
   * Count unread events globally or in one conversation.
   * @param chatId Optional conversation filter.
   * @returns Number of unread events.
   */
  count(chatId?: ChatId): number {
    if (chatId === undefined) return this.records.size
    let count = 0
    for (const record of this.records.values()) {
      if (record.chatId === chatId) count += 1
    }
    return count
  }

  /**
   * List conversations with at least one unread event in a stable order.
   * @returns Lexicographically sorted chat ids.
   */
  chatIds(): ChatId[] {
    const ids = new Set<ChatId>()
    for (const record of this.records.values()) ids.add(record.chatId)
    return [...ids].sort()
  }

  /**
   * Accept one incoming event after it is durably recorded when storage is healthy.
   * Duplicate platform message ids in one conversation are ignored.
   * @param input Incoming event metadata and rendered content.
   * @returns The committed unread record, or `undefined` for a duplicate.
   */
  ingest(input: IncomingUnreadEvent): Promise<StoredUnreadEvent | undefined> {
    return this.enqueue(async () => {
      const initialSeq = this.nextSeq
      const key = input.kind === 'message'
        ? (input.externalId === undefined
            ? `${input.chatId}:local:${initialSeq}`
            : `${input.chatId}:ext:${input.externalId}`)
        : `${input.chatId}:poke:${initialSeq}`
      if (this.records.has(key)) return undefined
      const base = {
        key,
        chatId: input.chatId,
        senderUserId: input.senderUserId,
        name: input.name,
        seq: initialSeq,
        receivedAt: input.receivedAt,
      }
      const record: StoredUnreadEvent = input.kind === 'poke'
        ? {
            ...base,
            kind: 'poke',
            targetUserId: input.targetUserId,
            targetsSelf: input.targetsSelf,
          }
        : {
            ...base,
            kind: 'message',
            msg: input.msg,
            ...(input.externalId === undefined ? {} : { externalId: input.externalId }),
            ...(input.replyTo === undefined ? {} : { replyTo: input.replyTo }),
            mentionsSelf: input.mentionsSelf,
            mentions: [...input.mentions],
          }
      try {
        await this.persistence.put(key, record)
      } catch (error: unknown) {
        this.onPersistError?.(error, record)
        this.unsaved.add(key)
      }
      this.nextSeq = initialSeq + 1
      this.records.set(key, record)
      return record
    })
  }

  /**
   * Read and remove unread events from one conversation, oldest first.
   * @param chatId Conversation to read.
   * @param limit Maximum items to return; `0` means no limit.
   * @returns Removed unread events in model-facing form.
   */
  read(chatId: ChatId, limit: number): Promise<UnreadEventItem[]> {
    return this.enqueue(async () => {
      const events = [...this.records.values()]
        .filter(record => record.chatId === chatId)
        .sort((left, right) => left.seq - right.seq)
      const selected = limit === 0 ? events : events.slice(0, limit)
      const persistedKeys = selected
        .filter(record => !this.unsaved.has(record.key))
        .map(record => record.key)
      if (persistedKeys.length > 0) await this.persistence.deleteMany(persistedKeys)
      for (const record of selected) {
        this.records.delete(record.key)
        this.unsaved.delete(record.key)
      }
      return selected.map(toUnreadItem)
    })
  }

  /**
   * Durably remove every record matching one predicate.
   * @param predicate Selects records to discard.
   * @returns Number of removed records.
   */
  purgeWhere(predicate: (record: StoredUnreadEvent) => boolean): Promise<number> {
    return this.enqueue(async () => {
      const removed = [...this.records.values()].filter(predicate)
      if (removed.length === 0) return 0
      const persistedKeys = removed
        .filter(record => !this.unsaved.has(record.key))
        .map(record => record.key)
      if (persistedKeys.length > 0) await this.persistence.deleteMany(persistedKeys)
      for (const record of removed) {
        this.records.delete(record.key)
        this.unsaved.delete(record.key)
      }
      return removed.length
    })
  }

  /** Run one operation after every previously queued mutation settles. */
  private enqueue<Value>(operation: () => Promise<Value>): Promise<Value> {
    const result = this.chain.then(operation, operation)
    this.chain = result.then(() => undefined, () => undefined)
    return result
  }
}
