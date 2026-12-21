/** Roleplay-aware compaction backend mounted only inside the chat preset. */

import { Service } from '@deepseek-ai/cordis'
import BasicCompactionEngine from '@deepseek-ai/dsh-compaction-basic'
import { BlockAssembler, LlmError, contentHasImage } from '@deepseek-ai/dsh-llm'
import type {
  ContentBlock,
  FinishReason,
  GenerateOptions,
  Message,
  RequestMessage,
  TokenUsage,
  ToolSchema,
} from '@deepseek-ai/dsh-llm'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition, ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import { deepFreeze } from '@deepseek-ai/dsh-util-values'
import { z } from 'zod'
import { ROLEPLAY_CHECKPOINT_PREAMBLE, ROLEPLAY_COMPACTION_INSTRUCTION } from './prompt.ts'

interface SummarizationInput {
  readonly tools?: readonly ToolSchema[]
  readonly messages: readonly Message[]
}

interface AnsweredRoute {
  readonly provider: string
  readonly model: string
}

interface RoleplaySummaryResult {
  readonly summary: ContentBlock[]
  readonly rawOutput: ContentBlock[]
  readonly llmStreamCall: true
  readonly provider: string
  readonly model: string
  readonly maxTokens?: number
  readonly usage?: TokenUsage
}

const answeredRouteProjection: ProjectionDefinition<'oneBrainChatAnsweredRoute', AnsweredRoute | null> = {
  key: 'oneBrainChatAnsweredRoute',
  stateVersion: 1,
  stateSchema: z.object({ provider: z.string(), model: z.string() }).strict().nullable(),
  init: (): AnsweredRoute | null => null,
  apply: routeApply,
}

function routeApply(
  state: AnsweredRoute | null,
  event: SessionEvent,
): AnsweredRoute | null {
  if (event.type !== 'assistant/message') return state
  const { provider, model } = event.data.message.source
  return state !== null && state.provider === provider && state.model === model ? state : { provider, model }
}

function completeRoute(route: { provider?: string; model?: string } | undefined): AnsweredRoute | undefined {
  if (route?.provider === undefined || route.provider.length === 0
    || route.model === undefined || route.model.length === 0) return undefined
  return { provider: route.provider, model: route.model }
}

function finishError(finish: FinishReason): Error | undefined {
  switch (finish.kind) {
    case 'error':
    case 'aborted':
      return LlmError.fromFailure(finish.failure)
    case 'max-tokens': {
      const error = new Error('summarization truncated at the token cap (incomplete checkpoint)') as Error & { code?: string }
      error.code = 'MAX_TOKENS'
      return error
    }
    default:
      return undefined
  }
}

/**
 * Basic compaction backend whose auxiliary summarization call asks for a
 * roleplay memory instead of an engineering handoff. Pressure, retention,
 * overflow recovery, and durable checkpoint transactions remain inherited.
 */
export default class RoleplayCompactionEngine extends BasicCompactionEngine {
  static override inject = BasicCompactionEngine.inject
  static override Config = BasicCompactionEngine.Config

  private readonly roleplayAnsweredRoute: Promise<ProjectionHandle<AnsweredRoute | null>>

  /**
   * @param ctx Cordis context with compaction-basic dependencies.
   * @param config Compaction policy inherited from BasicCompactionEngine.
   */
  constructor(ctx: ConstructorParameters<typeof BasicCompactionEngine>[0], config?: ConstructorParameters<typeof BasicCompactionEngine>[1]) {
    super(ctx, config)
    this.roleplayAnsweredRoute = ctx.sessionProjections.register(answeredRouteProjection)
  }

  /**
   * Replace the default engineering summarization directive with the roleplay
   * memory directive and prepend roleplay framing to the text that becomes the
   * durable compacted summary.
   */
  protected override async summarize(
    input: SummarizationInput,
    agent: Agent,
    signal?: AbortSignal,
  ): Promise<RoleplaySummaryResult> {
    const configured = this.config.summarizationProvider.length === 0
      ? undefined
      : { provider: this.config.summarizationProvider, model: this.config.summarizationModel }
    const answered = (await this.roleplayAnsweredRoute).stateOf(agent.session)
    const header = agent.session.requestHeader()
    const target = configured
      ?? completeRoute(answered ?? undefined)
      ?? completeRoute(header?.config)
      ?? completeRoute(agent.options)
    if (target === undefined) {
      throw new Error(
        'no provider/model available for roleplay summarization: set both BasicCompactionConfig summarization fields, route one request, or set both AgentOptions fields',
      )
    }
    const policy = this.config.modelPolicies.find(item => (
      item.provider === target.provider && item.model === target.model
    ))
    const maxTokens = policy?.maxTokens ?? this.config.maxTokens
    const messages: RequestMessage[] = [
      ...input.messages,
      deepFreeze({
        role: 'user',
        content: [{ type: 'text', text: ROLEPLAY_COMPACTION_INSTRUCTION }],
      }),
    ]
    const options: GenerateOptions = {
      provider: target.provider,
      model: target.model,
      messages,
      toolHistory: agent.session.toolHistory(),
      ...input.tools === undefined ? {} : { tools: [...input.tools] },
      maxTokens,
      sessionId: agent.session.id,
      purpose: 'compaction',
      ...signal === undefined ? {} : { signal },
    }
    const assembler = new BlockAssembler()
    for await (const chunk of this.ctx.llm.stream(options)) assembler.push(chunk)
    const error = finishError(assembler.finish)
    if (error !== undefined) throw error
    const rawOutput = assembler.blocks()
    if (contentHasImage(rawOutput)) {
      throw new LlmError('compaction summary cannot contain image output', 'UNSUPPORTED_CONTENT')
    }
    const textBlocks = rawOutput.filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    const text = textBlocks.map(block => block.text).join('')
    if (text.trim().length === 0) {
      throw new Error('roleplay summarization produced no text summary content')
    }
    return {
      summary: [{ type: 'text', text: `${ROLEPLAY_CHECKPOINT_PREAMBLE}${text}` }],
      rawOutput,
      llmStreamCall: true,
      provider: options.provider,
      model: options.model,
      maxTokens,
      ...(assembler.usage === undefined ? {} : { usage: assembler.usage }),
    }
  }
}
