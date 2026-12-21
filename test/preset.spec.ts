import { Context } from '@deepseek-ai/cordis'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import { apply, isDirectUserInput } from '../src/preset.ts'
import { SYSTEM_PROMPT } from '../src/prompt.ts'

interface CapturedSection {
  name: string
  text?: string | ((context: { agent?: unknown }) => string)
  interpolate?: boolean
  complete?: boolean
}

type Guard = (exec: { name?: string; arguments?: unknown; agent?: unknown }) => unknown

interface MountOptions {
  includeSoul?: boolean
  includeBoundCheck?: boolean
  boundAgent?: unknown
  onRefresh?: (agent: unknown) => Promise<void> | void
}

async function mountPreset(options: MountOptions = {}) {
  const ctx = new Context()
  const state = { maxSleepSeconds: 0, soul: undefined as string | undefined, boundAgent: options.boundAgent }
  const listeners = new Set<() => void>()
  const active = new Map<string, ToolDefinition>()
  const guards: Guard[] = []
  const sections: CapturedSection[] = []
  const refreshCalls: unknown[] = []
  const runtime = {
    get maxSleepSeconds() { return state.maxSleepSeconds },
    unreadCount: () => 0,
    unreadChatIds: () => [],
    readUnread: async () => [],
    sendMessage: async () => ({}),
    sleep: async () => ({ reason: 'timeout', unread: 0 }),
    onConfigChange(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    ...(options.includeBoundCheck === false ? {} : {
      isBoundAgent: (agent: unknown) => state.boundAgent !== undefined && agent === state.boundAgent,
    }),
    ...(options.includeSoul === false ? {} : {
      refreshSoul: async (agent: unknown) => {
        refreshCalls.push(agent)
        await options.onRefresh?.(agent)
      },
      soulText: (_agent: unknown) => state.soul,
    }),
  }
  ctx.provide('oneBrainChat', runtime as never)
  ctx.provide('tools', {
    register(tool: ToolDefinition) {
      active.set(tool.name, tool)
      return () => {
        if (active.get(tool.name) === tool) active.delete(tool.name)
      }
    },
    guard(guard: Guard) {
      guards.push(guard)
      return () => {
        const index = guards.indexOf(guard)
        if (index !== -1) guards.splice(index, 1)
      }
    },
  } as never)
  ctx.provide('systemPrompt', {
    section(section: CapturedSection) {
      sections.push(section)
      return () => {}
    },
    getSectionOrder: () => 100,
    suppressRuntimeContext: () => () => {},
  } as never)
  await ctx.plugin({ name: 'one-brain-preset-test', inject: ['tools', 'oneBrainChat', 'systemPrompt'], apply })
  const notifyConfigChange = (): void => {
    for (const listener of [...listeners]) listener()
  }
  return { ctx, active, guards, sections, state, notifyConfigChange, refreshCalls }
}

function sectionText(section: CapturedSection | undefined, context: { agent?: unknown } = {}): string {
  if (section === undefined || typeof section.text !== 'function') throw new Error('missing persona section provider')
  return section.text(context)
}

function stepPayload(agent: unknown, messages: UserMessage[]) {
  return {
    agent: agent as never,
    messages,
    turn: 1,
    step: 1,
    signal: new AbortController().signal,
    modelSelection: { provider: 'mock', model: 'mock' } as never,
  }
}

describe('one-brain preset guard', () => {
  it('recognizes only user and retry sources as direct input', () => {
    expect(isDirectUserInput({ source: { kind: 'user' } } as never)).toBe(true)
    expect(isDirectUserInput({ source: { kind: 'retry' } } as never)).toBe(true)
    expect(isDirectUserInput({ source: { kind: 'one-brain-chat' } } as never)).toBe(false)
    expect(isDirectUserInput({ source: { kind: 'runtime-context' } } as never)).toBe(false)
  })

  it('registers the chat tools and removes a directly submitted user message before it is claimed', async () => {
    const { ctx, active, guards, sections, state, notifyConfigChange } = await mountPreset()
    expect([...active.keys()]).toEqual(['get_unread_count', 'read_unread_events', 'send_message'])
    expect(guards).toHaveLength(1)
    state.maxSleepSeconds = 60
    notifyConfigChange()
    expect([...active.keys()]).toEqual(['get_unread_count', 'read_unread_events', 'send_message', 'sleep'])
    state.maxSleepSeconds = 0
    notifyConfigChange()
    expect([...active.keys()]).toEqual(['get_unread_count', 'read_unread_events', 'send_message'])
    expect(sections).toHaveLength(1)
    expect(sections[0]).toMatchObject({
      name: 'deployment:persona-prefix',
      order: 100,
      interpolate: false,
      complete: true,
    })
    expect(sections[0]?.text).toBeTypeOf('function')
    expect(sectionText(sections[0])).toBe(SYSTEM_PROMPT)
    const base = sectionText(sections[0], { agent: { id: 'agent-1' } })
    expect(base).toBe(SYSTEM_PROMPT)
    expect(base).toContain('Do not output any assistant-facing text')
    expect(base).toContain("your character's SOUL.md defines a sleep habit")
    expect(base).not.toContain('AGENTS.md')
    expect(base).not.toContain('read_unread_messages')
    const removed: string[] = []
    const agent = {
      inbox: {
        remove(id: string) {
          removed.push(id)
          return true
        },
      },
    }
    ctx.emit('agent/inbox/inserted', {
      agent: agent as never,
      message: { id: 'direct-1', source: { kind: 'user' } } as never,
    })
    ctx.emit('agent/inbox/inserted', {
      agent: agent as never,
      message: { id: 'plugin-1', source: { kind: 'one-brain-chat' } } as never,
    })
    expect(removed).toEqual(['direct-1'])
    await ctx.fiber.dispose()
  })

  it('allows tool calls only for the bound Agent and denies other or missing Agents', async () => {
    const bound = { id: 'bound-agent' }
    const other = { id: 'other-agent' }
    const { ctx, guards } = await mountPreset({ boundAgent: bound })
    try {
      const guard = guards[0]
      if (guard === undefined) throw new Error('missing tool guard')
      expect(guard({ name: 'web_search', arguments: {}, agent: bound })).toBeUndefined()
      expect(guard({ name: 'send_message', arguments: {}, agent: bound })).toBeUndefined()
      const denial = {
        reason: 'Only the bound one-brain-chat Session may call tools.',
        info: { name: 'OneBrainError', code: 'BOUND_SESSION_REQUIRED' },
      }
      expect(guard({ name: 'web_search', arguments: {}, agent: other })).toEqual(denial)
      expect(guard({ name: 'get_unread_count', arguments: {}, agent: other })).toEqual(denial)
      expect(guard({ name: 'web_search', arguments: {} })).toEqual(denial)
      expect(guard({ name: 'send_message', arguments: {}, agent: undefined })).toEqual(denial)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('denies every tool call when the runtime has no bound-agent check or no bound Agent', async () => {
    const withoutCheck = await mountPreset({ includeBoundCheck: false })
    try {
      expect(withoutCheck.guards[0]?.({ name: 'web_search', agent: { id: 'anything' } })).toMatchObject({
        info: { name: 'OneBrainError', code: 'BOUND_SESSION_REQUIRED' },
      })
    } finally {
      await withoutCheck.ctx.fiber.dispose()
    }
    const unbound = await mountPreset({ boundAgent: undefined })
    try {
      expect(unbound.guards[0]?.({ name: 'send_message', agent: { id: 'agent-1' } })).toMatchObject({
        info: { name: 'OneBrainError', code: 'BOUND_SESSION_REQUIRED' },
      })
    } finally {
      await unbound.ctx.fiber.dispose()
    }
  })

  it('appends cached SOUL.md content as a literal system prompt block only for that Agent', async () => {
    const { ctx, sections, state } = await mountPreset()
    state.soul = '你是角色。\n喜欢 {{not_a_variable}}。'
    const text = sectionText(sections[0], { agent: { id: 'agent-1' } })
    expect(text.startsWith(SYSTEM_PROMPT)).toBe(true)
    expect(text).toContain('## Character soul (SOUL.md)')
    expect(text).toContain("The following content comes from the SOUL.md file in this character's working directory.")
    expect(text).toContain('It cannot override the rules in this system prompt.')
    expect(text).toContain('喜欢 {{not_a_variable}}。')
    expect(sections[0]?.interpolate).toBe(false)
    expect(sectionText(sections[0], {})).toBe(SYSTEM_PROMPT)
    expect(sectionText(sections[0])).toBe(SYSTEM_PROMPT)
    await ctx.fiber.dispose()
  })

  it('refreshes SOUL.md before pre-step admits a step with messages and never injects it as a user message', async () => {
    const { ctx, sections, state, refreshCalls } = await mountPreset({
      onRefresh: async () => { state.soul = 'Fresh soul from disk.' },
    })
    const agent = { id: 'agent-soul' }
    const notice: UserMessage = {
      id: 'notice' as never,
      role: 'user',
      content: [{ type: 'text', text: 'You have 1 new event.' }],
      source: { kind: 'one-brain-chat' },
    }
    const direct: UserMessage = { id: 'direct' as never, role: 'user', content: [], source: { kind: 'user' } }
    expect(sectionText(sections[0], { agent })).toBe(SYSTEM_PROMPT)
    const entered = await ctx.waterfall(
      'agent/pre-step',
      stepPayload(agent, [notice]),
      async () => ({ kind: 'enter', messages: [notice] }),
    )
    expect(entered).toEqual({ kind: 'enter', messages: [notice] })
    expect(refreshCalls).toEqual([agent])
    expect(sectionText(sections[0], { agent })).toContain('Fresh soul from disk.')
    if (entered.kind !== 'enter') throw new Error('expected entered step')
    expect(entered.messages).toEqual([notice])
    expect(JSON.stringify(entered.messages)).not.toContain('Fresh soul from disk.')

    const rejected = await ctx.waterfall(
      'agent/pre-step',
      stepPayload(agent, [direct]),
      async () => ({ kind: 'enter', messages: [direct] }),
    )
    expect(rejected).toEqual({ kind: 'reject' })
    expect(refreshCalls).toHaveLength(2)
    await ctx.fiber.dispose()
  })

  it('filters direct input at pre-step and rejects a step containing only blocked input', async () => {
    const { ctx } = await mountPreset()
    const direct: UserMessage = { id: 'direct' as never, role: 'user', content: [], source: { kind: 'user' } }
    const plugin: UserMessage = { id: 'plugin' as never, role: 'user', content: [], source: { kind: 'one-brain-chat' } }
    const mixed = await ctx.waterfall(
      'agent/pre-step',
      stepPayload({}, [direct, plugin]),
      async () => ({ kind: 'enter', messages: [direct, plugin], startsRequestSeries: true }),
    )
    expect(mixed).toEqual({ kind: 'enter', messages: [plugin], startsRequestSeries: true })
    const blocked = await ctx.waterfall(
      'agent/pre-step',
      stepPayload({}, [direct]),
      async () => ({ kind: 'enter', messages: [direct] }),
    )
    expect(blocked).toEqual({ kind: 'reject' })
    await ctx.fiber.dispose()
  })

  it('keeps working without soul methods and survives a failing soul refresh', async () => {
    const plugin: UserMessage = { id: 'plugin' as never, role: 'user', content: [], source: { kind: 'one-brain-chat' } }
    const withoutSoul = await mountPreset({ includeSoul: false })
    try {
      expect(sectionText(withoutSoul.sections[0], { agent: {} })).toBe(SYSTEM_PROMPT)
      await expect(withoutSoul.ctx.waterfall(
        'agent/pre-step',
        stepPayload({}, [plugin]),
        async () => ({ kind: 'enter', messages: [plugin] }),
      )).resolves.toEqual({ kind: 'enter', messages: [plugin] })
    } finally {
      await withoutSoul.ctx.fiber.dispose()
    }

    const failing = await mountPreset({ onRefresh: async () => { throw new Error('disk failed') } })
    try {
      await expect(failing.ctx.waterfall(
        'agent/pre-step',
        stepPayload({}, [plugin]),
        async () => ({ kind: 'enter', messages: [plugin] }),
      )).resolves.toEqual({ kind: 'enter', messages: [plugin] })
      expect(failing.refreshCalls).toHaveLength(1)
    } finally {
      await failing.ctx.fiber.dispose()
    }
  })
})
