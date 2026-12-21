/** Shared data types, constants, and DSH declaration merges. */

import type { OneBrainChatService } from './service.ts'

/** Preset id selected by sessions using single-brain chat mode. */
export const ONE_BRAIN_PRESET_ID = 'one-brain-chat'

/** Conversation key: group key `g-<group number>` or user id `u-<user number>`. */
export type ChatId = string

/** Fields shared by every durable unread event. */
export interface StoredUnreadBase {
  /** Table key; unique within the unread store. */
  readonly key: string
  /** Conversation key (`g-...` group key or `u-...` user id). */
  readonly chatId: ChatId
  /** Sender QQ number captured from the OneBot event (absent on some legacy records). */
  readonly senderUserId?: number
  /** Sender display name captured from the OneBot event. */
  readonly name: string
  /** Monotonic arrival order assigned by the plugin. */
  readonly seq: number
  /** Plugin receipt time in Unix epoch milliseconds. */
  readonly receivedAt: number
}

/** One durable unread message retained until the model reads it. */
export interface StoredUnreadMessage extends StoredUnreadBase {
  readonly kind: 'message'
  /** Rendered plain-text message content. */
  readonly msg: string
  /** Platform message id, used as the model-facing `message_id`. */
  readonly externalId?: string
  /** First quoted message id from the OneBot reply segment. */
  readonly replyTo?: string
  /** Whether the message mentions the bot account. */
  readonly mentionsSelf: boolean
  /** Other numeric QQ ids mentioned by the message, excluding the bot. */
  readonly mentions: number[]
}

/** One durable unread poke event retained until the model reads it. */
export interface StoredUnreadPoke extends StoredUnreadBase {
  readonly kind: 'poke'
  /** Numeric QQ id that was poked. */
  readonly targetUserId: number
  /** Whether the poked user is the bot account. */
  readonly targetsSelf: boolean
}

/** Durable unread event in the store. */
export type StoredUnreadEvent = StoredUnreadMessage | StoredUnreadPoke

/** Model-facing unread message item. */
export interface UnreadMessageItem {
  readonly kind: 'message'
  /** Sender user id (`u-<user number>`). */
  readonly sender_id: ChatId
  readonly sender_name: string
  /** Platform message id; use it with `send_message`'s `reply_to`. */
  readonly message_id?: string
  /** Rendered plain-text message content. */
  readonly text: string
  /** Message id quoted by this message. */
  readonly reply_to?: string
  /** Text of the quoted message when it is in the recent-message cache. */
  readonly quoted_text?: string
  readonly mentions_self: boolean
  /** Mentioned user ids as `u-<user number>`. */
  readonly mentions: ChatId[]
}

/** Model-facing unread poke item. */
export interface UnreadPokeItem {
  readonly kind: 'poke'
  /** Sender user id (`u-<user number>`). */
  readonly sender_id: ChatId
  readonly sender_name: string
  /** `self` when the bot was poked, otherwise the poked user id. */
  readonly target: 'self' | ChatId
}

/** Model-facing unread event. */
export type UnreadEventItem = UnreadMessageItem | UnreadPokeItem

/** Semantic content for one outbound text message. */
export interface OutgoingMessageContent {
  /** Plain text body to send. */
  readonly text: string
  /** Optional OneBot message id to quote. */
  readonly replyTo?: string
  /** Optional numeric QQ ids to mention in a group message. */
  readonly mentions?: readonly number[]
}

/** Result of one successful outbound send. */
export interface SendMessageResult {
  /** Platform message id returned by OneBot, when present. */
  readonly messageId?: string
}

/** Outcome returned by the blocking sleep tool. */
export interface SleepOutcome {
  readonly reason: 'timeout' | 'message'
  readonly unread: number
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Single-brain OneBot runtime shared by the host and the preset-scoped tools. */
    oneBrainChat: OneBrainChatService
  }
  interface Events {
    /**
     * Volatile Config values were committed into the running plugin without a remount.
     * @param paths Changed config paths as key arrays.
     * @mode emit
     */
    'loader/volatile-update'(paths: readonly (readonly string[])[]): void
  }
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** Logged new-event notice injected or followed up by this plugin. */
    'one-brain-chat': { readonly kind: 'one-brain-chat' }
  }
}
