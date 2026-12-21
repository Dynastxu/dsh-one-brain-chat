import { n as Agent } from "./index-BB-gnOQ1.js";
import { Context, Service } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";

//#region src/types.d.ts
/** Conversation key: group key `g-<group number>` or user id `u-<user number>`. */
type ChatId = string;
/** Model-facing unread message item. */
interface UnreadMessageItem {
  readonly kind: 'message';
  /** Sender user id (`u-<user number>`). */
  readonly sender_id: ChatId;
  readonly sender_name: string;
  /** Platform message id; use it with `send_message`'s `reply_to`. */
  readonly message_id?: string;
  /** Rendered plain-text message content. */
  readonly text: string;
  /** Message id quoted by this message. */
  readonly reply_to?: string;
  /** Text of the quoted message when it is in the recent-message cache. */
  readonly quoted_text?: string;
  readonly mentions_self: boolean;
  /** Mentioned user ids as `u-<user number>`. */
  readonly mentions: ChatId[];
}
/** Model-facing unread poke item. */
interface UnreadPokeItem {
  readonly kind: 'poke';
  /** Sender user id (`u-<user number>`). */
  readonly sender_id: ChatId;
  readonly sender_name: string;
  /** `self` when the bot was poked, otherwise the poked user id. */
  readonly target: 'self' | ChatId;
}
/** Model-facing unread event. */
type UnreadEventItem = UnreadMessageItem | UnreadPokeItem;
/** Semantic content for one outbound text message. */
interface OutgoingMessageContent {
  /** Plain text body to send. */
  readonly text: string;
  /** Optional OneBot message id to quote. */
  readonly replyTo?: string;
  /** Optional numeric QQ ids to mention in a group message. */
  readonly mentions?: readonly number[];
}
/** Result of one successful outbound send. */
interface SendMessageResult {
  /** Platform message id returned by OneBot, when present. */
  readonly messageId?: string;
}
/** Outcome returned by the blocking sleep tool. */
interface SleepOutcome {
  readonly reason: 'timeout' | 'message';
  readonly unread: number;
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Single-brain OneBot runtime shared by the host and the preset-scoped tools. */
    oneBrainChat: OneBrainChatService;
  }
  interface Events {
    /**
     * Volatile Config values were committed into the running plugin without a remount.
     * @param paths Changed config paths as key arrays.
     * @mode emit
     */
    'loader/volatile-update'(paths: readonly (readonly string[])[]): void;
  }
}
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** Logged new-event notice injected or followed up by this plugin. */
    'one-brain-chat': {
      readonly kind: 'one-brain-chat';
    };
  }
}
//#endregion
//#region src/onebot.d.ts
/** Incoming message rendered from one OneBot `message` event. */
interface IncomingOneBotMessage {
  readonly kind: 'message';
  readonly chatId: ChatId;
  readonly senderUserId: number;
  readonly name: string;
  readonly msg: string;
  readonly externalId?: string;
  readonly replyTo?: string;
  readonly mentionsSelf: boolean;
  readonly mentions: number[];
  readonly receivedAt: number;
}
/** Incoming poke rendered from one OneBot notify/poke notice event. */
interface IncomingOneBotPoke {
  readonly kind: 'poke';
  readonly chatId: ChatId;
  readonly senderUserId: number;
  readonly name: string;
  readonly targetUserId: number;
  readonly targetsSelf: boolean;
  readonly receivedAt: number;
}
/** Normalized inbound OneBot event accepted by the chat service. */
type IncomingOneBotEvent = IncomingOneBotMessage | IncomingOneBotPoke;
//#endregion
//#region src/defaults.d.ts
declare const POKE_WAKE_MODES: readonly ["never", "any", "self-only"];
type PokeWakeMode = typeof POKE_WAKE_MODES[number];
declare const MESSAGE_WAKE_MODES: readonly ["all", "mention-only", "mention-window"];
type MessageWakeMode = typeof MESSAGE_WAKE_MODES[number];
declare const RATE_LIMIT_MODES: readonly ["queue", "error"];
type RateLimitMode = typeof RATE_LIMIT_MODES[number];
//#endregion
//#region src/config.d.ts
/** Editable plugin configuration as plain values. */
interface ConfigValues {
  /** OneBot v11 forward WebSocket URL. */
  wsUrl?: string;
  /** Optional bearer token sent in the WebSocket Authorization header. */
  accessToken?: string;
  /** Delay before reconnecting after a disconnect. */
  reconnectMs?: number;
  /** Timeout for each OneBot action request. */
  requestTimeoutMs?: number;
  /** Coalescing delay for new-event count notices. */
  notifyDebounceMs?: number;
  /** Maximum accepted sleep duration in seconds; `0` removes the sleep tool. */
  maxSleepSeconds?: number;
  /** Optional Session id to keep as the single brain; takes precedence over workspace. */
  sessionId?: string;
  /** Optional Workspace id used to create and bind a Session when `sessionId` is empty. */
  workspaceId?: string;
  /** Group keys allowed to exchange events; empty denies every group. */
  allowedGroups?: string[];
  /** Private user ids allowed to exchange events; empty denies every private chat. */
  allowedUsers?: string[];
  /** Poke wake policy, independent of message wake policy. */
  pokeWake?: PokeWakeMode;
  /** Group message wake policy; private messages are always wake-eligible. */
  messageWake?: MessageWakeMode;
  /** Seconds a self-mention keeps waking later messages from the same sender in the same group. */
  mentionWindowSeconds?: number;
  /** Minimum seconds between outbound message admissions; `0` disables rate limiting. */
  rateLimitSeconds?: number;
  /** Whether outbound sends wait for a slot (`queue`) or fail fast (`error`). */
  rateLimitMode?: RateLimitMode;
  /** Base human-like delay before each outbound send, in seconds; `0` disables it. */
  actionDelaySeconds?: number;
  /** Uniform jitter in milliseconds applied around the outbound delay. */
  actionDelayJitterMs?: number;
}
/**
 * Loader-facing Config schema. Every field is volatile so the DSH Settings
 * page can persist it through `configForms` and commit it into the running
 * plugin without remounting the Host service.
 */
