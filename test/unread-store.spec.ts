import { describe, expect, it } from 'vitest'
import { normalizeStoredUnread, UnreadStore, type IncomingUnreadEvent, type PersistedUnreadRecord, type UnreadPersistence } from '../src/unread-store.ts'
import type { StoredUnreadEvent } from '../src/types.ts'

class MemoryPersistence implements UnreadPersistence {
  readonly records = new Map<string, StoredUnreadEvent>()
  failPut: Error | undefined
  failDelete: Error | undefined
  deleteCalls = 0

  async put(key: string, record: StoredUnreadEvent): Promise<void> {
    if (this.failPut !== undefined) throw this.failPut
    this.records.set(key, record)
  }

  async deleteMany(keys: readonly string[]): Promise<number> {
    this.deleteCalls += 1
    if (this.failDelete !== undefined) throw this.failDelete
    let deleted = 0
    for (const key of keys) if (this.records.delete(key)) deleted += 1
    return deleted
  }
}

let nextIncoming = 0
function incoming(chatId: string, msg: string, externalId?: string, senderUserId?: number): IncomingUnreadEvent {
  nextIncoming += 1
  const target = Number(chatId.split('-')[1])
  return {
    kind: 'message',
    chatId,
    senderUserId: senderUserId ?? (chatId.startsWith('u-') ? target : 10001),
    name: '张三',
    msg,
    ...(externalId === undefined ? {} : { externalId }),
    mentionsSelf: false,
    mentions: [],
    receivedAt: nextIncoming,
  }
}

function poke(chatId: string, targetUserId: number, targetsSelf: boolean, senderUserId = 20002): IncomingUnreadEvent {
  nextIncoming += 1
  return {
    kind: 'poke',
    chatId,
    senderUserId,
    name: '李四',
    targetUserId,
    targetsSelf,
    receivedAt: nextIncoming,
  }
}

function messageItem(senderId: string, text: string, extra: Record<string, unknown> = {}) {
  return { kind: 'message', sender_id: senderId, sender_name: '张三', text, mentions_self: false, mentions: [], ...extra }
}

