import { a as JsonValue, c as ToolCallBlock, d as UserMessage, f as ToolCallId, h as Scoped, l as ToolSchema, m as ScopeKey, n as Agent, o as ContentBlock, p as Branded, t as PromptSectionOrderName } from "./index-BB-gnOQ1.js";
import { c as SendMessageResult, l as SleepOutcome, o as ChatId, s as OutgoingMessageContent, u as UnreadEventItem } from "./service-DQazkJsB.js";
import { Context, Service } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";

//#region node_modules/@deepseek-ai/dsh-tools/lib/types/json-schema.d.ts
/** Scalar JSON values supported by `enum` and `const`. */
type JsonSchemaScalar = string | number | boolean | null;
/** Single-type keywords accepted by the enforced subset. */
type JsonSchemaType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
/**
 * One raw JSON Schema node in the enforced subset. The optional fields express
 * the external wire schema; {@link assertSupportedJsonSchema} rejects invalid
 * combinations before a caller treats the node as trusted.
 */
interface JsonSchemaNode {
  /** Omit with no constraints for any JSON value, or use `oneOf`. */
  type?: JsonSchemaType;
  /** Exactly one branch must validate; at least two branches are required. */
  oneOf?: JsonSchemaNode[];
  /** Nested property schemas (`type: 'object'` only). */
  properties?: Record<string, JsonSchemaNode>;
  /** Required property names; each must appear in `properties`. */
  required?: string[];
  /** `false` rejects undeclared keys; absent/`true` follows JSON Schema's open default. */
  additionalProperties?: boolean;
  /** Item schema (`type: 'array'` only); absent accepts any JSON item. */
  items?: JsonSchemaNode;
  /** Allowed values for a scalar node. */
  enum?: JsonSchemaScalar[];
  /** The single allowed value for a scalar node. */
  const?: JsonSchemaScalar;
  /** Annotation, ignored for validation. */
  description?: string;
  /** Annotation, ignored for validation. */
  title?: string;
  /** Annotation, ignored for validation but required to be lossless JSON. */
  default?: JsonValue;
  /** Annotation, ignored for validation but required to be lossless JSON. */
  examples?: JsonValue;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/types/presentation.d.ts
/**
 * Category of a tool call, used by a UI to pick an icon or treatment. The
 * provider-neutral vocabulary lets tools describe themselves without depending
 * on a particular client; `other` is the default.
 */
type ToolCallKind = 'read' | 'edit' | 'delete' | 'move' | 'search' | 'execute' | 'fetch' | 'other';
/**
 * A file location a tool reads or modifies, so a capable UI can "follow along" —
 * highlight or jump to the file (and line) as the tool runs. `path` is what the
 * tool operated on (the model-facing path); `line` is an optional 1-based line
 * to focus (e.g. a read's offset).
 */
interface FileLocation {
  path: string;
  line?: number;
}
/**
 * A single-file change a tool is about to make, for a UI that renders inline
 * diffs. `oldText` is `null` for a new-file create (nothing to diff against);
 * an overwrite also uses `null`, because a call-time presenter has no access to
 * the file's prior content.
 */
interface FileDiff {
  path: string;
  /** Prior content, or `null` for a new file / an overwrite (no prior content available at call time). */
  oldText: string | null;
  /** Content after the change. */
  newText: string;
}
/**
 * Provider-neutral pending-call presentation. Tools declare one tagged intent;
 * UI bridges map it without special-casing tool names.
 */
type ToolCallView = GenericCallView | TerminalCallView | DiffCallView;
/**
 * The default card: a titled tool-call row with an optional category icon, a
 * salient raw input, extra content blocks, and follow-along file locations. Any
 * tool whose call is not a terminal or a diff uses this.
 */
interface GenericCallView {
  card: 'generic';
  /**
   * Human-readable, always-visible label describing what THIS call does. Keep it
   * short — a UI shows it as a card header / log line.
   */
  title: string;
  /** Category for icon/treatment; defaults to `other` when omitted. */
  kind?: ToolCallKind;
  /**
   * The salient input to show in a detail/expanded view (e.g. a background
   * job id). Omit to show nothing; a string renders as-is, an object as pretty
   * JSON. NOT the full raw args object unless that is genuinely what a reader wants.
   */
  rawInput?: unknown;
  /**
   * UI-facing content blocks to show on the pending call alongside the title.
   * Omit to show none. A UI maps these to its own content blocks.
   */
  content?: ContentBlock[];
  /** Files this call reads/modifies, for editor follow-along. Omit for a call that touches no file. */
  locations?: FileLocation[];
}
/**
 * A call that IS a shell command running in a working directory: a capable UI
 * renders it as a terminal card (cwd-headed, with the command as the title and
 * live/afterward output from the {@link TerminalResultView}); an incapable UI
 * falls back to a generic card whose body is the fenced command output. Set by a
 * tool whose call is a foreground command (e.g. `bash`).
 */
interface TerminalCallView {
  card: 'terminal';
  /** The command, shown as the terminal card's title / header line. */
  title: string;
  /**
   * A human-readable one-line summary of what the command does, rendered ABOVE
   * the terminal card (the card itself has no description slot). Omit for none.
   */
  description?: string;
  /**
   * Working directory the command runs in, shown as the terminal header. An
   * ABSOLUTE path is used as-is; a RELATIVE path is resolved by the UI bridge
   * against the session workspace (the pure presenter can't see the session cwd).
   * Omit entirely to let the bridge use the session workspace.
   */
  cwd?: string;
}
/**
 * A call that creates or modifies files, rendered as an inline diff card by a
 * capable UI. Set by a tool whose call writes/edits a file (e.g. `write`,
 * `edit`). The diffs are derived from the call ARGUMENTS (a create's `oldText` is
 * `null`); the tool emits a separate {@link DiffResultView} after `execute` — the
 * applied change (an edit/overwrite hunk with context, or a whole-file diff for a
 * create).
 */
interface DiffCallView {
  card: 'diff';
  /** Card header (e.g. `Write foo.txt`). */
  title: string;
  /** One entry per file the call changes. */
  diffs: FileDiff[];
  /** Files this call modifies, for editor follow-along (usually the diffs' paths). */
  locations?: FileLocation[];
}
/**
 * One numbered line of a file, the unit a {@link ReadResultView} carries so a
 * capable UI can render a syntax-highlighted, line-numbered code view. `number`
 * is the 1-based line number in the file (a window past `offset` keeps the file's
 * own numbering, not a 1-based re-count); `text` is the line without its trailing
 * newline, already truncated to the read tool's per-line cap.
 */
interface ReadFileLine {
  number: number;
  text: string;
}
/**
 * How a tool wants the COMPLETED call shown — the *result* state, after `execute`
 * returns. A `card`-tagged union mirroring {@link ToolCallView}: a UI switches on
 * `card`. Lets the tool reformat its result for a UI distinctly from the
 * model-facing text it returned from `execute`. Returned by
 * `ToolDefinition.presentResult`; omitting the method keeps the pending
 * title and renders the raw result content.
 */
type ToolResultView = GenericResultView | TerminalResultView | DiffResultView | SearchResultView | ReadResultView | WebResultView;
/**
 * The default completed card: an optional replacement title and reformatted
 * content. Omit a field to keep the pending title / render the raw result content.
 */
interface GenericResultView {
  card: 'generic';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /**
   * UI-facing result content (harness {@link ContentBlock}s), reformatted from
   * the model-facing result. Omit to let the UI render the raw result content.
   */
  content?: ContentBlock[];
}
/**
 * The completed state of a {@link TerminalCallView}: the captured output and exit
 * status. A capable UI renders `output` in the terminal card and shows an
 * exit-status pill; an incapable UI gets a fenced ```console fallback the BRIDGE
 * derives from `output` (the tool does not double-encode it).
 */
interface TerminalResultView {
  card: 'terminal';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /** Captured command output (stdout+stderr as the tool chooses to combine them). */
  output?: string;
  /**
   * Process exit code, when the run ended by exiting (not a signal). Lets a
   * capable UI show an exit-status pill. Omit when killed by a signal or unknown.
   */
  exitCode?: number;
  /** Signal name that killed the process (e.g. `SIGTERM`). Mutually exclusive with `exitCode`. */
  signal?: string;
}
/**
 * A completed file mutation rendered as an inline diff card, the result-time
 * analogue of {@link DiffCallView}. Because a completed UI update replaces the
 * pending card content, mutation tools return this even when it repeats the
 * call-time diff; otherwise raw result text would replace the diff.
 */
interface DiffResultView {
  card: 'diff';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /** The change to show, in file order — applied contextual hunks, or a whole-file diff when there is no before-image. */
  diffs: FileDiff[];
}
/** One matched line inside a {@link SearchFileMatches} group: its 1-based line number and text. */
interface SearchLineMatch {
  /** 1-based line number of the match within its file. */
  lineNumber: number;
  /** The matched line text, as the tool surfaced it (the per-line preview budget already applied). */
  line: string;
}
/** One file's grouped content matches for a {@link SearchMatchesResultView}, in first-seen file order. */
interface SearchFileMatches {
  /** The file the matches belong to (the model-facing display path). */
  path: string;
  /** The file's matched lines, in output order. */
  matches: SearchLineMatch[];
}
/**
 * A completed content search (`grep`) rendered as a search card whose matches are
 * grouped by file, so a capable UI can list each file as an expandable group of
 * its matched lines. `shape: 'matches'` discriminates this variant from the path
 * variant ({@link SearchPathsResultView}) within {@link SearchResultView}. The
 * discriminant is `shape`, not `kind`, so it never collides with the
 * {@link ToolCallKind} `kind` an icon-picking bridge reads off a call view.
 */
interface SearchMatchesResultView {
  card: 'search';
  shape: 'matches';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /** Matched lines grouped by file, in first-seen file order. */
  files: SearchFileMatches[];
  /**
   * Whether the tool capped the inline result: `files` carries only the retained
   * matches, not every match the search found. A UI shows a capped indicator so it
   * never presents a partial group as complete.
   */
  truncated: boolean;
  /** Total matches the search found before capping (equals the retained count when not `truncated`). */
  total: number;
}
/**
 * A completed path search (`glob`) rendered as a search card whose result is a flat
 * path list. `shape: 'paths'` discriminates this variant from the grouped-matches
 * variant ({@link SearchMatchesResultView}) within {@link SearchResultView}.
 */
interface SearchPathsResultView {
  card: 'search';
  shape: 'paths';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /** The discovered paths, in the tool's result order (the retained page when `truncated`). */
  paths: string[];
  /**
   * Whether the tool capped the inline result: `paths` carries only the retained
   * page, not every path the search found. A UI shows a capped indicator so it
   * never presents a partial list as complete.
   */
  truncated: boolean;
  /** Total paths the search found before capping (equals `paths.length` when not `truncated`). */
  total: number;
}
/**
 * A completed search rendered as a search card, the result-time view a discovery
 * tool (`grep`, `glob`) returns from `presentResult`. One `card: 'search'` view
 * with two `shape`-discriminated variants: grouped-by-file content matches
 * ({@link SearchMatchesResultView}) and a flat path list
 * ({@link SearchPathsResultView}). Both carry a `truncated`/`total` signal so a UI
 * never presents a capped result as complete. The view carries no result text: a
 * UI without a search card falls back to the raw `tool/result` content. There is
 * no call-time analogue: a search call stays a {@link GenericCallView}
 * (`kind: 'search'`) because the pending state has no matches or paths to show —
 * the structured shape exists only after `execute`.
 */
type SearchResultView = SearchMatchesResultView | SearchPathsResultView;
/**
 * A completed file read rendered as a line-numbered, optionally syntax-highlighted
 * code view by a capable UI. Set by a tool whose call reads file text (e.g.
 * `read`); the pending state stays a {@link GenericCallView} (`kind: 'read'`)
 * because a call carries no content until `execute` returns. The structured
 * `lines`/`path`/`lang`/`totalLines` fields cannot be reconstructed from the
 * model-facing result text alone, so the read tool projects them through its
 * `output.presentationMeta` (persisted with the session log) and `presentResult`
 * narrows that metadata back into this view on live and replay paths alike. A UI
 * without the read capability falls back to `content` (the model-facing text with
 * its envelope stripped), so this view degrades to the generic text card.
 */
interface ReadResultView {
  card: 'read';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /** The read file's path (the model-facing path; the bridge relativizes it). */
  path: string;
  /**
   * The 1-based first line the window requested, preserved even when `lines` is
   * empty (a byte cap below the first selected line yields an empty window) so a
   * UI knows where the window starts and where a continuation resumes.
   */
  offset: number;
  /** The returned window's lines, in file order, each keeping its file line number. */
  lines: ReadFileLine[];
  /** Exact total line count in the file, so a UI can show a "showing N of M" affordance. */
  totalLines: number;
  /**
   * A syntax-highlighting language hint derived from the file extension (e.g.
   * `ts`, `py`), or omitted when the extension maps to no known language so a UI
   * renders the lines as plain text.
   */
  lang?: string;
  /**
   * The model-facing result content with its envelope stripped, for a UI without
   * the read capability. Omit to let such a UI render the raw result content.
   */
  content?: ContentBlock[];
}
/**
 * One citeable source in a completed {@link WebSearchResultView}, the faithful
 * projection of one web-search source. The presentation projection of `dsh-web`'s
 * `WebSearchSource`: that Service Definition type is authoritative (core cannot depend
 * on the web Service Definition, so the two are declared separately and MUST evolve together).
 * A web tool projects this shape through `output.presentationMeta` because the
 * render text cannot losslessly carry it (see the web-result-card Agent Note); its
 * `presentResult` reads it back.
 */
interface WebSource {
  /** The source URL. */
  url: string;
  /** The source title, when the provider returned one. */
  title?: string;
  /** A short excerpt or summary, when the provider returned one. */
  snippet?: string;
  /** Publication/crawl timestamp as a provider-supplied ISO-8601 string, when present. */
  publishedAt?: string;
}
/**
 * A completed web retrieval rendered as a structured card by a capable UI. Set
 * by a web tool whose call retrieves from the web (`web_search`, `web_fetch`).
 * One `kind`-tagged union carries both shapes because both are web retrieval and
 * a UI renders them with one component family; a UI switches on `kind`. An
 * incapable UI falls back to the raw `tool/result` content (this view carries no
 * `content` copy — see the web-result-card Agent Note). This is the result-time
 * analogue of the `web_search`/`web_fetch` calls' generic call views
 * (`kind: 'search'`/`'fetch'`); those tools keep their generic pending card and
 * add only this completed card.
 *
 * The `kind` field here is this union's own discriminant, NOT a
 * {@link ToolCallKind}: the two values deliberately match the tools' pending
 * `ToolCallKind` (`'search'`/`'fetch'`) so a call and its result read as one
 * category, but a new arm is a union edit plus a consumer branch, not any
 * arbitrary `ToolCallKind` value.
 */
type WebResultView = WebSearchResultView | WebFetchResultView;
/**
 * The completed state of a `web_search` call: the structured sources the model
 * cited, an optional provider answer, and whether the source list was cut to the
 * result cap. A capable UI renders the sources as a citation list; a UI without
 * the `web` capability falls back to the raw `tool/result` content.
 */
interface WebSearchResultView {
  card: 'web';
  kind: 'search';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /** The faithful, structured sources — the field render text cannot losslessly carry. */
  sources: WebSource[];
  /** The provider-generated answer text, when any. */
  answer?: string;
  /** True when the web service cut the source list to honor the result cap. */
  truncated: boolean;
}
/**
 * The completed state of a `web_fetch` call: the fetched URL, its HTTP status,
 * and whether the content was cut. The body itself is already markdown in the
 * raw `tool/result` content, so this card carries only the retrieval summary and
 * a UI without the `web` capability falls back to that content.
 */
interface WebFetchResultView {
  card: 'web';
  kind: 'fetch';
  /** Replacement title for the completed call. Omit to keep the pending-state title. */
  title?: string;
  /** The final URL after allowed redirects. */
  url: string;
  /** HTTP status code of the fetched response. */
  statusCode: number;
  /**
   * True when the provider capped the decoded body, or the output cap or a
   * pre-conversion source cut trimmed the rendered text (the effective
   * truncation the model-facing text also reflects).
   */
  truncated: boolean;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/types/step.d.ts
/**
 * The root entries one model step declares to its model. Calls from that step
 * execute only the exact declared entries; a PTC registry also pins the
 * program bindings it declared for the step. Additions and replacements made
 * while the model responds take effect in the next step; a declared tool that
 * is removed or withdrawn for the Agent fails the step's unstarted calls as
 * `UNKNOWN_TOOL`.
 */
declare class ToolStep {
  readonly agent: Agent;
  private readonly entries;
  private constructor();
  /**
   * Capture the entries a registry offers an Agent now; `ctx.tools` answers from the Agent's selected root.
   * @param tools - registry whose entries the step declares.
   * @param agent - Agent whose model step this is.
   * @returns the captured step.
   * @throws ToolRegistryUnavailableError when `ctx.tools` has no available root for the Agent.
   * @throws ToolCompositionError when the registry offers several definitions under one name.
   */
  static capture(tools: Pick<ToolRegistry, 'getAll'>, agent: Agent): ToolStep;
  /** Declared root entries in declaration order. */
  get declarations(): readonly ToolDefinition[];
  /**
   * Test whether this step declared one exact entry.
   * @param definition - entry resolved by a registry.
   * @returns whether the step declared this definition under its name.
   */
  declares(definition: ToolDefinition): boolean;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/types/contracts.d.ts
declare const toolExecutionTokenBrand: unique symbol;
/** Tool-owned canonical output contract used after the body returns a JSON value. */
interface ToolOutputDefinition {
  /** Raw supported JSON Schema enforced against every successful canonical value. */
  readonly schema: JsonSchemaNode;
  /** Pure projection from validated arguments and value to Native/model content. */
  render(args: unknown, value: JsonValue): ContentBlock[];
  /** Pure replayable presentation projection for native and nested calls. */
  presentationMeta?(args: unknown, value: JsonValue): JsonValue;
}
/**
 * Literal system prompt section that `ctx.tools.register()` registers with a
 * tool and renders only while the viewing scope's registrations resolve the
 * tool's definition. Under the shipped Native and PTC roots that is while the
 * scope can call the tool directly or in programs, so a restriction or a
 * nearer same-name definition hides it. It keeps the prompt text that existing
 * tools had; adding guidance is discouraged, and a new tool puts what the
 * model needs into its description and parameter descriptions
 * ([rationale](../../../../.agents/notes/archived/architecture/2026-11-19-composable-tool-registries.md)).
 */
interface ToolGuidance {
  /**
   * Section name, `tool:<name>` by default. Tools naming the same section
   * share one section and must declare the same guidance; otherwise the
   * latest registration in the nearest registering scope decides it.
   */
  readonly section?: string;
  /** Named section placement. */
  readonly order: PromptSectionOrderName;
  /**
   * Section text, or a provider called with the names of the section's tools
   * whose definitions the viewing scope's registrations resolve, in name order.
   */
  readonly text: string | ((available: readonly string[]) => string);
  /** Notice for Sessions that saw the section once no registration of it remains. */
  readonly retirement?: string;
}
/** A registered tool: its schema plus the execution function. */
interface ToolDefinition extends ToolSchema {
  /** Mandatory canonical output declaration. */
  readonly output: ToolOutputDefinition;
  /**
   * Run one accepted call and return only its canonical lossless-JSON value.
   * Async work must observe or forward `exec.signal` and settle only after its
   * owned work reaches quiescence. The executor preserves caller cancellation
   * through around-dispatch signal replacement and does not abandon this
   * promise, but it cannot hard-kill same-process code.
   * @param args - losslessly snapshotted, frozen model arguments.
   * @param exec - execution identity, cancellation signal, and context deferral.
   * @returns the canonical value declared by `output.schema`.
   */
  execute(args: unknown, exec: ToolRunContext): Promise<unknown>;
  /**
   * Install execution-prepared content before `tools/post-execute` policies.
   * The callback is captured when the call starts and runs once for a
   * normalized outcome entering post-execute. Policy replacements remain
   * authoritative; pipeline failures that bypass post-execute skip projection.
   * @param exec - immutable execution identity and arguments.
   * @param result - normalized result before post-execute policy.
   * @returns replacement content, or undefined to preserve the renderer output.
   */
  projectContent?(exec: Readonly<ToolExecution>, result: Readonly<ToolExecutionResult>): ContentBlock[] | undefined;
  /**
   * Synchronous last-mile transform for model-facing content. The executor
   * snapshots this callback when execution starts and invokes it exactly once
   * for every normalized outcome, including pipeline failures that bypass
   * `tools/post-execute`, immediately before lossless materialization.
   * Returning `undefined` preserves the content; every other result field
   * remains executor-owned. The callback must be total and must not throw.
   * @param exec - immutable execution identity and arguments.
   * @param result - complete normalized outcome before materialization.
   * @returns replacement content, or `undefined` to preserve it.
   */
  finalizeContent?(exec: Readonly<ToolExecution>, result: Readonly<ToolExecutionResult>): ContentBlock[] | undefined;
  /**
   * Cooperative tool-call timeout budget in milliseconds. Omit for no deadline.
   * Enforced by `@deepseek-ai/dsh-tool-call-timeout-policy` (a `tools/execute` wrapper); it
   * is NEVER sent to the model — `projectToolSchema()` keeps only name/description/
   * parameters. Declaring it asserts this tool forwards `exec.signal` to a
   * cooperative implementation that can reach quiescence when the signal aborts.
   */
  timeoutMs?: number;
  /**
   * Existing system prompt guidance that `ctx.tools.register()` shows only
   * while the viewing scope's registrations resolve this definition; not for
   * new tools, which describe themselves in their schema. Registries other
   * than `ctx.tools` ignore it.
   */
  readonly guidance?: ToolGuidance;
  /**
   * How `execute` relates to the machine a call runs on. Omitted: the tool
   * runs only on the local host, and a call that targets another
   * host fails as `HOST_UNSUPPORTED` before policy. `'bound'`:
   * the tool runs on the host each call targets and reads it from
   * `exec.host`. `'explicit'`: the tool takes hosts in its own
   * arguments. `'independent'`: a call takes no target machine, because the
   * tool's effect does not depend on one, such as a planning, question or web
   * tool, or because the tool finds the machine it reads on its own. Calls to
   * `'explicit'` and `'independent'` tools never target a host, so
   * they run under any host selection and their `resolveHost`
   * is not called. The declaration describes `execute`, so a copy that
   * replaces `execute` declares the mode of its own body.
   */
  readonly host?: ToolHostMode;
  /**
   * The definition a host registry derived this entry from, such as
   * a copy it offers on an execution host. A consumer that recognizes
   * its own entry, such as a PTC root's prompt sections, follows this chain.
   */
  readonly origin?: ToolDefinition;
  /**
   * Return the execution target of one call: its host and working
   * directory there. Set by the host registry that offers the entry,
   * not by the tool. Preparation calls it once for a root call, after the
   * arguments are snapshotted, and binds the returned target to the execution
   * before `tools/pre-execute`; a program call inherits its parent's target
   * instead. A throw refuses the call before policy.
   * @param args - snapshotted call arguments.
   * @param exec - the call's identity, Agent, and model step.
   * @returns the target, or undefined for the local host.
   */
  resolveHost?(args: unknown, exec: Readonly<ToolExecutionInput>): ToolHostTarget | undefined;
  /**
   * Pure synchronous classifier for overlap with sibling tool calls. Only
   * `true` opts in; omission, exceptions, non-`true` returns, and invalid
   * `defineTool` arguments are exclusive. This metadata is never model-visible.
   *
   * Opted-in executions must not mutate parent-owned state. Shared state must
   * tolerate concurrent dispatch; recorder races are permitted only when they
   * commute or fail closed. See the
   * [parallel-tool-call Agent Note](../../../../.agents/notes/implemented/feature/2026-07-10-parallel-tool-call-execution.md)
   * for the full contract.
   * @param args - parsed arguments; `defineTool` validates before calling.
   * @returns Whether this call may join a parallel group.
   */
  isConcurrencySafe?(args: unknown): boolean;
  /**
   * Optional: how to present the PENDING state of one call in a UI, derived from
   * the call's `args` (parsed arguments, `unknown` — the tool validates/narrows
   * its own input). Returns a {@link ToolCallView} (a `card`-tagged render intent),
   * or `undefined` (or omit the method) to fall back to a generic presentation
   * (title = tool name, raw args as input). Pure and side-effect-free: a UI may
   * call it during live streaming AND a session-log replay, so it must depend
   * only on `args`.
   */
  presentCall?(args: unknown): ToolCallView | undefined;
  /**
   * Optional: how to present the COMPLETED state, given the same `args` and the
   * durable result projection (`content`, failure state, and optional `meta`). Returns a
   * {@link ToolResultView}, or `undefined` (or omit the method) to keep the
   * pending title and render the raw result content. Pure and side-effect-free
   * for the same replay reason.
   */
  presentResult?(args: unknown, result: ToolResult): ToolResultView | undefined;
}
/** How a tool relates to the machine a call runs on; see {@link ToolDefinition.host}. */
type ToolHostMode = 'bound' | 'explicit' | 'independent';
/** The completed outcome handed to {@link ToolDefinition.presentResult}. */
interface ToolResult {
  /** The final model-facing content (or the rendered error text on failure). */
  content: ContentBlock[];
  /** Whether the call failed. */
  isError: boolean;
  /**
   * The tool-private presentation payload projected by its output declaration.
   * It is persisted on `tool/result` or `tool/ptc-dispatch` for Host presenters
   * and Client renderers to narrow independently. Absent when the tool
   * declared no projector.
   */
  meta?: JsonValue;
}
/**
 * Non-local execution host of a tool call, as named by the registry
 * that offers tools on it. The local host has no id.
 */
type ToolHostId = Branded<'ToolHostId'>;
/** Where one tool call runs: a non-local host and the directory there that relative paths resolve against. */
interface ToolHostTarget {
  readonly id: ToolHostId;
  /** Absolute directory on the host; undefined uses the host's default directory. */
  readonly cwd?: string;
}
/** Opaque call identity that permits correlation without exposing mutable execution state. */
type ToolExecutionToken = symbol & {
  readonly [toolExecutionTokenBrand]: true;
};
/**
 * Parsed input to the shared invocation pipeline. The pipeline
 * adds its own token to form a {@link ToolExecution};
 * callers do not choose that token.
 */
interface ToolExecutionInput {
  readonly callId: ToolCallId;
  /**
   * Root model-requested call owning this execution tree. Callers omit it for
   * a root execution; nested dispatchers propagate the enclosing value.
   */
  readonly rootCallId?: ToolCallId;
  readonly name: string;
  /** Binding-time tool schema for a PTC inner call; frozen by its producer and never logged. */
  readonly schema?: ToolSchema;
  /** Losslessly JSON-serializable parsed arguments (tools validate their own schema). */
  readonly arguments: unknown;
  /** The agent on whose behalf the call runs (set by the agent loop). */
  readonly agent?: Agent;
  /**
   * Model step whose declarations admit this call and its nested program calls.
   * A call outside a model step omits it and resolves the registry's current entries.
   */
  readonly toolStep?: ToolStep;
  /**
   * The enclosing program execution, when one exists. A PTC registry sets this
   * on program calls from that execution, so commit-style observers can wait
   * for the outer program outcome without receiving its live mutable execution.
   * Presence also marks the call as a program call rather than a model-direct
   * call: `ctx.tools.execute()` runs only model-direct calls, and one naming a
   * tool that the selected root offers only inside programs fails as
   * `UNKNOWN_TOOL` before the policy pipeline.
   */
  readonly parent?: ToolCallParent;
  /** Required caller-owned cancellation for this invocation. */
  readonly signal: AbortSignal;
}
/**
 * The program execution a nested call runs under, carried by its
 * {@link ToolExecutionInput.parent}: the token that identifies the enclosing
 * execution, and the target that execution was prepared with, which the nested
 * call inherits. Undefined `host` means the enclosing call runs on this
 * machine, so the nested call stays here.
 */
interface ToolCallParent {
  /** Opaque identity of the enclosing execution, for correlation only. */
  readonly token: ToolExecutionToken;
  /** Target the enclosing execution was prepared with; undefined for the local host. */
  readonly host: ToolHostTarget | undefined;
}
/**
 * One pending tool call inside the executor pipeline. Parsed arguments cross
 * one lossless-JSON materialization boundary before policy and are deep-frozen;
 * call identity, the caller signal, and the executor-assigned {@link token} are
 * readonly. The executor freezes the complete object before `tools/result`
 * observers run.
 */
interface ToolExecution extends ToolExecutionInput {
  /** Root model-requested call, resolved for every root and nested execution. */
  readonly rootCallId: ToolCallId;
  /** Executor-assigned identity shared with nested calls only as their opaque `parent` token. */
  readonly token: ToolExecutionToken;
  /**
   * The definition the registry resolved for this call, captured before policy
   * runs. Absent when no visible definition has the name or when the call's
   * model step declared a different definition; that call fails as
   * `UNKNOWN_TOOL`. Dispatch runs exactly this definition: when the registry
   * no longer offers it as dispatch starts, the call fails as `UNKNOWN_TOOL`.
   */
  readonly definition?: ToolDefinition;
  /**
   * Target this call runs on; undefined for the local host. Fixed
   * before `tools/pre-execute`, so policy, approval, the tool body, and result
   * observers read the same value.
   */
  readonly host?: ToolHostTarget;
}
/**
 * Around-dispatch view of a {@link ToolExecution}. A `tools/execute` wrapper
 * may replace the signal for its delegated lifetime, but it cannot remove it.
 * The executor fuses every replacement with the captured caller signal.
 */
interface ToolDispatchExecution extends Omit<ToolExecution, 'signal'> {
  /** Cancellation signal visible to the next wrapper or tool body. */
  signal: AbortSignal;
}
/**
 * Runtime context handed to a tool implementation after the executor has
 * accepted a {@link ToolExecution}. {@link deferContext} attaches context to
 * this execution's own result — a composite tool ferries nested-dispatch
 * context back to the outer result, and a leaf tool may mint a fresh
 * plugin-sourced instruction; the loop appends it only after the
 * `tool/result`.
 */
interface ToolRunContext extends ToolExecution {
  /**
   * Defer one context — typically a nested-dispatch context ferried by a
   * composite tool, or a fresh plugin-sourced instruction — until this tool's
   * final result reaches the agent loop. Contexts retain their individual
   * source and metadata and are emitted in call order.
   */
  deferContext(context: UserMessage): void;
  /**
   * Mark a successful final result as terminal for the current agent turn.
   * The marker rides this execution's own result (`concludesTurn` exists only
   * on {@link ToolExecutionSuccess}); a composite that dispatches nested
   * calls forwards it from the nested result, exactly like
   * `additionalContexts`, so only an authoritative nested success can
   * conclude the enclosing run.
   */
  concludeTurn(): void;
}
/** Structured error metadata for a failed tool call (alongside the model-facing text). */
interface ToolErrorInfo {
  name: string;
  code: string;
  /** Optional raw user-facing detail; durable projections preserve it but model-facing content does not include it. */
  reason?: string;
}
/** Canonical failure detail; internal routing information remains optional. */
interface ToolFailure {
  /** Human-readable failure message without the Native `Error: ` envelope. */
  message: string;
  /** Internal error class/code used by policy and durable diagnostics. */
  info?: ToolErrorInfo;
}
/** Successful canonical tool execution, including its Native/model projection. */
interface ToolExecutionSuccess {
  readonly isError: false;
  /** Execution-local canonical value; deliberately omitted from durable events. */
  readonly value: JsonValue;
  readonly content: ContentBlock[];
  readonly error?: never;
  readonly meta?: JsonValue;
  readonly additionalContexts?: UserMessage[];
  /** The agent loop stops after committing this successful result batch. */
  readonly concludesTurn?: true;
}
/** Failed canonical tool execution; failures never carry a successful value. */
interface ToolExecutionFailure {
  readonly isError: true;
  readonly error: ToolFailure;
  readonly value?: never;
  readonly content: ContentBlock[];
  readonly meta?: JsonValue;
  readonly additionalContexts?: UserMessage[];
  readonly concludesTurn?: never;
}
/** The discriminated, execution-local outcome of one tool call. */
type ToolExecutionResult = ToolExecutionSuccess | ToolExecutionFailure;
/**
 * Pre-dispatch decision. `allow` runs the call; `deny` materializes its
 * model-facing reason and optional structured error identity; `cancel` selects
 * the canonical cancellation result without presenting a policy denial; `ask`
 * runs only after an approval service returns `allowed-once` and otherwise
 * denies; its `reason` is the audited approval reason and its optional
 * `displayReason` is the localized prompt text. Input rewriting is excluded because arguments are already logged and
 * presented.
 */
type PreToolDecision = {
  kind: 'allow';
} | {
  kind: 'deny';
  reason: string;
  info?: ToolErrorInfo;
} | {
  kind: 'cancel';
} | {
  kind: 'ask';
  reason?: string;
  displayReason?: {
    readonly en: string;
    readonly [locale: string]: string;
  };
};
/**
 * Post-dispatch decision: accept, replace one projection, attach context for the
 * next request, or block by turning corrective feedback into an error result
 * whose optional `info` is its structured error identity.
 */
type PostToolDecision = {
  kind: 'accept';
  content?: ContentBlock[];
  value?: never;
  additionalContexts?: UserMessage[];
} | {
  kind: 'accept';
  value: JsonValue;
  content?: never;
  additionalContexts?: UserMessage[];
} | {
  kind: 'block';
  feedback: ContentBlock[];
  info?: ToolErrorInfo;
  additionalContexts?: UserMessage[];
};
/**
 * Per-scope filter over inherited tools: global and ancestor registrations,
 * including entries an ancestor includes from another registry. Restrictions
 * intersect and do not affect the restricting scope's own contributions.
 */
interface ToolRestriction {
  /** Inherited tool names that stay visible; every other inherited tool is removed. */
  readonly allow?: readonly string[];
  /** Inherited tool names removed from visibility; a name nothing offers is accepted. */
  readonly deny?: readonly string[];
}
/**
 * A monotonic execution guard evaluated after every `tools/pre-execute`
 * listener and before the tool body. Returning a reason denies the call;
 * returning `undefined` leaves it unchanged. Because guards have no allow
 * result, listener ordering cannot turn a denial back into permission.
 * @param execution - the identity-protected call after extensible pre-execute policy completed.
 * @returns a final denial reason, a denial with structured error identity, or `undefined` to leave the call allowed.
 */
type ToolGuard = (execution: Readonly<ToolExecution>) => string | ToolGuardDenial | undefined;
/** A guard denial: the model-facing reason and optional structured error identity recorded on the result. */
interface ToolGuardDenial {
  /** Model-facing reason rendered as the failed call's content. */
  readonly reason: string;
  /** Structured error identity persisted beside the reason. */
  readonly info?: ToolErrorInfo;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/types/registry.d.ts
/**
 * A set of directly callable entries. Native registries expose their tools as
 * entries; a PTC registry exposes one program entry and calls its other tools
 * from programs. Registrations and inclusions return their exact disposers.
 * `ctx.tools.execute()` runs the entries of the selected root, so a registry
 * owns no batch execution of its entries.
 */
interface ToolRegistry {
  /**
   * Add one tool. A registry without scopes ignores the caller's scope.
   * @param tool - validated definition; duplicate names in the same place fail.
   * @returns the disposer that removes exactly this registration.
   */
  register(tool: ToolDefinition): () => void;
  /**
   * Read another registry's entries at every query. The source keeps ownership
   * of its definitions; its later additions and removals appear in the next query.
   * @param registry - source whose `get()` and `getAll()` entries this registry includes.
   * @returns the disposer that removes exactly this inclusion.
   */
  include(registry: Pick<ToolRegistry, 'get' | 'getAll'>): () => void;
  /**
   * Resolve one entry as a scope sees it.
   * @param name - entry name.
   * @param scope - viewing Agent or preset; omission selects the unscoped view.
   * @returns the entry, or undefined when the scope has none with that name.
   * @throws ToolCompositionError when the deciding scope has several candidates for the name or an inclusion cycles.
   */
  get(name: string, scope?: ScopeKey): ToolDefinition | undefined;
  /**
   * List the entries a scope sees. A registry lists every definition of a name
   * that has several, so a registry that includes it decides that name in its
   * own place. `get()` throws for such a name; `ctx.tools.getAll()` resolves
   * its root's listing and throws when a name still has several.
   * @param scope - viewing Agent or preset; omission selects the unscoped view.
   * @returns entries in registration order.
   * @throws ToolCompositionError when an inclusion cycles, or, for `ctx.tools`, when a name has several definitions.
   */
  getAll(scope?: ScopeKey): readonly ToolDefinition[];
}
/** Raw model calls, with optional Agent ownership and model-step logging. */
interface ToolBatchInput {
  readonly calls: readonly ToolCallBlock[];
  readonly signal: AbortSignal;
  /**
   * Positive integer limiting how many concurrency-safe calls of this batch run
   * at once; program call limits remain separate. Undefined allows
   * `DEFAULT_MAX_PARALLEL_TOOL_CALLS` from `@deepseek-ai/dsh-tools/pipeline`.
   */
  readonly maxParallelToolCalls?: number;
  /**
   * Owning Agent supplies scoped tools and execution context, including outside a turn.
   * Undefined for standalone calls outside an Agent, such as a service invocation.
   */
  readonly agent?: Agent;
  /**
   * Model step whose declarations admit the calls, including program calls.
   * A call whose current entry differs from the declared one fails as `UNKNOWN_TOOL`.
   * Undefined resolves the root's current entries.
   */
  readonly toolStep?: ToolStep;
  /**
   * Committed model step receiving root call/result events; requires `agent`.
   * Undefined when `agent` is absent or for calls outside a model response, such
   * as session initialization hooks. Without `log`, root call/result events are
   * omitted while `agent`, when provided, still supplies scope and execution context.
   */
  readonly log?: {
    readonly turn: number;
    readonly step: number;
  };
}
/** One settled result correlated with its original model call. */
interface ToolCallResult {
  readonly callId: ToolCallId;
  readonly result: ToolExecutionResult;
}
/** Model-ordered outcomes and context accepted for the next step. */
interface ToolBatchResult {
  readonly results: readonly ToolCallResult[];
  readonly additionalContexts: readonly UserMessage[];
  readonly concluded: boolean;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/types/events.d.ts
declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * Allow, deny, cancel, or ask before dispatch. `next()` delegates to allow;
     * `cancel` selects the canonical pre-dispatch cancellation result, and missing
     * approval support turns `ask` into denial. Async gates must observe
     * `exec.signal`; the registry rechecks cancellation after they settle but
     * never abandons their promise.
     * Scope-filtered dispatch (`@deepseek-ai/dsh-scope`): agent-scoped listeners receive only that agent's calls.
     * @param exec - the pending call (name, parsed arguments, caller agent).
     * @mode waterfall
     */
    'tools/pre-execute'(this: Scoped<ToolsService>, exec: ToolExecution, next: () => Promise<PreToolDecision>): Promise<PreToolDecision>;
    /**
     * Around-dispatch waterfall for timeout, retry, or metrics. `next()` returns
     * a normalized result; wrappers may change only `exec.signal`, while call
     * identity remains immutable. The registry re-fuses the original caller
     * signal before the body, so replacement cannot detach caller cancellation;
     * wrappers must still restore their signal and reach quiescence.
     * Scope-filtered dispatch (`@deepseek-ai/dsh-scope`): agent-scoped listeners receive only that agent's calls.
     * @param exec - the allowed call about to dispatch (name, parsed arguments, caller agent, signal).
     * @mode waterfall
     */
    'tools/execute'(this: Scoped<ToolsService>, exec: ToolDispatchExecution, next: () => Promise<ToolExecutionResult>): Promise<ToolExecutionResult>;
    /**
     * Accept, replace, enrich, or block a normalized dispatch result. `next()`
     * accepts it unchanged; thrown tools still reach this waterfall as errors. Async
     * listeners must observe `exec.signal`; after they settle, caller
     * cancellation replaces only a successful accepted outcome with the code
     * selected by whether the tool body was invoked.
     * Scope-filtered dispatch (`@deepseek-ai/dsh-scope`): agent-scoped listeners receive only that agent's calls.
     * @param exec - the call that just ran (name, parsed arguments, caller agent).
     * @param result - the dispatch outcome a listener may accept, replace, or block.
     * @mode waterfall
     */
    'tools/post-execute'(this: Scoped<ToolsService>, exec: ToolExecution, result: Readonly<ToolExecutionResult>, next: () => Promise<PostToolDecision>): Promise<PostToolDecision>;
    /**
     * Observe the frozen, lossless-JSON final outcome. Listener failures are contained.
     * Scope-filtered dispatch (`@deepseek-ai/dsh-scope`): keyed by `exec.agent`.
     * @param exec - the execution object that traversed the pipeline.
     * @param result - a deep-frozen snapshot of the final returned result.
     * @mode emit
     */
    'tools/result'(this: Scoped<ToolsService>, exec: Readonly<ToolExecution>, result: Readonly<ToolExecutionResult>): undefined;
    /**
     * A tool was registered or unregistered, a registry inclusion changed, a
     * scoped restriction changed, or a root registry was selected or unloaded.
     * Entries an included registry adds or removes later do not emit this
     * event. When `ctx.tools` emits it for a registration, inclusion,
     * restriction, or root selection, every listener runs; the listener
     * failures are rethrown together as an `AggregateError`, which fails that
     * contribution, undoes it, and emits this event again; a removal is not
     * undone. Another producer may handle a listener failure differently,
     * for example by logging it. Unfiltered
     * registry notification: scoped listeners receive changes from every scope
     * because a global contribution can affect every agent's next assembly.
     * @mode emit
     */
    'tools/change'(): void;
  }
} //# sourceMappingURL=events.d.ts.map
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/types/index.d.ts
declare module '@deepseek-ai/dsh-system-prompt' {
  interface AssembleContext {
    /** Model step whose declared entries the assembly lists; absent when inspecting the root's current entries. */
    toolStep?: ToolStep;
  }
}
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** Tool availability changes supplied by the tool registry. */
    'tool-registry': {
      kind: 'tool-registry';
    };
  }
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    tools: ToolsService;
  }
}
/**
 * `ctx.tools`: routes scoped tool contributions to the root registry each
 * scope selects, answers lookups and dispatch from that root, and applies
 * scoped restrictions and guards. A root receives the registrations its
 * scope sees when it is selected; a native root offers them as model
 * entries, and a PTC root binds them in programs.
 */
