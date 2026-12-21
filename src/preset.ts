/** Preset-scoped plugin: OneBot tools plus the direct-user-input block. */

import type { Context } from '@deepseek-ai/cordis'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { PERSONA_PREFIX_SECTION } from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from './types.ts'
import { buildPersonaPrompt } from './prompt.ts'
import { createCoreOneBrainTools, createSleepTool, type OneBrainToolsRuntime } from './tools.ts'

/** Capabilities the preset consumes from the Host runtime, including live config observation. */
export interface OneBrainPresetRuntime extends OneBrainToolsRuntime {
  onConfigChange(listener: () => void): () => void
  /**
   * Whether an Agent is the currently bound single brain. Missing implementations deny all tool calls.
   * @param agent Candidate Agent from a tool execution.
   * @returns True only for the bound Agent.
   */
  isBoundAgent?(agent: Agent | undefined): boolean
  /**
   * Reload the cached SOUL.md for one Agent before its next model step.
   * @param agent Agent about to enter a step.
   * @returns Fulfillment after the cache refresh.
   */
  refreshSoul?(agent: Agent): Promise<void>
  /**
   * Read the cached SOUL.md body for one Agent without filesystem I/O.
   * @param agent Agent whose persona is being assembled.
   * @returns Cached body, or undefined when the character has no SOUL.md.
   */
  soulText?(agent: Agent): string | undefined
}

/** Cordis plugin name. */
export const name = 'one-brain-preset'

/** The preset-scoped tools and shared host runtime this plugin requires. */
export const inject = ['tools', 'oneBrainChat', 'systemPrompt']

/**
 * Whether a message came from the DSH user composer or its retry action.
 * @param message Candidate user-role message.
 * @returns True for direct human input that this preset must not deliver to the model.
 */
export function isDirectUserInput(message: Pick<UserMessage, 'source'>): boolean {
  const kind: string = message.source.kind
  return kind === 'user' || kind === 'retry'
}

/**
 * Register scoped chat tools and reject direct DSH input before it reaches
 * this preset's model.
 * @param ctx Preset-scoped Cordis context.
 */
export function apply(ctx: Context): void {
  const service: OneBrainPresetRuntime = ctx.oneBrainChat
  ctx.systemPrompt.section({
    name: PERSONA_PREFIX_SECTION,
    order: ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
    text: assembly => buildPersonaPrompt(
      assembly.agent === undefined ? undefined : service.soulText?.(assembly.agent),
    ),
    interpolate: false,
    complete: true,
  })
  ctx.systemPrompt.suppressRuntimeContext()
  // Every tool call in this preset, including inherited web_search, is
  // reserved for the single bound brain Session.
  ctx.tools.guard((exec) => {
    const bound = typeof service.isBoundAgent === 'function' && service.isBoundAgent(exec.agent) === true
    if (bound) return undefined
    return {
      reason: 'Only the bound one-brain-chat Session may call tools.',
      info: { name: 'OneBrainError', code: 'BOUND_SESSION_REQUIRED' },
    }
  })
  for (const tool of createCoreOneBrainTools(service)) ctx.tools.register(tool)

  let disposeSleep: (() => void) | undefined
  let registeredMaximum: number | undefined
  const syncSleepTool = (): void => {
    const maximum = service.maxSleepSeconds
    if (maximum === registeredMaximum) return
    registeredMaximum = maximum
    disposeSleep?.()
    disposeSleep = undefined
    if (maximum > 0) disposeSleep = ctx.tools.register(createSleepTool(service))
  }
  syncSleepTool()
  ctx.effect(() => service.onConfigChange(syncSleepTool), 'one-brain-chat: live sleep tool')

  // Remove untrusted user/retry messages before the driver claims their turn.
  // The pre-step filter remains as a second line of defense for messages that
  // were already admitted before this listener or inserted by a racing path.
  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    if (!isDirectUserInput(message)) return
    try {
      if (agent.inbox.remove(message.id)) {
        ctx.logger.info('one-brain-chat: 已丢弃通过 DSH 直接发送的用户消息；该模式只接受 OneBot 会话消息。')
      }
    } catch (error: unknown) {
      ctx.logger.warn('one-brain-chat: 无法移除直接输入的用户消息；pre-step 仍会拦截它。', error)
    }
  })

  ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
    try {
      await service.refreshSoul?.(agent)
    } catch (error: unknown) {
      ctx.logger.warn('one-brain-chat: 刷新 SOUL.md 角色设定失败，将继续使用缓存的角色设定。', error)
    }
    const decision = await next()
    if (decision.kind !== 'enter') return decision
    const kept = decision.messages.filter(message => !isDirectUserInput(message))
    if (kept.length === decision.messages.length) return decision
    if (kept.length === 0) return { kind: 'reject' }
    return { ...decision, messages: kept }
  })
}
