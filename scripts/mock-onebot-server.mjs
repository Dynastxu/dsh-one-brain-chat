/**
 * Local mock OneBot v11 forward WebSocket server.
 *
 * It exposes a forward WebSocket endpoint for the DSH plugin and a small HTTP
 * control API (with SSE) used by the bundled browser console in
 * `mock-onebot-ui.html`. Everything is in-memory and bound to localhost by
 * default; no external network services or credentials are involved.
 */

import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'

const UI_PATH = join(dirname(fileURLToPath(import.meta.url)), 'mock-onebot-ui.html')
const MAX_BODY_BYTES = 64 * 1024
const MAX_LOG_ENTRIES = 200
const MAX_MESSAGE_LENGTH = 8_000
const MAX_NAME_LENGTH = 64
const MAX_REPLY_TO_LENGTH = 64
const MAX_MENTION_COUNT = 20
const SSE_KEEPALIVE_MS = 15_000
const DEFAULT_HOST = '127.0.0.1'
const DEFAULT_PORT = 3001
const DEFAULT_SELF_ID = 10_000
const DEFAULT_GROUP_SENDER_ID = 10_001

/** @param {unknown} value */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Parse a positive safe integer OneBot id from a number or decimal string. */
function positiveSafeInteger(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : undefined
  }
  if (typeof value === 'string' && /^[1-9]\d{0,15}$/u.test(value)) {
    const parsed = Number(value)
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
  }
  return undefined
}

/**
 * Parse a mock conversation id (`g-<group>` or `u-<user>`) into its target.
 * @param {unknown} value Raw chat id.
 * @returns {{ chatId: string, kind: string, target: number } | undefined}
 */
function parseChatTarget(value) {
  const chatId = typeof value === 'string' ? value.trim() : ''
  const match = /^([gu])-([1-9]\d{0,15})$/u.exec(chatId)
  const target = match === null ? undefined : positiveSafeInteger(match[2])
  if (match === null || target === undefined) return undefined
  return { chatId, kind: match[1], target }
}

/**
 * Normalize an optional reply message id from a non-empty string or finite number.
 * @param {unknown} value Raw reply id.
 * @returns {string | undefined}
 */
function normalizeReplyTo(value) {
  let text
  if (typeof value === 'number' && Number.isFinite(value)) text = String(value)
  else if (typeof value === 'string') text = value.trim()
  else return undefined
  if (text.length === 0 || text.length > MAX_REPLY_TO_LENGTH) return undefined
  return text
}

/**
 * Render a OneBot message (string or segment array) as display text and collect
 * the reply/mention metadata carried by structured segments.
 * @param {unknown} message Raw OneBot `message` parameter.
 * @returns {{ text: string, replyTo?: string, mentions?: number[] } | undefined}
 */
function describeOutgoingMessage(message) {
  if (typeof message === 'string') return { text: message }
  if (!Array.isArray(message)) return undefined
  const pieces = []
  let replyTo
  const mentions = []
  for (const segment of message) {
    if (!isRecord(segment) || typeof segment.type !== 'string') continue
    const data = isRecord(segment.data) ? segment.data : {}
    if (segment.type === 'text') {
      pieces.push(typeof data.text === 'string' ? data.text : '[text]')
    } else if (segment.type === 'reply') {
      const id = normalizeReplyTo(data.id)
      if (id === undefined) {
        pieces.push('[回复]')
      } else {
        replyTo ??= id
        pieces.push(`[回复:${id}]`)
      }
    } else if (segment.type === 'at') {
      if (data.qq === 'all') {
        pieces.push('@全体成员')
      } else {
        const qq = positiveSafeInteger(data.qq)
        if (qq === undefined) {
          pieces.push('[@]')
        } else {
          if (!mentions.includes(qq)) mentions.push(qq)
          pieces.push(`@${qq}`)
        }
      }
    } else {
      pieces.push(`[${segment.type}]`)
    }
  }
  return {
    text: pieces.join(''),
    ...(replyTo === undefined ? {} : { replyTo }),
    ...(mentions.length === 0 ? {} : { mentions }),
  }
}

/** Send a JSON response with local-console-safe headers. */
function sendJson(response, statusCode, body) {
  if (response.writableEnded) return
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(body))
}