declare const ConfigSchema: z<Schemastery.ObjectS<NoInfer<{
  wsUrl: z<string, string, "volatile-defined">;
  accessToken: z<string, string, "volatile-defined">;
  reconnectMs: z<number, number, "volatile-defined">;
  requestTimeoutMs: z<number, number, "volatile-defined">;
  notifyDebounceMs: z<number, number, "volatile-defined">;
  maxSleepSeconds: z<number, number, "volatile-defined">;
  sessionId: z<string, string, "volatile-defined">;
  workspaceId: z<string, string, "volatile-defined">;
  allowedGroups: z<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
  allowedUsers: z<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
  pokeWake: z<"never" | "any" | "self-only", "never" | "any" | "self-only", "volatile-defined">;
  messageWake: z<"all" | "mention-only" | "mention-window", "all" | "mention-only" | "mention-window", "volatile-defined">;
  mentionWindowSeconds: z<number, number, "volatile-defined">;
  rateLimitSeconds: z<number, number, "volatile-defined">;
  rateLimitMode: z<"queue" | "error", "queue" | "error", "volatile-defined">;
  actionDelaySeconds: z<number, number, "volatile-defined">;
  actionDelayJitterMs: z<number, number, "volatile-defined">;
}>>, Schemastery.ObjectT<NoInfer<{
  wsUrl: z<string, string, "volatile-defined">;
  accessToken: z<string, string, "volatile-defined">;
  reconnectMs: z<number, number, "volatile-defined">;
  requestTimeoutMs: z<number, number, "volatile-defined">;
  notifyDebounceMs: z<number, number, "volatile-defined">;
  maxSleepSeconds: z<number, number, "volatile-defined">;
  sessionId: z<string, string, "volatile-defined">;
  workspaceId: z<string, string, "volatile-defined">;
  allowedGroups: z<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
  allowedUsers: z<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
  pokeWake: z<"never" | "any" | "self-only", "never" | "any" | "self-only", "volatile-defined">;
  messageWake: z<"all" | "mention-only" | "mention-window", "all" | "mention-only" | "mention-window", "volatile-defined">;
  mentionWindowSeconds: z<number, number, "volatile-defined">;
  rateLimitSeconds: z<number, number, "volatile-defined">;
  rateLimitMode: z<"queue" | "error", "queue" | "error", "volatile-defined">;
  actionDelaySeconds: z<number, number, "volatile-defined">;
  actionDelayJitterMs: z<number, number, "volatile-defined">;
}>>, "plain">;
/** Parsed Loader configuration: one stable volatile reference per field. */
type Config = ReturnType<typeof ConfigSchema>;
/** Configuration accepted by runtime helpers: Loader references or plain test values. */
type ConfigInput = Config | ConfigValues;
/** Fully resolved plain configuration used by runtime operations. */
type ResolvedConfig = Required<ConfigValues>;
//#endregion
//#region src/service.d.ts
/**
 * Host-side runtime for one-brain chat mode. It owns the OneBot connection and
 * durable unread queue, injects or wakes the active preset session, and serves
 * the blocking sleep tool.
 */
