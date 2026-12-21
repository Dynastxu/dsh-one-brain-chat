/** Model-facing tools registered only inside the single-brain-chat preset scope. */

import { defineTool, type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { parseChatId, requireChatId, requireMentionUserIds } from './chat-id.ts'
import { OneBrainError } from './errors.ts'
import type {
  ChatId,
  OutgoingMessageContent,
  SendMessageResult,
  SleepOutcome,
  UnreadEventItem,
} from './types.ts'

/** Runtime operations the chat tools consume from the host service. */
export interface OneBrainToolsRuntime {
  readonly maxSleepSeconds: number
  unreadCount(chatId?: ChatId): number
  unreadChatIds(): ChatId[]
  readUnread(chatId: ChatId, limit?: number): Promise<UnreadEventItem[]>
  sendMessage(chatId: ChatId, content: OutgoingMessageContent, signal?: AbortSignal): Promise<SendMessageResult>
  sleep(seconds: number, signal: AbortSignal): Promise<SleepOutcome>
}

function integerAtLeast(value: number, minimum: number, name: string): void {
  if (!Number.isInteger(value) || value < minimum) {
    throw new OneBrainError('INVALID_ARGS', `${name} must be an integer greater than or equal to ${String(minimum)}.`)
  }
}

/**
 * Validate tool-level message arguments shared by the send tool and direct callers.
 * @param target Validated target chat id.
 * @param args Raw send arguments.
 * @returns Normalized semantic content.
 */
function normalizeSendContent(target: ChatId, args: {
  readonly text: string
  readonly reply_to?: string
  readonly mentions?: readonly string[]
}): OutgoingMessageContent {
  if (typeof args.text !== 'string' || args.text.trim().length === 0) {
    throw new OneBrainError('INVALID_ARGS', 'Message text must not be empty or whitespace-only.')
  }
  if (args.reply_to !== undefined && (typeof args.reply_to !== 'string' || args.reply_to.trim().length === 0)) {
    throw new OneBrainError('INVALID_ARGS', 'reply_to must be a non-empty message_id when provided.')
  }
  const parsedTarget = parseChatId(target)
  if (parsedTarget === undefined) {
    throw new OneBrainError('INVALID_CHAT_ID', `Invalid target "${target}".`)
  }
  let mentionIds: number[] | undefined
  if (args.mentions !== undefined) {
    if (!Array.isArray(args.mentions)) {
      throw new OneBrainError('INVALID_ARGS', 'mentions must be an array of user ids.')
    }
    if (args.mentions.length > 0 && parsedTarget.kind === 'private') {
      throw new OneBrainError('INVALID_ARGS', 'Mentions are only allowed in group messages.')
    }
    mentionIds = requireMentionUserIds(args.mentions)
  }
  const replyTo = args.reply_to === undefined ? undefined : args.reply_to.trim()
  return {
    text: args.text,
    ...(replyTo === undefined ? {} : { replyTo }),
    ...(mentionIds === undefined || mentionIds.length === 0 ? {} : { mentions: mentionIds }),
  }
}

/**
 * Create the always-available OneBot chat tools bound to one host runtime.
 * @param service Host runtime providing unread state and sending.
 * @returns Fresh tool definitions ready for scoped registration.
 */
export function createCoreOneBrainTools(service: OneBrainToolsRuntime): ToolDefinition[] {
  const getUnreadCount = defineTool({
    name: 'get_unread_count',
    host: 'independent',
    description: 'Count unread OneBot events. Without a target, returns the total unread event count and the conversation keys with unread events: each is a group key (g-<group number>) or a user id (u-<user number>). With a target, returns the unread count for that conversation. A group key identifies a group chat; a user id identifies a private-chat user or a message sender.',
    parameters: {
      target: {
        type: 'string',
        description: 'Optional conversation key: a group key (g-<group number>) or a user id (u-<user number>). Omit it to return the total unread count and the conversation keys with unread events.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          count: { type: 'integer', required: true },
          targets: { type: 'array', items: { type: 'string' } },
        },
      },
      render(_args, value) {
        if (value.targets === undefined) {
          return [{ type: 'text', text: `This conversation has ${String(value.count)} unread ${value.count === 1 ? 'event' : 'events'}.` }]
        }
        const targets = value.targets.length === 0 ? '(none)' : value.targets.join(', ')
        return [{ type: 'text', text: `There are ${String(value.count)} unread ${value.count === 1 ? 'event' : 'events'} in total. Unread conversation targets: ${targets}` }]
      },
    },
    async execute(args) {
      if (args.target !== undefined) {
        const target = requireChatId(args.target)
        return { count: service.unreadCount(target) }
      }
      return { count: service.unreadCount(), targets: service.unreadChatIds() }
    },
  })

  const readUnreadEvents = defineTool({
    name: 'read_unread_events',
    host: 'independent',
    description: 'Read and clear unread events from one conversation in arrival order. The target selects the conversation: a group key (g-<group number>) or a user id (u-<user number>). Returns a list of message and poke items. A message item has kind "message", sender_id (u-<user number>), sender_name, text, mentions_self (whether the message mentions the character), and mentions (mentioned user ids). It may also include message_id (use it with send_message reply_to to quote the message), reply_to (the message_id this message quotes), and quoted_text (the quoted message text when available). A poke item has kind "poke", sender_id, sender_name, and target ("self" when the character was poked, otherwise the poked user id).',
    parameters: {
      target: {
        type: 'string',
        required: true,
        description: 'Conversation to read: a group key (g-<group number>) or a user id (u-<user number>).',
      },
      limit: {
        type: 'integer',
        default: 0,
        description: 'Maximum number of events to read; 0 means no limit. Defaults to 0.',
      },
    },
    output: {
      schema: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            kind: { type: 'string', enum: ['message', 'poke'], required: true },
            sender_id: { type: 'string', required: true },
            sender_name: { type: 'string', required: true },
            message_id: { type: 'string' },
            text: { type: 'string' },
            reply_to: { type: 'string' },
            quoted_text: { type: 'string' },
            mentions_self: { type: 'boolean' },
            mentions: { type: 'array', items: { type: 'string' } },
            target: { type: 'string' },
          },
        },
      },
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value) }]
      },
    },
    async execute(args) {
      const target = requireChatId(args.target)
      const limit = args.limit ?? 0
      integerAtLeast(limit, 0, 'limit')
      return service.readUnread(target, limit)
    },
  })

  const sendMessage = defineTool({
    name: 'send_message',
    host: 'independent',
    description: 'Send one text message to a whitelisted OneBot conversation. Use a group key (g-<group number>) for a group chat or a user id (u-<user number>) for a private chat. reply_to quotes a message using a message_id from read_unread_events or a previous send_message. mentions lists user ids to @ in a group message.',
    parameters: {
      target: {
        type: 'string',
        required: true,
        description: 'Target group key (g-<group number>) or user id (u-<user number>). The conversation must be whitelisted.',
      },
      text: {
        type: 'string',
        required: true,
        description: 'Text content to send. Must not be empty or whitespace-only.',
      },
      reply_to: {
        type: 'string',
        description: 'Optional message_id to quote; must be a non-empty message_id from read_unread_events or a previous send_message.',
      },
      mentions: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional user ids to @ in a group message, each a user id (u-<user number>); not allowed for private chats. Duplicates are ignored.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sent: { type: 'boolean', required: true },
          target: { type: 'string', required: true },
          message_id: { type: 'string' },
        },
      },
      render(_args, value) {
        const suffix = value.message_id === undefined ? '' : ` (message_id: ${value.message_id})`
        return [{ type: 'text', text: `Sent to ${value.target}${suffix}.` }]
      },
    },
    async execute(args, exec) {
      const target = requireChatId(args.target)
      const content = normalizeSendContent(target, args)
      const result = await service.sendMessage(target, content, exec.signal)
      return {
        sent: true,
        target,
        ...(result.messageId === undefined ? {} : { message_id: result.messageId }),
      }
    },
  })

  return [getUnreadCount, readUnreadEvents, sendMessage]
}

