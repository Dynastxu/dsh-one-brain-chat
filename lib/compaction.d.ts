import { i as SessionSeq, l as ToolSchema, n as Agent, o as ContentBlock, p as Branded, r as Session, s as TokenUsage, u as Message } from "./index-BB-gnOQ1.js";
import { Context, Service } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";

//#region node_modules/@deepseek-ai/dsh-commands/lib/types/brand.d.ts
/**
 * Pairs one command execution's `command/run`/`command/done` lifecycle
 * records with each other and with the `command.execute` admission response.
 * Minted by the executor, monotonic per service instance.
 */
type CommandId = Branded<'CommandId'>;
/**
 * Brand a string as a {@link CommandId}.
 * @param id - the executor-minted pairing id.
 * @returns the same string, branded; no validation is performed.
 */
declare function CommandId(id: string): CommandId;
//#endregion
//#region node_modules/@deepseek-ai/dsh-commands/lib/types/types.d.ts
/**
 * Producer record for one command invocation (the `command/run` event's
 * source slot). Merge-extensible sum type mirroring `MessageSourceMap`'s
 * shape; minimal because every executor caller is a human-facing UI
 * surface dispatching a human-typed line, so the sole variant is `user`.
 */
interface CommandSourceMap {
  user: {
    kind: 'user';
  };
}
/** The union over {@link CommandSourceMap} — who issued a command line. */
type CommandSource = CommandSourceMap[keyof CommandSourceMap];
declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * A command was registered or unregistered. This is an unfiltered registry
     * notification because a global or scoped change may affect any UI view.
     * Observer failures are contained and cannot veto the registry mutation.
     * @mode emit
     */
    'commands/change'(): void;
  }
}
declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * A resolved slash command entered its handler. Log-only (never model
     * surface); paired with `command/done` by `commandId`, mirroring the
     * `tool/call`↔`tool/result` pairing. The payload is structured — `name`
     * and `args` are `parseCommand`'s own split (name and verbatim rawInput,
     * separator whitespace included), so a consumer (a projection unit
     * folding its own command records, a rich command card) never re-parses
     * a line. `args` is absent when the definition sets `recordInput: false`
     * because an authoritative domain event owns the input payload.
     */
    'command/run': {
      commandId: CommandId;
      name: string;
      args?: string;
      source: CommandSource;
    };
    /**
     * The paired command settled. `kind`/`text` carry the handler's verbatim
     * outcome (a thrown/aborted handler settles as `kind: 'error'` with the
     * rendered failure). A successful command may identify the earlier
     * authoritative domain event for a richer client-computed presentation.
     */
    'command/done': {
      commandId: CommandId;
      kind: 'success' | 'error';
      text?: string;
      sourceEventSeq?: SessionSeq;
    };
  }
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-compaction/lib/types/brand.d.ts
/** Stable identity shared by one compact start/summary/checkpoint/end transaction. */
type CompactionId = Branded<'CompactionId'>;
/**
 * Brand an implementation-minted compaction identity.
 * @param id - opaque transaction identity.
 * @returns the same string, branded; no validation is performed.
 */
