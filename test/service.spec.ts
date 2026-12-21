import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { createVolatile, updateVolatile } from '@deepseek-ai/cosmokit'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OneBrainChatService, { resolveConfig } from '../src/service.ts'
import { ConfigSchema, type ConfigValues } from '../src/config.ts'
import type { IncomingOneBotEvent, IncomingOneBotMessage } from '../src/onebot.ts'
import { RateLimiter } from '../src/rate-limit.ts'
import type { OutgoingMessageContent, StoredUnreadEvent } from '../src/types.ts'

const testRoot = dirname(fileURLToPath(import.meta.url))
const tempDirs: string[] = []

async function makeSoulDir(): Promise<string> {
  const dir = await mkdtemp(join(testRoot, '.soul-service-tmp-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

class MemoryTable {
  readonly rows = new Map<string, StoredUnreadEvent>()
  get size(): number { return this.rows.size }
  get(key: string): StoredUnreadEvent | undefined { return this.rows.get(key) }
  entries(): IterableIterator<[string, StoredUnreadEvent]> { return this.rows.entries() }
  keys(): IterableIterator<string> { return this.rows.keys() }
  async put(key: string, value: StoredUnreadEvent): Promise<void> { this.rows.set(key, value) }
  async delete(key: string): Promise<boolean> { return this.rows.delete(key) }
  async deleteMany(keys: readonly string[]): Promise<number> {
    let deleted = 0
    for (const key of keys) if (this.rows.delete(key)) deleted += 1
    return deleted
  }
  async update(key: string, fn: (current: StoredUnreadEvent) => StoredUnreadEvent): Promise<StoredUnreadEvent> {
    const current = this.rows.get(key)
    if (current === undefined) throw new Error('missing-key')
    const next = fn(current)
    this.rows.set(key, next)
    return next
  }
}

interface FakeAgent {
  id: string
  status: 'idle' | 'running'
  session: { header: { agentPreset: string; id: string; cwd?: string } }
  ctx: Record<string, never>
  inbox: {
    nextTurn: UserMessage[]
    nextStep: UserMessage[]
    remove(messageId: string): boolean
  }
  injected: UserMessage[]
  followed: UserMessage[]
  removed: string[]
  inject(message: UserMessage): void
  followup(message: UserMessage): void
}

function createAgent(id = 'session-1', status: 'idle' | 'running' = 'idle', cwd?: string): FakeAgent {
  const injected: UserMessage[] = []
  const followed: UserMessage[] = []
  const removed: string[] = []
  const nextStep: UserMessage[] = []
  const nextTurn: UserMessage[] = []
  const agent: FakeAgent = {
    id,
    status,
    session: { header: { agentPreset: 'one-brain-chat', id, ...(cwd === undefined ? {} : { cwd }) } },
    ctx: {},
    inbox: {
      nextTurn,
      nextStep,
      remove(messageId: string) {
        const index = nextStep.findIndex(message => message.id === messageId)
        if (index === -1) return false
        nextStep.splice(index, 1)
        removed.push(messageId)
        return true
      },
    },
    injected,
    followed,
    removed,
    inject(message: UserMessage) {
      injected.push(message)
      nextStep.push(message)
    },
    followup(message: UserMessage) {
      followed.push(message)
    },
  }
  return agent
}

const BASE_TEST_CONFIG = {
  wsUrl: 'ws://127.0.0.1:1',
  reconnectMs: 60_000,
  requestTimeoutMs: 100,
  notifyDebounceMs: 5,
  maxSleepSeconds: 60,
  rateLimitSeconds: 0,
  rateLimitMode: 'queue' as const,
  actionDelaySeconds: 0,
  actionDelayJitterMs: 0,
  allowedGroups: ['g-1', 'g-2', 'g-3', 'g-7', 'g-8', 'g-100'],
  allowedUsers: ['u-1', 'u-2', 'u-3', 'u-5', 'u-9', 'u-200', 'u-333'],
}

interface HarnessOptions {
  config?: ConfigValues
  pluginConfig?: ReturnType<typeof ConfigSchema>
  serviceClass?: typeof OneBrainChatService
  liveAgents?: FakeAgent[]
  coldAgents?: FakeAgent[]
  initialUnread?: StoredUnreadEvent[]
  settings?: { update(ns: string, patch: Record<string, unknown>): Promise<void> } | null
  workspaceController?: { initializeDefault(signal: AbortSignal): Promise<{ workspace: { workspaceId: string } } | undefined> } | null
  workspaceRegistry?: { list(): Array<{ id: string }> } | null
  workingDirectory?: { get(session: unknown): string } | null
}

async function createHarness(options: HarnessOptions = {}) {
  const ctx = new Context()
  const table = new MemoryTable()
  for (const record of options.initialUnread ?? []) table.rows.set(record.key, record)
  const closed = { value: false }
  const domain = {
    name: 'one_brain_chat',
    table: () => table,
    close: async () => { closed.value = true },
  }
  const live = new Map<string, FakeAgent>((options.liveAgents ?? []).map(agent => [agent.id, agent]))
  const cold = new Map<string, FakeAgent>((options.coldAgents ?? []).map(agent => [agent.id, agent]))
  const agents = {
    get: (id: string) => live.get(id),
    list: () => [...live.values()],
  }
  const createCalls: Array<Record<string, unknown>> = []
  let createdCount = 0
  const sessionController = {
    async create(request: Record<string, unknown>) {
      createCalls.push(request)
      createdCount += 1
      const id = `created-session-${String(createdCount)}`
      live.set(id, createAgent(id, 'idle'))
      return { sessionId: id, agentPreset: 'one-brain-chat' }
    },
    async resolveAgent(id: string) {
      const agent = live.get(id) ?? cold.get(id)
      if (agent === undefined) return { error: new Error(`not found: ${id}`) }
      live.set(id, agent)
      return { agent }
    },
  }
  const settingsCalls: Array<{ ns: string; patch: Record<string, unknown> }> = []
  const defaultWorkspaceCalls = { count: 0 }
  const settings = options.settings === undefined
    ? {
        async update(ns: string, patch: Record<string, unknown>) {
          settingsCalls.push({ ns, patch })
        },
      }
    : options.settings
  if (settings !== null) ctx.provide('settings', settings as never)
  if (options.workspaceController !== null) {
    const workspaceController = options.workspaceController ?? {
      async initializeDefault(_signal: AbortSignal) {
        defaultWorkspaceCalls.count += 1
        return { workspace: { workspaceId: 'default-workspace-id' } }
      },
    }
    ctx.provide('workspaceController', workspaceController as never)
  }
  if (options.workspaceRegistry !== undefined && options.workspaceRegistry !== null) {
    ctx.provide('workspaceRegistry', options.workspaceRegistry as never)
  }
  if (options.workingDirectory !== undefined && options.workingDirectory !== null) {
    ctx.provide('workingDirectory', options.workingDirectory as never)
  }
  ctx.provide('agents', agents as never)
  ctx.provide('storageDomain', { open: async () => domain } as never)
  ctx.provide('sessionController', sessionController as never)
  const pluginConfig = options.pluginConfig ?? {
    ...BASE_TEST_CONFIG,
    ...options.config,
  }
  const ServiceClass = options.serviceClass ?? OneBrainChatService
  await ctx.plugin(ServiceClass as never, pluginConfig as never)
  const service = ctx.oneBrainChat
  return {
    ctx,
    service,
    table,
    live,
    closed,
    createCalls,
    settingsCalls,
    defaultWorkspaceCalls,
    async dispose() { await ctx.fiber.dispose() },
  }
}

async function createVolatileHarness(
  config: ConfigValues,
  options: Omit<HarnessOptions, 'config' | 'pluginConfig' | 'serviceClass'> = {},
) {
  const refs = ConfigSchema({
    ...BASE_TEST_CONFIG,
    ...config,
  }) as ReturnType<typeof ConfigSchema>
  class UnvalidatedOneBrainChatService extends OneBrainChatService {
    constructor(context: Context) {
      super(context, refs)
    }
  }
  Object.defineProperty(UnvalidatedOneBrainChatService, 'Config', { value: undefined })
  const h = await createHarness({
    ...options,
    serviceClass: UnvalidatedOneBrainChatService as unknown as typeof OneBrainChatService,
  })
  return { h, refs }
}

function incoming(
  chatId: string,
  msg: string,
  externalId?: string,
  senderUserId?: number,
  overrides: Partial<IncomingOneBotMessage> = {},
): IncomingOneBotMessage {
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
    receivedAt: Date.now(),
    ...overrides,
  }
}

function poke(chatId: string, targetUserId: number, targetsSelf: boolean, senderUserId = 20002): IncomingOneBotEvent {
  return {
    kind: 'poke',
    chatId,
    senderUserId,
    name: '李四',
    targetUserId,
    targetsSelf,
    receivedAt: Date.now(),
  }
}

async function waitForFollowups(agent: FakeAgent, count: number): Promise<void> {
  await vi.waitFor(() => { expect(agent.followed).toHaveLength(count) }, { timeout: 1_500 })
}

async function expectNoNewFollowups(agent: FakeAgent, count: number, waitMs = 40): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, waitMs))
  expect(agent.followed).toHaveLength(count)
}