/** Read and parse a small JSON request body. */
function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let tooLarge = false
    request.on('data', chunk => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        tooLarge = true
        return
      }
      if (!tooLarge) chunks.push(chunk)
    })
    request.on('end', () => {
      if (tooLarge) {
        reject(Object.assign(new Error('请求体过大。'), { statusCode: 413 }))
        return
      }
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(Object.assign(new Error('请求体不是有效 JSON。'), { statusCode: 400 }))
      }
    })
    request.on('error', reject)
  })
}

/**
 * Create a mock OneBot server instance. Call `listen()` to bind sockets and
 * `close()` to release all HTTP, SSE, and WebSocket resources.
 * @param {object} [options]
 * @param {string} [options.host] Bind address; defaults to `127.0.0.1`.
 * @param {number} [options.port] TCP port; `0` asks the OS for a free port. Defaults to `3001`.
 * @param {string} [options.token] Optional bearer token required from the OneBot client.
 * @param {number} [options.selfId] Simulated bot QQ number. Defaults to `10000`.
 * @param {boolean} [options.quiet] Suppress terminal log lines (used by tests).
 */
export function createMockOneBotServer(options = {}) {
  const host = options.host ?? DEFAULT_HOST
  const requestedPort = options.port ?? DEFAULT_PORT
  const token = typeof options.token === 'string' && options.token.length > 0 ? options.token : undefined
  const selfId = positiveSafeInteger(options.selfId) ?? DEFAULT_SELF_ID
  const quiet = options.quiet ?? false
  if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65_535) {
    throw new RangeError('port 必须是 0 到 65535 之间的整数。')
  }

  /** @type {Set<WebSocket>} */
  const clients = new Set()
  /** @type {Set<import('node:http').ServerResponse>} */
  const sseClients = new Set()
  /** @type {Array<Record<string, unknown>>} */
  const log = []
  let messageSequence = 1
  let outgoingSequence = 1
  let actualPort = requestedPort
  let keepAliveTimer
  let uiHtml
  let closing = false

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })

  const stamp = () => new Date().toISOString()

  /** @param {string} event @param {unknown} data */
  const broadcast = (event, data) => {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    for (const response of sseClients) {
      try {
        response.write(frame)
      } catch {
        sseClients.delete(response)
      }
    }
  }

  /** @param {Record<string, unknown>} entry */
  const appendLog = entry => {
    log.push(entry)
    if (log.length > MAX_LOG_ENTRIES) log.splice(0, log.length - MAX_LOG_ENTRIES)
    broadcast('entry', entry)
    if (!quiet) printLogEntry(entry)
  }

  /** Deliver one OneBot event to every open client and return the delivery count. */
  const deliverEvent = event => {
    const payload = JSON.stringify(event)
    let delivered = 0
    for (const socket of clients) {
      if (socket.readyState !== WebSocket.OPEN) continue
      socket.send(payload)
      delivered += 1
    }
    return delivered
  }

  /** Deliver an incoming OneBot event and append its console log entry. */
  const publishIncoming = (event, entry) => {
    const delivered = deliverEvent(event)
    appendLog(entry)
    return delivered
  }

  /** Respond with 409 and return `true` when no OneBot client is connected. */
  const rejectWithoutClient = response => {
    if (clients.size > 0) return false
    sendJson(response, 409, { error: 'NO_CLIENT', message: '还没有 OneBot 客户端连接。请确认 DSH 已启用单脑聊天插件，并把 WebSocket 地址设为当前模拟服务器地址。' })
    return true
  }

  /** @param {Record<string, unknown>} entry */
  function printLogEntry(entry) {
    const time = typeof entry.time === 'string' ? entry.time.slice(11, 19) : ''
    const flat = value => String(value ?? '').replace(/\s+/gu, ' ').slice(0, 240)
    if (entry.kind === 'incoming') {
      const speaker = entry.event === 'poke' ? `QQ ${entry.senderId}` : String(entry.name ?? '测试用户')
      console.log(`[${time}] 模拟 → DSH  ${entry.chatId} ${speaker}: ${flat(entry.text)}`)
    } else if (entry.kind === 'outgoing') {
      console.log(`[${time}] DSH → 模拟  ${entry.chatId}: ${flat(entry.text)}`)
    } else if (entry.kind === 'error') {
      console.error(`[${time}] 错误: ${flat(entry.text)}`)
    } else {
      console.log(`[${time}] ${flat(entry.text)}`)
    }
  }

  const stateSnapshot = () => ({
    clients: clients.size,
    log: [...log],
    selfId,
    tokenRequired: token !== undefined,
  })

  /** @param {WebSocket} socket @param {Record<string, unknown>} body */
  function sendActionResponse(socket, body) {
    if (socket.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify(body))
  }

  /** @param {WebSocket} socket @param {Record<string, unknown>} payload */
  function handleAction(socket, payload) {
    const echo = payload.echo
    const respond = body => {
      sendActionResponse(socket, echo === undefined ? body : { ...body, echo })
    }
    if (typeof payload.action !== 'string') {
      appendLog({ time: stamp(), kind: 'error', text: '收到缺少 action 字段的 OneBot 请求。' })
      respond({ status: 'failed', retcode: 1400, wording: 'missing action' })
      return
    }
    const action = payload.action
    const params = isRecord(payload.params) ? payload.params : {}
    if (action === 'send_group_msg' || action === 'send_private_msg') {
      const isGroup = action === 'send_group_msg'
      const target = positiveSafeInteger(params[isGroup ? 'group_id' : 'user_id'])
      const rendered = describeOutgoingMessage(params.message)
      if (target === undefined || rendered === undefined || rendered.text.length === 0) {
        const wording = target === undefined ? 'invalid target id' : 'empty or invalid message'
        appendLog({ time: stamp(), kind: 'error', text: `无法处理 ${action}：${wording}。` })
        respond({ status: 'failed', retcode: 1400, wording })
        return
      }
      const chatId = `${isGroup ? 'g' : 'u'}-${target}`
      const messageId = outgoingSequence++
      appendLog({
        time: stamp(), kind: 'outgoing', chatId, name: 'Bot', text: rendered.text,
        detail: isGroup ? '群聊回复' : '私聊回复', messageId, action,
        ...(rendered.replyTo === undefined ? {} : { replyTo: rendered.replyTo }),
        ...(rendered.mentions === undefined ? {} : { mentions: rendered.mentions }),
      })
      respond({ status: 'ok', retcode: 0, data: { message_id: messageId } })
      return
    }
    if (action === 'get_login_info') {
      respond({ status: 'ok', retcode: 0, data: { user_id: selfId, nickname: '模拟 OneBot' } })
      return
    }
    if (action === 'get_status') {
      respond({ status: 'ok', retcode: 0, data: { online: true, good: true } })
      return
    }
    appendLog({ time: stamp(), kind: 'error', text: `不支持 OneBot 动作：${action}。` })
    respond({ status: 'failed', retcode: 1404, wording: `unsupported action: ${action}` })
  }

  /** Validate a request to inject a simulated incoming message. */
  function parseIncomingRequest(body) {
    if (!isRecord(body)) return { error: '请求体必须是 JSON 对象。' }
    const chat = parseChatTarget(body.chatId)
    if (chat === undefined) {
      return { error: '会话 ID 必须是 g-<正数>（群聊）或 u-<正数>（私聊）。' }
    }
    const { chatId, kind, target } = chat
    const rawName = typeof body.name === 'string' ? body.name.trim() : ''
    if (rawName.length > MAX_NAME_LENGTH) return { error: `发送者昵称不能超过 ${MAX_NAME_LENGTH} 个字符。` }
    const name = rawName.length > 0 ? rawName : '测试用户'
    if (typeof body.text !== 'string') return { error: '消息内容必须是文本。' }
    if (body.text.trim().length === 0) return { error: '消息内容不能为空。' }
    if (body.text.length > MAX_MESSAGE_LENGTH) return { error: `消息内容不能超过 ${MAX_MESSAGE_LENGTH} 个字符。` }
    let senderId = kind === 'g' ? DEFAULT_GROUP_SENDER_ID : target
    if (kind === 'g' && body.senderId !== undefined && body.senderId !== null && body.senderId !== '') {
      const parsedSender = positiveSafeInteger(body.senderId)
      if (parsedSender === undefined) return { error: '发送者 QQ 必须是正整数。' }
      senderId = parsedSender
    }
    if (senderId === selfId) return { error: '发送者 QQ 不能等于 Bot 自身 QQ 号，否则消息会被当作自身消息忽略。' }
    let replyTo
    if (body.replyTo !== undefined && body.replyTo !== null) {
      replyTo = normalizeReplyTo(body.replyTo)
      if (replyTo === undefined) {
        return { error: `回复消息 ID 必须是非空字符串或数字，且不超过 ${MAX_REPLY_TO_LENGTH} 个字符。` }
      }
    }
    let mentions
    if (body.mentions !== undefined && body.mentions !== null) {
      if (!Array.isArray(body.mentions)) return { error: '提及列表必须是 u-<正数 QQ> 字符串数组。' }
      if (body.mentions.length > MAX_MENTION_COUNT) return { error: `一次最多提及 ${MAX_MENTION_COUNT} 个用户。` }
      const parsedMentions = []
      for (const token of body.mentions) {
        const match = typeof token === 'string' ? /^u-([1-9]\d{0,15})$/u.exec(token) : null
        const qq = match === null ? undefined : positiveSafeInteger(match[1])
        if (qq === undefined) return { error: '提及用户必须写成 u-<正数 QQ>，例如 u-10002。' }
        if (!parsedMentions.includes(qq)) parsedMentions.push(qq)
      }
      if (parsedMentions.length > 0) {
        if (kind !== 'g') return { error: '私聊不支持 @ 提及用户，mentions 只能用于群聊。' }
        mentions = parsedMentions
      }
    }
    return {
      chatId, kind, target, name, text: body.text, senderId,
      ...(replyTo === undefined ? {} : { replyTo }),
      ...(mentions === undefined ? {} : { mentions }),
    }
  }

  /**
   * Validate a request to inject a simulated poke notice.
   * Group pokes default to DEFAULT_GROUP_SENDER_ID poking the bot; private pokes
   * are always sent by the private chat partner. A member may poke themself in a
   * group, while a private poke cannot target the sender.
   */
  function parsePokeRequest(body) {
    if (!isRecord(body)) return { error: '请求体必须是 JSON 对象。' }
    const chat = parseChatTarget(body.chatId)
    if (chat === undefined) {
      return { error: '会话 ID 必须是 g-<正数>（群聊）或 u-<正数>（私聊）。' }
    }
    const present = value => value !== undefined && value !== null && value !== ''
    let targetId = selfId
    if (present(body.targetId)) {
      const parsedTarget = positiveSafeInteger(body.targetId)
      if (parsedTarget === undefined) return { error: '戳一戳目标 QQ 必须是正整数。' }
      targetId = parsedTarget
    }
    let senderId
    if (chat.kind === 'g') {
      senderId = DEFAULT_GROUP_SENDER_ID
      if (present(body.senderId)) {
        const parsedSender = positiveSafeInteger(body.senderId)
        if (parsedSender === undefined) return { error: '发起戳一戳的 QQ 必须是正整数。' }
        senderId = parsedSender
      }
      if (senderId === selfId) return { error: '发起戳一戳的 QQ 不能等于 Bot 自身 QQ 号。' }
    } else {
      if (present(body.senderId)) {
        const parsedSender = positiveSafeInteger(body.senderId)
        if (parsedSender === undefined) return { error: '发起戳一戳的 QQ 必须是正整数。' }
        if (parsedSender !== chat.target) {
          return { error: '私聊戳一戳由会话对象本人发起，senderId 必须等于私聊对象 QQ。' }
        }
      }
      senderId = chat.target
      if (senderId === selfId) return { error: '私聊对象不能是 Bot 自身 QQ 号。' }
      if (targetId === senderId) return { error: '私聊戳一戳的目标不能是发起者自己。' }
    }
    return { chatId: chat.chatId, kind: chat.kind, target: chat.target, senderId, targetId }
  }

  /** @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response */
  async function handleRequest(request, response) {
    const url = new URL(request.url ?? '/', 'http://localhost')
    const method = request.method ?? 'GET'
    try {
      if (method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        uiHtml ??= await readFile(UI_PATH, 'utf8')
        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
        })
        response.end(uiHtml)
        return
      }
      if (method === 'GET' && url.pathname === '/favicon.ico') {
        response.writeHead(204)
        response.end()
        return
      }
      if (method === 'GET' && url.pathname === '/api/state') {
        sendJson(response, 200, stateSnapshot())
        return
      }
      if (method === 'GET' && url.pathname === '/events') {
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
          'X-Content-Type-Options': 'nosniff',
        })
        response.write('retry: 2000\n\n')
        response.write(`event: snapshot\ndata: ${JSON.stringify(stateSnapshot())}\n\n`)
        sseClients.add(response)
        request.on('close', () => { sseClients.delete(response) })
        return
      }
      if (method === 'POST' && (url.pathname === '/api/send' || url.pathname === '/api/poke')) {
        const body = await readJsonBody(request)
        if (url.pathname === '/api/poke') {
          const parsed = parsePokeRequest(body)
          if ('error' in parsed) {
            sendJson(response, 400, { error: 'INVALID_REQUEST', message: parsed.error })
            return
          }
          if (rejectWithoutClient(response)) return
          const isGroup = parsed.kind === 'g'
          const event = {
            time: Math.floor(Date.now() / 1000),
            self_id: selfId,
            post_type: 'notice',
            notice_type: 'notify',
            sub_type: 'poke',
            user_id: parsed.senderId,
            target_id: parsed.targetId,
            ...(isGroup ? { group_id: parsed.target } : {}),
          }
          const pokedSelf = parsed.targetId === selfId
          const delivered = publishIncoming(event, {
            time: stamp(), kind: 'incoming', event: 'poke', chatId: parsed.chatId,
            text: pokedSelf ? '戳了戳 Bot' : `戳了戳 QQ ${parsed.targetId}`,
            detail: '戳一戳', senderId: parsed.senderId, targetId: parsed.targetId,
          })
          sendJson(response, 200, {
            ok: true, delivered, chatId: parsed.chatId,
            targetId: parsed.targetId, senderId: parsed.senderId, pokedSelf,
          })
          return
        }
        const parsed = parseIncomingRequest(body)
        if ('error' in parsed) {
          sendJson(response, 400, { error: 'INVALID_REQUEST', message: parsed.error })
          return
        }
        if (rejectWithoutClient(response)) return
        const messageId = messageSequence++
        const isGroup = parsed.kind === 'g'
        const message = []
        if (parsed.replyTo !== undefined) message.push({ type: 'reply', data: { id: parsed.replyTo } })
        for (const qq of parsed.mentions ?? []) message.push({ type: 'at', data: { qq: String(qq) } })
        message.push({ type: 'text', data: { text: parsed.text } })
        const event = {
          time: Math.floor(Date.now() / 1000),
          self_id: selfId,
          post_type: 'message',
          message_type: isGroup ? 'group' : 'private',
          sub_type: isGroup ? 'normal' : 'friend',
          message_id: messageId,
          user_id: parsed.senderId,
          message,
          raw_message: parsed.text,
          font: 0,
          sender: isGroup
            ? { user_id: parsed.senderId, nickname: parsed.name, card: parsed.name, role: 'member' }
            : { user_id: parsed.target, nickname: parsed.name, card: '' },
          ...(isGroup ? { group_id: parsed.target, anonymous: null } : {}),
        }
        const delivered = publishIncoming(event, {
          time: stamp(), kind: 'incoming', chatId: parsed.chatId, name: parsed.name,
          text: parsed.text, detail: isGroup ? '群聊消息' : '私聊消息',
          senderId: parsed.senderId, messageId,
          ...(parsed.replyTo === undefined ? {} : { replyTo: parsed.replyTo }),
          ...(parsed.mentions === undefined ? {} : { mentions: parsed.mentions }),
        })
        sendJson(response, 200, { ok: true, delivered, messageId })
        return
      }
      if (method === 'POST' && url.pathname === '/api/clear') {
        log.length = 0
        broadcast('snapshot', stateSnapshot())
        sendJson(response, 200, { ok: true })
        return
      }
      if (url.pathname === '/api/send' || url.pathname === '/api/poke' || url.pathname === '/api/clear' || url.pathname === '/api/state' || url.pathname === '/events') {
        sendJson(response, 405, { error: 'METHOD_NOT_ALLOWED', message: '不支持的请求方法。' })
        return
      }
      sendJson(response, 404, { error: 'NOT_FOUND', message: '未找到该页面或接口。' })
    } catch (error) {
      const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error && typeof error.statusCode === 'number'
        ? error.statusCode
        : 500
      sendJson(response, statusCode, {
        error: statusCode === 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST',
        message: statusCode === 500 ? '模拟服务器处理请求时出错。' : (error instanceof Error ? error.message : '无效请求。'),
      })
      if (statusCode === 500 && !quiet) console.error(error)
    }
  }

  const server = createServer((request, response) => {
    void handleRequest(request, response)
  })

  server.on('upgrade', (request, socket, head) => {
    let url
    try {
      url = new URL(request.url ?? '/', 'http://localhost')
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    if (url.pathname !== '/' && url.pathname !== '/onebot') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    if (token !== undefined) {
      const header = request.headers.authorization
      const queryToken = url.searchParams.get('access_token')
      const authorized = header === `Bearer ${token}` || queryToken === token
      if (!authorized) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
        socket.destroy()
        return
      }
    }
    wss.handleUpgrade(request, socket, head, ws => {
      wss.emit('connection', ws, request)
    })
  })

  wss.on('connection', (socket, request) => {
    if (closing) {
      socket.close(1001, 'server shutting down')
      return
    }
    clients.add(socket)
    appendLog({
      time: stamp(), kind: 'system',
      text: `OneBot 客户端已连接（当前 ${clients.size} 个）。`,
      detail: request.socket.remoteAddress ?? '',
    })
    broadcast('status', { clients: clients.size })
    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        appendLog({ time: stamp(), kind: 'error', text: '忽略二进制 OneBot 消息。' })
        return
      }
      let payload
      try {
        payload = JSON.parse(data.toString('utf8'))
      } catch {
        appendLog({ time: stamp(), kind: 'error', text: '收到无法解析的 OneBot JSON 消息。' })
        return
      }
      if (!isRecord(payload)) {
        appendLog({ time: stamp(), kind: 'error', text: '收到非对象 OneBot 请求。' })
        return
      }
      handleAction(socket, payload)
    })
    socket.on('close', () => {
      if (!clients.delete(socket)) return
      if (!closing) {
        appendLog({ time: stamp(), kind: 'system', text: `OneBot 客户端已断开（当前 ${clients.size} 个）。` })
        broadcast('status', { clients: clients.size })
      }
    })
    socket.on('error', error => {
      if (!quiet) console.error('OneBot WebSocket 错误:', error.message)
    })
  })

  /** Bind the HTTP/WebSocket server and return its actual address. */
  async function listen() {
    if (server.listening) return { host, port: actualPort }
    await new Promise((resolve, reject) => {
      const onError = error => reject(error)
      server.once('error', onError)
      server.listen(requestedPort, host, () => {
        server.off('error', onError)
        resolve()
      })
    })
    const address = server.address()
    actualPort = typeof address === 'object' && address !== null ? address.port : requestedPort
    keepAliveTimer = setInterval(() => {
      for (const response of sseClients) {
        try {
          response.write(': keep-alive\n\n')
        } catch {
          sseClients.delete(response)
        }
      }
    }, SSE_KEEPALIVE_MS)
    keepAliveTimer.unref?.()
    return { host, port: actualPort }
  }

  /** Close all clients and listeners. Safe to call more than once. */
  async function close() {
    if (closing) return
    closing = true
    if (keepAliveTimer !== undefined) {
      clearInterval(keepAliveTimer)
      keepAliveTimer = undefined
    }
    for (const response of sseClients) {
      try {
        response.end()
      } catch {
        // The client may already have closed its socket.
      }
    }
    sseClients.clear()
    for (const socket of clients) {
      try {
        socket.terminate()
      } catch {
        // The socket may already be closed.
      }
    }
    clients.clear()
    wss.close()
    if (server.listening) {
      await new Promise(resolve => {
        server.close(() => resolve())
        server.closeAllConnections?.()
      })
    }
  }

  return {
    /** Underlying Node HTTP server. */
    server,
    /** Underlying `ws` WebSocketServer for OneBot clients. */
    wss,
    /** Resolved bind address after `listen()`. */
    get address() {
      return { host, port: actualPort }
    },
    /** Render plain `ws://host:port/` URL for plugin configuration. */
    get wsUrl() {
      const displayHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host
      const urlHost = displayHost.includes(':') ? `[${displayHost}]` : displayHost
      return `ws://${urlHost}:${actualPort}/`
    },
    /** Current connected-client count and recent log entries. */
    state: stateSnapshot,
    listen,
    close,
  }
}
