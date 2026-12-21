import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws'
import { parseChatId } from '../src/chat-id.ts'
import {
  extractOneBotMessageId,
  OneBotClient,
  parseOneBotEvent,
  parseOneBotMessage,
  parseOneBotPoke,
  renderOneBotMessage,
  type IncomingOneBotEvent,
  type OneBotLogger,
} from '../src/onebot.ts'

const logger: OneBotLogger = { info: () => {}, warn: () => {} }
const closers: Array<() => Promise<void>> = []

afterEach(async () => {
  while (closers.length > 0) await closers.pop()?.()
})

async function startOneBotServer(): Promise<{ server: WebSocketServer; port: number }> {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('expected TCP address')
  closers.push(async () => {
    for (const client of server.clients) client.terminate()
    await new Promise<void>(resolve => server.close(() => resolve()))
  })
  return { server, port: address.port }
}

async function nextFrame(socket: ServerSocket): Promise<{ action: string; params: Record<string, unknown>; echo: string }> {
  return new Promise((resolve, reject) => {
    socket.once('message', data => {
      try {
        resolve(JSON.parse(data.toString()) as { action: string; params: Record<string, unknown>; echo: string })
      } catch (error) {
        reject(error)
      }
    })
  })
}

describe('chat ids and OneBot message rendering', () => {
  it('parses only g-/u- numeric ids', () => {
    expect(parseChatId('g-1234567')).toEqual({ id: 'g-1234567', kind: 'group', target: 1234567 })
    expect(parseChatId('u-42')).toEqual({ id: 'u-42', kind: 'private', target: 42 })
    expect(parseChatId('s-42')).toBeUndefined()
    expect(parseChatId('g-0')).toBeUndefined()
    expect(parseChatId('x-42')).toBeUndefined()
    expect(parseChatId('g-12x')).toBeUndefined()
  })

  it('renders text, CQ codes, and segment arrays into plain text', () => {
    expect(renderOneBotMessage('你好！')).toBe('你好！')
    expect(renderOneBotMessage('[CQ:at,qq=42,name=张三] 看一下 [CQ:image,file=x]')).toBe('@张三 看一下 [image]')
    expect(renderOneBotMessage([
      { type: 'reply', data: { id: '1' } },
      { type: 'text', data: { text: '看看 ' } },
      { type: 'at', data: { qq: '42', name: '李四' } },
      { type: 'face', data: { id: '1' } },
    ])).toBe('[reply]看看 @李四[face]')
  })

  it('normalizes CQ entity escapes in text and parameters', () => {
    expect(renderOneBotMessage('[CQ:at,qq=42,name=&#91;张三&#93;] 看&#91;x&#93; &amp; &#44;')).toBe('@[张三] 看[x] & ,')
  })
})

