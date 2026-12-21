import { request } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { createMockOneBotServer, type MockOneBotServer } from '../scripts/mock-onebot-server.mjs'

const TOKEN = 'mock-secret'

interface Inbox {
  next(): Promise<Record<string, unknown>>
}

function inboxFor(socket: WebSocket): Inbox {
  const queue: Record<string, unknown>[] = []
  const waiters: Array<(value: Record<string, unknown>) => void> = []
  socket.on('message', data => {
    const value = JSON.parse(data.toString()) as Record<string, unknown>
    const waiter = waiters.shift()
    if (waiter !== undefined) waiter(value)
    else queue.push(value)
  })
  return {
    next() {
      const queued = queue.shift()
      if (queued !== undefined) return Promise.resolve(queued)
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const index = waiters.indexOf(waiter)
          if (index >= 0) waiters.splice(index, 1)
          reject(new Error('Timed out waiting for a WebSocket message.'))
        }, 2000)
        const waiter = (value: Record<string, unknown>): void => {
          clearTimeout(timer)
          resolve(value)
        }
        waiters.push(waiter)
      })
    },
  }
}

async function connectClient(url: string, token?: string): Promise<WebSocket> {
  const socket = new WebSocket(url, token === undefined ? {} : { headers: { Authorization: `Bearer ${token}` } })
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => { resolve() })
    socket.once('error', reject)
  })
  return socket
}

function upgradeStatus(port: number, path: string, authorization?: string): Promise<number | string> {
  return new Promise(resolve => {
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version': '13',
        ...(authorization === undefined ? {} : { Authorization: authorization }),
      },
    })
    req.on('upgrade', (response, socket) => {
      socket.destroy()
      resolve(response.statusCode ?? 0)
    })
    req.on('response', response => {
      response.resume()
      resolve(response.statusCode ?? 0)
    })
    req.on('error', error => { resolve(error.message) })
    req.end()
  })
}

async function readSseUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
): Promise<string> {
  const decoder = new TextDecoder()
  let buffer = ''
  const deadline = Date.now() + 3000
  while (!buffer.includes(needle)) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for SSE data: ${needle}`)
    const chunk = await reader.read()
    if (chunk.done) break
    buffer += decoder.decode(chunk.value, { stream: true })
  }
  return buffer
}

const servers: MockOneBotServer[] = []
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close()
})

async function startMock(): Promise<{ mock: MockOneBotServer; baseUrl: string; wsUrl: string; port: number }> {
  const mock = createMockOneBotServer({ port: 0, token: TOKEN, quiet: true })
  servers.push(mock)
  const address = await mock.listen()
  return {
    mock,
    port: address.port,
    baseUrl: `http://127.0.0.1:${address.port}`,
    wsUrl: `ws://127.0.0.1:${address.port}/`,
  }
}

async function postJson(baseUrl: string, path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, json: await response.json() as Record<string, unknown> }
}

