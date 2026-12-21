/** Persistent unread-event domain declaration. */

import { defineDomain } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import type { StoredUnreadEvent } from './types.ts'
import { normalizeStoredUnread, type PersistedUnreadRecord } from './unread-store.ts'

const storedUnreadSchema = z.object({
  key: z.string(),
  chatId: z.string(),
  kind: z.enum(['message', 'poke']).optional(),
  senderUserId: z.number().int().positive().optional(),
  name: z.string(),
  msg: z.string().optional(),
  externalId: z.string().optional(),
  replyTo: z.string().optional(),
  mentionsSelf: z.boolean().optional(),
  mentions: z.array(z.number().int().positive()).optional(),
  targetUserId: z.number().int().positive().optional(),
  targetsSelf: z.boolean().optional(),
  seq: z.number().int().positive(),
  receivedAt: z.number(),
}).strict()

/** Unread events survive plugin reloads and host restarts until read. */
export const oneBrainDomain = defineDomain({
  name: 'one_brain_chat',
  version: 1,
  tables: {
    unread: {
      valueSchema: storedUnreadSchema.transform((value): StoredUnreadEvent => normalizeStoredUnread(value as PersistedUnreadRecord)),
    },
  },
})
