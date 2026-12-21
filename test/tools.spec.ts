import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { createOneBrainTools, type OneBrainToolsRuntime } from '../src/tools.ts'
import { OneBrainError } from '../src/errors.ts'
import type { ChatId, OutgoingMessageContent, SleepOutcome, UnreadEventItem } from '../src/types.ts'

interface RuntimeFixture {
  runtime: OneBrainToolsRuntime
  sent: Array<{ chatId: ChatId; content: OutgoingMessageContent; signal?: AbortSignal }>
  unread: Record<string, UnreadEventItem[]>
  sleepCalls: number[]
  nextMessageId: string | undefined
  disallowed: Set<ChatId>
}

function createRuntime(maxSleepSeconds = 60): RuntimeFixture {
  const sent: RuntimeFixture['sent'] = []
  const unread: Record<string, UnreadEventItem[]> = {
    'g-100': [
      { kind: 'message', sender_id: 'u-12345', sender_name: '张三', text: '你好！', mentions_self: false, mentions: [] },
      {
        kind: 'message',
        sender_id: 'u-10002',
        sender_name: '李四',
        message_id: 'm-2',
        text: '在吗？',
        reply_to: 'm-1',
        quoted_text: '你好！',
        mentions_self: true,
        mentions: ['u-12345'],
      },
    ],
    'u-200': [{ kind: 'poke', sender_id: 'u-200', sender_name: '王五', target: 'self' }],
  }
  const sleepCalls: number[] = []
  const fixture: RuntimeFixture = {
    sent,
    unread,
    sleepCalls,
    nextMessageId: 'm-sent',
    disallowed: new Set<ChatId>(),
    runtime: undefined as unknown as OneBrainToolsRuntime,
  }
  const assertAllowed = (chatId: ChatId): void => {
    if (fixture.disallowed.has(chatId)) {
      throw new OneBrainError('TARGET_NOT_WHITELISTED', `Target "${chatId}" is not whitelisted.`)
    }
  }
  fixture.runtime = {
    maxSleepSeconds,
    unreadCount(chatId?: ChatId) {
      if (chatId !== undefined) {
        assertAllowed(chatId)
        return unread[chatId]?.length ?? 0
      }
      return Object.entries(unread)
        .filter(([id]) => !fixture.disallowed.has(id))
        .reduce((total, [, items]) => total + items.length, 0)
    },
    unreadChatIds() {
      return Object.keys(unread)
        .filter(id => (unread[id]?.length ?? 0) > 0 && !fixture.disallowed.has(id))
        .sort()
    },
    async readUnread(chatId: ChatId, limit = 0) {
      assertAllowed(chatId)
      const items = unread[chatId] ?? []
      const selected = limit === 0 ? items : items.slice(0, limit)
      unread[chatId] = items.slice(selected.length)
      return selected
    },
    async sendMessage(chatId: ChatId, content: OutgoingMessageContent, signal?: AbortSignal) {
      assertAllowed(chatId)
      sent.push({ chatId, content, ...(signal === undefined ? {} : { signal }) })
      return fixture.nextMessageId === undefined ? {} : { messageId: fixture.nextMessageId }
    },
    async sleep(seconds: number, _signal: AbortSignal): Promise<SleepOutcome> {
      sleepCalls.push(seconds)
      return { reason: 'message', unread: 2 }
    },
  }
  return fixture
}

const exec = { signal: new AbortController().signal } as never