declare function CompactionId(id: string): CompactionId;
//#endregion
//#region node_modules/@deepseek-ai/dsh-compaction/lib/types/types.d.ts
declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * Marks the start of a compaction — log-only, holds the lock until
     * `compaction/end`. A numbered owner is strictly enclosed by that open turn;
     * `null` identifies a standalone manual transaction between turns.
     */
    'compaction/start': {
      compactionId: CompactionId;
      sourceCommandId?: CommandId;
      turn: number | null;
    };
    /**
     * Completed summary, its inputs, and its model call facts — log-only, no surfaceOp.
     * The summary content is in `data.summary`; the actual surface replacement
     * is performed by the immediately following `user/message` event that
     * shadows the compacted range. That adjacency is contractual — the
     * shadowed pricing fields are the replacement's shadow price, so a
     * consumer may pair a replacement with the metering event directly
     * before it (`compaction/prune` documents the shared protocol).
     */
    'compaction/summary': {
      compactionId: CompactionId;
      sourceCommandId?: CommandId;
      summary: ContentBlock[];
      shadowedRange: {
        start: SessionSeq;
        end: SessionSeq;
      };
      shadowedSeqs: SessionSeq[];
      shadowedTokenCount: number; /** The provider route that wrote the summary. */
      provider: string;
      /**
       * The model that wrote the summary — the summarize call's envelope,
       * reported by the backend that made the call, logged so the one-shot
       * request is reconstructable from log + code and "which model wrote
       * this summary" has a durable answer (the reconstructability Agent Note).
       */
      model: string; /** The generation cap the summarize call sent, when one applied. */
      maxTokens?: number; /** Provider-reported token usage for the summarization request, when emitted. */
      usage?: TokenUsage;
    } & ({
      /** Complete provider output before the backend's safe summary projection. */rawOutput: ContentBlock[]; /** Identifies exactly one call through this context's `ctx.llm.stream()`. */
      llmStreamCall: true;
    } | {
      /** Optional complete output from an unmarked template, remote, or other summarizer. */rawOutput?: ContentBlock[]; /** An unmarked summary does not identify a call through this context's LLM seam. */
      llmStreamCall?: never;
    });
    /**
     * Marks the end of a compaction — log-only, releases the lock. Its owner
     * matches `compaction/start`; `error` records an unsuccessful attempt.
     */
    'compaction/end': {
      compactionId: CompactionId;
      sourceCommandId?: CommandId;
      turn: number | null;
      error?: string;
    };
    /**
     * Shadow price of one model-free prune replacement — log-only, no
     * surfaceOp. The shared shadow-price protocol: a surface `replace` event
     * is priced by the metering event immediately before it (`compaction/summary`
     * for a summarizing compaction, this event for a prune), which states the
     * heuristic token price of the exact replaced range so a pure consumer
     * can subtract it without retaining per-node prices. The replacement MUST
     * be appended synchronously right after this event.
     */
    'compaction/prune': {
      /** The replaced range's first and last surface-node seqs (a surface-position span, like {@link CompactionResult.shadowedRange}). */shadowedRange: {
        start: SessionSeq;
        end: SessionSeq;
      }; /** The seqs of all shadowed surface nodes, in surface order. */
      shadowedSeqs: SessionSeq[]; /** Heuristic price of the shadowed content under the token-meter's fixed estimator. */
      shadowedTokenCount: number;
    };
  }
}
/** Result of a successful compaction operation. */
interface CompactionResult {
  /** Stable identity shared by this compaction's complete durable lifecycle. */
  compactionId: CompactionId;
  /** Human command that initiated this compaction, when it was manual. */
  sourceCommandId?: CommandId;
  /** The seq of the appended `compaction/start` event. */
  startSeq: SessionSeq;
  /** The seq of the appended `compaction/summary` event. */
  summarySeq: SessionSeq;
  /** The seq of the appended `compaction/end` event. */
  endSeq: SessionSeq;
  /** The summary content blocks produced by the backend. */
  summary: ContentBlock[];
  /**
   * The surface-boundary pair that was shadowed: the seqs of the first
   * (`start`) and last (`end`) surface nodes of the replaced range. A
   * surface-POSITION span, not a numeric seq interval — after a prior replace
   * lands a fresh high-seq summary node at an older range's position, `start`
   * can be GREATER than `end`. {@link CompactionResult.shadowedSeqs} is the
   * authoritative set of shadowed nodes, in surface order.
   */
  shadowedRange: {
    start: SessionSeq;
    end: SessionSeq;
  };
  /** The seqs of all shadowed surface nodes, in surface order. */
  shadowedSeqs: SessionSeq[];
  /** Estimated token count of the shadowed content. */
  shadowedTokenCount: number;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-compaction/lib/types/checkpoint.d.ts
declare const COMPACT_CHECKPOINT_MARKER: Readonly<{
  readonly kind: "compact-checkpoint";
}>;
/** Message source carried by a concrete compaction checkpoint. */
type CompactionCheckpointSource = typeof COMPACT_CHECKPOINT_MARKER & {
  readonly compactionId: CompactionId;
  readonly sourceCommandId?: CommandId;
};
//#endregion
//#region node_modules/@deepseek-ai/dsh-compaction/lib/types/index.d.ts
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'compact-checkpoint': CompactionCheckpointSource;
  }
}
/** Why automatic policy is asking a backend to consider compaction. */
type CompactionTrigger = 'pressure' | 'context-overflow';
/** Minimal agent context compaction needs without depending on the agent package. */
interface CompactionAgentContext {
  session: Session;
  options: {
    provider?: string;
    model?: string;
  };
}
/**
 * Agent capability required to serialize an explicit idle-session compaction
 * against driver turns. The durable `compaction/start` marker separately excludes
 * other compaction transactions.
 */