async function createBoundHarness(
  config: ConfigValues = {},
  status: 'idle' | 'running' = 'idle',
) {
  const agent = createAgent('session-1', status)
  const h = await createHarness({
    config: { sessionId: 'session-1', ...config },
    liveAgents: [agent],
  })
  h.ctx.emit('agent/created', { agent: agent as never, source: 'startup' })
  return { h, agent }
}

function installFakeOneBot(
  h: { service: object },
  handler?: (chatId: string, content: OutgoingMessageContent) => Promise<unknown>,
) {
  const calls: Array<{ chatId: string; content: OutgoingMessageContent }> = []
  const client = {
    connected: true,
    async sendMessage(chatId: string, content: OutgoingMessageContent) {
      calls.push({ chatId, content })
      return handler === undefined ? { message_id: 'sent-1' } : await handler(chatId, content)
    },
    stop() {},
    start() {},
  }
  Reflect.set(h.service, 'client', client)
  return calls
}

function createFakeClock() {
  let now = 0
  interface TimerEntry {
    at: number
    resolve: () => void
  }
  let timers: TimerEntry[] = []
  const flush = async (): Promise<void> => {
    await new Promise<void>(resolve => setImmediate(resolve))
  }
  const sleep = (ms: number, signal?: AbortSignal): Promise<void> => new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const entry: TimerEntry = {
      at: now + Math.max(0, ms),
      resolve: () => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      },
    }
    const onAbort = (): void => {
      timers = timers.filter(timer => timer !== entry)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    timers.push(entry)
  })
  const advance = async (ms: number): Promise<void> => {
    const target = now + ms
    for (;;) {
      timers.sort((left, right) => left.at - right.at)
      const next = timers[0]
      if (next === undefined || next.at > target) break
      timers.shift()
      now = next.at
      next.resolve()
      await flush()
    }
    now = target
    await flush()
  }
  return { now: () => now, sleep, advance, flush }
}

describe('OneBrainChatService configuration', () => {
  it('defaults to eight hours of sleep, a local OneBot endpoint, automatic binding, empty whitelists, and safe wake/rate policies', () => {
    const config = resolveConfig({})
    expect(config).toMatchObject({
      wsUrl: 'ws://127.0.0.1:3001',
      accessToken: '',
      maxSleepSeconds: 28_800,
      sessionId: '',
      workspaceId: '',
      allowedGroups: [],
      allowedUsers: [],
      pokeWake: 'self-only',
      messageWake: 'all',
      mentionWindowSeconds: 300,
      rateLimitSeconds: 5,
      rateLimitMode: 'queue',
      actionDelaySeconds: 1,
      actionDelayJitterMs: 500,
    })
    expect(resolveConfig({ maxSleepSeconds: 0 }).maxSleepSeconds).toBe(0)
    expect(resolveConfig({ workspaceId: '  ws-1  ', sessionId: '  s-1  ' })).toMatchObject({ workspaceId: 'ws-1', sessionId: 's-1' })
    expect(resolveConfig({ mentionWindowSeconds: 0, rateLimitSeconds: 0, actionDelaySeconds: 0, actionDelayJitterMs: 0 })).toMatchObject({
      mentionWindowSeconds: 0,
      rateLimitSeconds: 0,
      actionDelaySeconds: 0,
      actionDelayJitterMs: 0,
    })
    expect(() => resolveConfig({ wsUrl: 'http://example.com' })).toThrow('ws://')
  })

  it('normalizes whitelist entries by trimming, canonicalizing, and deduplicating, and returns fresh arrays', () => {
    const config = resolveConfig({
      allowedGroups: [' g-12 ', 'g-0012', 'g-34', 'g-34'],
      allowedUsers: ['u-007', 'u-7', ' u-8 '],
    })
    expect(config.allowedGroups).toEqual(['g-12', 'g-34'])
    expect(config.allowedUsers).toEqual(['u-7', 'u-8'])
    const first = resolveConfig({})
    const second = resolveConfig({})
    first.allowedGroups.push('g-1')
    first.allowedUsers.push('u-1')
    expect(second.allowedGroups).toEqual([])
    expect(second.allowedUsers).toEqual([])
  })

  it('rejects invalid whitelist entries, enum values, and numeric settings', () => {
    expect(() => resolveConfig({ allowedGroups: ['u-1'] })).toThrow('allowedGroups')
    expect(() => resolveConfig({ allowedGroups: ['bad'] })).toThrow('allowedGroups')
    expect(() => resolveConfig({ allowedGroups: ['g-0'] })).toThrow('allowedGroups')
    expect(() => resolveConfig({ allowedGroups: [''] })).toThrow('allowedGroups')
    expect(() => resolveConfig({ allowedUsers: ['g-1'] })).toThrow('allowedUsers')
    expect(() => resolveConfig({ allowedUsers: ['u-1x'] })).toThrow('allowedUsers')
    expect(() => resolveConfig({ pokeWake: 'sometimes' as never })).toThrow('pokeWake')
    expect(() => resolveConfig({ messageWake: 'some' as never })).toThrow('messageWake')
    expect(() => resolveConfig({ rateLimitMode: 'drop' as never })).toThrow('rateLimitMode')
    for (const [key, value] of [
      ['mentionWindowSeconds', -1],
      ['mentionWindowSeconds', 1.5],
      ['rateLimitSeconds', -1],
      ['actionDelaySeconds', 0.5],
      ['actionDelayJitterMs', -1],
      ['notifyDebounceMs', -1],
    ] as const) {
      expect(() => resolveConfig({ [key]: value })).toThrow(key)
    }
    expect(() => resolveConfig({ reconnectMs: 0 })).toThrow('reconnectMs')
  })
})