/**
 * Create the blocking sleep tool for the current configured maximum. The
 * preset re-creates this definition when the volatile maximum changes.
 * @param service Host runtime providing the current limit and blocking sleep.
 * @returns A fresh sleep tool definition.
 */
export function createSleepTool(service: OneBrainToolsRuntime): ToolDefinition {
  const maxSeconds = service.maxSleepSeconds
  if (maxSeconds <= 0) {
    throw new OneBrainError('INVALID_ARGS', 'Sleep is currently disabled.')
  }
  return defineTool({
    name: 'sleep',
    host: 'independent',
    description: 'Put the character to sleep for the specified number of seconds. sleep is literal rest, not a way to wait for, poll, or check messages: while asleep, the character processes no messages or other content. Call sleep only when your character\'s SOUL.md defines a sleep habit for the character. A qualifying incoming OneBot event wakes the character early; if unread events already exist, sleep returns immediately.',
    parameters: {
      seconds: {
        type: 'integer',
        required: true,
        description: `Sleep duration in seconds, an integer from 1 to ${String(maxSeconds)}.`,
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          reason: { type: 'string', enum: ['timeout', 'message'], required: true },
          unread: { type: 'integer', required: true },
        },
      },
      render(_args, value) {
        const ending = value.reason === 'message'
          ? 'The character woke early because a qualifying new event arrived.'
          : 'The character woke after the sleep duration elapsed.'
        return [{ type: 'text', text: `${ending} There are currently ${String(value.unread)} unread ${value.unread === 1 ? 'event' : 'events'}.` }]
      },
    },
    async execute(args, exec) {
      integerAtLeast(args.seconds, 1, 'seconds')
      const currentMaximum = service.maxSleepSeconds
      if (currentMaximum <= 0) {
        throw new OneBrainError('INVALID_ARGS', 'Sleep is currently disabled.')
      }
      if (args.seconds > currentMaximum) {
        throw new OneBrainError('INVALID_ARGS', `Seconds must not exceed ${String(currentMaximum)}.`)
      }
      return service.sleep(args.seconds, exec.signal)
    },
  })
}

/**
 * Create the full OneBot chat tool set for one host runtime snapshot.
 * The preset uses the split core/sleep creators to toggle sleep live; this
 * convenience creator omits sleep when its configured maximum is zero.
 * @param service Host runtime providing unread state, sending, and sleep.
 * @returns Fresh tool definitions ready for scoped registration.
 */
export function createOneBrainTools(service: OneBrainToolsRuntime): ToolDefinition[] {
  return [
    ...createCoreOneBrainTools(service),
    ...(service.maxSleepSeconds > 0 ? [createSleepTool(service)] : []),
  ]
}