interface ManualCompactAgentContext extends CompactionAgentContext {
  /**
   * Run a non-turn maintenance operation only while the agent is idle, withholding later
   * waking input until it settles.
   * @param task - operation whose fulfillment or rejection is preserved, with an agent-owned cancellation signal.
   * @throws synchronously when the agent is already active.
   * @returns the task promise.
   */
  runMaintenance<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T>;
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    compaction: CompactionEngine;
  }
  interface Events {
    /**
     * Recover a failed summary request by synchronously recording a durable
     * change to its selected input. Return true only after making progress;
     * the provider re-derives and re-prices the selection before retrying.
     * Call next() when the failure cannot be recovered. Decisions survive a
     * later summary failure or cancellation.
     * @param payload.session - session containing the selected input.
     * @param payload.sourceEventSeqs - selected message events in request order.
     * @param payload.error - failure thrown by the summarizer.
     * @param payload.signal - optional compaction cancellation signal.
     * @param next - delegate to the next recovery listener.
     * @mode waterfall
     */
    'compaction/summary-error'(payload: {
      session: Session;
      sourceEventSeqs: readonly SessionSeq[];
      error: unknown;
      signal?: AbortSignal;
    }, next: () => boolean): boolean;
  }
}
/**
 * Abstract compaction service. Implementations own trigger policy, retention,
 * and summarization, and may consume a separate measurement service. A
 * successful run replaces the selected surface span with one summary node and
 * prevents concurrent compaction of the same session. The replacement user
 * message uses {@link compactCheckpointSource} with the transaction identity
 * so consumers recognize and correlate it independently of the backend. Load
 * one implementation per context as `ctx.compaction`.
 */