describe('mock OneBot v11 server', () => {
  it('requires the bearer token for the forward WebSocket when configured', async () => {
    const { port } = await startMock()
    expect(await upgradeStatus(port, '/', undefined)).toBe(401)
    expect(await upgradeStatus(port, '/', 'Bearer wrong-token')).toBe(401)
    const socket = await connectClient(`ws://127.0.0.1:${port}/`, TOKEN)
    socket.close()
  })

  it('delivers simulated group and private messages and acknowledges bot replies', async () => {
    const { mock, baseUrl, wsUrl, port } = await startMock()
    const page = await fetch(`${baseUrl}/`)
    expect(page.status).toBe(200)
    expect(page.headers.get('content-type')).toContain('text/html')
    expect(page.headers.get('content-security-policy')).toContain("script-src 'self' 'unsafe-inline'")
    const pageHtml = await page.text()
    expect(pageHtml).toContain('发送模拟消息')
    expect(pageHtml).toContain('id="reply-to"')
    expect(pageHtml).toContain('id="mentions"')
    expect(pageHtml).toContain('id="poke"')
    expect(pageHtml).toContain('戳一戳')

    const socket = await connectClient(wsUrl, TOKEN)
    const inbox = inboxFor(socket)
    await vi.waitFor(() => { expect(mock.state().clients).toBe(1) })

    const group = await postJson(baseUrl, '/api/send', { chatId: 'g-10001', name: '小明', text: '大家好', senderId: 12345 })
    expect(group.status).toBe(200)
    expect(group.json).toMatchObject({ ok: true, delivered: 1 })
    const groupEvent = await inbox.next()
    expect(groupEvent).toMatchObject({
      post_type: 'message',
      message_type: 'group',
      group_id: 10001,
      user_id: 12345,
      raw_message: '大家好',
      self_id: 10000,
      sender: { user_id: 12345, nickname: '小明', card: '小明' },
      message: [{ type: 'text', data: { text: '大家好' } }],
    })
    expect(typeof groupEvent.message_id).toBe('number')

    socket.send(JSON.stringify({ action: 'send_group_msg', params: { group_id: 10001, message: '收到，大家好。' }, echo: 'echo-group' }))
    const groupAck = await inbox.next()
    expect(groupAck).toMatchObject({ status: 'ok', retcode: 0, echo: 'echo-group', data: { message_id: expect.any(Number) } })

    const privateMessage = await postJson(baseUrl, '/api/send', { chatId: 'u-20002', name: '小红', text: '私聊测试', senderId: 99999 })
    expect(privateMessage.status).toBe(200)
    const privateEvent = await inbox.next()
    expect(privateEvent).toMatchObject({
      post_type: 'message',
      message_type: 'private',
      user_id: 20002,
      raw_message: '私聊测试',
      sender: { user_id: 20002, nickname: '小红' },
      message: [{ type: 'text', data: { text: '私聊测试' } }],
    })
    expect(privateEvent.group_id).toBeUndefined()

    socket.send(JSON.stringify({ action: 'send_private_msg', params: { user_id: 20002, message: [{ type: 'text', data: { text: '私聊回复' } }] }, echo: 42 }))
    const privateAck = await inbox.next()
    expect(privateAck).toMatchObject({ status: 'ok', retcode: 0, echo: 42, data: { message_id: expect.any(Number) } })

    socket.send(JSON.stringify({ action: 'get_login_info', echo: 'login' }))
    expect(await inbox.next()).toMatchObject({ status: 'ok', retcode: 0, echo: 'login', data: { user_id: 10000, nickname: '模拟 OneBot' } })

    socket.send(JSON.stringify({ action: 'send_group_msg', params: { group_id: 'bad', message: 'x' }, echo: 'bad-action' }))
    expect(await inbox.next()).toMatchObject({ status: 'failed', retcode: 1400, echo: 'bad-action' })

    socket.send(JSON.stringify({ action: 'not_supported', echo: 'unknown' }))
    expect(await inbox.next()).toMatchObject({ status: 'failed', retcode: 1404, echo: 'unknown' })

    const stateResponse = await fetch(`${baseUrl}/api/state`)
    const state = await stateResponse.json() as { clients: number; log: Array<Record<string, unknown>> }
    expect(state.clients).toBe(1)
    expect(state.log.map(entry => entry.kind)).toEqual([
      'system', 'incoming', 'outgoing', 'incoming', 'outgoing', 'error', 'error',
    ])
    expect(state.log[2]).toMatchObject({ kind: 'outgoing', chatId: 'g-10001', text: '收到，大家好。' })
    expect(state.log[4]).toMatchObject({ kind: 'outgoing', chatId: 'u-20002', text: '私聊回复' })
    expect(state.log[1]).toMatchObject({
      kind: 'incoming', chatId: 'g-10001', name: '小明', text: '大家好', senderId: 12345, messageId: groupEvent.message_id,
    })
    expect(state.log[1]).not.toHaveProperty('replyTo')
    expect(state.log[1]).not.toHaveProperty('mentions')
    expect(state.log[2]).not.toHaveProperty('replyTo')
    expect(state.log[2]).not.toHaveProperty('mentions')
    expect(state.log[3]).toMatchObject({
      kind: 'incoming', chatId: 'u-20002', name: '小红', text: '私聊测试', senderId: 20002, messageId: privateEvent.message_id,
    })

    // A second accepted server proves the default root path is not the only upgrade path.
    const alternate = await connectClient(`ws://127.0.0.1:${port}/onebot`, TOKEN)
    alternate.close()
    socket.close()
    await vi.waitFor(() => { expect(mock.state().clients).toBe(0) })
    expect(mock.state().log.at(-1)).toMatchObject({ kind: 'system', text: expect.stringContaining('已断开') })

    const noClient = await postJson(baseUrl, '/api/send', { chatId: 'g-10001', text: '无人接收' })
    expect(noClient.status).toBe(409)
    expect(noClient.json).toMatchObject({ error: 'NO_CLIENT' })
  })

  it('validates control requests and exposes SSE snapshots and live entries', async () => {
    const { baseUrl, wsUrl } = await startMock()
    const socket = await connectClient(wsUrl, TOKEN)
    const inbox = inboxFor(socket)

    for (const body of [
      { chatId: 'x-1', text: 'bad target' },
      { chatId: 's-20002', text: 'legacy prefix is rejected' },
      { chatId: 'g-0', text: 'bad target' },
      { chatId: 'g-10001', text: '   ' },
      { chatId: 'g-10001', text: 'self message', senderId: 10000 },
      { chatId: 'g-10001', text: 'bad sender', senderId: 'abc' },
    ]) {
      const result = await postJson(baseUrl, '/api/send', body)
      expect(result.status, JSON.stringify(body)).toBe(400)
      expect(typeof result.json.message).toBe('string')
    }

    const wrongMethod = await fetch(`${baseUrl}/api/send`)
    expect(wrongMethod.status).toBe(405)
    const missing = await fetch(`${baseUrl}/nope`)
    expect(missing.status).toBe(404)

    const controller = new AbortController()
    const sse = await fetch(`${baseUrl}/events`, { signal: controller.signal })
    expect(sse.headers.get('content-type')).toContain('text/event-stream')
    const reader = sse.body!.getReader()
    const initial = await readSseUntil(reader, 'event: snapshot')
    expect(initial).toContain('event: snapshot')
    expect(initial).toContain('"clients":1')

    const sent = await postJson(baseUrl, '/api/send', { chatId: 'g-20002', name: '', text: 'SSE 测试' })
    expect(sent.status).toBe(200)
    await inbox.next()
    const live = await readSseUntil(reader, 'event: entry')
    expect(live).toContain('"kind":"incoming"')
    expect(live).toContain('SSE 测试')
    controller.abort()

    const cleared = await postJson(baseUrl, '/api/clear', {})
    expect(cleared.status).toBe(200)
    expect(await (await fetch(`${baseUrl}/api/state`)).json()).toMatchObject({ clients: 1, log: [] })
    socket.close()
  })

  it('injects reply and mention segments in order for simulated incoming messages', async () => {
    const { mock, baseUrl, wsUrl } = await startMock()
    const socket = await connectClient(wsUrl, TOKEN)
    const inbox = inboxFor(socket)
    await vi.waitFor(() => { expect(mock.state().clients).toBe(1) })

    const group = await postJson(baseUrl, '/api/send', {
      chatId: 'g-10001', name: '小明', text: '你好', senderId: 12345,
      replyTo: 7, mentions: ['u-10002', 'u-20003', 'u-10002'],
    })
    expect(group.status).toBe(200)
    expect(group.json).toEqual({ ok: true, delivered: 1, messageId: 1 })
    const groupEvent = await inbox.next()
    expect(groupEvent).toMatchObject({
      post_type: 'message',
      message_type: 'group',
      group_id: 10001,
      user_id: 12345,
      raw_message: '你好',
      message_id: 1,
      sender: { user_id: 12345, nickname: '小明', card: '小明' },
      message: [
        { type: 'reply', data: { id: '7' } },
        { type: 'at', data: { qq: '10002' } },
        { type: 'at', data: { qq: '20003' } },
        { type: 'text', data: { text: '你好' } },
      ],
    })
    const groupEntry = mock.state().log.at(-1)
    expect(groupEntry).toMatchObject({
      kind: 'incoming', chatId: 'g-10001', name: '小明', text: '你好',
      senderId: 12345, messageId: 1, replyTo: '7', mentions: [10002, 20003],
    })
    expect(groupEntry).not.toHaveProperty('event')

    const privateMessage = await postJson(baseUrl, '/api/send', {
      chatId: 'u-20002', text: '私聊引用', replyTo: 'msg-abc',
    })
    expect(privateMessage.status).toBe(200)
    expect(privateMessage.json).toEqual({ ok: true, delivered: 1, messageId: 2 })
    const privateEvent = await inbox.next()
    expect(privateEvent).toMatchObject({
      post_type: 'message',
      message_type: 'private',
      user_id: 20002,
      raw_message: '私聊引用',
      message: [
        { type: 'reply', data: { id: 'msg-abc' } },
        { type: 'text', data: { text: '私聊引用' } },
      ],
    })
    expect(privateEvent.group_id).toBeUndefined()
    const privateEntry = mock.state().log.at(-1)
    expect(privateEntry).toMatchObject({ kind: 'incoming', chatId: 'u-20002', replyTo: 'msg-abc', messageId: 2 })
    expect(privateEntry).not.toHaveProperty('mentions')

    const boundary = await postJson(baseUrl, '/api/send', {
      chatId: 'g-10001', text: '最长引用', replyTo: 'a'.repeat(64), mentions: [],
    })
    expect(boundary.status).toBe(200)
    const boundaryEvent = await inbox.next()
    expect(boundaryEvent).toMatchObject({
      message_id: 3,
      message: [
        { type: 'reply', data: { id: 'a'.repeat(64) } },
        { type: 'text', data: { text: '最长引用' } },
      ],
    })
    expect(mock.state().log.at(-1)).not.toHaveProperty('mentions')
    socket.close()
  })

  it('rejects invalid replyTo and mentions without delivering or logging', async () => {
    const { mock, baseUrl, wsUrl } = await startMock()
    const socket = await connectClient(wsUrl, TOKEN)
    const inbox = inboxFor(socket)
    await vi.waitFor(() => { expect(mock.state().clients).toBe(1) })

    const tooManyMentions = Array.from({ length: 21 }, (_value, index) => `u-${10002 + index}`)
    const invalidBodies: unknown[] = [
      { chatId: 'g-10001', text: '空引用', replyTo: '' },
      { chatId: 'g-10001', text: '空白引用', replyTo: '   ' },
      { chatId: 'g-10001', text: '超长引用', replyTo: 'a'.repeat(65) },
      { chatId: 'g-10001', text: '对象引用', replyTo: { id: '1' } },
      { chatId: 'g-10001', text: '布尔引用', replyTo: true },
      { chatId: 'g-10001', text: '数组引用', replyTo: ['1'] },
      { chatId: 'g-10001', text: '非数组提及', mentions: 'u-10002' },
      { chatId: 'g-10001', text: '数字提及', mentions: [10002] },
      { chatId: 'g-10001', text: '缺少前缀', mentions: ['10002'] },
      { chatId: 'g-10001', text: '旧前缀', mentions: ['g-10002'] },
      { chatId: 'g-10001', text: '零号提及', mentions: ['u-0'] },
      { chatId: 'g-10001', text: '非数字提及', mentions: ['u-abc'] },
      { chatId: 'g-10001', text: '不安全 QQ', mentions: ['u-9999999999999999'] },
      { chatId: 'g-10001', text: '空提及', mentions: [''] },
      { chatId: 'g-10001', text: '提及过多', mentions: tooManyMentions },
      { chatId: 'u-20002', text: '私聊提及', mentions: ['u-20003'] },
      { chatId: 'u-20002', text: '私聊提及自己', mentions: ['u-20002'] },
    ]
    for (const body of invalidBodies) {
      const result = await postJson(baseUrl, '/api/send', body)
      expect(result.status, JSON.stringify(body)).toBe(400)
      expect(result.json).toMatchObject({ error: 'INVALID_REQUEST' })
      expect(typeof result.json.message).toBe('string')
    }
    expect(mock.state().log.filter(entry => entry.kind === 'incoming')).toEqual([])

    const accepted = await postJson(baseUrl, '/api/send', { chatId: 'g-10001', text: '仍然有效' })
    expect(accepted.status).toBe(200)
    expect(accepted.json).toEqual({ ok: true, delivered: 1, messageId: 1 })
    const event = await inbox.next()
    expect(event).toMatchObject({ message_id: 1, message: [{ type: 'text', data: { text: '仍然有效' } }] })
    socket.close()
  })

  it('broadcasts poke notices with sender and target defaults and logs each one', async () => {
    const { mock, baseUrl, wsUrl } = await startMock()
    const socket = await connectClient(wsUrl, TOKEN)
    const inbox = inboxFor(socket)
    await vi.waitFor(() => { expect(mock.state().clients).toBe(1) })

    const groupDefault = await postJson(baseUrl, '/api/poke', { chatId: 'g-10001' })
    expect(groupDefault.status).toBe(200)
    expect(groupDefault.json).toEqual({
      ok: true, delivered: 1, chatId: 'g-10001', senderId: 10001, targetId: 10000, pokedSelf: true,
    })
    const groupDefaultEvent = await inbox.next()
    expect(groupDefaultEvent).toMatchObject({
      self_id: 10000,
      post_type: 'notice',
      notice_type: 'notify',
      sub_type: 'poke',
      user_id: 10001,
      target_id: 10000,
      group_id: 10001,
    })
    expect(typeof groupDefaultEvent.time).toBe('number')
    expect(Math.abs((groupDefaultEvent.time as number) - Date.now() / 1000)).toBeLessThan(30)
    expect(Object.keys(groupDefaultEvent).sort()).toEqual([
      'group_id', 'notice_type', 'post_type', 'self_id', 'sub_type', 'target_id', 'time', 'user_id',
    ])
    expect(mock.state().log.at(-1)).toMatchObject({
      kind: 'incoming', event: 'poke', chatId: 'g-10001', detail: '戳一戳',
      senderId: 10001, targetId: 10000, text: '戳了戳 Bot',
    })

    const groupMember = await postJson(baseUrl, '/api/poke', { chatId: 'g-10001', senderId: '12345', targetId: '20002' })
    expect(groupMember.status).toBe(200)
    expect(groupMember.json).toEqual({
      ok: true, delivered: 1, chatId: 'g-10001', senderId: 12345, targetId: 20002, pokedSelf: false,
    })
    expect(await inbox.next()).toMatchObject({
      post_type: 'notice', notice_type: 'notify', sub_type: 'poke',
      user_id: 12345, target_id: 20002, group_id: 10001, self_id: 10000,
    })
    expect(mock.state().log.at(-1)).toMatchObject({
      kind: 'incoming', event: 'poke', chatId: 'g-10001', senderId: 12345, targetId: 20002, text: '戳了戳 QQ 20002',
    })

    const groupPokeSelf = await postJson(baseUrl, '/api/poke', { chatId: 'g-10001', senderId: 12345, targetId: 10000 })
    expect(groupPokeSelf.status).toBe(200)
    expect(groupPokeSelf.json).toMatchObject({ ok: true, delivered: 1, targetId: 10000, senderId: 12345, pokedSelf: true })
    expect(await inbox.next()).toMatchObject({
      post_type: 'notice', notice_type: 'notify', sub_type: 'poke',
      user_id: 12345, target_id: 10000, group_id: 10001,
    })

    const privateDefault = await postJson(baseUrl, '/api/poke', { chatId: 'u-20002' })
    expect(privateDefault.status).toBe(200)
    expect(privateDefault.json).toEqual({
      ok: true, delivered: 1, chatId: 'u-20002', senderId: 20002, targetId: 10000, pokedSelf: true,
    })
    const privateDefaultEvent = await inbox.next()
    expect(privateDefaultEvent).toMatchObject({
      self_id: 10000, post_type: 'notice', notice_type: 'notify', sub_type: 'poke', user_id: 20002, target_id: 10000,
    })
    expect(privateDefaultEvent).not.toHaveProperty('group_id')
    expect(mock.state().log.at(-1)).toMatchObject({
      kind: 'incoming', event: 'poke', chatId: 'u-20002', detail: '戳一戳',
      senderId: 20002, targetId: 10000, text: '戳了戳 Bot',
    })

    const privateOther = await postJson(baseUrl, '/api/poke', { chatId: 'u-20002', senderId: 20002, targetId: 30003 })
    expect(privateOther.status).toBe(200)
    expect(privateOther.json).toEqual({
      ok: true, delivered: 1, chatId: 'u-20002', senderId: 20002, targetId: 30003, pokedSelf: false,
    })
    expect(await inbox.next()).toMatchObject({
      post_type: 'notice', notice_type: 'notify', sub_type: 'poke', user_id: 20002, target_id: 30003,
    })
    expect(mock.state().log.at(-1)).toMatchObject({
      kind: 'incoming', event: 'poke', chatId: 'u-20002', senderId: 20002, targetId: 30003, text: '戳了戳 QQ 30003',
    })

    const invalidBodies: unknown[] = [
      {},
      [],
      { chatId: 'x-1' },
      { chatId: 'g-0' },
      { chatId: 'u-0' },
      { chatId: 'g-10001', senderId: 10000 },
      { chatId: 'g-10001', senderId: 'abc' },
      { chatId: 'g-10001', senderId: 0 },
      { chatId: 'g-10001', targetId: 0 },
      { chatId: 'g-10001', targetId: -5 },
      { chatId: 'g-10001', targetId: 1.5 },
      { chatId: 'g-10001', targetId: 'abc' },
      { chatId: 'u-20002', senderId: 30003 },
      { chatId: 'u-20002', senderId: 'abc' },
      { chatId: 'u-20002', targetId: 20002 },
      { chatId: 'u-10000' },
    ]
    for (const body of invalidBodies) {
      const result = await postJson(baseUrl, '/api/poke', body)
      expect(result.status, JSON.stringify(body)).toBe(400)
      expect(result.json).toMatchObject({ error: 'INVALID_REQUEST' })
      expect(typeof result.json.message).toBe('string')
    }
    expect(mock.state().log.filter(entry => entry.event === 'poke')).toHaveLength(5)

    const wrongMethod = await fetch(`${baseUrl}/api/poke`)
    expect(wrongMethod.status).toBe(405)
    expect(await wrongMethod.json()).toMatchObject({ error: 'METHOD_NOT_ALLOWED' })

    const cleared = await postJson(baseUrl, '/api/clear', {})
    expect(cleared.status).toBe(200)
    expect(await (await fetch(`${baseUrl}/api/state`)).json()).toMatchObject({ clients: 1, log: [] })
    socket.close()
  })

  it('returns 409 for pokes without a client and streams poke entries over SSE', async () => {
    const { mock, baseUrl, wsUrl } = await startMock()
    const noClient = await postJson(baseUrl, '/api/poke', { chatId: 'g-10001' })
    expect(noClient.status).toBe(409)
    expect(noClient.json).toMatchObject({ error: 'NO_CLIENT' })
    expect(mock.state().log).toEqual([])

    const socket = await connectClient(wsUrl, TOKEN)
    const inbox = inboxFor(socket)
    await vi.waitFor(() => { expect(mock.state().clients).toBe(1) })

    const controller = new AbortController()
    const sse = await fetch(`${baseUrl}/events`, { signal: controller.signal })
    expect(sse.headers.get('content-type')).toContain('text/event-stream')
    const reader = sse.body!.getReader()
    const initial = await readSseUntil(reader, 'event: snapshot')
    expect(initial).toContain('"clients":1')

    const poke = await postJson(baseUrl, '/api/poke', { chatId: 'g-10001', senderId: 12345, targetId: 20002 })
    expect(poke.status).toBe(200)
    expect(await inbox.next()).toMatchObject({
      post_type: 'notice', notice_type: 'notify', sub_type: 'poke', user_id: 12345, target_id: 20002, group_id: 10001,
    })
    const live = await readSseUntil(reader, 'event: entry')
    expect(live).toContain('"event":"poke"')
    expect(live).toContain('"senderId":12345')
    expect(live).toContain('"targetId":20002')
    expect(live).toContain('戳一戳')
    controller.abort()

    const cleared = await postJson(baseUrl, '/api/clear', {})
    expect(cleared.status).toBe(200)
    expect(await (await fetch(`${baseUrl}/api/state`)).json()).toMatchObject({ clients: 1, log: [] })
    socket.close()
  })

  it('logs outgoing segment arrays with reply and mention metadata and keeps action responses', async () => {
    const { mock, baseUrl, wsUrl } = await startMock()
    const socket = await connectClient(wsUrl, TOKEN)
    const inbox = inboxFor(socket)
    await vi.waitFor(() => { expect(mock.state().clients).toBe(1) })

    socket.send(JSON.stringify({
      action: 'send_group_msg',
      params: {
        group_id: 10001,
        message: [
          { type: 'reply', data: { id: '42' } },
          { type: 'at', data: { qq: '10002' } },
          { type: 'text', data: { text: ' 你好' } },
        ],
      },
      echo: 'group-segments',
    }))
    const groupAck = await inbox.next()
    expect(groupAck).toMatchObject({ status: 'ok', retcode: 0, echo: 'group-segments', data: { message_id: expect.any(Number) } })
    const groupMessageId = (groupAck.data as { message_id: number }).message_id
    expect(mock.state().log.at(-1)).toMatchObject({
      kind: 'outgoing', action: 'send_group_msg', chatId: 'g-10001', name: 'Bot',
      text: '[回复:42]@10002 你好', detail: '群聊回复', messageId: groupMessageId,
      replyTo: '42', mentions: [10002],
    })

    socket.send(JSON.stringify({
      action: 'send_private_msg',
      params: {
        user_id: 20002,
        message: [
          { type: 'reply', data: { id: 43 } },
          { type: 'text', data: { text: '私聊回复' } },
        ],
      },
      echo: 'private-segments',
    }))
    const privateAck = await inbox.next()
    expect(privateAck).toMatchObject({ status: 'ok', retcode: 0, echo: 'private-segments', data: { message_id: expect.any(Number) } })
    const privateMessageId = (privateAck.data as { message_id: number }).message_id
    const privateEntry = mock.state().log.at(-1)
    expect(privateEntry).toMatchObject({
      kind: 'outgoing', action: 'send_private_msg', chatId: 'u-20002',
      text: '[回复:43]私聊回复', detail: '私聊回复', messageId: privateMessageId, replyTo: '43',
    })
    expect(privateEntry).not.toHaveProperty('mentions')
    expect(privateMessageId).toBeGreaterThan(groupMessageId)

    socket.send(JSON.stringify({
      action: 'send_group_msg',
      params: {
        group_id: 10001,
        message: [
          { type: 'at', data: { qq: '10003' } },
          { type: 'text', data: { text: ' 全体注意' } },
        ],
      },
      echo: 'mention-only',
    }))
    const mentionAck = await inbox.next()
    expect(mentionAck).toMatchObject({ status: 'ok', retcode: 0, echo: 'mention-only', data: { message_id: expect.any(Number) } })
    const mentionEntry = mock.state().log.at(-1)
    expect(mentionEntry).toMatchObject({ kind: 'outgoing', text: '@10003 全体注意', mentions: [10003] })
    expect(mentionEntry).not.toHaveProperty('replyTo')

    socket.send(JSON.stringify({
      action: 'send_group_msg',
      params: { group_id: 10001, message: [] },
      echo: 'empty-segments',
    }))
    expect(await inbox.next()).toMatchObject({ status: 'failed', retcode: 1400, echo: 'empty-segments' })

    socket.send(JSON.stringify({
      action: 'send_group_msg',
      params: { group_id: 10001, message: '纯文本回复' },
      echo: 'plain-text',
    }))
    const plainAck = await inbox.next()
    expect(plainAck).toMatchObject({ status: 'ok', retcode: 0, echo: 'plain-text', data: { message_id: expect.any(Number) } })
    const plainEntry = mock.state().log.at(-1)
    expect(plainEntry).toMatchObject({ kind: 'outgoing', text: '纯文本回复' })
    expect(plainEntry).not.toHaveProperty('replyTo')
    expect(plainEntry).not.toHaveProperty('mentions')

    const state = await (await fetch(`${baseUrl}/api/state`)).json() as { log: Array<Record<string, unknown>> }
    expect(state.log.map(entry => entry.kind)).toEqual(['system', 'outgoing', 'outgoing', 'outgoing', 'error', 'outgoing'])
    expect(state.log[1]).toMatchObject({ text: '[回复:42]@10002 你好', replyTo: '42', mentions: [10002] })
    socket.close()
  })
})