describe('OneBrainChatService', () => {
  it('adopts volatile updates, rejects invalid updates without losing the previous config, and switches the pinned Session', async () => {
    const first = createAgent('first', 'idle')
    const second = createAgent('second', 'idle')
    const { h, refs } = await createVolatileHarness(
      { maxSleepSeconds: 0, sessionId: '' },
      { liveAgents: [first, second] },
    )
    try {
      h.ctx.emit('agent/created', { agent: first as never, source: 'startup' })
      let changes = 0
      h.service.onConfigChange(() => { changes += 1 })
      expect(h.service.maxSleepSeconds).toBe(0)

      updateVolatile(refs.maxSleepSeconds, createVolatile(120))
      updateVolatile(refs.sessionId, createVolatile('second'))
      h.ctx.emit('loader/volatile-update', [['maxSleepSeconds'], ['sessionId']])
      expect(h.service.maxSleepSeconds).toBe(120)
      expect(changes).toBe(1)

      await h.service.receiveEvent(incoming('g-1', '切换目标', '1'))
      await waitForFollowups(second, 1)
      expect(first.followed).toHaveLength(0)

      updateVolatile(refs.wsUrl, createVolatile('http://not-a-websocket'))
      h.ctx.emit('loader/volatile-update', [['wsUrl']])
      expect(h.service.maxSleepSeconds).toBe(120)
      expect(changes).toBe(1)
    } finally { await h.dispose() }
  })

  it('creates and binds a Session in the selected workspace when Session ID is empty, persists its ID, and reuses it', async () => {
    const { h, refs } = await createVolatileHarness({ sessionId: '', workspaceId: 'workspace-chosen' })
    try {
      await h.service.receiveEvent(incoming('g-1', 'hello', '1'))
      await vi.waitFor(() => { expect(h.createCalls).toHaveLength(1) })
      expect(h.createCalls[0]).toEqual({ workspaceId: 'workspace-chosen', agentPreset: 'one-brain-chat' })
      const created = h.live.get('created-session-1')
      expect(created).toBeDefined()
      await vi.waitFor(() => { expect(created?.followed).toHaveLength(1) })
      expect(created?.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
      expect(h.settingsCalls).toEqual([{ ns: 'one-brain-chat', patch: { sessionId: 'created-session-1' } }])
      expect(h.defaultWorkspaceCalls.count).toBe(0)

      await h.service.receiveEvent(incoming('g-1', 'again', '2'))
      await vi.waitFor(() => { expect(created?.followed).toHaveLength(2) })
      expect(h.createCalls).toHaveLength(1)

      // Simulate the settings service committing the auto-bound Session ID.
      updateVolatile(refs.sessionId, createVolatile('created-session-1'))
      h.ctx.emit('loader/volatile-update', [['sessionId']])
      updateVolatile(refs.workspaceId, createVolatile('another-workspace'))
      h.ctx.emit('loader/volatile-update', [['workspaceId']])
      await h.service.receiveEvent(incoming('g-1', 'third', '3'))
      await vi.waitFor(() => { expect(created?.followed).toHaveLength(3) })
      expect(h.createCalls).toHaveLength(1)
      expect(h.settingsCalls).toHaveLength(1)
    } finally { await h.dispose() }
  })

  it('creates in the default workspace when neither Session ID nor workspace is selected', async () => {
    const { h } = await createVolatileHarness({ sessionId: '', workspaceId: '' })
    try {
      await h.service.receiveEvent(incoming('g-1', 'hello', '1'))
      await vi.waitFor(() => { expect(h.live.get('created-session-1')?.followed).toHaveLength(1) })
      expect(h.defaultWorkspaceCalls.count).toBe(1)
      expect(h.createCalls).toEqual([{ workspaceId: 'default-workspace-id', agentPreset: 'one-brain-chat' }])
      expect(h.settingsCalls).toEqual([{ ns: 'one-brain-chat', patch: { sessionId: 'created-session-1' } }])
    } finally { await h.dispose() }
  })

  it('falls back to the first registered workspace when the default workspace is unavailable', async () => {
    const { h } = await createVolatileHarness(
      { sessionId: '', workspaceId: '' },
      {
        workspaceController: { initializeDefault: async () => undefined },
        workspaceRegistry: { list: () => [{ id: 'first-registered-workspace' }] },
      },
    )
    try {
      await h.service.receiveEvent(incoming('g-1', 'hello', '1'))
      await vi.waitFor(() => { expect(h.createCalls).toHaveLength(1) })
      expect(h.createCalls[0]).toEqual({ workspaceId: 'first-registered-workspace', agentPreset: 'one-brain-chat' })
      await vi.waitFor(() => { expect(h.live.get('created-session-1')?.followed).toHaveLength(1) })
    } finally { await h.dispose() }
  })

  it('honors Session ID over workspace and never creates a Session while pinned', async () => {
    const pinned = createAgent('pinned-session', 'idle')
    const h = await createHarness({
      config: { sessionId: 'pinned-session', workspaceId: 'ignored-workspace' },
      liveAgents: [pinned],
    })
    try {
      await h.service.receiveEvent(incoming('u-1', 'hello', '1'))
      await vi.waitFor(() => { expect(pinned.followed).toHaveLength(1) })
      expect(h.createCalls).toEqual([])
      expect(h.defaultWorkspaceCalls.count).toBe(0)
      expect(h.settingsCalls).toEqual([])
    } finally { await h.dispose() }
  })

  it('keeps a persisted auto-bound Session when workspace changes, then creates in the new workspace after Session ID is cleared', async () => {
    const { h, refs } = await createVolatileHarness({ sessionId: '', workspaceId: 'workspace-a' })
    try {
      await h.service.receiveEvent(incoming('g-1', 'first', '1'))
      await vi.waitFor(() => { expect(h.live.get('created-session-1')?.followed).toHaveLength(1) })
      const first = h.live.get('created-session-1')
      expect(h.createCalls[0]).toEqual({ workspaceId: 'workspace-a', agentPreset: 'one-brain-chat' })
      expect(h.settingsCalls[0]?.patch).toEqual({ sessionId: 'created-session-1' })

      updateVolatile(refs.sessionId, createVolatile('created-session-1'))
      h.ctx.emit('loader/volatile-update', [['sessionId']])
      updateVolatile(refs.workspaceId, createVolatile('workspace-b'))
      h.ctx.emit('loader/volatile-update', [['workspaceId']])
      await h.service.receiveEvent(incoming('g-1', 'second', '2'))
      await vi.waitFor(() => { expect(first?.followed).toHaveLength(2) })
      expect(h.createCalls).toHaveLength(1)

      updateVolatile(refs.sessionId, createVolatile(''))
      h.ctx.emit('loader/volatile-update', [['sessionId']])
      await h.service.receiveEvent(incoming('g-1', 'third', '3'))
      await vi.waitFor(() => { expect(h.createCalls).toHaveLength(2) })
      expect(h.createCalls[1]).toEqual({ workspaceId: 'workspace-b', agentPreset: 'one-brain-chat' })
      await vi.waitFor(() => { expect(h.live.get('created-session-2')?.followed).toHaveLength(1) })
      expect(h.settingsCalls[1]?.patch).toEqual({ sessionId: 'created-session-2' })
    } finally { await h.dispose() }
  })

  it('keeps the runtime binding when the Host cannot persist the auto-bound Session ID', async () => {
    const { h } = await createVolatileHarness(
      { sessionId: '', workspaceId: 'workspace-chosen' },
      { settings: { update: async () => { throw new Error('read-only profile') } } },
    )
    try {
      await h.service.receiveEvent(incoming('g-1', 'first', '1'))
      await vi.waitFor(() => { expect(h.live.get('created-session-1')?.followed).toHaveLength(1) })
      await h.service.receiveEvent(incoming('g-1', 'second', '2'))
      await vi.waitFor(() => { expect(h.live.get('created-session-1')?.followed).toHaveLength(2) })
      expect(h.createCalls).toHaveLength(1)
    } finally { await h.dispose() }
  })

  it('stores and reads unread events through the durable table', async () => {
    const h = await createHarness()
    try {
      await h.service.receiveEvent(incoming('g-100', '一', 'm-1'))
      await h.service.receiveEvent(incoming('g-100', '二', 'm-2'))
      expect(h.service.unreadCount()).toBe(2)
      expect(h.service.unreadChatIds()).toEqual(['g-100'])
      expect(h.table.size).toBe(2)
      expect(await h.service.readUnread('g-100', 1)).toEqual([{
        kind: 'message',
        sender_id: 'u-10001',
        sender_name: '张三',
        message_id: 'm-1',
        text: '一',
        mentions_self: false,
        mentions: [],
      }])
      expect(h.service.unreadCount('g-100')).toBe(1)
      expect(h.table.size).toBe(1)
    } finally { await h.dispose() }
  })

  it('wakes an idle brain with one coalesced new-event count', async () => {
    const agent = createAgent('session-1', 'idle')
    const h = await createHarness({ config: { sessionId: 'session-1' }, liveAgents: [agent] })
    try {
      h.ctx.emit('agent/created', { agent: agent as never, source: 'startup' })
      await h.service.receiveEvent(incoming('g-100', '你好', '1'))
      await h.service.receiveEvent(incoming('u-200', '在吗', '2'))
      await vi.waitFor(() => { expect(agent.followed).toHaveLength(1) })
      expect(agent.injected).toHaveLength(0)
      expect(agent.followed[0]).toMatchObject({
        role: 'user',
        source: { kind: 'one-brain-chat' },
        content: [{ type: 'text', text: 'You have 2 new events.' }],
      })
    } finally { await h.dispose() }
  })

  it('injects into a running brain and converts an unclaimed injected notice into a wake', async () => {
    const agent = createAgent('session-1', 'running')
    const h = await createHarness({ config: { sessionId: 'session-1' }, liveAgents: [agent] })
    try {
      h.ctx.emit('agent/created', { agent: agent as never, source: 'startup' })
      await h.service.receiveEvent(incoming('g-100', '继续', '1'))
      await vi.waitFor(() => { expect(agent.injected).toHaveLength(1) })
      expect(agent.followed).toHaveLength(0)
      expect(agent.injected[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
      agent.status = 'idle'
      h.ctx.emit('agent/status', { agent: agent as never, status: 'idle' })
      expect(agent.removed).toContain(agent.injected[0]?.id)
      expect(agent.followed).toHaveLength(1)
      expect(agent.followed[0]?.id).toBe(agent.injected[0]?.id)
    } finally { await h.dispose() }
  })

  it('resumes and wakes a persisted single-brain session that is not running', async () => {
    const cold = createAgent('cold-session', 'idle')
    const h = await createHarness({ config: { sessionId: 'cold-session' }, coldAgents: [cold] })
    try {
      await h.service.receiveEvent(incoming('u-200', '醒来', '1'))
      await vi.waitFor(() => { expect(cold.followed).toHaveLength(1) })
      expect(cold.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
      expect(h.live.get('cold-session')).toBe(cold)
    } finally { await h.dispose() }
  })

  it('sleeps until a message arrives, returns immediately when unread exists, times out, and cancels', async () => {
    const h = await createHarness()
    try {
      const wakePromise = h.service.sleep(10, new AbortController().signal)
      await h.service.receiveEvent(incoming('g-1', '新消息', '1'))
      await expect(wakePromise).resolves.toEqual({ reason: 'message', unread: 1 })
      await expect(h.service.sleep(10, new AbortController().signal)).resolves.toEqual({ reason: 'message', unread: 1 })
      expect(await h.service.readUnread('g-1', 0)).toHaveLength(1)
      await expect(h.service.sleep(1, new AbortController().signal)).resolves.toEqual({ reason: 'timeout', unread: 0 })
      const controller = new AbortController()
      const cancelled = h.service.sleep(10, controller.signal)
      controller.abort(new Error('stop sleeping'))
      await expect(cancelled).rejects.toThrow('stop sleeping')
    } finally { await h.dispose() }
  })

  it('reports a disconnected send as an error and closes its domain on unload', async () => {
    const h = await createHarness()
    await expect(h.service.sendMessage('g-100', { text: 'hello' })).rejects.toMatchObject({ code: 'ONEBOT_DISCONNECTED' })
    await h.dispose()
    expect(h.closed.value).toBe(true)
    expect(() => h.service.unreadCount()).toThrow('not ready or has stopped')
  })

  it('reports only the currently bound Agent as bound', async () => {
    const agent = createAgent('session-1', 'idle')
    const other = createAgent('session-2', 'idle')
    const h = await createHarness({ config: { sessionId: 'session-1' }, liveAgents: [agent, other] })
    try {
      expect(h.service.isBoundAgent(undefined)).toBe(false)
      expect(h.service.isBoundAgent(agent as never)).toBe(false)
      h.ctx.emit('agent/created', { agent: agent as never, source: 'startup' })
      expect(h.service.isBoundAgent(agent as never)).toBe(true)
      expect(h.service.isBoundAgent(other as never)).toBe(false)
      expect(h.service.isBoundAgent(undefined)).toBe(false)
      h.ctx.emit('agent/disposed', { agent: agent as never })
      expect(h.service.isBoundAgent(agent as never)).toBe(false)
    } finally { await h.dispose() }
  })
})

describe('OneBrainChatService whitelist', () => {
  it('discards inbound events for targets outside the whitelist before storage, cache, or notices', async () => {
    const { h, agent } = await createBoundHarness({
      allowedGroups: ['g-1'],
      allowedUsers: ['u-2'],
      notifyDebounceMs: 1,
    })
    try {
      await h.service.receiveEvent(incoming('g-9', '不该出现', 'm-9'))
      await h.service.receiveEvent(incoming('u-9', '也不该出现', 'm-10'))
      await expectNoNewFollowups(agent, 0, 30)
      expect(h.service.unreadCount()).toBe(0)
      expect(h.service.unreadChatIds()).toEqual([])
      expect(h.table.size).toBe(0)
      expect(() => h.service.unreadCount('g-9')).toThrow(expect.objectContaining({ code: 'TARGET_NOT_WHITELISTED' }))
      await expect(h.service.readUnread('u-9', 0)).rejects.toMatchObject({ code: 'TARGET_NOT_WHITELISTED' })

      await h.service.receiveEvent(incoming('g-1', '允许', 'm-1'))
      await waitForFollowups(agent, 1)
      expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
      expect(h.service.unreadCount()).toBe(1)
      expect(h.service.unreadChatIds()).toEqual(['g-1'])
      expect(h.table.size).toBe(1)
    } finally { await h.dispose() }
  })

  it('keeps group and private whitelists independent', async () => {
    const { h } = await createBoundHarness({ allowedGroups: ['g-1'], allowedUsers: [] })
    try {
      await h.service.receiveEvent(incoming('g-1', '群允许', 'm-1'))
      await h.service.receiveEvent(incoming('u-1', '私聊拒绝', 'm-2'))
      expect(h.service.unreadChatIds()).toEqual(['g-1'])
      expect(h.service.unreadCount()).toBe(1)
      expect(h.service.isTargetAllowed('g-1')).toBe(true)
      expect(h.service.isTargetAllowed('u-1')).toBe(false)
      expect(h.service.isTargetAllowed('bad')).toBe(false)
    } finally { await h.dispose() }
  })

  it('rejects AI outbound sends to non-whitelisted targets before the limiter, delay, or OneBot', async () => {
    const { h } = await createBoundHarness({
      allowedGroups: ['g-1'],
      allowedUsers: [],
      rateLimitMode: 'error',
      rateLimitSeconds: 60,
      actionDelaySeconds: 0,
      actionDelayJitterMs: 0,
    })
    try {
      const calls = installFakeOneBot(h)
      await expect(h.service.sendMessage('u-2', { text: 'hi' })).rejects.toMatchObject({ code: 'TARGET_NOT_WHITELISTED' })
      await expect(h.service.sendMessage('g-2', { text: 'hi' })).rejects.toMatchObject({ code: 'TARGET_NOT_WHITELISTED' })
      await expect(h.service.sendMessage('bad', { text: 'hi' })).rejects.toMatchObject({ code: 'INVALID_CHAT_ID' })
      expect(calls).toEqual([])
      // Validation/whitelist failures did not reserve a slot or apply a delay.
      await expect(h.service.sendMessage('g-1', { text: 'ok' })).resolves.toEqual({ messageId: 'sent-1' })
      expect(calls).toHaveLength(1)
      await expect(h.service.sendMessage('g-1', { text: 'too soon' })).rejects.toMatchObject({ code: 'RATE_LIMITED' })
      expect(calls).toHaveLength(1)
    } finally { await h.dispose() }
  })

  it('purges persisted unread events when the whitelist shrinks and keeps new pending counts consistent', async () => {
    const { h, refs } = await createVolatileHarness(
      {
        sessionId: 'session-1',
        allowedGroups: ['g-1', 'g-2'],
        allowedUsers: ['u-2'],
        messageWake: 'mention-only',
        notifyDebounceMs: 1,
      },
      { liveAgents: [createAgent('session-1', 'idle')] },
    )
    try {
      const agent = h.live.get('session-1')
      if (agent === undefined) throw new Error('missing bound agent')
      h.ctx.emit('agent/created', { agent: agent as never, source: 'startup' })
      // Non-eligible events stay silently pending in an idle brain.
      await h.service.receiveEvent(incoming('g-2', '二', 'm-2'))
      await h.service.receiveEvent(incoming('g-1', '一', 'm-1'))
      await expectNoNewFollowups(agent, 0, 30)
      expect(Reflect.get(h.service, 'pendingNoticeCount')).toBe(2)

      updateVolatile(refs.allowedGroups, createVolatile(['g-1']))
      updateVolatile(refs.allowedUsers, createVolatile([]))
      h.ctx.emit('loader/volatile-update', [['allowedGroups'], ['allowedUsers']])
      await vi.waitFor(() => { expect(h.service.unreadCount()).toBe(1) })
      expect(h.table.size).toBe(1)
      expect(h.service.unreadChatIds()).toEqual(['g-1'])
      expect(() => h.service.unreadCount('g-2')).toThrow(expect.objectContaining({ code: 'TARGET_NOT_WHITELISTED' }))
      await vi.waitFor(() => { expect(Reflect.get(h.service, 'pendingNoticeCount')).toBe(1) })

      await h.service.receiveEvent(incoming('g-2', '又来了', 'm-3'))
      await h.service.receiveEvent(incoming('u-2', '私聊也拒绝', 'm-4'))
      expect(h.service.unreadCount()).toBe(1)
      expect(h.table.size).toBe(1)

      // A new eligible event still wakes the brain and reports both pending events.
      await h.service.receiveEvent(incoming('g-1', '提及', 'm-5', undefined, { mentionsSelf: true }))
      await waitForFollowups(agent, 1)
      expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
      expect(h.service.unreadCount()).toBe(2)
      expect(await h.service.readUnread('g-1', 0)).toHaveLength(2)
    } finally { await h.dispose() }
  })

  it('notifies persisted allowed unread events at startup after purging disallowed records', async () => {
    const agent = createAgent('session-1', 'idle')
    const initial: StoredUnreadEvent[] = [
      {
        key: 'g-100:ext:old',
        kind: 'message',
        chatId: 'g-100',
        senderUserId: 10001,
        name: '张三',
        msg: '旧消息',
        externalId: 'old',
        mentionsSelf: false,
        mentions: [],
        seq: 1,
        receivedAt: 1,
      },
      {
        key: 'u-9:ext:old',
        kind: 'message',
        chatId: 'u-9',
        senderUserId: 9,
        name: '李四',
        msg: '不该保留',
        externalId: 'old',
        mentionsSelf: false,
        mentions: [],
        seq: 2,
        receivedAt: 2,
      },
      {
        key: 'g-100:poke:3',
        kind: 'poke',
        chatId: 'g-100',
        senderUserId: 10002,
        name: '王五',
        targetUserId: 99,
        targetsSelf: true,
        seq: 3,
        receivedAt: 3,
      },
    ]
    const h = await createHarness({
      config: {
        sessionId: 'session-1',
        allowedGroups: ['g-100'],
        allowedUsers: [],
        messageWake: 'mention-only',
        pokeWake: 'never',
        notifyDebounceMs: 1,
      },
      liveAgents: [agent],
      initialUnread: initial,
    })
    try {
      expect(h.table.size).toBe(2)
      expect(h.service.unreadCount()).toBe(2)
      expect(h.service.unreadChatIds()).toEqual(['g-100'])
      await waitForFollowups(agent, 1)
      expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
      expect(await h.service.readUnread('g-100', 0)).toEqual([
        {
          kind: 'message',
          sender_id: 'u-10001',
          sender_name: '张三',
          message_id: 'old',
          text: '旧消息',
          mentions_self: false,
          mentions: [],
        },
        { kind: 'poke', sender_id: 'u-10002', sender_name: '王五', target: 'self' },
      ])
    } finally { await h.dispose() }
  })
})

describe('OneBrainChatService wake policy', () => {
  it('applies pokeWake independently of messageWake', async () => {
    const selfPoke = poke('g-1', 99, true, 10001)
    const otherPoke = poke('g-1', 7, false, 10001)
    const nonMention = incoming('g-1', '普通消息', 'm-1', 10001)
    const mention = incoming('g-1', '@机器人', 'm-2', 10001, { mentionsSelf: true })

    for (const pokeWake of ['never', 'any', 'self-only'] as const) {
      const { h, agent } = await createBoundHarness({ pokeWake, messageWake: 'all', allowedGroups: ['g-1'], notifyDebounceMs: 1 })
      try {
        await h.service.receiveEvent(selfPoke)
        if (pokeWake === 'never') {
          await expectNoNewFollowups(agent, 0, 30)
          await h.service.receiveEvent(otherPoke)
          await expectNoNewFollowups(agent, 0, 30)
          // Messages still wake under messageWake=all; pending pokes are included in the count.
          await h.service.receiveEvent(nonMention)
          await waitForFollowups(agent, 1)
          expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 3 new events.' }])
        } else {
          await waitForFollowups(agent, 1)
          expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
          await h.service.receiveEvent(otherPoke)
          if (pokeWake === 'self-only') {
            await expectNoNewFollowups(agent, 1, 30)
            await h.service.receiveEvent(mention)
            await waitForFollowups(agent, 2)
            expect(agent.followed[1]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
          } else {
            await waitForFollowups(agent, 2)
            expect(agent.followed[1]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
          }
        }
      } finally { await h.dispose() }
    }
  })

  it('keeps pokeWake orthogonal to messageWake=mention-only', async () => {
    const { h, agent } = await createBoundHarness({
      pokeWake: 'any',
      messageWake: 'mention-only',
      allowedGroups: ['g-1'],
      allowedUsers: ['u-2'],
      notifyDebounceMs: 1,
    })
    try {
      await h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await expectNoNewFollowups(agent, 0, 30)
      await h.service.receiveEvent(poke('g-1', 7, false, 10001))
      await waitForFollowups(agent, 1)
      expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
      await h.service.receiveEvent(incoming('u-2', '私聊', 'm-2', 2))
      await waitForFollowups(agent, 2)
      expect(agent.followed[1]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
    } finally { await h.dispose() }
  })

  it('wakes private messages in every mode and applies group messageWake modes', async () => {
    // Private messages are always eligible in mention-only.
    const mentionOnly = await createBoundHarness({
      messageWake: 'mention-only',
      allowedGroups: ['g-1'],
      allowedUsers: ['u-2'],
      notifyDebounceMs: 1,
    })
    try {
      await mentionOnly.h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await expectNoNewFollowups(mentionOnly.agent, 0, 30)
      await mentionOnly.h.service.receiveEvent(incoming('u-2', '私聊', 'm-2', 2))
      await waitForFollowups(mentionOnly.agent, 1)
      expect(mentionOnly.agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
      await mentionOnly.h.service.receiveEvent(incoming('g-1', '点名', 'm-3', undefined, { mentionsSelf: true }))
      await waitForFollowups(mentionOnly.agent, 2)
      expect(mentionOnly.agent.followed[1]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
    } finally { await mentionOnly.h.dispose() }

    // Group messageWake=all wakes non-mentions.
    const all = await createBoundHarness({ messageWake: 'all', allowedGroups: ['g-1'], notifyDebounceMs: 1 })
    try {
      await all.h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await waitForFollowups(all.agent, 1)
    } finally { await all.h.dispose() }

    // Group messageWake=mention-only ignores non-mentions.
    const only = await createBoundHarness({ messageWake: 'mention-only', allowedGroups: ['g-1'], notifyDebounceMs: 1 })
    try {
      await only.h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await expectNoNewFollowups(only.agent, 0, 30)
      await only.h.service.receiveEvent(incoming('g-1', '点名', 'm-2', undefined, { mentionsSelf: true }))
      await waitForFollowups(only.agent, 1)
      expect(only.agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
    } finally { await only.h.dispose() }
  })

  it('opens per-conversation per-sender mention windows, refreshes them on self-mentions, and expires them strictly after the window', async () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const { h, agent } = await createBoundHarness({
      messageWake: 'mention-window',
      mentionWindowSeconds: 5,
      allowedGroups: ['g-1', 'g-2'],
      notifyDebounceMs: 1,
    })
    try {
      const fromA = (chatId: string, msg: string, id: string, mentionsSelf = false) =>
        incoming(chatId, msg, id, 10001, { mentionsSelf })
      const fromB = (chatId: string, msg: string, id: string) =>
        incoming(chatId, msg, id, 20002)

      // Before any mention, a group non-mention is silent.
      await h.service.receiveEvent(fromA('g-1', '之前', 'm-1'))
      await expectNoNewFollowups(agent, 0, 30)

      // A self-mention wakes and opens a window for g-1 + sender 10001.
      await h.service.receiveEvent(fromA('g-1', '点名', 'm-2', true))
      await waitForFollowups(agent, 1)
      expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])

      // Within the window: same sender and conversation wakes.
      now += 4_000
      await h.service.receiveEvent(fromA('g-1', '窗内', 'm-3'))
      await waitForFollowups(agent, 2)
      expect(agent.followed[1]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])

      // Another sender in the same group, or the same sender in another group, does not.
      await h.service.receiveEvent(fromB('g-1', '他人', 'm-4'))
      await expectNoNewFollowups(agent, 2, 30)
      await h.service.receiveEvent(fromA('g-2', '别的群', 'm-5'))
      await expectNoNewFollowups(agent, 2, 30)

      // At the exact expiry boundary (expiry > now required) the window is closed.
      now += 1_000
      await h.service.receiveEvent(fromA('g-1', '边界', 'm-6'))
      await expectNoNewFollowups(agent, 2, 30)

      // A new self-mention refreshes the window and wakes with all pending events.
      await h.service.receiveEvent(fromA('g-1', '再次点名', 'm-7', true))
      await waitForFollowups(agent, 3)
      expect(agent.followed[2]?.content).toEqual([{ type: 'text', text: 'You have 4 new events.' }])
      now += 4_500
      await h.service.receiveEvent(fromA('g-1', '刷新后窗内', 'm-8'))
      await waitForFollowups(agent, 4)
      expect(agent.followed[3]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
    } finally { await h.dispose() }
  })

  it('does not extend a mention window when mentionWindowSeconds is zero', async () => {
    const { h, agent } = await createBoundHarness({
      messageWake: 'mention-window',
      mentionWindowSeconds: 0,
      allowedGroups: ['g-1'],
      notifyDebounceMs: 1,
    })
    try {
      await h.service.receiveEvent(incoming('g-1', '点名', 'm-1', 10001, { mentionsSelf: true }))
      await waitForFollowups(agent, 1)
      await h.service.receiveEvent(incoming('g-1', '普通', 'm-2', 10001))
      await expectNoNewFollowups(agent, 1, 30)
    } finally { await h.dispose() }
  })

  it('keeps non-eligible events silent for an idle or cold brain and injects them when the brain is running', async () => {
    // Idle brain: silent until an eligible event arrives, then the count includes earlier events.
    const idle = await createBoundHarness({ messageWake: 'mention-only', allowedGroups: ['g-1'], notifyDebounceMs: 1 })
    try {
      await idle.h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await expectNoNewFollowups(idle.agent, 0, 30)
      expect(idle.agent.injected).toHaveLength(0)
      expect(idle.h.service.unreadCount()).toBe(1)
      await idle.h.service.receiveEvent(incoming('g-1', '点名', 'm-2', undefined, { mentionsSelf: true }))
      await waitForFollowups(idle.agent, 1)
      expect(idle.agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
    } finally { await idle.h.dispose() }

    // Running brain: non-eligible events are injected immediately.
    const running = await createBoundHarness({ messageWake: 'mention-only', allowedGroups: ['g-1'], notifyDebounceMs: 1 }, 'running')
    try {
      await running.h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await vi.waitFor(() => { expect(running.agent.injected).toHaveLength(1) })
      expect(running.agent.followed).toHaveLength(0)
      expect(running.agent.injected[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
    } finally { await running.h.dispose() }

    // Cold brain: not even resolved for non-eligible events.
    const cold = createAgent('cold-session', 'idle')
    const h = await createHarness({
      config: {
        sessionId: 'cold-session',
        messageWake: 'mention-only',
        allowedGroups: ['g-1'],
        notifyDebounceMs: 1,
      },
      coldAgents: [cold],
    })
    try {
      await h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await expectNoNewFollowups(cold, 0, 30)
      expect(h.live.has('cold-session')).toBe(false)
      await h.service.receiveEvent(incoming('g-1', '点名', 'm-2', undefined, { mentionsSelf: true }))
      await waitForFollowups(cold, 1)
      expect(cold.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
      expect(h.live.get('cold-session')).toBe(cold)
    } finally { await h.dispose() }
  })

  it('gates sleep wake-ups by eligibility even while the bound Agent status is running', async () => {
    const { h, agent } = await createBoundHarness(
      { messageWake: 'mention-only', allowedGroups: ['g-1'], notifyDebounceMs: 1 },
      'running',
    )
    try {
      let settled = false
      const sleepPromise = h.service.sleep(10, new AbortController().signal)
      void sleepPromise.then(() => { settled = true }, () => { settled = true })
      await h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await new Promise(resolve => setTimeout(resolve, 40))
      expect(settled).toBe(false)
      expect(agent.injected).toHaveLength(0)
      expect(h.service.unreadCount()).toBe(1)

      await h.service.receiveEvent(incoming('g-1', '点名', 'm-2', undefined, { mentionsSelf: true }))
      await expect(sleepPromise).resolves.toEqual({ reason: 'message', unread: 2 })
      await vi.waitFor(() => { expect(agent.injected).toHaveLength(1) })
      expect(agent.injected[0]?.content).toEqual([{ type: 'text', text: 'You have 2 new events.' }])
    } finally { await h.dispose() }
  })

  it('delivers pending non-eligible events after sleep times out without ending sleep early', async () => {
    const { h, agent } = await createBoundHarness(
      { messageWake: 'mention-only', allowedGroups: ['g-1'], notifyDebounceMs: 1 },
      'running',
    )
    try {
      vi.useFakeTimers()
      const sleepPromise = h.service.sleep(2, new AbortController().signal)
      await h.service.receiveEvent(incoming('g-1', '普通', 'm-1'))
      await vi.advanceTimersByTimeAsync(1_500)
      expect(agent.injected).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(600)
      await expect(sleepPromise).resolves.toEqual({ reason: 'timeout', unread: 1 })
      await vi.advanceTimersByTimeAsync(10)
      expect(agent.injected).toHaveLength(1)
      expect(agent.injected[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
    } finally { await h.dispose() }
  })
})

describe('OneBrainChatService quoted-text cache', () => {
  it('attaches quoted_text from inbound and outbound messages within the same conversation only', async () => {
    const { h } = await createBoundHarness({
      allowedGroups: ['g-100'],
      allowedUsers: ['u-200'],
      notifyDebounceMs: 1,
    })
    try {
      await h.service.receiveEvent(incoming('g-100', '原始消息', 'm-1', 10001))
      await h.service.receiveEvent(incoming('g-100', '回复它', 'm-2', 10001, { replyTo: 'm-1' }))
      await h.service.receiveEvent(incoming('u-200', '跨会话回复', 'm-3', 200, { replyTo: 'm-1' }))

      const groupItems = await h.service.readUnread('g-100', 0)
      expect(groupItems).toEqual([
        {
          kind: 'message',
          sender_id: 'u-10001',
          sender_name: '张三',
          message_id: 'm-1',
          text: '原始消息',
          mentions_self: false,
          mentions: [],
        },
        {
          kind: 'message',
          sender_id: 'u-10001',
          sender_name: '张三',
          message_id: 'm-2',
          text: '回复它',
          reply_to: 'm-1',
          quoted_text: '原始消息',
          mentions_self: false,
          mentions: [],
        },
      ])
      const privateItems = await h.service.readUnread('u-200', 0)
      expect(privateItems).toEqual([{
        kind: 'message',
        sender_id: 'u-200',
        sender_name: '张三',
        message_id: 'm-3',
        text: '跨会话回复',
        reply_to: 'm-1',
        mentions_self: false,
        mentions: [],
      }])

      const calls = installFakeOneBot(h, async () => ({ message_id: 'm-bot-1' }))
      await expect(h.service.sendMessage('g-100', { text: '机器人回复' })).resolves.toEqual({ messageId: 'm-bot-1' })
      expect(calls).toHaveLength(1)
      await h.service.receiveEvent(incoming('g-100', '引用机器人', 'm-4', 10001, { replyTo: 'm-bot-1' }))
      const quoted = await h.service.readUnread('g-100', 0)
      expect(quoted).toEqual([{
        kind: 'message',
        sender_id: 'u-10001',
        sender_name: '张三',
        message_id: 'm-4',
        text: '引用机器人',
        reply_to: 'm-bot-1',
        quoted_text: '机器人回复',
        mentions_self: false,
        mentions: [],
      }])
    } finally { await h.dispose() }
  })

  it('bounds the recent-message cache to 256 entries', async () => {
    const { h } = await createBoundHarness({
      allowedGroups: [],
      allowedUsers: ['u-200'],
      notifyDebounceMs: 1,
    })
    try {
      for (let index = 0; index < 256; index += 1) {
        await h.service.receiveEvent(incoming('u-200', `消息-${String(index)}`, `m-${String(index)}`, 200))
      }
      await h.service.receiveEvent(incoming('u-200', '引用最早', 'r-old', 200, { replyTo: 'm-0' }))
      await h.service.receiveEvent(incoming('u-200', '引用最新', 'r-new', 200, { replyTo: 'm-255' }))
      const items = await h.service.readUnread('u-200', 0)
      const oldReply = items.find(item => item.kind === 'message' && item.message_id === 'r-old')
      const newReply = items.find(item => item.kind === 'message' && item.message_id === 'r-new')
      expect(oldReply).toMatchObject({ kind: 'message', reply_to: 'm-0' })
      expect(oldReply).not.toHaveProperty('quoted_text')
      expect(newReply).toMatchObject({ kind: 'message', reply_to: 'm-255', quoted_text: '消息-255' })
    } finally { await h.dispose() }
  })
})

describe('OneBrainChatService outbound rate limiting', () => {
  it('queues concurrent service sends with admission spacing and its own action delay', async () => {
    const h = await createHarness({
      config: {
        sessionId: 'session-1',
        allowedGroups: ['g-100'],
        allowedUsers: [],
        rateLimitSeconds: 1,
        rateLimitMode: 'queue',
        actionDelaySeconds: 1,
        actionDelayJitterMs: 0,
      },
      liveAgents: [createAgent('session-1', 'idle')],
    })
    try {
      const calls = installFakeOneBot(h)
      vi.useFakeTimers()
      const first = h.service.sendMessage('g-100', { text: '一' })
      const second = h.service.sendMessage('g-100', { text: '二' })
      await vi.advanceTimersByTimeAsync(999)
      expect(calls).toEqual([])
      await vi.advanceTimersByTimeAsync(1)
      expect(calls.map(call => call.content.text)).toEqual(['一'])
      await expect(first).resolves.toEqual({ messageId: 'sent-1' })
      await vi.advanceTimersByTimeAsync(999)
      expect(calls.map(call => call.content.text)).toEqual(['一'])
      await vi.advanceTimersByTimeAsync(1)
      expect(calls.map(call => call.content.text)).toEqual(['一', '二'])
      await expect(second).resolves.toEqual({ messageId: 'sent-1' })
    } finally { await h.dispose() }
  })

  it('returns RATE_LIMITED without delay or send in error mode and admits after the interval', async () => {
    const h = await createHarness({
      config: {
        sessionId: 'session-1',
        allowedGroups: ['g-100'],
        allowedUsers: [],
        rateLimitSeconds: 5,
        rateLimitMode: 'error',
        actionDelaySeconds: 0,
        actionDelayJitterMs: 0,
      },
      liveAgents: [createAgent('session-1', 'idle')],
    })
    try {
      const calls = installFakeOneBot(h)
      vi.useFakeTimers()
      await expect(h.service.sendMessage('g-100', { text: '一' })).resolves.toEqual({ messageId: 'sent-1' })
      await expect(h.service.sendMessage('g-100', { text: '二' })).rejects.toMatchObject({
        name: 'OneBrainError',
        code: 'RATE_LIMITED',
        retryAfterMs: 5_000,
      })
      expect(calls.map(call => call.content.text)).toEqual(['一'])
      await vi.advanceTimersByTimeAsync(4_999)
      await expect(h.service.sendMessage('g-100', { text: '三' })).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfterMs: 1 })
      await vi.advanceTimersByTimeAsync(1)
      await expect(h.service.sendMessage('g-100', { text: '四' })).resolves.toEqual({ messageId: 'sent-1' })
      expect(calls.map(call => call.content.text)).toEqual(['一', '四'])
    } finally { await h.dispose() }
  })

  it('validates before the limiter and delay, so invalid calls reserve no slot', async () => {
    const h = await createHarness({
      config: {
        sessionId: 'session-1',
        allowedGroups: ['g-100'],
        allowedUsers: ['u-2'],
        rateLimitSeconds: 5,
        rateLimitMode: 'error',
        actionDelaySeconds: 2,
        actionDelayJitterMs: 0,
      },
      liveAgents: [createAgent('session-1', 'idle')],
    })
    try {
      const calls = installFakeOneBot(h)
      vi.useFakeTimers()
      await expect(h.service.sendMessage('g-1', { text: 'hi' })).rejects.toMatchObject({ code: 'TARGET_NOT_WHITELISTED' })
      await expect(h.service.sendMessage('g-100', { text: '   ' })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
      await expect(h.service.sendMessage('g-100', { text: 'hi', replyTo: '  ' })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
      await expect(h.service.sendMessage('g-100', { text: 'hi', mentions: [0] })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
      await expect(h.service.sendMessage('g-100', { text: 'hi', replyTo: 'm-1', mentions: ['u-2'] as never })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
      await expect(h.service.sendMessage('u-2', { text: 'hi', mentions: [42] })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
      expect(calls).toEqual([])

      const first = h.service.sendMessage('g-100', { text: 'ok' })
      await vi.advanceTimersByTimeAsync(1_999)
      expect(calls).toEqual([])
      await vi.advanceTimersByTimeAsync(1)
      await expect(first).resolves.toEqual({ messageId: 'sent-1' })
      expect(calls.map(call => call.content.text)).toEqual(['ok'])
      await expect(h.service.sendMessage('g-100', { text: 'again' })).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfterMs: 3_000 })
    } finally { await h.dispose() }
  })

  it('aborts a queued or delayed send without calling OneBot and keeps serving later requests', async () => {
    const h = await createHarness({
      config: {
        sessionId: 'session-1',
        allowedGroups: ['g-100'],
        allowedUsers: [],
        rateLimitSeconds: 5,
        rateLimitMode: 'queue',
        actionDelaySeconds: 1,
        actionDelayJitterMs: 0,
      },
      liveAgents: [createAgent('session-1', 'idle')],
    })
    try {
      const calls = installFakeOneBot(h)
      vi.useFakeTimers()
      const controller = new AbortController()
      const cancelled = h.service.sendMessage('g-100', { text: '取消' }, controller.signal)
      await vi.advanceTimersByTimeAsync(500)
      controller.abort(new Error('cancel send'))
      await expect(cancelled).rejects.toThrow('cancel send')
      await vi.advanceTimersByTimeAsync(1_000)
      expect(calls).toEqual([])

      const next = h.service.sendMessage('g-100', { text: '后续' })
      await vi.advanceTimersByTimeAsync(3_499)
      expect(calls).toEqual([])
      await vi.advanceTimersByTimeAsync(1)
      expect(calls).toEqual([])
      await vi.advanceTimersByTimeAsync(1_000)
      await expect(next).resolves.toEqual({ messageId: 'sent-1' })
      expect(calls.map(call => call.content.text)).toEqual(['后续'])
    } finally { await h.dispose() }
  })

  it('parses message ids from numeric and string OneBot responses without fabricating missing ids', async () => {
    const h = await createHarness({
      config: { allowedGroups: ['g-100'], allowedUsers: [], rateLimitSeconds: 0, actionDelaySeconds: 0 },
    })
    try {
      let response: unknown = { message_id: 12345 }
      installFakeOneBot(h, async () => response)
      await expect(h.service.sendMessage('g-100', { text: '数字' })).resolves.toEqual({ messageId: '12345' })
      response = { message_id: 'abc' }
      await expect(h.service.sendMessage('g-100', { text: '字符串' })).resolves.toEqual({ messageId: 'abc' })
      response = { message_id: '' }
      await expect(h.service.sendMessage('g-100', { text: '空' })).resolves.toEqual({})
      response = {}
      await expect(h.service.sendMessage('g-100', { text: '缺失' })).resolves.toEqual({})
    } finally { await h.dispose() }
  })
})

describe('OutboundRateLimiter', () => {
  it('proceeds immediately when rate limiting and delay are disabled', async () => {
    const clock = createFakeClock()
    const limiter = new RateLimiter(
      { rateLimitSeconds: 0, rateLimitMode: 'queue', actionDelaySeconds: 0, actionDelayJitterMs: 500 },
      { now: clock.now, sleep: clock.sleep, random: () => 0 },
    )
    const times: number[] = []
    await Promise.all([
      limiter.run(undefined, async () => { times.push(clock.now()) }),
      limiter.run(undefined, async () => { times.push(clock.now()) }),
    ])
    expect(times).toEqual([0, 0])
  })

  it('spaces admissions in FIFO order and applies each request its own action delay', async () => {
    const clock = createFakeClock()
    const limiter = new RateLimiter(
      { rateLimitSeconds: 5, rateLimitMode: 'queue', actionDelaySeconds: 1, actionDelayJitterMs: 0 },
      { now: clock.now, sleep: clock.sleep, random: () => 0.5 },
    )
    const times: number[] = []
    const run = (label: string) => limiter.run(undefined, async () => {
      times.push(clock.now())
      return label
    })
    const first = run('a')
    const second = run('b')
    const third = run('c')
    await clock.flush()
    expect(times).toEqual([])
    await clock.advance(1_000)
    expect(times).toEqual([1_000])
    await clock.advance(5_000)
    expect(times).toEqual([1_000, 6_000])
    await clock.advance(5_000)
    expect(times).toEqual([1_000, 6_000, 11_000])
    await expect(Promise.all([first, second, third])).resolves.toEqual(['a', 'b', 'c'])
  })

  it('rejects immediately with retry info in error mode, without delaying or running the action', async () => {
    const clock = createFakeClock()
    const limiter = new RateLimiter(
      { rateLimitSeconds: 5, rateLimitMode: 'error', actionDelaySeconds: 1, actionDelayJitterMs: 0 },
      { now: clock.now, sleep: clock.sleep },
    )
    const times: number[] = []
    const first = limiter.run(undefined, async () => {
      times.push(clock.now())
      return 1
    })
    let rejectedAt = -1
    await expect(limiter.run(undefined, async () => {
      times.push(-1)
      return 2
    })).rejects.toMatchObject({ name: 'OneBrainError', code: 'RATE_LIMITED', retryAfterMs: 5_000 })
    rejectedAt = clock.now()
    expect(rejectedAt).toBe(0)
    await clock.advance(1_000)
    await expect(first).resolves.toBe(1)
    expect(times).toEqual([1_000])
    await clock.advance(4_000)
    const third = limiter.run(undefined, async () => {
      times.push(clock.now())
      return 3
    })
    await clock.flush()
    await clock.advance(1_000)
    await expect(third).resolves.toBe(3)
    expect(times).toEqual([1_000, 6_000])
  })

  it('removes an aborted queued request and admits the next request when the slot opens', async () => {
    const clock = createFakeClock()
    const limiter = new RateLimiter(
      { rateLimitSeconds: 5, rateLimitMode: 'queue', actionDelaySeconds: 0, actionDelayJitterMs: 0 },
      { now: clock.now, sleep: clock.sleep },
    )
    const calls: string[] = []
    const first = limiter.run(undefined, async () => { calls.push('a'); return 1 })
    await first
    const controller = new AbortController()
    const second = limiter.run(controller.signal, async () => { calls.push('b'); return 2 })
    controller.abort(new Error('cancel queued'))
    await expect(second).rejects.toThrow('cancel queued')
    const third = limiter.run(undefined, async () => { calls.push('c'); return 3 })
    await clock.flush()
    expect(calls).toEqual(['a'])
    await clock.advance(5_000)
    await expect(third).resolves.toBe(3)
    expect(calls).toEqual(['a', 'c'])
  })

  it('aborts during the action delay without running the action and releases the timer', async () => {
    const clock = createFakeClock()
    const limiter = new RateLimiter(
      { rateLimitSeconds: 5, rateLimitMode: 'queue', actionDelaySeconds: 1, actionDelayJitterMs: 0 },
      { now: clock.now, sleep: clock.sleep },
    )
    const calls: string[] = []
    const controller = new AbortController()
    const cancelled = limiter.run(controller.signal, async () => { calls.push('cancelled'); return 1 })
    await clock.flush()
    controller.abort(new Error('cancel delay'))
    await expect(cancelled).rejects.toThrow('cancel delay')
    await clock.advance(5_000)
    expect(calls).toEqual([])
    const next = limiter.run(undefined, async () => { calls.push('next'); return 2 })
    await clock.flush()
    await clock.advance(1_000)
    await expect(next).resolves.toBe(2)
    expect(calls).toEqual(['next'])
  })

  it('applies uniform integer jitter around the delay and ignores jitter when the delay is zero', async () => {
    const actionTime = async (random: number, actionDelaySeconds = 1, jitter = 500): Promise<number> => {
      const clock = createFakeClock()
      const limiter = new RateLimiter(
        { rateLimitSeconds: 0, rateLimitMode: 'queue', actionDelaySeconds, actionDelayJitterMs: jitter },
        { now: clock.now, sleep: clock.sleep, random: () => random },
      )
      let at = -1
      const done = limiter.run(undefined, async () => { at = clock.now(); return 1 })
      await clock.flush()
      await clock.advance(5_000)
      await done
      return at
    }
    expect(await actionTime(0)).toBe(500)
    expect(await actionTime(0.5)).toBe(1_000)
    expect(await actionTime(0.999999)).toBe(1_500)
    expect(await actionTime(0, 1, 1_500)).toBe(0)
    expect(await actionTime(0, 0, 500)).toBe(0)
    expect(await actionTime(0.999999, 0, 500)).toBe(0)
  })

  it('updates policy live and ignores rate limiting once disabled', async () => {
    const clock = createFakeClock()
    const limiter = new RateLimiter(
      { rateLimitSeconds: 5, rateLimitMode: 'queue', actionDelaySeconds: 0, actionDelayJitterMs: 0 },
      { now: clock.now, sleep: clock.sleep },
    )
    await limiter.run(undefined, async () => 1)
    limiter.updatePolicy({ rateLimitSeconds: 0, rateLimitMode: 'queue', actionDelaySeconds: 0, actionDelayJitterMs: 0 })
    let ranAt = -1
    await limiter.run(undefined, async () => { ranAt = clock.now(); return 2 })
    expect(ranAt).toBe(0)
  })
})

describe('OneBrainChatService SOUL.md', () => {
  it('loads and refreshes SOUL.md from the bound Session root on notice delivery without injecting it as a user message', async () => {
    const dir = await makeSoulDir()
    await writeFile(join(dir, 'SOUL.md'), '\uFEFF  # 角色\n\nFirst soul.  \n', 'utf8')
    const agent = createAgent('session-soul', 'idle', dir)
    const h = await createHarness({ config: { sessionId: 'session-soul' }, liveAgents: [agent] })
    try {
      h.ctx.emit('agent/created', { agent: agent as never, source: 'startup' })
      await vi.waitFor(() => { expect(h.service.soulText(agent as never)).toBe('# 角色\n\nFirst soul.') })
      await h.service.receiveEvent(incoming('u-1', 'hello', '1'))
      await vi.waitFor(() => { expect(agent.followed).toHaveLength(1) })
      expect(h.service.soulText(agent as never)).toBe('# 角色\n\nFirst soul.')
      expect(agent.followed[0]?.content).toEqual([{ type: 'text', text: 'You have 1 new event.' }])
      expect(JSON.stringify(agent.followed[0])).not.toContain('First soul.')

      await writeFile(join(dir, 'SOUL.md'), 'Second soul.\n', 'utf8')
      await h.service.receiveEvent(incoming('u-1', 'update', '2'))
      await vi.waitFor(() => { expect(agent.followed).toHaveLength(2) })
      expect(h.service.soulText(agent as never)).toBe('Second soul.')

      await rm(join(dir, 'SOUL.md'))
      await h.service.receiveEvent(incoming('u-1', 'delete', '3'))
      await vi.waitFor(() => { expect(agent.followed).toHaveLength(3) })
      expect(h.service.soulText(agent as never)).toBeUndefined()
    } finally { await h.dispose() }
  })

  it('prefers the workingDirectory service directory over the Session header cwd', async () => {
    const headerDir = await makeSoulDir()
    const activeDir = await makeSoulDir()
    await writeFile(join(headerDir, 'SOUL.md'), 'header soul\n', 'utf8')
    await writeFile(join(activeDir, 'SOUL.md'), 'active soul\n', 'utf8')
    const agent = createAgent('session-cwd', 'idle', headerDir)
    const h = await createHarness({
      config: { sessionId: 'session-cwd' },
      liveAgents: [agent],
      workingDirectory: { get: () => activeDir },
    })
    try {
      await h.service.refreshSoul(agent as never)
      expect(h.service.soulText(agent as never)).toBe('active soul')
    } finally { await h.dispose() }
  })

  it('keeps the last known good soul when SOUL.md becomes unreadable and removes it when deleted', async () => {
    const dir = await makeSoulDir()
    await writeFile(join(dir, 'SOUL.md'), 'Known good soul.\n', 'utf8')
    const agent = createAgent('session-error', 'idle', dir)
    const h = await createHarness({ config: { sessionId: 'session-error' }, liveAgents: [agent] })
    try {
      await h.service.refreshSoul(agent as never)
      expect(h.service.soulText(agent as never)).toBe('Known good soul.')
      await rm(join(dir, 'SOUL.md'))
      await mkdir(join(dir, 'SOUL.md'))
      await h.service.refreshSoul(agent as never)
      expect(h.service.soulText(agent as never)).toBe('Known good soul.')
      await rm(join(dir, 'SOUL.md'), { recursive: true })
      await h.service.refreshSoul(agent as never)
      expect(h.service.soulText(agent as never)).toBeUndefined()
    } finally { await h.dispose() }
  })
})
