import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { describe, expect, it } from 'vitest'
import RoleplayCompactionEngine from '../src/compaction.ts'
import { ROLEPLAY_CHECKPOINT_PREAMBLE, ROLEPLAY_COMPACTION_INSTRUCTION } from '../src/prompt.ts'

describe('roleplay compaction prompt', () => {
  it('replaces the summarization instruction, keeps the agent route, and frames the memory body', async () => {
    let captured: GenerateOptions | undefined
    const handle = { stateOf: () => null }
    const engine = Object.create(RoleplayCompactionEngine.prototype) as unknown as {
      config: {
        summarizationProvider: string
        summarizationModel: string
        maxTokens: number
        modelPolicies: Array<{ provider: string; model: string; maxTokens?: number }>
      }
      roleplayAnsweredRoute: Promise<typeof handle>
      ctx: unknown
      summarize(
        input: { messages: never[] },
        agent: { session: { toolHistory: () => never[]; requestHeader: () => undefined; id: string }; options: { provider: string; model: string } },
      ): Promise<{ summary: Array<{ type: 'text'; text: string }>; rawOutput: unknown[]; llmStreamCall: true; provider: string; model: string; maxTokens?: number }>
    }
    engine.config = {
      summarizationProvider: '',
      summarizationModel: '',
      maxTokens: 512,
      modelPolicies: [{ provider: 'agent-provider', model: 'agent-model', maxTokens: 99 }],
    }
    engine.roleplayAnsweredRoute = Promise.resolve(handle)
    engine.ctx = {
      llm: {
        async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
          captured = options
          yield { type: 'block-start', index: 0, blockType: 'text' }
          yield { type: 'text-delta', index: 0, text: '角色记得张三在群里约好周六见面。' }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      },
    }
    const result = await engine.summarize(
      { messages: [{ id: 'm1', role: 'user', content: [{ type: 'text', text: '你好' }], source: { kind: 'user' } } as never] },
      {
        session: { toolHistory: () => [], requestHeader: () => undefined, id: 'session-1' },
        options: { provider: 'agent-provider', model: 'agent-model' },
      },
    )
    expect(captured).toBeDefined()
    expect(captured?.provider).toBe('agent-provider')
    expect(captured?.model).toBe('agent-model')
    expect(captured?.maxTokens).toBe(99)
    expect(captured?.purpose).toBe('compaction')
    expect(captured?.messages).toHaveLength(2)
    const instruction = captured?.messages.at(-1)?.content.at(-1)
    expect(instruction).toEqual({ type: 'text', text: ROLEPLAY_COMPACTION_INSTRUCTION })
    expect(ROLEPLAY_COMPACTION_INSTRUCTION).toContain('roleplay conversation')
    expect(ROLEPLAY_COMPACTION_INSTRUCTION).toContain('concise English bullets')
    expect(ROLEPLAY_CHECKPOINT_PREAMBLE).toContain('[Roleplay chat memory]')
    expect(result.llmStreamCall).toBe(true)
    expect(result.summary).toEqual([{
      type: 'text',
      text: `${ROLEPLAY_CHECKPOINT_PREAMBLE}角色记得张三在群里约好周六见面。`,
    }])
    expect(result.rawOutput).toHaveLength(1)
    expect(result.maxTokens).toBe(99)
  })
})