declare class ToolsService extends Service implements ToolRegistry {
  static inject: string[];
  static Config: z<Schemastery.ObjectS<NoInfer<{
    mode: z<never, never, "plain">;
    maxParallelSubCalls: z<never, never, "plain">;
  }>>, Schemastery.ObjectT<NoInfer<{
    mode: z<never, never, "plain">;
    maxParallelSubCalls: z<never, never, "plain">;
  }>>, "plain">;
  /** Emit `tools/change` from this service's own context, which outlives a caller that unloads. */
  private readonly notifyChange;
  private readonly layers;
  /** Root selections by scope key; ended scopes release theirs, while an unloaded selection stays recorded. */
  private readonly roots;
  /** The `roots` key of the unscoped selection, which serves every scope without its own. */
  private readonly unscoped;
  /** Host registries by scope key, keyed like `roots`. */
  private readonly hosts;
  private readonly guards;
  private viewing;
  /** Whether `ctx.tools` is calling into a root, which must not read `ctx.tools`. */
  private callingRoot;
  /** Roots that already include the registrations, which serve every scope that selects them. */
  private readonly includedRoots;
  /** Registered tools with guidance by section name; their registrations render the shared section. */
  private readonly guidanceTools;
  /** The registrations each scope sees, which every selected root includes. */
  private readonly registrations;
  constructor(ctx: Context);
  /**
   * Register in the calling scope. The tool reaches the root the scope
   * selects and the roots its descendant scopes select: a native root offers
   * it as an entry, a PTC root binds it in programs. Nearer scopes shadow
   * farther ones; duplicates within one scope, a name an inclusion in the
   * scope already offers, and the reserved `run_code` name fail. A tool's
   * `guidance` registers its system prompt section in the same effect; the
   * section renders while the viewing scope's registrations resolve the tool.
   * @param tool - tool schema, execution, and optional finalization, presentation, or guidance.
   * @returns the exact disposer that unregisters the tool and its guidance.
   * @throws ToolCompositionError when the scope's inclusions already offer another definition with the name.
   */
  register(tool: ToolDefinition): () => void;
  /**
   * Render a guidance section for the viewing scope.
   * @param tools - the tools that share the section.
   * @param guidance - guidance of the registration the system prompt renders.
   * @param context - the assembly context, whose scope views the tools.
   * @returns the section text, or empty text when the scope's registrations resolve none of the tools.
   * @throws ToolCompositionError when the deciding scope offers several definitions under one of the names.
   */
  private guidanceText;
  /**
   * Include another registry's entries in the calling scope; they reach roots
   * as registrations do. Each query reads the source for the viewing scope.
   * Descendant scopes inherit the entries, so their restrictions apply; the
   * including scope's own restrictions do not.
   * @param registry - source that keeps ownership of its definitions.
   * @returns the exact disposer that removes this inclusion.
   * @throws ToolCompositionError when the scope already offers another definition under one of the source's names,
   * when the source itself offers several definitions under one of them, or when the source includes this service.
   */
  include(registry: Pick<ToolRegistry, 'get' | 'getAll'>): () => void;
  /**
   * The calling scope's existing layer; the global layer for an unscoped context.
   * Conflicts are checked against every name a contribution can offer, before it
   * publishes, so a conflicting plugin fails at load. Later changes inside an
   * included registry fail the queries that reach them.
   */
  private ownLayer;
  /**
   * Run one read of contributions, rejecting a read that re-enters through an inclusion.
   * @param read - lookup over this service's layers and their inclusions.
   * @returns the lookup result.
   * @throws ToolCompositionError when an included registry reads this service again.
   */
  private read;
  /**
   * Restrict inherited tools for the calling scope. Restrictions intersect;
   * the scope's own registrations and inclusions stay visible. `allow` names
   * must be ones an inherited registration or inclusion can offer; an
   * inclusion contributes its unscoped entries, so a tool a provider adds to
   * Agents later can be allowed in advance. `deny` accepts any name, so a
   * scope can deny a tool before anything offers it.
   * @param filter - inherited-tool mask: `allow` (keep only) and/or `deny` (remove).
   * @returns the exact disposer that lifts this restriction.
   * @throws Error when the context is unscoped, the filter is empty, a name is `run_code`, or an `allow` name is not inherited.
   */
  restrict(filter: ToolRestriction): () => void;
  /**
   * Resolve the deciding candidates a scope sees. Restrictions across the scope
   * chain intersect over inherited tools; the viewing scope's own contributions
   * remain exempt. The nearest place offering a name decides it.
   * @param scope - the viewing scope, or undefined for the unscoped view.
   * @returns visible candidates by name.
   */
  private visible;
  /**
   * Collect the names a scope's contributions can offer before restrictions,
   * including every entry its inclusions offer to any Agent.
   * @param scope - the viewing scope, or undefined for the unscoped view.
   * @returns known and restrictable names.
   */
  private names;
  /**
   * Resolve one registration as a scope sees it: nearer contributions shadow
   * farther ones, and a restricted inherited tool reads as absent.
   * @param name - the tool name as registered or included.
   * @param scope - the viewing scope (the agent); omitted selects the unscoped view.
   * @returns the registration the scope resolves, or undefined when none is visible.
   * @throws ToolCompositionError when the deciding scope offers several definitions.
   */
  private registered;
  /**
   * Resolve one entry of the root a scope selects: a native root resolves the
   * scope's registrations, a PTC root only its program entry.
   * @param name - entry name.
   * @param scope - the viewing scope (the agent); omitted reads the root the unscoped context selects.
   * @returns the root's entry, or undefined when the root has none with that name.
   * @throws ToolRegistryUnavailableError when the scope's selected root is missing or unloaded.
   * @throws ToolCompositionError when the deciding scope offers several definitions, or when the root
   * or an included registry reads `ctx.tools`.
   */
  get(name: string, scope?: ScopeKey): ToolDefinition | undefined;
  /**
   * List the entries of the root a scope selects, which its model steps
   * declare: a native root lists the scope's registrations after shadowing and
   * restrictions, a PTC root only its program entry.
   * @param scope - the viewing scope (the agent); omitted reads the root the unscoped context selects.
   * @returns the root's entries.
   * @throws ToolRegistryUnavailableError when the scope's selected root is missing or unloaded.
   * @throws ToolCompositionError when a visible name has several definitions in its deciding scope, or
   * when the root or an included registry reads `ctx.tools`.
   */
  getAll(scope?: ScopeKey): readonly ToolDefinition[];
  /**
   * Run one call into a root registry. A root receives the registrations from
   * `setRoot()`, so a root that reads `ctx.tools` during the call would read
   * itself; that read fails instead of recursing. A read that arrives while the
   * registrations are being read comes from an included registry and fails as
   * an inclusion cycle.
   * @param call - lookup or inclusion on a root registry.
   * @returns the call's result.
   * @throws ToolCompositionError when the root or an included registry reads `ctx.tools` during the call.
   */
  private callRoot;
  /**
   * Select the root registry for the calling scope; an unscoped call selects
   * the root for every scope without its own. Agents use the nearest selected root. The
   * root includes the registrations each viewing scope sees, and keeps them
   * after unloading so accepted batches settle their calls; selecting the
   * same registry again does not include them twice. A root must not include
   * or read `ctx.tools`: such a read fails with `ToolCompositionError` when
   * the root is selected or, for a root that reads it later, in the lookup or
   * batch that reaches it. Register tools through `ctx.tools`: a tool
   * registered directly in a root skips the scope's conflict check, so another
   * definition registered under its name through `ctx.tools` is accepted and
   * the next `ctx.tools.getAll()` throws. Selecting or unloading a root emits
   * `tools/change`; every observer runs, and an observer that throws fails the
   * selection, which restores the scope's earlier selection, or none, and
   * emits `tools/change` again.
   * @param registry - initialized root owned by the contributing plugin.
   * @returns the effect disposer. Unloading leaves the selection unavailable until it is replaced.
   * @throws Error when the calling scope already has a live root.
   * @throws ToolCompositionError when the root's own entries conflict with the registrations, or when the root reads `ctx.tools`.
   * @throws an `AggregateError` whose `errors` holds the observer failures when a `tools/change` observer fails the selection.
   */
  setRoot(registry: ToolRegistry): () => void;
  /**
   * Resolve the nearest root selected along the scope chain, ending with the unscoped selection.
   * @param scope - Agent or preset scope; omitted reads only the unscoped selection.
   * @returns the selected root; throws when it is missing or unloaded.
   */
  private selectBaseRoot;
  /**
   * The registry that answers a scope's lookups: the nearest host
   * registry, which reads the scope's root, else the root itself.
   * @param scope - Agent or preset scope; omitted reads only the unscoped selections.
   * @throws ToolRegistryUnavailableError when the scope's root is missing or unloaded.
   */
  private selectRoot;
  /**
   * Select the execution host registry for the calling scope and the scopes
   * below it without their own. `ctx.tools` includes the root each viewing
   * scope selects in it, resolved at every query, so it stays above any root
   * the scope selects, including one that loads later or reloads; lookups,
   * declarations, and calls then go through it. It offers the root's entries
   * on execution hosts, such as copies with `resolveHost` whose
   * `origin` names the root's definition, and must not read `ctx.tools`.
   * Selecting or removing it emits `tools/change`.
   * @param registry - the execution host registry; its `include()` receives, once, a view of the root each scope selects.
   * @returns the effect disposer that removes the registry and its inclusion.
   * @throws Error when the calling scope already has a host registry.
   * @throws ToolCompositionError when the registry reads `ctx.tools` or offers conflicting entries for the calling scope's root.
   */
  setHosts(registry: ToolRegistry): () => void;
  /**
   * Execute a complete batch of calls to the entries of the root the Agent
   * selects, or the unscoped context's root for a standalone call. Each call runs the entry the root
   * resolves for the Agent; with a model step, only the exact entry the step
   * declared, and any other call fails as `UNKNOWN_TOOL`. A call naming a
   * tool the Agent can reach only from the root's entries, such as a program
   * binding, fails as `UNKNOWN_TOOL` before `tools/pre-execute`, approval,
   * guards, and execution wrappers, and its message names the entries the
   * Agent can call directly. An accepted batch settles through the root it
   * started with even if that root unloads. With log, root call/result events are committed to
   * the Agent's Session; without log, they are omitted. One outcome is
   * returned per input call in input order, including skipped calls on abort,
   * and the batch never settles while started work is still running.
   * Internal failures reject with ToolBatchExecutionError after draining,
   * preserving committed outcomes and context; callers must stop dependent
   * work and repair missing log results.
   * @param input - original calls, cancellation, optional concurrency override, Agent, model step, and logging step.
   * @returns settled results, deferred context, and whether a success concludes the turn.
   * @throws ToolRegistryUnavailableError when the Agent's selected root is missing or unloaded.
   */
  execute(input: ToolBatchInput): Promise<ToolBatchResult>;
  /**
   * Register a monotonic denial in the calling scope.
   * @param guard - evaluated after extensible pre-execute policy by the shared pipeline.
   * @returns the effect disposer that removes this guard.
   */
  guard(guard: ToolGuard): () => void;
  /**
   * Check global and inherited guards after pre-execute policy and approval resolve.
   * @param exec - invocation whose guards are checked before dispatch.
   * @returns the first denial with its optional structured identity, or undefined when no guard denies.
   */
  checkGuards(exec: ToolExecution): ToolGuardDenial | undefined;
}
//#endregion
//#region src/tools.d.ts
/** Runtime operations the chat tools consume from the host service. */
interface OneBrainToolsRuntime {
  readonly maxSleepSeconds: number;
  unreadCount(chatId?: ChatId): number;
  unreadChatIds(): ChatId[];
  readUnread(chatId: ChatId, limit?: number): Promise<UnreadEventItem[]>;
  sendMessage(chatId: ChatId, content: OutgoingMessageContent, signal?: AbortSignal): Promise<SendMessageResult>;
  sleep(seconds: number, signal: AbortSignal): Promise<SleepOutcome>;
}
//#endregion
//#region src/preset.d.ts
/** Capabilities the preset consumes from the Host runtime, including live config observation. */
interface OneBrainPresetRuntime extends OneBrainToolsRuntime {
  onConfigChange(listener: () => void): () => void;
  /**
   * Whether an Agent is the currently bound single brain. Missing implementations deny all tool calls.
   * @param agent Candidate Agent from a tool execution.
   * @returns True only for the bound Agent.
   */
  isBoundAgent?(agent: Agent | undefined): boolean;
  /**
   * Reload the cached SOUL.md for one Agent before its next model step.
   * @param agent Agent about to enter a step.
   * @returns Fulfillment after the cache refresh.
   */
  refreshSoul?(agent: Agent): Promise<void>;
  /**
   * Read the cached SOUL.md body for one Agent without filesystem I/O.
   * @param agent Agent whose persona is being assembled.
   * @returns Cached body, or undefined when the character has no SOUL.md.
   */
  soulText?(agent: Agent): string | undefined;
}
/** Cordis plugin name. */
declare const name = "one-brain-preset";
/** The preset-scoped tools and shared host runtime this plugin requires. */
declare const inject: string[];
/**
 * Whether a message came from the DSH user composer or its retry action.
 * @param message Candidate user-role message.
 * @returns True for direct human input that this preset must not deliver to the model.
 */
declare function isDirectUserInput(message: Pick<UserMessage, 'source'>): boolean;
/**
 * Register scoped chat tools and reject direct DSH input before it reaches
 * this preset's model.
 * @param ctx Preset-scoped Cordis context.
 */
declare function apply(ctx: Context): void;
//#endregion
export { OneBrainPresetRuntime, apply, inject, isDirectUserInput, name };
//# sourceMappingURL=preset.d.ts.map