declare abstract class CompactionEngine extends Service {
  constructor(ctx: Context);
  /**
   * Consider automatic compaction for one explicit trigger. Pressure policy
   * uses the latest durable routed request, while context-overflow policy may
   * force a useful balanced reduction even below the normal threshold. Return
   * `null` when no safe range can be compacted. A single oversized retained
   * unit or request envelope cannot be repaired through surface compaction.
   *
   * @param agent - agent context owning the session surface and routing options.
   * @param trigger - normal pressure or provider-confirmed context overflow.
   * @param signal - cancellation signal; model-backed implementations must forward it.
   * @returns the compaction result, or `null` if no compaction was needed.
   */
  abstract compactIfNeeded(agent: CompactionAgentContext, trigger: CompactionTrigger, signal: AbortSignal): Promise<CompactionResult | null>;
  /**
   * Explicitly compact useful history even below automatic pressure thresholds.
   * Implementations synchronously start an idle task before any asynchronous
   * work, select a useful range without writing on a no-op, then
   * append a standalone `compaction/start` before summarization. That durable
   * marker is the compaction lock until one `compaction/end` attempt. Later waking
   * prompts remain accepted in FIFO order and start only after the optional
   * durability checkpoint and idle-task settlement. Context injected while the
   * summary runs may sit between the marker pair; only the selected span must
   * remain stable.
   *
   * @param agent - idle agent whose durable history should be compacted.
   * @param signal - cancellation scoped to this compaction request.
   * @param sourceCommandId - initiating command identity for a manual compaction.
   * @returns the compaction result, or `null` when no safe useful range exists.
   * @throws {@link ManualCompactionError} for expected busy, agent-cancellation,
   * changed-span, summarization/shrink, commit-stage, or persistence failures;
   * an aborted request preserves its exact abort reason. Failed attempts remain
   * visible in the log.
   */
  abstract compactNow(agent: ManualCompactAgentContext, signal: AbortSignal, sourceCommandId?: CommandId): Promise<CompactionResult | null>;
  /**
   * Compact a balanced range of conversation nodes into a single summary node.
   * The initial system node, when present, lies outside the selected range.
   * `start` and `end` name an inclusive span by surface position, not numeric seq
   * order; replacements can make visible seqs non-monotonic. Both edges must be
   * balanced so assistant tool calls remain paired with their results. A model-
   * backed implementation forwards cancellation and rejects active, missing,
   * reversed, or unbalanced ranges. The target session is `agent.session`.
   * Its replacement user message must use {@link compactCheckpointSource} with
   * the transaction's `CompactionId`.
   * Use {@link toolPairingBalancedBefore} and {@link toolPairingBalancedAfter}
   * for the edge checks.
   *
   * @param start - first surface seq, inclusive.
   * @param end - last surface seq, inclusive.
   * @param agent - context whose session is mutated and whose routing options guide summarization.
   * @param signal - optional cancellation; model-backed implementations must forward it.
   * @throws when compaction is active or the range is missing, reversed, or unbalanced.
   * @returns the appended event seqs, summary, replaced range, and token accounting.
   */
  abstract compactRegion(start: SessionSeq, end: SessionSeq, agent: CompactionAgentContext, signal?: AbortSignal): Promise<CompactionResult>;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-compaction-basic/lib/types/summarizer.d.ts
/**
 * The replayed conversation surface the summarizer condenses. Reproducing the
 * last routed request's system prompt, tools, and leading messages verbatim
 * lets the auxiliary call reuse the provider's warm prefix cache; the trailing
 * compaction instruction is then the only novel input.
 */
interface SummarizationInput$1 {
  /** The conversation's tool schemas, reused for prefix-cache alignment; absent when the request carried none. */
  readonly tools?: readonly ToolSchema[];
  /** The derived system head, when present, followed by the shadowed region in surface order. */
  readonly messages: readonly Message[];
}
/** Safe summary content plus the exact auxiliary call envelope recorded with it. */
type SummaryResult = {
  summary: ContentBlock[];
  provider: string;
  model: string;
  maxTokens?: number; /** Provider-reported usage for this summarization request. */
  usage?: TokenUsage;
} & ({
  /** Complete provider output before the text-only summary projection. */rawOutput: ContentBlock[]; /** Identifies exactly one call through this context's `ctx.llm.stream()`. */
  llmStreamCall: true;
} | {
  /** Optional complete output from an unmarked template, remote, or other summarizer. */rawOutput?: ContentBlock[]; /** An unmarked result does not identify a call through this context's LLM seam. */
  llmStreamCall?: never;
});
//#endregion
//#region node_modules/@deepseek-ai/dsh-compaction-basic/lib/types/types.d.ts
/**
 * Configuration vocabulary for the replay-aware basic compaction backend.
 *
 * @module @deepseek-ai/dsh-compaction-basic/types
 */
declare module '@deepseek-ai/dsh-llm/types' {
  interface LlmRequestPurposeMap {
    'compaction': true;
  }
}
/** Policy fields shared by the default policy and exact model overrides. */
interface CompactionPolicyConfig {
  /** Window fraction for pressure; capped at context window minus reserved output and `headroomTokens`. Defaults to `0.8`. */
  thresholdRatio?: number;
  /** Additional pressure headroom beyond the routed output reservation. Non-negative integer; defaults to `65536`. */
  headroomTokens?: number;
  /** Recent context retained as a fraction of context window minus reserved output tokens. Defaults to `0.16`. */
  retainRatio?: number;
  /** Absolute recent-context budget; mutually exclusive with `retainRatio`. */
  retainTokens?: number;
  /** Summary provider; set together with `summarizationModel`, or inherit the conversation target. */
  summarizationProvider?: string;
  /** Summary model; set together with `summarizationProvider`, or inherit the conversation target. */
  summarizationModel?: string;
  /** Provider generation cap for summarization. Defaults to the resolved `headroomTokens`; an explicit cap must be positive. */
  maxTokens?: number;
  /** Extra attempts after the first compaction when pressure remains above threshold. Defaults to `1`. */
  compactionRetries?: number;
  /** Maximum retries after canonical context overflow; `0` disables recovery. Defaults to `1`. */
  maxOverflowRetries?: number;
}
/** Exact provider/model override merged over the default compaction policy. */
interface ModelCompactPolicyConfig extends CompactionPolicyConfig {
  /** Registered provider route to match. */
  provider: string;
  /** Exact routed model id to match within `provider`. */
  model: string;
}
/** Basic compaction configuration with an optional exact-target policy table. */
interface BasicCompactionConfig extends CompactionPolicyConfig {
  /** Exact provider/model overrides; duplicate targets fail plugin load. */
  modelPolicies?: ModelCompactPolicyConfig[];
  /** Enable automatic step-boundary pressure and overflow-recovery listeners. Defaults to `true`. */
  auto?: boolean;
}
/** Exactly one validated retention form. */
type ResolvedRetention = {
  readonly retainRatio: number;
  readonly retainTokens?: never;
} | {
  readonly retainRatio?: never;
  readonly retainTokens: number;
};
/** Validated policy fields shared before and after exact-target matching. */
interface ResolvedPolicyFields {
  readonly thresholdRatio: number;
  readonly headroomTokens: number;
  readonly summarizationProvider: string;
  readonly summarizationModel: string;
  readonly maxTokens: number;
  readonly compactionRetries: number;
  readonly maxOverflowRetries: number;
}
/** Validated immutable config whose target-specific defaults remain unresolved. */
type ResolvedConfig = ResolvedPolicyFields & ResolvedRetention & {
  readonly modelPolicies: readonly Readonly<ModelCompactPolicyConfig>[];
  readonly auto: boolean;
};
//#endregion
//#region node_modules/@deepseek-ai/dsh-compaction-basic/lib/types/index.d.ts
/**
 * Dependency-light compaction backend using `ctx.tokenMeter` for pressure,
 * retention, cited source events, and summary-convergence pricing.
 *
 * `summarize()` is the sole subclass customization hook; the replay and durable
 * mutation strategy stays fixed so every pricing decision uses the singleton
 * token meter.
 */
declare class BasicCompactionEngine extends CompactionEngine {
  static inject: string[];
  static Config: z<BasicCompactionConfig>;
  /** Resolved and validated compaction configuration. */
  readonly config: ResolvedConfig;
  private readonly warnedPressureConfigTargets;
  private readonly overflowRetries;
  private readonly overflowAgents;
  /** Registered at construction; `summarize()` awaits it, so no read precedes readiness. */
  private readonly answeredRoute;
  constructor(ctx: Context, config?: BasicCompactionConfig);
  /** Fail plugin activation when the answered-route projection cannot register. */
  protected [Service.init](): Promise<void>;
  /**
   * Register between-step pressure, model-switch pressure, and request-overflow
   * recovery. Pressure and overflow dispatch through `compactIfNeeded`; a model
   * switch prices the step's selected route at pre-step, before the claimed
   * input is committed to the step. All summaries use `summarize`.
   */
  private _registerAutomaticCompaction;
  /**
   * Summarize the replayed conversation region through a direct one-shot
   * `ctx.llm.stream()` call whose prefix reuses the conversation's own system
   * prompt, tools, and messages so the provider's KV cache is not invalidated.
   * Without a configured summary target the call goes to the route recorded
   * on the latest assistant message, then the latest request header, then the
   * agent options. A model selected for a later request is not used.
   * Override this sole hook for a template or remote summarizer.
   * @param input - replayed conversation prefix (system, tools, and leading messages) to condense.
   * @param agent - supplies the session history, fallback model, and session id.
   * @param signal - optional cancellation forwarded to the adapter.
   * @returns safe text summary blocks and the exact auxiliary call envelope and output.
   */
  protected summarize(input: SummarizationInput$1, agent: Agent, signal?: AbortSignal): Promise<SummaryResult>;
  /**
   * Compact for replayed step-boundary pressure or one provider-confirmed context
   * overflow. Both triggers price the latest durable routed request envelope;
   * overflow bypasses the normal threshold and retained-tail policy so it can
   * force one useful balanced reduction.
   * @param agent - agent whose latest durable routed request is measured.
   * @param trigger - normal step-boundary pressure or context-overflow recovery.
   * @param signal - live turn cancellation signal forwarded to summarization.
   * @returns the latest summary compaction result, or `null` when no summary ran.
   */
  compactIfNeeded(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal): Promise<CompactionResult | null>;
  /** Price the proposed header; switch checks require history below its threshold. */
  private compactPressure;
  /**
   * Compact one inclusive positional range from the agent-owned surface using
   * the effective token meter for all retention and shrink pricing.
   * @param start - inclusive first surface-node seq.
   * @param end - inclusive last surface-node seq.
   * @param agent - owner of the target session, used by the summarizer.
   * @param signal - optional summarization cancellation signal.
   * @returns the successful durable compaction result.
   */
  compactRegion(start: SessionSeq, end: SessionSeq, agent: Agent, signal?: AbortSignal): Promise<CompactionResult>;
  /**
   * Force one useful idle-session compaction below the pressure threshold, and
   * resolve only after its standalone marker pair is durably checkpointed.
   * @param agent - idle agent whose next-turn admission this call reserves.
   * @param signal - cancellation scoped to this compaction request.
   * @param sourceCommandId - initiating command identity for presentation correlation.
   * @returns the committed result, or `null` when no safe useful range exists.
   */
  compactNow(agent: Agent, signal: AbortSignal, sourceCommandId?: CommandId): Promise<CompactionResult | null>;
  /** Bind the effective token meter and dynamically dispatched summarizer hook. */
  private regionDependencies;
}
//#endregion
//#region src/compaction.d.ts
interface SummarizationInput {
  readonly tools?: readonly ToolSchema[];
  readonly messages: readonly Message[];
}
interface RoleplaySummaryResult {
  readonly summary: ContentBlock[];
  readonly rawOutput: ContentBlock[];
  readonly llmStreamCall: true;
  readonly provider: string;
  readonly model: string;
  readonly maxTokens?: number;
  readonly usage?: TokenUsage;
}
/**
 * Basic compaction backend whose auxiliary summarization call asks for a
 * roleplay memory instead of an engineering handoff. Pressure, retention,
 * overflow recovery, and durable checkpoint transactions remain inherited.
 */
declare class RoleplayCompactionEngine extends BasicCompactionEngine {
  static inject: string[];
  static Config: import("@deepseek-ai/schemastery").default<BasicCompactionConfig>;
  private readonly roleplayAnsweredRoute;
  /**
   * @param ctx Cordis context with compaction-basic dependencies.
   * @param config Compaction policy inherited from BasicCompactionEngine.
   */
  constructor(ctx: ConstructorParameters<typeof BasicCompactionEngine>[0], config?: ConstructorParameters<typeof BasicCompactionEngine>[1]);
  /**
   * Replace the default engineering summarization directive with the roleplay
   * memory directive and prepend roleplay framing to the text that becomes the
   * durable compacted summary.
   */
  protected summarize(input: SummarizationInput, agent: Agent, signal?: AbortSignal): Promise<RoleplaySummaryResult>;
}
//#endregion
export { RoleplayCompactionEngine as default };
//# sourceMappingURL=compaction.d.ts.map