declare class OneBrainChatService extends Service {
  static inject: string[];
  static Config: import("@deepseek-ai/schemastery").default<Schemastery.ObjectS<NoInfer<{
    wsUrl: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    accessToken: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    reconnectMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    requestTimeoutMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    notifyDebounceMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    maxSleepSeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    sessionId: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    workspaceId: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    allowedGroups: import("@deepseek-ai/schemastery").default<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
    allowedUsers: import("@deepseek-ai/schemastery").default<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
    pokeWake: import("@deepseek-ai/schemastery").default<"never" | "any" | "self-only", "never" | "any" | "self-only", "volatile-defined">;
    messageWake: import("@deepseek-ai/schemastery").default<"all" | "mention-only" | "mention-window", "all" | "mention-only" | "mention-window", "volatile-defined">;
    mentionWindowSeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    rateLimitSeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    rateLimitMode: import("@deepseek-ai/schemastery").default<"queue" | "error", "queue" | "error", "volatile-defined">;
    actionDelaySeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    actionDelayJitterMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
  }>>, Schemastery.ObjectT<NoInfer<{
    wsUrl: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    accessToken: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    reconnectMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    requestTimeoutMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    notifyDebounceMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    maxSleepSeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    sessionId: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    workspaceId: import("@deepseek-ai/schemastery").default<string, string, "volatile-defined">;
    allowedGroups: import("@deepseek-ai/schemastery").default<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
    allowedUsers: import("@deepseek-ai/schemastery").default<NoInfer<string[]>, NoInfer<string[]>, "volatile-defined">;
    pokeWake: import("@deepseek-ai/schemastery").default<"never" | "any" | "self-only", "never" | "any" | "self-only", "volatile-defined">;
    messageWake: import("@deepseek-ai/schemastery").default<"all" | "mention-only" | "mention-window", "all" | "mention-only" | "mention-window", "volatile-defined">;
    mentionWindowSeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    rateLimitSeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    rateLimitMode: import("@deepseek-ai/schemastery").default<"queue" | "error", "queue" | "error", "volatile-defined">;
    actionDelaySeconds: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
    actionDelayJitterMs: import("@deepseek-ai/schemastery").default<number, number, "volatile-defined">;
  }>>, "plain">;
  private readonly configSource;
  private config;
  private readonly configListeners;
  private readonly soul;
  private domain;
  private store;
  private client;
  private boundAgent;
  private autoBound;
  private bindingTask;
  private bindingGeneration;
  private pendingNoticeCount;
  /** Whether at least one pending notice came from a wake-eligible event (or startup unread). */
  private pendingWakeEligible;
  private noticeTimer;
  private noticing;
  private stopping;
  private readonly sleepWaiters;
  private readonly pendingInjected;
  private readonly limiter;
  private readonly recentMessages;
  /** Active mention windows keyed by `${chatId}:${senderUserId}`, valued by expiry epoch ms. */
  private readonly mentionWindows;
  private lastNoTargetNotice;
  /**
   * @param ctx Cordis context providing agents and domain storage.
   * @param config Loader volatile configuration references, or plain values.
   */
  constructor(ctx: Context, config?: ConfigInput);
  /** Open durable unread state, wire agent lifecycle events, and start OneBot. */
  protected [Service.init](): Promise<void>;
  /** Maximum seconds the preset's sleep tool accepts; zero means the tool is omitted. */
  get maxSleepSeconds(): number;
  /**
   * Observe accepted volatile configuration updates. The preset uses this to
   * add or remove its scoped sleep tool without remounting.
   * @param listener Called after the runtime has adopted a valid new configuration.
   * @returns Disposer that stops observing.
   */
  onConfigChange(listener: () => void): () => void;
  /**
   * Reload the cached SOUL.md body for one Agent from its Session working directory.
   * Missing or empty files clear the soul; oversized or unreadable files keep the
   * last known good body. The returned promise never rejects.
   * @param agent Agent whose character soul is refreshed.
   * @returns Fulfillment after the cache has been updated.
   */
  refreshSoul(agent: Agent): Promise<void>;
  /**
   * Read the cached SOUL.md body for one Agent without filesystem I/O.
   * @param agent Agent whose soul is requested.
   * @returns Cached non-empty body, or undefined when no soul is active.
   */
  soulText(agent: Agent): string | undefined;
  /**
   * Whether a conversation key is currently allowed by the configured whitelist.
   * Empty whitelists deny all targets; groups and private chats are independent.
   * @param chatId Candidate group key (`g-...`) or user id (`u-...`).
   * @returns True only for a valid, whitelisted target.
   */
  isTargetAllowed(chatId: ChatId): boolean;
  /**
   * Whether an Agent is the single currently bound brain.
   * @param agent Candidate Agent, possibly undefined for calls outside a Session.
   * @returns True only when the identity equals the currently bound Agent.
   */
  isBoundAgent(agent: Agent | undefined): boolean;
  /**
   * Count unread events globally or in one whitelisted conversation.
   * @param chatId Optional validated conversation id.
   * @returns Current unread count.
   * @throws OneBrainError `TARGET_NOT_WHITELISTED` for a disallowed target.
   */
  unreadCount(chatId?: ChatId): number;
  /** List whitelisted conversations that currently have at least one unread event. */
  unreadChatIds(): ChatId[];
  /**
   * Read and clear unread events from one whitelisted conversation.
   * @param chatId Conversation id.
   * @param limit Positive item cap, or `0` for all unread events.
   * @returns Removed events in arrival order, with `quoted_text` when cached.
   * @throws OneBrainError `TARGET_NOT_WHITELISTED` for a disallowed target.
   */
  readUnread(chatId: ChatId, limit?: number): Promise<UnreadEventItem[]>;
  /**
   * Validate and send one semantic text message over the active OneBot connection.
   * Validation and whitelist checks happen before the global limiter and delay.
   * @param chatId Validated conversation id.
   * @param content Semantic text, optional reply target, and numeric mentions.
   * @param signal Optional tool-call cancellation signal.
   * @returns The platform message id when OneBot returned one.
   */
  sendMessage(chatId: ChatId, content: OutgoingMessageContent, signal?: AbortSignal): Promise<SendMessageResult>;
  /**
   * Put the character to sleep for the requested duration. Sleep is literal
   * rest, not a polling wait: existing unread messages end it immediately, and
   * an incoming message wakes the sleeper early. Nothing runs in the background.
   * @param seconds Positive sleep duration in seconds.
   * @param signal Tool-call cancellation signal.
   * @returns Why sleep ended and the total unread count at that moment.
   */
  sleep(seconds: number, signal: AbortSignal): Promise<SleepOutcome>;
  /**
   * Accept one inbound OneBot event, persist it, wake eligible sleepers, and notify the brain.
   * Disallowed targets are discarded before storage, caches, windows, or notices.
   * @param event Parsed OneBot message or poke event.
   */
  receiveEvent(event: IncomingOneBotEvent): Promise<void>;
  /**
   * Backward-compatible alias for {@link receiveEvent}.
   * @param event Parsed OneBot message or poke event.
   */
  receiveMessage(event: IncomingOneBotEvent): Promise<void>;
  /** Create and start an OneBot client from the current validated configuration. */
  private startClient;
  /**
   * Adopt a committed volatile configuration update. A changed connection is
   * restarted with the new URL/token policy, a changed Session binding is
   * cleared for rediscovery, and listeners synchronize dependent registrations
   * such as the preset's sleep tool.
   */
  private applyVolatileUpdate;
  /** Stop timers, sockets, sleepers, and the storage domain. */
  private stop;
  /** Require an initialized, non-stopping runtime for tool-facing operations. */
  private assertStarted;
  /** Require a whitelisted conversation target for tool-facing operations. */
  private assertTargetAllowed;
  /** Discard persisted unread events whose target is no longer whitelisted. */
  private purgeDisallowed;
  /** Remember one message's text for best-effort quoted-message previews. */
  private cacheMessage;
  /** Open or refresh the mention wake window for a group message that mentions self. */
  private updateMentionWindow;
  /** Drop expired mention windows. */
  private pruneMentionWindows;
  /** Whether a still-active mention window exists for one group sender. */
  private isMentionWindowActive;
  /** Decide whether one accepted event is allowed to wake an idle or sleeping brain. */
  private isWakeEligible;
  /** Whether pending notices can currently be delivered to a bound or resolvable brain. */
  private hasDeliverablePending;
  /** Whether one resolved Agent should receive the pending notice batch now. */
  private canDeliverTo;
  /** Bind a newly created matching Agent only when it is the currently targeted Session. */
  private onAgentCreated;
  /** Release the active binding after its Agent is disposed. */
  private onAgentDisposed;
  /** Whether an Agent was composed with the single-brain-chat preset. */
  private isOneBrainAgent;
  /**
   * Resolve the one Agent that receives new-event notices. An explicit
   * Session ID takes precedence over workspace. With no Session ID, a Session
   * created in the chosen (or default) Workspace is bound and persisted on
   * first use. Concurrent callers share one creation/binding attempt.
   */
  private resolveBrainAgent;
  /**
   * Resolve the Session working directory whose root supplies SOUL.md. The
   * workingDirectory service is authoritative when present; the Session header's
   * original cwd is the fallback.
   * @param agent Agent whose Session directory is requested.
   * @returns Working directory, or undefined when none is recorded.
   */
  private resolveSoulDirectory;
  /** Resolve the configured Session, the auto-bound Session, or create a new binding. */
  private resolveBrainAgentOnce;
  /**
   * Create one new single-brain Session in the configured Workspace (or the
   * default/fallback Workspace), bind it, and write its Session ID back into
   * the plugin configuration through the Host settings service.
   */
  private createAndBindSession;
  /**
   * Resolve the Workspace used when neither Session ID nor workspace is set:
   * DSH's initialized/first-use default Workspace when available, otherwise
   * the first registered Workspace. `undefined` lets SessionController use
   * its own default creation location.
   */
  private resolveDefaultWorkspaceId;
  /** Persist an auto-created Session ID so later activations reuse the binding. */
  private persistSessionId;
  /** Resume or resolve one Session through the host SessionController. */
  private resumeSession;
  /** Throttle repeated no-target diagnostics produced by retry loops. */
  private noteNoTarget;
  /** Schedule one coalesced notice drain. */
  private scheduleNotice;
  /** Deliver the current pending count to a running Agent by injection or to an idle one by follow-up. */
  private drainNotices;
  /**
   * Deliver a count notice: inject into a running Agent for the next step, or
   * follow up to wake an idle/cold Agent. An injected item that loses its
   * driver race is removed and re-delivered as a follow-up.
   */
  private deliverNotice;
  /** Ensure an injected notice still wakes an Agent that became idle before claiming it. */
  private rescueInjected;
  /** Re-check every injected notice belonging to an Agent that just became idle. */
  private rescueInjectedFor;
}
//#endregion
export { ResolvedConfig as a, SendMessageResult as c, ConfigValues as i, SleepOutcome as l, ConfigInput as n, ChatId as o, ConfigSchema as r, OutgoingMessageContent as s, OneBrainChatService as t, UnreadEventItem as u };
//# sourceMappingURL=service-DQazkJsB.d.ts.map