describe('UnreadStore', () => {
  it('assigns arrival order, deduplicates external ids, and counts events by conversation', async () => {
    const persistence = new MemoryPersistence()
    const store = new UnreadStore(persistence)
    await Promise.all([
      store.ingest(incoming('u-9', '第一条', 'm-1')),
      store.ingest(incoming('g-1', '群消息一', 'm-2')),
      store.ingest(incoming('g-1', '群消息二', 'm-3')),
      store.ingest(incoming('g-1', '重复', 'm-2')),
    ])
    expect(store.totalCount).toBe(3)
    expect(store.count('g-1')).toBe(2)
    expect(store.count('u-9')).toBe(1)
    expect(store.chatIds()).toEqual(['g-1', 'u-9'])
    expect(persistence.records.size).toBe(3)
  })

  it('reads oldest first, removes only the returned items, and treats limit 0 as unlimited', async () => {
    const persistence = new MemoryPersistence()
    const store = new UnreadStore(persistence)
    for (const text of ['一', '二', '三', '四']) await store.ingest(incoming('g-7', text))

    expect(await store.read('g-7', 2)).toEqual([
      messageItem('u-10001', '一'),
      messageItem('u-10001', '二'),
    ])
    expect(store.count('g-7')).toBe(2)
    expect(persistence.records.size).toBe(2)
    expect(await store.read('g-7', 0)).toEqual([
      messageItem('u-10001', '三'),
      messageItem('u-10001', '四'),
    ])
    expect(store.totalCount).toBe(0)
    expect(persistence.records.size).toBe(0)
  })

  it('stores message metadata and exposes model-facing snake_case fields', async () => {
    const persistence = new MemoryPersistence()
    const store = new UnreadStore(persistence)
    await store.ingest({
      kind: 'message',
      chatId: 'g-8',
      senderUserId: 111,
      name: '甲',
      msg: '你好 @李四',
      externalId: 'm-10',
      replyTo: 'm-9',
      mentionsSelf: true,
      mentions: [222, 333],
      receivedAt: 5,
    })
    expect(await store.read('g-8', 0)).toEqual([{
      kind: 'message',
      sender_id: 'u-111',
      sender_name: '甲',
      message_id: 'm-10',
      text: '你好 @李四',
      reply_to: 'm-9',
      mentions_self: true,
      mentions: ['u-222', 'u-333'],
    }])
    expect(persistence.records.size).toBe(0)
  })

  it('stores pokes as local queue events and renders self and user targets', async () => {
    const persistence = new MemoryPersistence()
    const store = new UnreadStore(persistence)
    await store.ingest(poke('g-8', 999, true, 111))
    await store.ingest(poke('u-111', 222, false, 111))
    await store.ingest(poke('g-8', 999, true, 111))
    expect(store.totalCount).toBe(3)
    expect(store.count('g-8')).toBe(2)
    expect(persistence.records.size).toBe(3)
    expect(await store.read('g-8', 0)).toEqual([
      { kind: 'poke', sender_id: 'u-111', sender_name: '李四', target: 'self' },
      { kind: 'poke', sender_id: 'u-111', sender_name: '李四', target: 'self' },
    ])
    expect(await store.read('u-111', 0)).toEqual([
      { kind: 'poke', sender_id: 'u-111', sender_name: '李四', target: 'u-222' },
    ])
  })

  it('restores persisted unread events and continues sequence numbers', async () => {
    const persistence = new MemoryPersistence()
    const first = new UnreadStore(persistence)
    await first.ingest(incoming('g-1', '旧消息', 'old'))
    const restored = new UnreadStore(persistence, [...persistence.records.values()])
    await restored.ingest(incoming('g-1', '新消息', 'new'))
    expect(restored.count('g-1')).toBe(2)
    expect(await restored.read('g-1', 0)).toEqual([
      messageItem('u-10001', '旧消息', { message_id: 'old' }),
      messageItem('u-10001', '新消息', { message_id: 'new' }),
    ])
  })

  it('keeps an incoming event visible in memory when persistence fails', async () => {
    const persistence = new MemoryPersistence()
    const errors: string[] = []
    const store = new UnreadStore(persistence, [], (_error, record) => {
      errors.push(record.kind === 'message' ? record.msg : record.name)
    })
    persistence.failPut = new Error('disk full')
    await store.ingest(incoming('u-5', '暂存消息'))
    expect(errors).toEqual(['暂存消息'])
    expect(store.count('u-5')).toBe(1)
    persistence.failPut = undefined
    expect(await store.read('u-5', 0)).toEqual([messageItem('u-5', '暂存消息')])
    expect(store.count('u-5')).toBe(0)
    expect(persistence.deleteCalls).toBe(0)
  })

  it('does not drop an event when durable deletion fails', async () => {
    const persistence = new MemoryPersistence()
    const store = new UnreadStore(persistence)
    await store.ingest(incoming('g-2', '保留'))
    persistence.failDelete = new Error('disk busy')
    await expect(store.read('g-2', 0)).rejects.toThrow('disk busy')
    expect(store.count('g-2')).toBe(1)
    persistence.failDelete = undefined
    expect(await store.read('g-2', 0)).toHaveLength(1)
    expect(store.totalCount).toBe(0)
  })

  it('returns each sender user id, not the selected conversation key', async () => {
    const store = new UnreadStore(new MemoryPersistence())
    await store.ingest(incoming('g-8', '甲', 'a', 111))
    await store.ingest(incoming('g-8', '乙', 'b', 222))
    await store.ingest(incoming('u-333', '私聊', 'c'))
    expect(await store.read('g-8', 0)).toEqual([
      messageItem('u-111', '甲', { message_id: 'a' }),
      messageItem('u-222', '乙', { message_id: 'b' }),
    ])
    expect(await store.read('u-333', 0)).toEqual([messageItem('u-333', '私聊', { message_id: 'c' })])
  })

  it('normalizes legacy s- private records and preserves their metadata', async () => {
    const persistence = new MemoryPersistence()
    const legacy: PersistedUnreadRecord = {
      key: 's-9:ext:m1',
      chatId: 's-9',
      name: '张三',
      msg: '旧私聊',
      externalId: 'm1',
      seq: 1,
      receivedAt: 1,
    }
    const store = new UnreadStore(persistence, [legacy])
    expect(store.chatIds()).toEqual(['u-9'])
    expect(store.count('u-9')).toBe(1)
    expect(await store.read('u-9', 0)).toEqual([
      messageItem('u-9', '旧私聊', { message_id: 'm1' }),
    ])
  })

  it('normalizes legacy group records with or without a stored sender id', async () => {
    const persistence = new MemoryPersistence()
    const withSender: PersistedUnreadRecord = {
      key: 'g-3:ext:g1',
      chatId: 'g-3',
      senderUserId: 444,
      name: '甲',
      msg: '有发送者',
      seq: 1,
      receivedAt: 1,
    }
    const withoutSender: PersistedUnreadRecord = {
      key: 'g-3:ext:g2',
      chatId: 'g-3',
      name: '乙',
      msg: '无发送者',
      seq: 2,
      receivedAt: 2,
    }
    const store = new UnreadStore(persistence, [withSender, withoutSender])
    expect(await store.read('g-3', 0)).toEqual([
      messageItem('u-444', '有发送者', { sender_name: '甲' }),
      { kind: 'message', sender_id: 'g-3', sender_name: '乙', text: '无发送者', mentions_self: false, mentions: [] },
    ])
  })

  it('normalizes legacy records through the exported helper', () => {
    expect(normalizeStoredUnread({
      key: 's-9:local:1',
      chatId: 's-9',
      name: '张三',
      msg: '旧',
      seq: 1,
      receivedAt: 1,
    })).toEqual({
      key: 's-9:local:1',
      kind: 'message',
      chatId: 'u-9',
      senderUserId: 9,
      name: '张三',
      msg: '旧',
      mentionsSelf: false,
      mentions: [],
      seq: 1,
      receivedAt: 1,
    })
  })

  it('purges matching events durably and returns the removed count', async () => {
    const persistence = new MemoryPersistence()
    const store = new UnreadStore(persistence)
    await store.ingest(incoming('g-1', '群一', 'a'))
    await store.ingest(incoming('u-2', '私聊', 'b'))
    await store.ingest(incoming('g-3', '群三', 'c'))
    await store.ingest(poke('u-2', 999, true, 2))
    expect(await store.purgeWhere(record => !record.chatId.startsWith('g-'))).toBe(2)
    expect(store.totalCount).toBe(2)
    expect(store.chatIds()).toEqual(['g-1', 'g-3'])
    expect([...persistence.records.keys()].sort()).toEqual(['g-1:ext:a', 'g-3:ext:c'])
    expect(await store.purgeWhere(() => false)).toBe(0)
    expect(store.totalCount).toBe(2)
  })

  it('keeps events when a purge cannot delete durably', async () => {
    const persistence = new MemoryPersistence()
    const store = new UnreadStore(persistence)
    await store.ingest(incoming('u-1', '保留', 'a'))
    persistence.failDelete = new Error('disk busy')
    await expect(store.purgeWhere(() => true)).rejects.toThrow('disk busy')
    expect(store.totalCount).toBe(1)
    expect(persistence.records.size).toBe(1)
    persistence.failDelete = undefined
    expect(await store.purgeWhere(() => true)).toBe(1)
    expect(store.totalCount).toBe(0)
    expect(persistence.records.size).toBe(0)
  })
})