describe('OneBot inbound event normalization', () => {
  it('extracts private and group message metadata from segment arrays', () => {
    const base = {
      post_type: 'message',
      message_type: 'group',
      group_id: 123,
      user_id: 42,
      self_id: 99,
      message_id: 7,
      message: [
        { type: 'reply', data: { id: '55' } },
        { type: 'at', data: { qq: '99' } },
        { type: 'at', data: { qq: '42', name: '张三' } },
        { type: 'at', data: { qq: '42' } },
        { type: 'at', data: { qq: 'all' } },
        { type: 'at', data: { qq: '7' } },
        { type: 'text', data: { text: '大家好' } },
      ],
      sender: { card: '张三', nickname: '三' },
    }
    expect(parseOneBotMessage(base, 100)).toEqual({
      kind: 'message',
      chatId: 'g-123',
      senderUserId: 42,
      name: '张三',
      msg: '[reply]@99@张三@42@all@7大家好',
      externalId: '7',
      replyTo: '55',
      mentionsSelf: true,
      mentions: [42, 7],
      receivedAt: 100,
    })
    expect(parseOneBotEvent(base, 100)).toEqual(parseOneBotMessage(base, 100))
    expect(parseOneBotMessage({
      ...base,
      message_type: 'private',
      sender: { nickname: '小明' },
      group_id: undefined,
      message: '私聊消息',
      message_id: 'm-8',
    }, 101)).toEqual({
      kind: 'message',
      chatId: 'u-42',
      senderUserId: 42,
      name: '小明',
      msg: '私聊消息',
      externalId: 'm-8',
      mentionsSelf: false,
      mentions: [],
      receivedAt: 101,
    })
  })

  it('extracts reply, mentions, and self-mention from CQ-code strings', () => {
    const event = {
      post_type: 'message',
      message_type: 'group',
      group_id: 123,
      user_id: 42,
      self_id: 99,
      message_id: 9,
      message: '[CQ:reply,id=88][CQ:at,qq=99] 你好 [CQ:at,qq=42] [CQ:at,qq=7] [CQ:at,qq=7]',
      sender: { nickname: '小明' },
    }
    expect(parseOneBotMessage(event, 200)).toMatchObject({
      kind: 'message',
      chatId: 'g-123',
      msg: '[reply]@99 你好 @42 @7 @7',
      externalId: '9',
      replyTo: '88',
      mentionsSelf: true,
      mentions: [42, 7],
    })
  })

  it('ignores self messages, missing ids, and non-message events', () => {
    const base = { post_type: 'message', message_type: 'group', group_id: 123, user_id: 42, self_id: 99, message_id: 7, message: '大家好', sender: { card: '张三', nickname: '三' } }
    expect(parseOneBotMessage({ ...base, user_id: 99 })).toBeUndefined()
    expect(parseOneBotMessage({ ...base, user_id: undefined, sender: { card: '无ID' } })).toBeUndefined()
    expect(parseOneBotMessage({ ...base, group_id: undefined })).toBeUndefined()
    expect(parseOneBotMessage({ ...base, post_type: 'notice' })).toBeUndefined()
    expect(parseOneBotMessage(null)).toBeUndefined()
    expect(parseOneBotEvent(null)).toBeUndefined()
  })

  it('parses group, private, and non-self poke notices', () => {
    const base = {
      post_type: 'notice',
      notice_type: 'notify',
      sub_type: 'poke',
      self_id: 99,
      user_id: 42,
      target_id: 99,
      group_id: 123,
    }
    expect(parseOneBotPoke(base, 300)).toEqual({
      kind: 'poke',
      chatId: 'g-123',
      senderUserId: 42,
      name: 'Unknown user',
      targetUserId: 99,
      targetsSelf: true,
      receivedAt: 300,
    })
    expect(parseOneBotEvent(base, 300)).toEqual(parseOneBotPoke(base, 300))
    expect(parseOneBotMessage(base)).toBeUndefined()
    expect(parseOneBotPoke({ ...base, group_id: undefined, sender: { card: '张三', nickname: '三' } }, 301)).toEqual({
      kind: 'poke',
      chatId: 'u-42',
      senderUserId: 42,
      name: '张三',
      targetUserId: 99,
      targetsSelf: true,
      receivedAt: 301,
    })
    expect(parseOneBotPoke({ ...base, target_id: 7 }, 302)).toMatchObject({
      targetUserId: 7,
      targetsSelf: false,
    })
    expect(parseOneBotPoke({ ...base, user_id: 99, target_id: 42 })).toBeUndefined()
    expect(parseOneBotPoke({ ...base, user_id: undefined })).toBeUndefined()
    expect(parseOneBotPoke({ ...base, target_id: undefined })).toBeUndefined()
    expect(parseOneBotPoke({ ...base, group_id: 'bad' })).toBeUndefined()
    expect(parseOneBotPoke({ ...base, sub_type: 'other' })).toBeUndefined()
    expect(parseOneBotPoke({ ...base, notice_type: 'group_recall' })).toBeUndefined()
  })

  it('extracts message ids from OneBot action response data', () => {
    expect(extractOneBotMessageId({ message_id: 88 })).toBe('88')
    expect(extractOneBotMessageId({ message_id: 'abc' })).toBe('abc')
    expect(extractOneBotMessageId({ message_id: 0 })).toBe('0')
    expect(extractOneBotMessageId({ message_id: '' })).toBeUndefined()
    expect(extractOneBotMessageId({})).toBeUndefined()
    expect(extractOneBotMessageId(null)).toBeUndefined()
  })
})