describe('one-brain chat tools', () => {
  it('exposes only the four chat tools and omits sleep when configured to zero', () => {
    const tools = createOneBrainTools(createRuntime().runtime)
    expect(tools.map(tool => tool.name)).toEqual([
      'get_unread_count',
      'read_unread_events',
      'send_message',
      'sleep',
    ])
    expect(tools.map(tool => tool.description).join('\n')).not.toContain('AGENTS.md')
    expect(tools.map(tool => tool.description).join('\n')).not.toContain('read_unread_messages')
    expect(createOneBrainTools(createRuntime(0).runtime).map(tool => tool.name)).toEqual([
      'get_unread_count',
      'read_unread_events',
      'send_message',
    ])
  })

  it('reports total count plus targets, or one conversation count without targets', async () => {
    const { runtime } = createRuntime()
    const [countTool] = createOneBrainTools(runtime)
    if (countTool === undefined) throw new Error('missing count tool')
    const all = await countTool.execute({}, exec) as JsonValue
    expect(all).toEqual({ count: 3, targets: ['g-100', 'u-200'] })
    expect(await countTool.execute({ target: 'g-100' }, exec)).toEqual({ count: 2 })
    await expect(countTool.execute({ target: 'bad' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_CHAT_ID' })
    await expect(countTool.execute({ target: 5 }, exec)).rejects.toMatchObject({ name: 'ToolArgsError', code: 'INVALID_ARGS' })
    expect(countTool.output.render({}, all)).toEqual([{
      type: 'text',
      text: 'There are 3 unread events in total. Unread conversation targets: g-100, u-200',
    }])
    expect(countTool.output.render({ target: 'g-100' }, { count: 2 })).toEqual([
      { type: 'text', text: 'This conversation has 2 unread events.' },
    ])
    expect(countTool.output.render({ target: 'g-100' }, { count: 1 })).toEqual([
      { type: 'text', text: 'This conversation has 1 unread event.' },
    ])
    expect(countTool.output.render({}, { count: 0, targets: [] })).toEqual([
      { type: 'text', text: 'There are 0 unread events in total. Unread conversation targets: (none)' },
    ])
    const schema = countTool.parameters as { properties?: Record<string, unknown>; required?: string[] }
    expect(schema.properties).toHaveProperty('target')
    expect(schema.required ?? []).not.toContain('target')
  })

  it('rejects counts and reads for non-whitelisted targets through the runtime', async () => {
    const fixture = createRuntime()
    fixture.disallowed.add('g-999')
    const [countTool, readTool] = createOneBrainTools(fixture.runtime)
    if (countTool === undefined || readTool === undefined) throw new Error('missing tools')
    await expect(countTool.execute({ target: 'g-999' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'TARGET_NOT_WHITELISTED' })
    await expect(readTool.execute({ target: 'g-999' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'TARGET_NOT_WHITELISTED' })
  })

  it('reads with a limit, defaults the limit to unlimited, and clears only returned events', async () => {
    const { runtime, unread } = createRuntime()
    const readTool = createOneBrainTools(runtime)[1]
    if (readTool === undefined) throw new Error('missing read tool')
    expect(readTool.description).toContain('arrival order')
    expect(readTool.description).toContain('kind')
    expect(readTool.description).toContain('sender_id')
    expect(readTool.description).toContain('message_id')
    expect(readTool.description).toContain('reply_to')
    expect(readTool.description).toContain('quoted_text')
    expect(readTool.description).toContain('mentions_self')
    expect(readTool.description).toContain('mentions')
    expect(readTool.description).toContain('target')
    expect(readTool.description).not.toContain('AGENTS.md')
    const schema = readTool.parameters as { required?: string[]; properties?: Record<string, unknown> }
    expect(schema.required).toEqual(['target'])
    expect(schema.properties).toHaveProperty('limit')

    const one = await readTool.execute({ target: 'g-100', limit: 1 }, exec) as JsonValue
    expect(one).toEqual([
      { kind: 'message', sender_id: 'u-12345', sender_name: '张三', text: '你好！', mentions_self: false, mentions: [] },
    ])
    expect(unread['g-100']).toHaveLength(1)
    const rest = await readTool.execute({ target: 'g-100' }, exec) as JsonValue
    expect(rest).toEqual([{
      kind: 'message',
      sender_id: 'u-10002',
      sender_name: '李四',
      message_id: 'm-2',
      text: '在吗？',
      reply_to: 'm-1',
      quoted_text: '你好！',
      mentions_self: true,
      mentions: ['u-12345'],
    }])
    expect(unread['g-100']).toEqual([])
    expect(await readTool.execute({ target: 'u-200' }, exec)).toEqual([
      { kind: 'poke', sender_id: 'u-200', sender_name: '王五', target: 'self' },
    ])
    expect(readTool.output.render({}, rest)).toEqual([{ type: 'text', text: JSON.stringify(rest) }])
    await expect(readTool.execute({ target: 'g-100', limit: -1 }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    await expect(readTool.execute({ target: 'bad' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_CHAT_ID' })
    const outputSchema = readTool.output.schema as {
      items?: { additionalProperties?: boolean; required?: string[]; properties?: Record<string, { enum?: string[] }> }
    }
    expect(outputSchema.items?.additionalProperties).toBe(false)
    expect(outputSchema.items?.required).toEqual(expect.arrayContaining(['kind', 'sender_id', 'sender_name']))
    expect(outputSchema.items?.properties?.kind?.enum).toEqual(['message', 'poke'])
    for (const field of ['message_id', 'text', 'reply_to', 'quoted_text', 'mentions_self', 'mentions', 'target']) {
      expect(outputSchema.items?.properties).toHaveProperty(field)
    }
  })

  it('sends semantic content to validated targets and returns a message id when OneBot reports one', async () => {
    const fixture = createRuntime()
    const sendTool = createOneBrainTools(fixture.runtime)[2]
    if (sendTool === undefined) throw new Error('missing send tool')
    expect(sendTool.description).toContain('reply_to')
    expect(sendTool.description).toContain('mentions')
    expect(sendTool.description).not.toContain('segments')
    const schema = sendTool.parameters as { required?: string[]; properties?: Record<string, unknown> }
    expect(schema.required).toEqual(['target', 'text'])
    expect(schema.properties).toHaveProperty('reply_to')
    expect(schema.properties).toHaveProperty('mentions')

    const signal = new AbortController().signal
    expect(await sendTool.execute({ target: 'u-200', text: '收到' }, { signal } as never)).toEqual({
      sent: true,
      target: 'u-200',
      message_id: 'm-sent',
    })
    expect(fixture.sent[0]).toMatchObject({ chatId: 'u-200', content: { text: '收到' } })
    expect(fixture.sent[0]?.signal).toBe(signal)

    await sendTool.execute({
      target: 'g-100',
      text: ' 你好 ',
      reply_to: ' m-2 ',
      mentions: ['u-42', 'u-7', 'u-42'],
    }, exec)
    expect(fixture.sent[1]).toMatchObject({
      chatId: 'g-100',
      content: { text: ' 你好 ', replyTo: 'm-2', mentions: [42, 7] },
    })

    fixture.nextMessageId = undefined
    expect(await sendTool.execute({ target: 'g-100', text: '无回执' }, exec)).toEqual({ sent: true, target: 'g-100' })
    expect(fixture.sent[2]?.content).toEqual({ text: '无回执' })

    await expect(sendTool.execute({ target: 'u-200', text: '   ' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    await expect(sendTool.execute({ target: 'u-200', text: '' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    await expect(sendTool.execute({ target: 'u-200', text: 'hi', reply_to: '  ' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    await expect(sendTool.execute({ target: 'x-1', text: 'hi' }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_CHAT_ID' })
    await expect(sendTool.execute({ target: 'u-200', text: 'hi', mentions: ['u-42'] }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    await expect(sendTool.execute({ target: 'g-100', text: 'hi', mentions: ['g-1'] }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    await expect(sendTool.execute({ target: 'g-100', text: 'hi', mentions: ['bad'] }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_CHAT_ID' })
    expect(fixture.sent).toHaveLength(3)
    expect(sendTool.output.render({}, { sent: true, target: 'u-200' })).toEqual([{ type: 'text', text: 'Sent to u-200.' }])
    expect(sendTool.output.render({}, { sent: true, target: 'u-200', message_id: '88' })).toEqual([
      { type: 'text', text: 'Sent to u-200 (message_id: 88).' },
    ])
  })

  it('surfaces whitelist rejection from the runtime without sending', async () => {
    const fixture = createRuntime()
    fixture.disallowed.add('g-999')
    const sendTool = createOneBrainTools(fixture.runtime)[2]
    if (sendTool === undefined) throw new Error('missing send tool')
    await expect(sendTool.execute({ target: 'g-999', text: 'hi' }, exec)).rejects.toMatchObject({
      name: 'OneBrainError',
      code: 'TARGET_NOT_WHITELISTED',
    })
    expect(fixture.sent).toEqual([])
  })

  it('validates sleep bounds, passes the cancellation signal, and renders event wording', async () => {
    const { runtime, sleepCalls } = createRuntime(60)
    const sleepTool = createOneBrainTools(runtime)[3]
    if (sleepTool === undefined) throw new Error('missing sleep tool')
    expect(sleepTool.description).toContain('literal rest')
    expect(sleepTool.description).toContain('not a way to wait')
    expect(sleepTool.description).toContain("your character's SOUL.md defines a sleep habit")
    expect(sleepTool.description).not.toContain('AGENTS.md')
    expect(sleepTool.description).toContain('processes no messages or other content')
    expect(sleepTool.description).toContain('qualifying incoming OneBot event wakes the character early')
    expect(sleepTool.description).toContain('unread events already exist')
    const result = await sleepTool.execute({ seconds: 10 }, exec) as JsonValue
    expect(result).toEqual({ reason: 'message', unread: 2 })
    expect(sleepCalls).toEqual([10])
    await expect(sleepTool.execute({ seconds: 61 }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    await expect(sleepTool.execute({ seconds: 0 }, exec)).rejects.toMatchObject({ name: 'OneBrainError', code: 'INVALID_ARGS' })
    expect(sleepTool.output.render({}, result)).toEqual([{
      type: 'text',
      text: 'The character woke early because a qualifying new event arrived. There are currently 2 unread events.',
    }])
    expect(sleepTool.output.render({}, { reason: 'timeout', unread: 1 })).toEqual([{
      type: 'text',
      text: 'The character woke after the sleep duration elapsed. There are currently 1 unread event.',
    }])
  })
})