describe('OneBot forward WebSocket client', () => {
  it('authenticates, receives messages and pokes, sends string and segment actions, and surfaces failed actions', async () => {
    const { server, port } = await startOneBotServer()
    const connected = new Promise<{ socket: ServerSocket; authorization: string | undefined }>(resolve => {
      server.once('connection', (socket, request) => {
        resolve({ socket, authorization: request.headers.authorization })
      })
    })
    const events: IncomingOneBotEvent[] = []
    const client = new OneBotClient(
      { url: `ws://127.0.0.1:${port}`, accessToken: 'secret-token', reconnectMs: 50, requestTimeoutMs: 2_000 },
      logger,
      event => { events.push(event) },
    )
    closers.push(async () => { client.stop() })
    client.start()
    const { socket, authorization } = await connected
    expect(authorization).toBe('Bearer secret-token')
    socket.send(JSON.stringify({
      post_type: 'message',
      message_type: 'group',
      group_id: 123,
      user_id: 42,
      self_id: 99,
      message_id: 17,
      message: [{ type: 'text', data: { text: '你好！' } }],
      sender: { card: '张三', nickname: '三' },
    }))
    socket.send(JSON.stringify({
      post_type: 'notice',
      notice_type: 'notify',
      sub_type: 'poke',
      group_id: 123,
      user_id: 42,
      target_id: 99,
      self_id: 99,
    }))
    await vi.waitFor(() => { expect(events).toHaveLength(2) })
    expect(events[0]).toMatchObject({
      kind: 'message',
      chatId: 'g-123',
      senderUserId: 42,
      name: '张三',
      msg: '你好！',
      externalId: '17',
      mentionsSelf: false,
      mentions: [],
    })
    expect(events[1]).toMatchObject({
      kind: 'poke',
      chatId: 'g-123',
      senderUserId: 42,
      targetUserId: 99,
      targetsSelf: true,
      name: 'Unknown user',
    })

    // Reuse the already-open client captured by the first connection for actions.
    await vi.waitFor(() => { expect(client.connected).toBe(true) })

    const groupFramePromise = nextFrame(socket)
    const groupSend = client.sendMessage('g-123', '群回复')
    const groupFrame = await groupFramePromise
    expect(groupFrame).toMatchObject({ action: 'send_group_msg', params: { group_id: 123, message: '群回复' } })
    socket.send(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: 88 }, echo: groupFrame.echo }))
    await expect(groupSend).resolves.toEqual({ message_id: 88 })

    const replyFramePromise = nextFrame(socket)
    const replySend = client.sendMessage('g-123', { text: '回复', replyTo: '55', mentions: [42, 7] })
    const replyFrame = await replyFramePromise
    expect(replyFrame).toMatchObject({
      action: 'send_group_msg',
      params: {
        group_id: 123,
        message: [
          { type: 'reply', data: { id: '55' } },
          { type: 'at', data: { qq: '42' } },
          { type: 'at', data: { qq: '7' } },
          { type: 'text', data: { text: '回复' } },
        ],
      },
    })
    socket.send(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: 89 }, echo: replyFrame.echo }))
    await expect(replySend).resolves.toEqual({ message_id: 89 })

    const mentionFramePromise = nextFrame(socket)
    const mentionSend = client.sendMessage('g-123', { text: '提醒', mentions: [42] })
    const mentionFrame = await mentionFramePromise
    expect(mentionFrame).toMatchObject({
      action: 'send_group_msg',
      params: {
        group_id: 123,
        message: [
          { type: 'at', data: { qq: '42' } },
          { type: 'text', data: { text: '提醒' } },
        ],
      },
    })
    socket.send(JSON.stringify({ status: 'ok', retcode: 0, data: {}, echo: mentionFrame.echo }))
    await expect(mentionSend).resolves.toEqual({})

    const privateFramePromise = nextFrame(socket)
    const privateSend = client.sendMessage('u-42', { text: '私聊回复', replyTo: '12' })
    const privateFrame = await privateFramePromise
    expect(privateFrame).toMatchObject({
      action: 'send_private_msg',
      params: {
        user_id: 42,
        message: [
          { type: 'reply', data: { id: '12' } },
          { type: 'text', data: { text: '私聊回复' } },
        ],
      },
    })
    socket.send(JSON.stringify({ status: 'failed', retcode: 100, message: 'permission denied', echo: privateFrame.echo }))
    await expect(privateSend).rejects.toMatchObject({ name: 'OneBrainError', code: 'ONEBOT_ACTION_FAILED' })
  })

  it('reconnects after a dropped connection and keeps receiving events', async () => {
    const { server, port } = await startOneBotServer()
    const sockets: ServerSocket[] = []
    const connectedAgain = new Promise<ServerSocket>(resolve => {
      server.on('connection', (socket) => {
        sockets.push(socket)
        if (sockets.length === 2) resolve(socket)
      })
    })
    const events: IncomingOneBotEvent[] = []
    const client = new OneBotClient(
      { url: `ws://127.0.0.1:${port}`, accessToken: '', reconnectMs: 20, requestTimeoutMs: 2_000 },
      logger,
      event => { events.push(event) },
    )
    closers.push(async () => { client.stop() })
    client.start()
    await vi.waitFor(() => { expect(sockets).toHaveLength(1) })
    sockets[0]?.terminate()
    const second = await connectedAgain
    second.send(JSON.stringify({
      post_type: 'message',
      message_type: 'private',
      user_id: 5,
      self_id: 99,
      message_id: 3,
      message: '重连后',
      sender: { nickname: '甲' },
    }))
    await vi.waitFor(() => { expect(events).toHaveLength(1) })
    expect(events[0]).toMatchObject({ kind: 'message', chatId: 'u-5', msg: '重连后', externalId: '3' })
  })
})
