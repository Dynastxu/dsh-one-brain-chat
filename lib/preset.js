import { S as errorMessage, _ as assertNever, a as object, b as snapshotJsonValue, d as createMessage, f as createToolResultMessage, i as number, n as array, o as string, r as boolean, v as deepFreeze, x as HarnessError, y as isJsonValue } from "./schemas-BixoWU-y.js";
import { a as requireMentionUserIds, i as requireChatId, o as OneBrainError, r as parseChatId } from "./chat-id-CSFxZJe7.js";
import { r as buildPersonaPrompt } from "./prompt-Bu4uVT-U.js";
import { Context, Service } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
//#region node_modules/@deepseek-ai/dsh-scope/lib/index.js
/**
* Shared insertion-ordered storage and effect ownership for scope-aware registries.
*
* @module @deepseek-ai/dsh-scope
*/
/**
* Insertion-ordered named entries with caller-owned duplicate diagnostics.
*
* Values are borrowed. Iterators are live within one nonempty table
* generation; draining the table detaches them from later insertions. Each
* successful insertion returns an idempotent undo for that exact entry.
*/
var NamedEntries = class {
	duplicateError;
	data = /* @__PURE__ */ new Map();
	constructor(duplicateError) {
		this.duplicateError = duplicateError;
	}
	/**
	* Insert one unique name.
	* @param name - name unique within this table.
	* @param value - borrowed value to retain.
	* @returns an idempotent undo that removes only this insertion.
	*/
	insert(name, value) {
		const data = this.data;
		if (data.has(name)) throw this.duplicateError(name);
		data.set(name, value);
		let active = true;
		return () => {
			if (!active) return;
			active = false;
			data.delete(name);
			if (data.size === 0 && this.data === data) this.data = /* @__PURE__ */ new Map();
		};
	}
	/**
	* Read one named value.
	* @param name - name to resolve.
	* @returns the retained value, or `undefined` when absent.
	*/
	get(name) {
		return this.data.get(name);
	}
	/**
	* Test one name for membership.
	* @param name - name to test.
	* @returns whether the table contains that name.
	*/
	has(name) {
		return this.data.has(name);
	}
	/**
	* Iterate live names in insertion order.
	* @returns the native live key iterator.
	*/
	keys() {
		return this.data.keys();
	}
	/**
	* Iterate live entries in insertion order.
	* @returns the native live entry iterator.
	*/
	entries() {
		return this.data.entries();
	}
	/**
	* Iterate live values in insertion order.
	* @returns the native live value iterator.
	*/
	values() {
		return this.data.values();
	}
	/**
	* Test whether this table has no entries.
	* @returns whether the table is empty.
	*/
	isEmpty() {
		return this.data.size === 0;
	}
};
/**
* Insertion-ordered anonymous entries with independent registration identity.
*
* Equal values remain separate registrations. Values are borrowed, and
* iterators are live within one nonempty table generation; draining the table
* detaches them from later appends.
*/
var AnonymousEntries = class {
	data = /* @__PURE__ */ new Map();
	/**
	* Append one independently owned value.
	* @param value - borrowed value to retain.
	* @returns an idempotent undo for this exact append.
	*/
	append(value) {
		const data = this.data;
		const key = Symbol();
		data.set(key, value);
		let active = true;
		return () => {
			if (!active) return;
			active = false;
			data.delete(key);
			if (data.size === 0 && this.data === data) this.data = /* @__PURE__ */ new Map();
		};
	}
	/**
	* Iterate live values in insertion order.
	* @returns the native live value iterator.
	*/
	values() {
		return this.data.values();
	}
	/**
	* Test whether this table has no entries.
	* @returns whether the table is empty.
	*/
	isEmpty() {
		return this.data.size === 0;
	}
};
/**
* Own the global and exact-scope layers for one registry.
*
* Reads never create scoped layers. Registrations derive both visibility and
* effect ownership from the supplied Cordis context, collect undo before
* notification, and reclaim only a completely empty aggregate layer.
*/
var ScopedLayers = class {
	createLayer;
	onChange;
	/** The eagerly constructed context-global layer. */
	global;
	scoped = /* @__PURE__ */ new Map();
	constructor(createLayer, onChange) {
		this.createLayer = createLayer;
		this.onChange = onChange;
		this.global = createLayer(void 0);
	}
	/**
	* Read an existing exact-scope overlay. Deliberately chain-blind: callers
	* addressing one scope's OWN contributions (its restrictions, its guards)
	* must not silently pick up an ancestor's — use {@link chainLayers} where
	* inheritance is the point.
	* @param scope - exact scope key; `undefined` denotes no overlay.
	* @returns the existing scoped layer, or `undefined` without creating one.
	*/
	peek(scope) {
		if (scope === void 0) return void 0;
		return this.scoped.get(scope);
	}
	/**
	* Existing overlays along the scope's parent chain ({@link scopeChainOf}),
	* farthest ancestor first and the exact scope last, so a caller layering
	* them in order gives the nearest scope the final word.
	* @param scope - viewing scope, or `undefined` for no overlays.
	* @returns the existing layers, nearest last; absent overlays are skipped.
	*/
	chainLayers(scope) {
		const layers = [];
		for (const key of scopeChainOf(scope).reverse()) {
			const layer = this.scoped.get(key);
			if (layer !== void 0) layers.push(layer);
		}
		return layers;
	}
	/**
	* Materialize global named entries followed by scope-chain shadows,
	* farthest ancestor first, so the nearest scope's entry wins a name.
	* @param scope - viewing scope, or `undefined` for the global view.
	* @param pick - select the named table from a layer.
	* @returns an insertion-ordered effective map.
	*/
	merge(scope, pick) {
		const merged = new Map(pick(this.global).entries());
		for (const layer of this.chainLayers(scope)) for (const [name, value] of pick(layer).entries()) merged.set(name, value);
		return merged;
	}
	/**
	* Attach one synchronous layer mutation to its registration context.
	* @param ctx - context that determines both scope visibility and effect ownership.
	* @param action - atomic mutation returning its synchronous undo.
	* @param options - Cordis effect label and optional change notification.
	* @returns the exact disposer returned by `ctx.effect()`.
	*/
	effect(ctx, action, options) {
		const scope = scopeOf(ctx);
		const notify = options.notify ?? true;
		return ctx.effect(function* () {
			let layer;
			let created = false;
			if (scope === void 0) layer = this.global;
			else {
				const existing = this.scoped.get(scope);
				if (existing === void 0) {
					layer = this.createLayer(scope);
					this.scoped.set(scope, layer);
					created = true;
				} else layer = existing;
			}
			let undo;
			try {
				undo = action(layer);
			} catch (error) {
				if (scope !== void 0 && created && layer.isEmpty()) this.scoped.delete(scope);
				throw error;
			}
			yield () => {
				undo();
				if (scope !== void 0 && layer.isEmpty()) this.scoped.delete(scope);
				if (notify) this.onChange();
			};
			if (notify) this.onChange();
		}.bind(this), options.label);
	}
};
/**
* Scoped-context primitive: mint a Cordis context that tags registrations with
* an opaque identity and build routing-only event carriers for that identity.
*
* @module @deepseek-ai/dsh-scope
*/
/** Context tag written by {@link createScope}. */
const kScope = Symbol("dsh.scope");
/** The key associated with each carrier. Presence distinguishes an unkeyed carrier from a non-carrier. */
const carrierKeys = /* @__PURE__ */ new WeakMap();
/**
* The enclosing scope of each key. One relation powers both directions of
* scope nesting: registration views inherit DOWN the chain (a child scope
* sees its ancestors' layers — {@link ScopedLayers}), and event admission
* extends UP it (a listener tagged with an ancestor receives events dispatched
* to a descendant key — {@link scopeTarget}).
*/
const scopeParents = /* @__PURE__ */ new WeakMap();
/**
* The chain from a key to its root ancestor.
* @param key - the starting key, or `undefined` for the empty chain.
* @returns keys nearest-first: `[key, parent, grandparent, …]`.
*/
function scopeChainOf(key) {
	const chain = [];
	for (let cursor = key; cursor !== void 0; cursor = scopeParents.get(cursor)) chain.push(cursor);
	return chain;
}
/**
* Read the nearest scope tag inherited by a context.
* @param ctx - context to inspect.
* @returns its scope key, or `undefined` for an unscoped context.
*/
function scopeOf(ctx) {
	return ctx[kScope];
}
/**
* Build an opaque receiver that preserves the base filter, admits untagged
* listeners globally, and admits tagged listeners for a matching key or any
* of its ancestors ({@link bindScopeParent}): a listener owned by an enclosing
* scope receives every descendant scope's events, which is what lets one
* standing composition observe each of the agents composed under it. A tag
* BELOW the dispatch key stays excluded — events flow up the chain, never
* down.
* @param base - subject or service whose existing Cordis filter is preserved.
* @param key - routed scope identity, or `undefined` for an unscoped subject.
* @returns a carrier whose subject remains available only through event arguments.
*/
function scopeTarget(base, key) {
	const baseFilter = base[Context.filter];
	const carrier = { [Context.filter](ctx) {
		if (baseFilter !== void 0 && !baseFilter.call(base, ctx)) return false;
		const tag = scopeOf(ctx);
		if (tag === void 0) return true;
		for (let cursor = key; cursor !== void 0; cursor = scopeParents.get(cursor)) if (cursor === tag) return true;
		return false;
	} };
	carrierKeys.set(carrier, key);
	return carrier;
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js
/** System admissions built from captured contributions and committed state. */
function parts() {
	return {
		content: [],
		sections: []
	};
}
/** Each contribution occupies one trimmed text block; adapters own separators. */
function appendText(target, text) {
	const index = target.content.length;
	target.content.push({
		type: "text",
		text: text.trim()
	});
	return index;
}
function appendSection(target, section, notice) {
	const noticeIndex = notice !== void 0 && notice.length > 0 ? [appendText(target, notice)] : void 0;
	target.sections.push({
		name: section.name,
		order: section.order,
		state: "active",
		contentIndex: appendText(target, section.text),
		...noticeIndex === void 0 ? {} : { noticeIndex }
	});
}
function appendRetirement(target, section) {
	target.sections.push({
		name: section.name,
		state: "retired",
		noticeIndex: [appendText(target, section.notice)]
	});
}
function supersession(complete, hasInstructions) {
	if (!hasInstructions) return "From this point onward, none of the earlier system-prompt sections apply.";
	if (complete) return "From this point onward, the following complete system prompt replaces all earlier system-prompt sections.";
	return "From this point onward, the following system-prompt sections replace all earlier system-prompt sections.";
}
/**
* Reject contributions that cannot be attributed to one named source.
* @param sections - normalized contributions from one assembly.
*/
function assertDistinctSections(sections) {
	const names = /* @__PURE__ */ new Set();
	for (const section of sections) {
		if (section.name.length === 0) throw new Error("assembled prompt section name must be nonempty");
		if (names.has(section.name)) throw new Error(`duplicate assembled prompt section "${section.name}"`);
		names.add(section.name);
	}
}
/**
* Compare captured source values with the committed state.
* @param state - committed sections at the time of comparison.
* @param sections - normalized, distinctly named contributions from one assembly.
* @returns append deltas or one rebuilt head; none once the same contributions are committed.
*/
function assembleSystemAdmission(state, sections) {
	const previous = new Map(state.sections.map((section) => [section.name, section]));
	const eligibleSections = sections.filter((section) => section.kind !== "retired" || previous.has(section.name));
	const complete = sections.some((section) => section.complete);
	if (state.needsRebuild) return {
		kind: "rebuild",
		message: rebuildSystemPrompt(previous, eligibleSections, complete)
	};
	if (complete !== state.complete) return {
		kind: "append",
		messages: [replaceSystemPrompt(state, sections, eligibleSections)]
	};
	const updates = [];
	for (const section of eligibleSections) {
		const committed = previous.get(section.name);
		if (section.kind === "retired") {
			updates.push(section);
			continue;
		}
		if (committed === void 0) {
			if (complete || section.text.length > 0) updates.push(section);
			continue;
		}
		if (committed.text !== section.text || committed.order !== section.order) updates.push(section);
	}
	if (updates.length === 0) return {
		kind: "append",
		messages: []
	};
	if (complete) return {
		kind: "append",
		messages: [replaceSystemPrompt(state, sections, updates)]
	};
	const result = parts();
	for (const section of updates) {
		if (section.kind === "retired") {
			appendRetirement(result, section);
			continue;
		}
		const committed = previous.get(section.name);
		if (committed === void 0 || committed.text === section.text) {
			appendSection(result, section);
			continue;
		}
		let notice = section.replacement;
		if (notice === void 0) notice = section.text.length === 0 ? `The earlier instructions from ${section.name} no longer apply.` : `The following replaces the earlier instructions from ${section.name}.`;
		appendSection(result, section, notice);
	}
	return {
		kind: "append",
		messages: [createMessage({
			role: "system",
			content: result.content,
			source: {
				kind: "system-prompt",
				sections: result.sections
			}
		})]
	};
}
/**
* A whole-prompt replacement uses the full presentation for its supersession notice.
* The selected contributions supply its attributed blocks; uncommitted retirements are already excluded.
*/
function replaceSystemPrompt(state, presentation, contributions) {
	const result = parts();
	const complete = presentation.some((section) => section.complete);
	if (state.sections.length > 0) appendText(result, supersession(complete, presentation.some((section) => section.kind === "active" && section.text.length > 0)));
	for (const section of contributions) {
		if (section.kind === "retired") {
			appendRetirement(result, section);
			continue;
		}
		if (complete || section.text.length > 0) appendSection(result, section);
	}
	return createMessage({
		role: "system",
		content: result.content,
		source: {
			kind: "system-prompt",
			sections: result.sections,
			reset: true,
			...complete ? { complete: true } : {}
		}
	});
}
/** Rebuild only effective instructions; prior notices disappear with the old system nodes. */
function rebuildSystemPrompt(previous, eligibleSections, complete) {
	const result = parts();
	for (const section of eligibleSections) {
		if (section.kind === "retired") continue;
		if (complete || section.text.length > 0 || previous.has(section.name)) appendSection(result, section);
	}
	return createMessage({
		role: "system",
		content: result.content,
		source: {
			kind: "system-prompt",
			sections: result.sections,
			reset: true,
			...complete ? { complete: true } : {}
		}
	});
}
/** Committed system sections and pending compaction recovery folded from the Session log. */
const stateSchema = object({
	sections: array(object({
		name: string(),
		order: number(),
		text: string()
	})),
	complete: boolean(),
	needsRebuild: boolean()
});
function emptyState() {
	return {
		sections: [],
		complete: false,
		needsRebuild: false
	};
}
function textAt(message, index) {
	return message.content[index].text;
}
function apply$1(state, event) {
	if (event.type === "compaction/summary") return state.needsRebuild ? state : {
		...state,
		needsRebuild: true
	};
	if (event.type !== "system/message") return state;
	const message = event.data.message;
	const source = message.source;
	if (source.sections === void 0) return {
		sections: [],
		complete: false,
		needsRebuild: true
	};
	if (!source.reset && source.sections.length === 0) return state;
	const sections = new Map((source.reset ? [] : state.sections).map((section) => [section.name, section]));
	for (const section of source.sections) if (section.state === "retired") sections.delete(section.name);
	else sections.set(section.name, {
		name: section.name,
		order: section.order,
		text: textAt(message, section.contentIndex)
	});
	return {
		sections: [...sections.values()],
		complete: source.complete === true,
		needsRebuild: source.reset ? false : state.needsRebuild
	};
}
/** Host-only effective sections, owned by the system-prompt service. */
const sectionAdmissionsDefinition = {
	key: "systemSections",
	stateVersion: 4,
	stateSchema,
	init: emptyState,
	apply: apply$1
};
/**
* Registry for ordered system sections, dynamic context, tool schemas, and prompt variables.
*
* @module @deepseek-ai/dsh-system-prompt
*/
const SECTION_ORDERS = {
	HARNESS_IDENTITY: -1e3,
	DEPLOYMENT_PERSONA_PREFIX: 0,
	PLAN_POLICY: 500,
	TEAM_POLICY: 600,
	PTC_ONLY: 800,
	FILE_REFERENCE: 900,
	TOOL_BASH: 1e3,
	TOOL_PWSH: 1010,
	TOOL_READ: 1100,
	TOOL_WRITE: 1200,
	TOOL_EDIT: 1300,
	TOOL_APPLY_PATCH: 1350,
	TOOL_GLOB: 1400,
	TOOL_GREP: 1500,
	TOOL_JOBS: 1600,
	TOOL_PTY: 1700,
	TOOL_PTY_PANEL: 1710,
	TOOL_WEB_SEARCH: 2e3,
	TOOL_WEB_FETCH: 2100,
	TOOL_LSP: 2200,
	TOOL_SESSION_QUERY: 2300,
	TOOL_GOAL: 2400,
	TOOL_SCHEDULE: 2500,
	TOOL_WORKFLOW: 2600,
	TOOL_RALPH: 2700,
	TOOL_SUBAGENT: 2800,
	TOOL_REPORT: 2900,
	TOOL_COMPUTER_USE: 3e3,
	MCP_SERVERS: 3100,
	TOOLS_SDK: 5e3,
	DELIVERABLE_FILE_REFERENCES: 9e3,
	STRUCTURED_OUTPUT: 9900,
	HARNESS_SOURCE: 1e4,
	WEB_SURFACE: 10100,
	DEPLOYMENT_PERSONA_SUFFIX: 10200
};
const CONTEXT_ORDERS = {
	WORKING_DIRECTORY: 100,
	SANDBOX_POLICY: 110,
	APPROVAL_POLICY: 115,
	SUBAGENT_DELEGATION: 120,
	HARNESS_SOURCE: 200,
	WEB_SURFACE: 210,
	PLUGIN_CLIS: 220
};
/** Persona prefix name for deployment defaults and ordinary scoped section overrides. */
const PERSONA_PREFIX_SECTION = "deployment:persona-prefix";
/** Persona suffix name for deployment defaults and independent scoped section overrides. */
const PERSONA_SUFFIX_SECTION = "deployment:persona-suffix";
/** Valid variable names: how they are written between the braces. */
const VARIABLE_NAME = /^[a-z][a-z0-9_]*$/;
/** A complete `{{...}}` reference group at the scan position (validated after). */
const GROUP_AT = /^\{\{([^{}]*)\}\}/;
/** Reserved {@link Config.toolOrder} marker for unlisted tools. */
const TOOL_ORDER_REST = "<unlisted-tools>";
/**
* Validate duplicate names and the required {@link TOOL_ORDER_REST} marker.
* Registered names are checked later because plugins have not loaded yet.
*/
function validateToolOrder(toolOrder) {
	if (toolOrder === void 0) return void 0;
	const seen = /* @__PURE__ */ new Set();
	for (const name of toolOrder) {
		if (seen.has(name)) throw new Error(`toolOrder lists "${name}" more than once`);
		seen.add(name);
	}
	if (!seen.has("<unlisted-tools>")) throw new Error(`toolOrder must contain the "${TOOL_ORDER_REST}" rest entry (where unlisted tools are inserted)`);
	return toolOrder;
}
/**
* Apply configured tool order, inserting unlisted tools lexicographically at
* {@link TOOL_ORDER_REST}. Unknown configured names fail; known but restricted
* names may be absent.
*/
function orderTools(tools, toolOrder, knownNames) {
	if (tools.find((tool) => tool.name === "<unlisted-tools>") !== void 0) throw new Error(`tool provider returned reserved tool name "${TOOL_ORDER_REST}" (reserved for toolOrder's rest entry)`);
	if (toolOrder === void 0) return tools.sort(compareToolNames);
	const unknown = toolOrder.filter((name) => name !== "<unlisted-tools>" && !knownNames.has(name));
	if (unknown.length > 0) throw new Error(`toolOrder lists unregistered tool${unknown.length > 1 ? "s" : ""} ${unknown.map((name) => `"${name}"`).join(", ")}; known tools: ${[...knownNames].sort().join(", ") || "(none)"}`);
	const listed = new Set(toolOrder);
	const rest = tools.filter((tool) => !listed.has(tool.name)).sort(compareToolNames);
	return toolOrder.flatMap((name) => name === "<unlisted-tools>" ? rest : tools.filter((tool) => tool.name === name));
}
/** Code-unit name comparison — locale-independent, so the order is identical on every machine. */
function compareNames(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}
/** Order prompt sections by their explicit placement, then deterministically by name. */
function comparePromptSections(a, b) {
	return a.order - b.order || compareNames(a.name, b.name);
}
/** Order tool schemas lexicographically by name. */
function compareToolNames(a, b) {
	return compareNames(a.name, b.name);
}
/** Interpolate one section or context and attribute diagnostics to its owning input. */
function interpolate(input, variables, kind) {
	const text = input.text;
	let result = "";
	let last = 0;
	for (let open = text.indexOf("{{"); open >= 0; open = text.indexOf("{{", last)) {
		const group = GROUP_AT.exec(text.slice(open));
		if (group === null) {
			if (text.indexOf("}}", open + 2) >= 0) throw new Error(`malformed prompt variable reference at "${text.slice(open, open + 16)}…" in ${kind} "${input.name}" (references are complete simple {{name}} groups)`);
			result += text.slice(last, open + 2);
			last = open + 2;
			continue;
		}
		const name = group[0].slice(2, -2);
		if (!VARIABLE_NAME.test(name)) throw new Error(`malformed prompt variable reference "{{${name}}}" in ${kind} "${input.name}" (variable names match ${String(VARIABLE_NAME)})`);
		if (!Object.hasOwn(variables, name)) {
			const known = Object.keys(variables);
			throw new Error(`unknown prompt variable "{{${name}}}" in ${kind} "${input.name}"; registered variables: ${known.length > 0 ? known.join(", ") : "(none)"}`);
		}
		const value = variables[name];
		if (value === void 0) throw new Error(`prompt variable "{{${name}}}" has no value for this assembly (${kind} "${input.name}")`);
		result += text.slice(last, open) + value;
		last = open + group[0].length;
	}
	return result + text.slice(last);
}
/** Resolve one registered runtime fact without assembling sections or tools. */
function resolveContext(entry, context) {
	return {
		name: entry.name,
		text: typeof entry.text === "function" ? entry.text(context) : entry.text,
		...entry.interpolate !== void 0 ? { interpolate: entry.interpolate } : {}
	};
}
/** All prompt registrations owned by one global or scoped layer. */
var PromptLayer = class {
	/** Same-name registrations in insertion order; disposal removes the exact entry. */
	sections = /* @__PURE__ */ new Map();
	contexts;
	runtimeContextSuppressors = new AnonymousEntries();
	toolProviders = new AnonymousEntries();
	variables;
	/**
	* Create one prompt layer with diagnostics specific to its ownership scope.
	* @param scope - the scoped owner, or `undefined` for global registrations.
	*/
	constructor(scope) {
		this.contexts = new NamedEntries((name) => /* @__PURE__ */ new Error(scope === void 0 ? `prompt context "${name}" is already registered (for a per-agent override, register through that agent's \`agent.ctx\` instead)` : `prompt context "${name}" is already registered in this scope`));
		this.variables = new NamedEntries((name) => /* @__PURE__ */ new Error(scope === void 0 ? `prompt variable "${name}" is already registered (for a per-agent value, register through that agent's \`agent.ctx\` instead)` : `prompt variable "${name}" is already registered in this scope`));
	}
	/** @returns whether this layer owns no prompt registrations. */
	isEmpty() {
		return this.sections.size === 0 && this.contexts.isEmpty() && this.runtimeContextSuppressors.isEmpty() && this.toolProviders.isEmpty() && this.variables.isEmpty();
	}
};
(class extends Service {
	static inject = ["sessionProjections"];
	static Config = z.object({
		includeHarnessIdentity: z.boolean().default(true),
		includeRuntimeContext: z.boolean().default(true),
		personaPrefix: z.string().default("").volatile(),
		personaSuffix: z.string().default("").volatile(),
		toolOrder: z.array(z.string()).default(void 0)
	});
	layers = new ScopedLayers((scope) => new PromptLayer(scope), () => {
		this.ctx.emit("system-prompt/change");
	});
	toolOrder;
	/** Orders disposals without retaining dead registrations in the shared registry. */
	retirementOrder = { next: 0 };
	/** Visible owners captured per Session, including disposed definitions awaiting admission. */
	sessionSources = /* @__PURE__ */ new WeakMap();
	/** Initialized before dependent plugins activate. */
	admission;
	constructor(ctx, config) {
		super(ctx, "systemPrompt");
		this.toolOrder = validateToolOrder(config.toolOrder);
		if (config.includeHarnessIdentity ?? true) this.section({
			name: "harness:identity",
			order: this.getSectionOrder("HARNESS_IDENTITY"),
			text: "You are an AI agent powered by DeepSeek Harness."
		});
		this.section({
			name: PERSONA_PREFIX_SECTION,
			order: this.getSectionOrder("DEPLOYMENT_PERSONA_PREFIX"),
			text: () => config.personaPrefix.get()
		});
		this.section({
			name: PERSONA_SUFFIX_SECTION,
			order: this.getSectionOrder("DEPLOYMENT_PERSONA_SUFFIX"),
			text: () => config.personaSuffix.get()
		});
		if (!(config.includeRuntimeContext ?? true)) this.suppressRuntimeContext();
	}
	async [Service.init]() {
		this.admission = await this.ctx.sessionProjections.register(sectionAdmissionsDefinition);
	}
	/**
	* Register a section; the nearest scope wins, then the latest registration
	* within that scope. Disposal reveals the next live definition. Retirement
	* is admitted only after no registration remains in the visible scope chain.
	* @param section - definition, canonical order and optional transition notices.
	* @returns the exact Cordis disposer; retirement is observed at later assembly.
	*/
	section(section) {
		if (!Number.isFinite(section.order)) throw new TypeError(`prompt section "${section.name}" order must be a finite number`);
		if (section.retirement?.trim().length === 0) throw new TypeError(`retirement for prompt section "${section.name}" requires nonempty literal text`);
		const registration = { definition: section };
		const retirementOrder = this.retirementOrder;
		return this.layers.effect(this.ctx, (layer) => {
			const registrations = layer.sections.get(section.name) ?? [];
			layer.sections.set(section.name, registrations);
			registrations.push(registration);
			return () => {
				registration.disposedAt = retirementOrder.next++;
				registrations.splice(registrations.indexOf(registration), 1);
				if (registrations.length === 0) layer.sections.delete(section.name);
			};
		}, { label: "systemPrompt.section()" });
	}
	/**
	* Resolve the centrally owned placement of a repository prompt section.
	* @param name - stable section placement name.
	* @returns the section's numeric sort order.
	*/
	getSectionOrder(name) {
		return SECTION_ORDERS[name];
	}
	/**
	* Resolve the centrally owned placement of a repository runtime context.
	* @param name - stable context placement name.
	* @returns the context's numeric sort order.
	*/
	getContextOrder(name) {
		return CONTEXT_ORDERS[name];
	}
	/**
	* Register ordered dynamic context in the calling context's scope. Scoped
	* entries shadow global entries with the same name.
	* @param context - the context contribution to register.
	* @returns the exact Cordis effect disposer.
	*/
	context(context) {
		if (!Number.isFinite(context.order)) throw new TypeError(`prompt context "${context.name}" order must be a finite number`);
		return this.layers.effect(this.ctx, (layer) => layer.contexts.insert(context.name, context), { label: "systemPrompt.context()" });
	}
	/**
	* Suppress optional dynamic runtime-context contributions in the calling
	* context's scope without changing the services that own or enforce those
	* facts. Multiple suppressors remain independently disposable.
	* @returns the exact Cordis effect disposer.
	*/
	suppressRuntimeContext() {
		return this.layers.effect(this.ctx, (layer) => layer.runtimeContextSuppressors.append(true), { label: "systemPrompt.suppressRuntimeContext()" });
	}
	/**
	* Register a tool-schema provider in the calling context's scope. Global and
	* matching scoped providers both contribute; returning the reserved
	* {@link TOOL_ORDER_REST} name makes assembly fail.
	* @param provider - evaluated for each assembly with its context.
	* @returns the exact Cordis effect disposer.
	*/
	tools(provider) {
		return this.layers.effect(this.ctx, (layer) => layer.toolProviders.append(provider), { label: "systemPrompt.tools()" });
	}
	/**
	* Register a prompt variable in the calling context's scope. Scoped values
	* shadow globals; invalid or duplicate names throw. A provider may return
	* `undefined`, but rendering a section that references that value then fails.
	* @param name - the `[a-z][a-z0-9_]*` reference name.
	* @param provider - evaluated for each assembly.
	* @returns the exact Cordis effect disposer.
	*/
	variable(name, provider) {
		if (!VARIABLE_NAME.test(name)) throw new Error(`invalid prompt variable name "${name}" (must match ${String(VARIABLE_NAME)})`);
		return this.layers.effect(this.ctx, (layer) => layer.variables.insert(name, provider), { label: "systemPrompt.variable()" });
	}
	/**
	* Refresh accepted registered runtime facts for request admission. Contexts
	* added only by the assembly waterfall retain their accepted values. Current
	* suppression removes optional contexts, and missing required registrations
	* are restored in registry order. Sections, tools, and interpolation variables
	* retain the accepted assembly; their providers and waterfall do not rerun.
	* @param assembly - accepted assembly for this scope and step.
	* @param context - the same scope and current plugin-defined assembly fields.
	* @returns the accepted assembly with current runtime-context provider text.
	*/
	refreshContext(assembly, context = {}) {
		const providers = this.layers.merge(context.scope, (layer) => layer.contexts);
		const suppressed = !this.layers.global.runtimeContextSuppressors.isEmpty() || this.layers.chainLayers(context.scope).some((layer) => !layer.runtimeContextSuppressors.isEmpty());
		const required = new Map([...providers].filter(([, entry]) => entry.required === true));
		const contexts = [];
		for (const accepted of assembly.contexts) {
			const provider = providers.get(accepted.name);
			required.delete(accepted.name);
			if (suppressed && provider?.required !== true) continue;
			contexts.push(provider === void 0 ? accepted : resolveContext(provider, context));
		}
		for (const provider of required.values()) {
			const index = contexts.findIndex((entry) => {
				const next = providers.get(entry.name);
				return next !== void 0 && next.order > provider.order;
			});
			contexts.splice(index < 0 ? contexts.length : index, 0, resolveContext(provider, context));
		}
		return {
			...assembly,
			contexts
		};
	}
	/**
	* Assemble global and scoped providers, detach tool parameters, apply
	* canonical ordering, then run the presentation waterfall. Scoped variables
	* shadow globals; section IDs have one effective owner. The waterfall's text is authoritative except
	* that an effective complete section is restored afterwards as the sole
	* prompt section; tool declarations stay provider-owned. Section text and
	* lifecycle are fixed here; `systemUpdates()` compares them with committed state later.
	* @param context - the optional scope, model step, and plugin-defined assembly fields.
	* @returns the post-waterfall presentation and the system updates for the supplied Session.
	*/
	async assemble(context = {}) {
		const scope = context.scope;
		const session = context.session;
		const committed = session === void 0 ? void 0 : this.admission.stateOf(session);
		const retained = context.session === void 0 ? /* @__PURE__ */ new Map() : this.sessionSources.get(context.session) ?? /* @__PURE__ */ new Map();
		if (context.session !== void 0) this.sessionSources.set(context.session, retained);
		const scopeLayers = this.layers.chainLayers(scope);
		const visibleLayers = [this.layers.global, ...scopeLayers];
		const sectionByName = /* @__PURE__ */ new Map();
		const visibleRegistrations = /* @__PURE__ */ new Map();
		for (const layer of visibleLayers) for (const [name, registrations] of layer.sections) {
			const inherited = visibleRegistrations.get(name) ?? [];
			visibleRegistrations.set(name, inherited.concat(registrations));
			for (const registration of registrations) sectionByName.set(name, registration.definition);
		}
		for (const [name, registrations] of visibleRegistrations) retained.set(name, registrations);
		const admittedNames = new Set(committed?.sections.map((section) => section.name));
		for (const [name, registrations] of retained) {
			let retiredDefinition;
			let lastDisposal = -1;
			for (const registration of registrations) {
				const disposedAt = registration.disposedAt;
				if (disposedAt === void 0) {
					retiredDefinition = void 0;
					break;
				}
				if (disposedAt > lastDisposal) {
					retiredDefinition = registration.definition;
					lastDisposal = disposedAt;
				}
			}
			if (retiredDefinition === void 0) continue;
			if (!admittedNames.has(name)) {
				retained.delete(name);
				continue;
			}
			sectionByName.set(name, {
				name,
				order: retiredDefinition.order,
				text: retiredDefinition.retirement ?? `The earlier instructions from ${name} no longer apply.`,
				interpolate: false,
				retire: true
			});
		}
		const runtimeContextSuppressed = visibleLayers.some((layer) => !layer.runtimeContextSuppressors.isEmpty());
		const variables = {};
		for (const layer of visibleLayers) for (const [name, provider] of layer.variables.entries()) variables[name] = provider(context);
		const contextByName = this.layers.merge(scope, (layer) => layer.contexts);
		const providers = visibleLayers.flatMap((layer) => [...layer.toolProviders.values()]);
		const collected = [];
		const knownNames = /* @__PURE__ */ new Set();
		for (const provider of providers) {
			const result = provider(context);
			const schemas = result.schemas.map(({ name, description, parameters, deferLoading }) => ({
				name,
				description,
				parameters: structuredClone(parameters),
				...deferLoading === true ? { deferLoading } : {}
			}));
			collected.push(...schemas);
			const acceptedKnownNames = result.knownNames ?? schemas.map((tool) => tool.name);
			for (const name of acceptedKnownNames) knownNames.add(name);
		}
		const sectionDefinitions = [...sectionByName.values()].sort(comparePromptSections);
		const completeSections = sectionDefinitions.filter((section) => section.complete === true);
		if (completeSections.length > 1) throw new Error(`multiple complete prompt sections are active: ${completeSections.map((section) => JSON.stringify(section.name)).join(", ")}`);
		const sections = [];
		let completeSection;
		for (const section of sectionDefinitions) {
			const text = typeof section.text === "function" ? section.text(context) : section.text;
			const assembled = {
				name: section.name,
				order: section.order,
				text
			};
			if (section.interpolate !== void 0) assembled.interpolate = section.interpolate;
			if (section.replacement !== void 0) assembled.replacement = section.replacement;
			if (section.retire !== void 0) assembled.retire = section.retire;
			if (section.complete !== void 0) assembled.complete = section.complete;
			if (section.complete === true) completeSection = { ...assembled };
			sections.push(assembled);
		}
		const tools = orderTools(collected, this.toolOrder, knownNames);
		const assembly = {
			sections,
			contexts: [...contextByName.values()].filter((entry) => !runtimeContextSuppressed || entry.required === true).sort((a, b) => a.order - b.order).map((entry) => resolveContext(entry, context)),
			variables
		};
		const transformed = await this.ctx.waterfall(scopeTarget(this, scope), "system-prompt/assemble", assembly, context, () => Promise.resolve(assembly));
		const presentation = {
			...transformed,
			sections: [...transformed.sections].sort(comparePromptSections)
		};
		if (completeSection !== void 0) presentation.sections = [completeSection];
		if (runtimeContextSuppressed) {
			const requiredNames = new Set([...contextByName.values()].filter((entry) => entry.required === true).map((entry) => entry.name));
			presentation.contexts = transformed.contexts.filter((entry) => requiredNames.has(entry.name));
		}
		if (session === void 0) return {
			...presentation,
			tools,
			systemUpdates: () => []
		};
		const renderedSections = presentation.sections.map((section) => {
			const text = section.interpolate === false ? section.text : interpolate(section, presentation.variables, "section");
			if (section.retire) return {
				kind: "retired",
				name: section.name,
				order: section.order,
				notice: text.trim(),
				complete: section.complete === true
			};
			return {
				kind: "active",
				name: section.name,
				order: section.order,
				text: text.trim(),
				replacement: section.replacement?.trim(),
				complete: section.complete === true
			};
		});
		assertDistinctSections(renderedSections);
		return {
			...presentation,
			tools,
			systemUpdates: (retry) => this.systemUpdates(session, renderedSections, retry)
		};
	}
	/** Writes that bring a Session's committed sections to one assembly's captured sections. */
	systemUpdates(session, sections, retry) {
		const state = this.admission.stateOf(session);
		if (retry && !state.needsRebuild) return [];
		const admission = assembleSystemAdmission(state, sections);
		if (admission.kind === "append") return (admission.messages.length === 0 && session.surface.nodes.length === 0 ? [createMessage({
			role: "system",
			content: [],
			source: {
				kind: "system-prompt",
				sections: []
			}
		})] : admission.messages).map((message) => ({
			message,
			intent: { surfaceOp: "append" }
		}));
		const [head, ...additions] = session.surface.systemNodes;
		const updates = [];
		for (const { seq, isEmpty } of additions) {
			if (isEmpty) continue;
			const message = createMessage({
				role: "system",
				content: [],
				source: {
					kind: "system-prompt",
					sections: []
				}
			});
			updates.push({
				message,
				intent: {
					surfaceOp: {
						op: "replace",
						startSeq: seq,
						endSeq: seq
					},
					sourceEventSeqs: [seq]
				}
			});
		}
		updates.push({
			message: admission.message,
			intent: head === void 0 ? { surfaceOp: "append" } : {
				surfaceOp: {
					op: "replace",
					startSeq: head.seq,
					endSeq: head.seq
				},
				sourceEventSeqs: [head.seq]
			}
		});
		return updates;
	}
});
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/shared-DQyaYz78.js
/** Composable tool registries and the batches `ctx.tools.execute()` runs. @module */
/** A drained batch failed internally; only the included results are committed. */
var ToolBatchExecutionError = class extends Error {
	partial;
	constructor(cause, partial) {
		super("Tool batch execution failed", { cause });
		this.partial = partial;
		this.name = "ToolBatchExecutionError";
	}
};
/** The selected root registry is missing or unloaded; another registry must not take its calls. */
var ToolRegistryUnavailableError = class extends HarnessError {
	constructor() {
		super("The selected tool registry is unavailable. Load a native or PTC tool registry in this composition before running the agent.", "TOOL_REGISTRY_UNAVAILABLE");
		this.name = "ToolRegistryUnavailableError";
	}
};
/**
* Enforced JSON Schema subset shared by tool outputs, generated PTC mode
* types, subagents, and workflows. The subset accepts any JSON root, an
* annotation-only schema for unconstrained JSON, one scalar `type`, object
* `properties`/`required`/boolean `additionalProperties`, array `items`,
* type-correct scalar `enum`/`const`, and exact-one `oneOf`.
*
* Unsupported or misplaced keywords reject rather than being accepted without
* enforcement. Consumers that require an object root apply
* {@link assertObjectJsonSchema} before accepting input.
* @module dsh-tools/json-schema
*/
/**
* Thrown when a raw schema falls outside the enforced subset. `violations`
* lists every offending path instead of stopping at the first author error.
*/
var JsonSchemaError = class extends HarnessError {
	/** Individual schema violations in walk order. */
	violations;
	constructor(violations) {
		super(`unsupported JSON schema: ${violations.join("; ")}`, "UNSUPPORTED_SCHEMA");
		this.name = "JsonSchemaError";
		this.violations = violations;
	}
};
const CONSTRAINT_KEYWORDS = /* @__PURE__ */ new Set([
	"type",
	"oneOf",
	"properties",
	"required",
	"additionalProperties",
	"items",
	"enum",
	"const"
]);
const ANNOTATION_KEYWORDS = /* @__PURE__ */ new Set([
	"description",
	"title",
	"default",
	"examples"
]);
const SCHEMA_TYPES = [
	"object",
	"array",
	"string",
	"number",
	"integer",
	"boolean",
	"null"
];
/** Whether a realm-owned intrinsic prototype is backed by its native constructor. */
function hasIntrinsicConstructor(prototype, name) {
	const constructor = Object.getOwnPropertyDescriptor(prototype, "constructor")?.value;
	if (typeof constructor !== "function") return false;
	try {
		return constructor.name === name && constructor.prototype === prototype && Function.prototype.toString.call(constructor) === `function ${name}() { [native code] }`;
	} catch {
		return false;
	}
}
/** Whether a candidate is one realm's intrinsic `Object.prototype`. */
function isIntrinsicObjectPrototype(value) {
	return Object.getPrototypeOf(value) === null && hasIntrinsicConstructor(value, "Object");
}
/**
* Test for a realm-agnostic plain JSON record without accepting arrays or
* exotic objects.
* @param value - candidate record from any JavaScript realm.
* @returns Whether the value has a plain-object prototype chain.
*/
function isPlainJsonRecord(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	try {
		const prototype = Object.getPrototypeOf(value);
		return prototype === null || typeof prototype === "object" && isIntrinsicObjectPrototype(prototype);
	} catch {
		return false;
	}
}
/** Whether an array uses one realm's intrinsic `Array.prototype`. */
function hasPlainArrayPrototype(value) {
	const prototype = Object.getPrototypeOf(value);
	if (!Array.isArray(prototype) || !hasIntrinsicConstructor(prototype, "Array")) return false;
	const objectPrototype = Object.getPrototypeOf(prototype);
	return typeof objectPrototype === "object" && objectPrototype !== null && isIntrinsicObjectPrototype(objectPrototype);
}
/** Return whether a record contains only own enumerable string keys. */
function hasOnlyEnumerableStringKeys(value) {
	try {
		return Reflect.ownKeys(value).every((key) => typeof key === "string" && Object.prototype.propertyIsEnumerable.call(value, key));
	} catch {
		return false;
	}
}
/**
* Test for an ordinary schema record whose keys survive JSON projection.
* @param value - candidate record from any JavaScript realm.
* @returns Whether the record has an intrinsic prototype and only own enumerable string keys.
*/
function isJsonSchemaRecord(value) {
	return isPlainJsonRecord(value) && hasOnlyEnumerableStringKeys(value);
}
/**
* Test for a dense ordinary array with no JSON-invisible decorations.
* @param value - candidate array from any JavaScript realm.
* @returns Whether the array is intrinsic, dense, and undecorated.
*/
function isPlainJsonArray(value) {
	if (!Array.isArray(value)) return false;
	try {
		if (!hasPlainArrayPrototype(value) || Reflect.ownKeys(value).length !== value.length + 1) return false;
		for (let index = 0; index < value.length; index++) if (!Object.hasOwn(value, index)) return false;
		return true;
	} catch {
		return false;
	}
}
/** Lossless finite JSON number, excluding negative zero. */
function isJsonNumber(value) {
	return typeof value === "number" && Number.isFinite(value) && !Object.is(value, -0);
}
/** Whether a scalar is valid for one declared schema type. */
function scalarMatches(type, value) {
	switch (type) {
		case "string": return typeof value === "string";
		case "number": return isJsonNumber(value);
		case "integer": return isJsonNumber(value) && Number.isInteger(value);
		case "boolean": return typeof value === "boolean";
		case "null": return value === null;
		/* v8 ignore next -- JsonSchemaScalarType is closed; this retains compile-time exhaustiveness. */
		default: return assertNever(type, "JsonSchemaType");
	}
}
/** Keywords that are invalid beside `oneOf`. */
const ONE_OF_SIBLING_KEYWORDS = [
	"properties",
	"required",
	"additionalProperties",
	"items",
	"enum",
	"const"
];
/** Validate object-only fields after its property schemas have been visited. */
function checkObjectSchemaTail(node, path, properties, violations) {
	const hasRequired = Object.hasOwn(node, "required");
	const required = hasRequired ? node.required : void 0;
	if (hasRequired) if (!isPlainJsonArray(required) || required.some((entry) => typeof entry !== "string")) violations.push(`${path}.required must be an array of strings`);
	else {
		const declared = isJsonSchemaRecord(properties) ? properties : {};
		for (const key of required) if (!Object.hasOwn(declared, key)) violations.push(`${path}.required names "${key}" which is not in properties`);
	}
	if (Object.hasOwn(node, "additionalProperties") && typeof node.additionalProperties !== "boolean") violations.push(`${path}.additionalProperties must be a boolean`);
}
/** Collect every violation for one raw schema tree without using the JavaScript call stack. */
function checkSchemaNode(root, rootPath, violations, seen) {
	const tasks = [{
		kind: "enter",
		node: root,
		path: rootPath
	}];
	for (let task = tasks.pop(); task !== void 0; task = tasks.pop()) {
		if (task.kind === "leave") {
			seen.delete(task.node);
			continue;
		}
		if (task.kind === "one-of-tail") {
			for (const key of ONE_OF_SIBLING_KEYWORDS) if (Object.hasOwn(task.node, key)) violations.push(`${task.path}.${key} is not supported beside oneOf`);
			continue;
		}
		if (task.kind === "object-tail") {
			checkObjectSchemaTail(task.node, task.path, task.properties, violations);
			continue;
		}
		const { node, path } = task;
		if (!isJsonSchemaRecord(node)) {
			violations.push(`${path} must be a schema object`);
			continue;
		}
		if (seen.has(node)) {
			violations.push(`${path} is circular`);
			continue;
		}
		seen.add(node);
		tasks.push({
			kind: "leave",
			node
		});
		for (const key of Object.keys(node)) {
			if (CONSTRAINT_KEYWORDS.has(key)) continue;
			if (ANNOTATION_KEYWORDS.has(key)) {
				try {
					if (!isJsonValue(node[key])) violations.push(`${path}.${key} annotation must be lossless JSON data`);
				} catch {
					violations.push(`${path}.${key} annotation must be lossless JSON data`);
				}
				continue;
			}
			violations.push(`${path}.${key} is not a supported keyword (subset: type/oneOf/properties/required/additionalProperties/items/enum/const + annotations)`);
		}
		if (Object.hasOwn(node, "description") && typeof node.description !== "string") violations.push(`${path}.description must be a string`);
		if (Object.hasOwn(node, "title") && typeof node.title !== "string") violations.push(`${path}.title must be a string`);
		const hasType = Object.hasOwn(node, "type");
		const hasOneOf = Object.hasOwn(node, "oneOf");
		if (hasType && hasOneOf) {
			violations.push(`${path} cannot declare both type and oneOf`);
			continue;
		}
		if (!hasType && !hasOneOf) {
			for (const key of ONE_OF_SIBLING_KEYWORDS) if (Object.hasOwn(node, key)) violations.push(`${path}.${key} requires type or oneOf`);
			continue;
		}
		if (hasOneOf) {
			const oneOf = node.oneOf;
			tasks.push({
				kind: "one-of-tail",
				node,
				path
			});
			if (!isPlainJsonArray(oneOf) || oneOf.length < 2) violations.push(`${path}.oneOf must be an array of at least two schemas`);
			else for (let index = oneOf.length - 1; index >= 0; index--) tasks.push({
				kind: "enter",
				node: oneOf[index],
				path: `${path}.oneOf[${index}]`
			});
			continue;
		}
		const type = node.type;
		if (typeof type !== "string" || !SCHEMA_TYPES.includes(type)) {
			violations.push(Array.isArray(type) ? `${path}.type must be a single type string (type arrays are not supported)` : `${path}.type must be one of ${SCHEMA_TYPES.join("/")}`);
			continue;
		}
		const schemaType = type;
		for (const [key, types] of Object.entries({
			properties: ["object"],
			required: ["object"],
			additionalProperties: ["object"],
			items: ["array"],
			enum: [
				"string",
				"number",
				"integer",
				"boolean",
				"null"
			],
			const: [
				"string",
				"number",
				"integer",
				"boolean",
				"null"
			]
		})) if (Object.hasOwn(node, key) && !types.includes(schemaType)) violations.push(`${path}.${key} is not supported on type "${schemaType}"`);
		switch (schemaType) {
			case "object": {
				const properties = Object.hasOwn(node, "properties") ? node.properties : void 0;
				tasks.push({
					kind: "object-tail",
					node,
					path,
					properties
				});
				if (Object.hasOwn(node, "properties")) if (!isJsonSchemaRecord(properties)) violations.push(`${path}.properties must be an object of schemas`);
				else {
					const entries = Object.entries(properties);
					for (let index = entries.length - 1; index >= 0; index--) {
						const entry = entries[index];
						/* v8 ignore next -- the loop is bounded by the captured entry count. */
						if (entry === void 0) continue;
						tasks.push({
							kind: "enter",
							node: entry[1],
							path: `${path}.properties.${entry[0]}`
						});
					}
				}
				break;
			}
			case "array":
				if (Object.hasOwn(node, "items")) tasks.push({
					kind: "enter",
					node: node.items,
					path: `${path}.items`
				});
				break;
			case "string":
			case "number":
			case "integer":
			case "boolean":
			case "null": {
				const hasEnum = Object.hasOwn(node, "enum");
				const allowed = hasEnum ? node.enum : void 0;
				const enumValid = isPlainJsonArray(allowed) && allowed.length > 0 && allowed.every((entry) => scalarMatches(schemaType, entry));
				if (hasEnum && !enumValid) violations.push(`${path}.enum must be a non-empty array of ${schemaType} values`);
				const hasConst = Object.hasOwn(node, "const");
				const declaredConst = hasConst ? node.const : void 0;
				const constValid = scalarMatches(schemaType, declaredConst);
				if (hasConst) {
					if (!constValid) violations.push(`${path}.const must be a ${schemaType} value`);
					else if (enumValid && !allowed.includes(declaredConst)) violations.push(`${path}.const must be one of ${path}.enum when both are declared`);
				}
				break;
			}
			/* v8 ignore next -- schemaType was narrowed from the closed SCHEMA_TYPES table above. */
			default: assertNever(schemaType, "JsonSchemaType");
		}
	}
}
/**
* Assert that an arbitrary raw schema uses only the enforced subset.
* Annotation-only schemas are accepted as the standard unconstrained-JSON
* form; callers that require an object root use {@link assertObjectJsonSchema}.
* @param schema - untrusted raw JSON Schema.
* @returns Assertion that the schema belongs to the supported subset.
*/
function assertSupportedJsonSchema(schema) {
	const violations = [];
	checkSchemaNode(schema, "schema", violations, /* @__PURE__ */ new Set());
	if (violations.length > 0) throw new JsonSchemaError(violations);
}
/** Safely test the lossless JSON boundary when a getter may throw. */
function safelyIsJsonValue(value) {
	try {
		return isJsonValue(value);
	} catch {
		return false;
	}
}
/** Root-aware diagnostic path for the parameter validator's empty sentinel. */
function diagnosticPath(path) {
	return path === "" ? "arguments" : path;
}
/** Append one object property without a leading dot at an implicit root. */
function propertyPath(path, key) {
	return path === "" ? key : `${path}.${key}`;
}
/** The generic exception-containment diagnostic owned by one valid schema node. */
function losslessValueViolation(path) {
	return [`"${diagnosticPath(path)}" must be a lossless JSON value`];
}
/** Append diagnostics without spreading a potentially wide child result as call arguments. */
function appendViolations(target, source) {
	for (const violation of source) target.push(violation);
}
/** Initialize one validation frame with empty aggregation state. */
function valueFrame(node, value, path) {
	return {
		node,
		value,
		path,
		catches: false,
		phase: "start",
		children: [],
		childIndex: 0,
		violations: [],
		tailViolations: [],
		matches: 0
	};
}
/** Validate one scalar node after its primitive type check. */
function checkScalarValue(node, value, path) {
	const allowed = Object.hasOwn(node, "enum") ? node.enum : void 0;
	if (allowed !== void 0 && !allowed.includes(value)) return [`"${diagnosticPath(path)}" must be one of ${JSON.stringify(allowed)}`];
	if (Object.hasOwn(node, "const") && value !== node.const) return [`"${diagnosticPath(path)}" must be ${JSON.stringify(node.const)}`];
	return [];
}
/** Validate one trusted schema/value pair with explicit frames rather than recursive calls. */
function checkValue(schema, value, path) {
	const frames = [valueFrame(schema, value, path)];
	let rootResult;
	const receive = (result) => {
		const parent = frames.at(-1);
		if (parent === void 0) {
			rootResult = result;
			return;
		}
		if (parent.kind === "oneOf") {
			if (result.length === 0) parent.matches++;
		} else appendViolations(parent.violations, result);
	};
	const finish = (result) => {
		frames.pop();
		receive(result);
	};
	while (frames.length > 0) {
		const frame = frames.at(-1);
		/* v8 ignore next -- the loop condition guarantees a current frame. */
		if (frame === void 0) break;
		try {
			if (frame.phase === "children") {
				if (frame.childIndex < frame.children.length) {
					const child = frame.children[frame.childIndex];
					/* v8 ignore next -- childIndex is bounded by children.length. */
					if (child === void 0) throw new Error("missing schema-value child frame");
					frame.childIndex++;
					frames.push(valueFrame(child.node, child.value, child.path));
					continue;
				}
				if (frame.kind === "oneOf") {
					finish(frame.matches === 1 ? [] : [`"${diagnosticPath(frame.path)}" must match exactly one oneOf branch (matched ${frame.matches})`]);
					continue;
				}
				appendViolations(frame.violations, frame.tailViolations);
				if (frame.violations.length > 0) finish(frame.violations);
				else if (frame.kind === "object") finish(safelyIsJsonValue(frame.value) ? [] : [`"${diagnosticPath(frame.path)}" must be a lossless JSON object`]);
				else finish(safelyIsJsonValue(frame.value) ? [] : [`"${diagnosticPath(frame.path)}" must be a dense lossless JSON array`]);
				continue;
			}
			const nodeType = Object.hasOwn(frame.node, "type") ? frame.node.type : void 0;
			frame.catches = !(nodeType !== void 0 && !SCHEMA_TYPES.includes(nodeType));
			const oneOf = Object.hasOwn(frame.node, "oneOf") ? frame.node.oneOf : void 0;
			if (oneOf !== void 0) {
				frame.kind = "oneOf";
				frame.children = Array.from(oneOf, (branch) => ({
					node: branch,
					value: frame.value,
					path: frame.path
				}));
				frame.childIndex = 0;
				frame.matches = 0;
				frame.phase = "children";
				continue;
			}
			if (nodeType === void 0) {
				finish(safelyIsJsonValue(frame.value) ? [] : losslessValueViolation(frame.path));
				continue;
			}
			switch (nodeType) {
				case "object": {
					if (!isPlainJsonRecord(frame.value)) {
						finish([`"${diagnosticPath(frame.path)}" must be an object`]);
						break;
					}
					const properties = Object.hasOwn(frame.node, "properties") ? frame.node.properties ?? {} : {};
					const violations = [];
					const required = Object.hasOwn(frame.node, "required") ? frame.node.required ?? [] : [];
					for (const key of required) if (!Object.hasOwn(frame.value, key) || frame.value[key] === void 0) violations.push(`missing required property "${propertyPath(frame.path, key)}"`);
					const children = [];
					for (const [key, child] of Object.entries(properties)) {
						if (!Object.hasOwn(frame.value, key) || frame.value[key] === void 0) continue;
						children.push({
							node: child,
							value: frame.value[key],
							path: propertyPath(frame.path, key)
						});
					}
					const tailViolations = [];
					if (Object.hasOwn(frame.node, "additionalProperties") && frame.node.additionalProperties === false) {
						for (const key of Object.keys(frame.value)) if (!Object.hasOwn(properties, key)) tailViolations.push(`"${propertyPath(frame.path, key)}" is not a declared property (additionalProperties: false)`);
					}
					frame.kind = "object";
					frame.children = children;
					frame.childIndex = 0;
					frame.violations = violations;
					frame.tailViolations = tailViolations;
					frame.phase = "children";
					break;
				}
				case "array": {
					if (!Array.isArray(frame.value)) {
						finish([`"${diagnosticPath(frame.path)}" must be an array`]);
						break;
					}
					const items = Object.hasOwn(frame.node, "items") ? frame.node.items : void 0;
					const children = items === void 0 ? [] : frame.value.flatMap((entry, index) => [{
						node: items,
						value: entry,
						path: `${frame.path}[${index}]`
					}]);
					frame.kind = "array";
					frame.children = children;
					frame.childIndex = 0;
					frame.violations = [];
					frame.phase = "children";
					break;
				}
				case "string":
					finish(typeof frame.value === "string" ? checkScalarValue(frame.node, frame.value, frame.path) : [`"${diagnosticPath(frame.path)}" must be a string`]);
					break;
				case "number":
					finish(typeof frame.value !== "number" ? [`"${diagnosticPath(frame.path)}" must be a number`] : !isJsonNumber(frame.value) ? [`"${diagnosticPath(frame.path)}" must be a finite JSON number`] : checkScalarValue(frame.node, frame.value, frame.path));
					break;
				case "integer":
					finish(!isJsonNumber(frame.value) || !Number.isInteger(frame.value) ? [`"${diagnosticPath(frame.path)}" must be an integer`] : checkScalarValue(frame.node, frame.value, frame.path));
					break;
				case "boolean":
					finish(typeof frame.value === "boolean" ? checkScalarValue(frame.node, frame.value, frame.path) : [`"${diagnosticPath(frame.path)}" must be a boolean`]);
					break;
				case "null":
					finish(frame.value === null ? checkScalarValue(frame.node, frame.value, frame.path) : [`"${diagnosticPath(frame.path)}" must be null`]);
					break;
				default: finish(assertNever(nodeType, "JsonSchemaType"));
			}
		} catch (error) {
			let failed = frames.pop();
			while (failed !== void 0 && !failed.catches) failed = frames.pop();
			if (failed === void 0) throw error;
			receive(losslessValueViolation(failed.path));
		}
	}
	/* v8 ignore next -- every root frame finishes or throws. */
	return rootResult ?? losslessValueViolation(path);
}
/**
* Validate a candidate value against an asserted raw schema. The function is
* total for arbitrary values and returns path-qualified violations.
* @param schema - a schema accepted by {@link assertSupportedJsonSchema}.
* @param value - the candidate JSON value.
* @param path - root label used in diagnostics.
* @returns All violations in walk order; empty means valid.
*/
function validateJsonSchemaValue(schema, value, path = "value") {
	return checkValue(schema, value, path);
}
/**
* Error identities the registry records on failed tool results. The values are
* persisted contract; the entry does not re-export them, and consumers compare
* the recorded strings.
* @module
*/
/** Error name the registry records when approval does not grant a call. */
const APPROVAL_ERROR_NAME = "ApprovalError";
/** Approval code for a call the user rejected. */
const APPROVAL_REJECTED = "APPROVAL_REJECTED";
/** Approval code for an approval request cancelled without a caller cancellation. */
const APPROVAL_CANCELLED = "APPROVAL_CANCELLED";
/** Approval code for a call that needs approval when no approval service, Agent, or channel can answer it. */
const APPROVAL_UNAVAILABLE = "APPROVAL_UNAVAILABLE";
/** Code of `HostUnsupportedError`. */
const HOST_UNSUPPORTED = "HOST_UNSUPPORTED";
/** Tool definitions and invocation data shared by tool registries. @module */
/** Reserved model-facing program transport name. */
const RUN_CODE_NAME = "run_code";
/**
* A tool name resolves to more than one candidate in the scope that decides it,
* or a registry inclusion reaches the registry that is being queried.
*/
var ToolCompositionError = class extends HarnessError {
	/**
	* @param message - names the ambiguous tool or the inclusion cycle.
	*/
	constructor(message) {
		super(message, "INVALID_TOOL_COMPOSITION");
		this.name = "ToolCompositionError";
	}
};
/** A call targets a non-local host that its tool does not support. */
var HostUnsupportedError = class extends HarnessError {
	toolName;
	host;
	/**
	* @param toolName - called tool.
	* @param host - host the call targets.
	*/
	constructor(toolName, host) {
		super(`tool "${toolName}" runs only on the local host, but this call targets host "${host}"; switch back to the local host or use a tool that supports execution hosts`, HOST_UNSUPPORTED);
		this.toolName = toolName;
		this.host = host;
		this.name = "HostUnsupportedError";
	}
};
/** Canonical error code for cancellation after a tool body was invoked. */
const TOOL_ABORTED = "ABORTED";
/** Canonical error code for cancellation before a tool body was invoked. */
const TOOL_ABORTED_BEFORE_DISPATCH = "ABORTED_BEFORE_DISPATCH";
/**
* Thrown (internally) when a call names no definition its caller may execute.
* Extends {@link HarnessError} (`code: 'UNKNOWN_TOOL'`) so an unknown-tool
* failure is as routable as a tool-thrown one — retry/sandbox/replay code can
* distinguish it from a tool body's own error.
*/
var ToolNotFoundError = class extends HarnessError {
	/**
	* @param toolName - the name the caller asked for.
	* @param callable - the entries the caller can call directly, which the message
	*   lists; given when the name is a tool the caller can reach only from those
	*   entries, such as a program binding, and omitted otherwise. An empty list
	*   adds nothing to the message.
	*/
	constructor(toolName, callable = []) {
		super(callable.length === 0 ? `unknown tool "${toolName}"` : `unknown tool "${toolName}"; tools you can call directly: ${callable.join(", ")}`, "UNKNOWN_TOOL");
		this.name = "ToolNotFoundError";
	}
};
/** Thrown when a tool body or post-policy value violates its declared output. */
var ToolOutputError = class extends HarnessError {
	/** Schema/value violations in validation order. */
	violations;
	constructor(toolName, violations) {
		super(`tool "${toolName}" returned invalid output: ${violations.join("; ")}`, "INVALID_TOOL_OUTPUT");
		this.name = "ToolOutputError";
		this.violations = violations;
	}
};
/** Flat registrations and live inclusions shared by registry implementations. @module */
/** Several different definitions that one place offers under one name. */
var AmbiguousCandidate = class {
	definitions;
	/** @param definitions - the conflicting definitions in the order the place offers them. */
	constructor(definitions) {
		this.definitions = definitions;
	}
};
/**
* Add one definition to a place's candidate for its name; the same definition
* reached twice stays one candidate, and different definitions conflict.
* @param existing - the candidate collected so far, if any.
* @param definition - a definition the place offers under the same name.
* @returns the merged candidate.
*/
function mergeToolCandidate(existing, definition) {
	if (existing === void 0 || existing === definition) return definition;
	const definitions = existing instanceof AmbiguousCandidate ? existing.definitions : [existing];
	return definitions.includes(definition) ? existing : new AmbiguousCandidate([...definitions, definition]);
}
/**
* Validate one definition before a registry retains it.
* @param definition - definition supplied to `register()`.
* @throws TypeError when the output declaration or timeout is invalid.
* @throws Error when the definition uses the reserved `run_code` name.
*/
function assertToolDefinition(definition) {
	const name = definition.name;
	const output = definition.output;
	if (output === void 0 || typeof output !== "object" || typeof output.render !== "function" || output.presentationMeta !== void 0 && typeof output.presentationMeta !== "function") throw new TypeError(`tool "${name}" must declare output { schema, render, presentationMeta? }`);
	assertSupportedJsonSchema(output.schema);
	const timeoutMs = definition.timeoutMs;
	if (timeoutMs !== void 0 && (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) throw new TypeError(`tool "${name}" timeoutMs must be a positive finite number`);
	if (name === "run_code") throw new Error(`tool name "${RUN_CODE_NAME}" is reserved for the PTC program entry and cannot be registered or shadowed`);
}
/**
* Collect one place's candidates: its own registrations, then the entries of
* each included registry for the viewing scope. The same definition reached
* twice stays one candidate; different definitions under one name conflict.
* @param own - definitions this place offers itself; a repeated name merges like an included one.
* @param sources - registries included in this place.
* @param scope - viewing scope passed to every included registry.
* @returns candidates by name in first-seen order.
*/
function collectToolCandidates(own, sources, scope) {
	const candidates = /* @__PURE__ */ new Map();
	const add = (definition) => {
		candidates.set(definition.name, mergeToolCandidate(candidates.get(definition.name), definition));
	};
	for (const definition of own) add(definition);
	for (const source of sources) for (const definition of source.getAll(scope)) add(definition);
	return candidates;
}
/**
* Find one name among a place's registration and its included registries.
* @param own - the place's own registration with the name, if any.
* @param sources - registries included in the place.
* @param name - tool name to find.
* @param scope - viewing scope passed to every included registry.
* @returns the definition, the conflicting definitions when several differ, or undefined.
*/
function findToolCandidate(own, sources, name, scope) {
	let found = own;
	for (const source of sources) {
		const definition = source.get(name, scope);
		if (definition !== void 0) found = mergeToolCandidate(found, definition);
	}
	return found;
}
/**
* Resolve one deciding candidate.
* @param name - tool name being resolved.
* @param candidate - the deciding place's candidate, if any.
* @returns the definition, or undefined when no place offers the name.
* @throws ToolCompositionError when the deciding place offers several definitions.
*/
function resolveToolCandidate(name, candidate) {
	if (candidate instanceof AmbiguousCandidate) throw ambiguousTool(name, candidate);
	return candidate;
}
/**
* Resolve every visible candidate.
* @param candidates - deciding candidates by name.
* @returns definitions in candidate order.
* @throws ToolCompositionError when any visible name is ambiguous.
*/
function resolveToolCandidates(candidates) {
	const definitions = [];
	for (const [name, candidate] of candidates) {
		if (candidate instanceof AmbiguousCandidate) throw ambiguousTool(name, candidate);
		definitions.push(candidate);
	}
	return definitions;
}
/**
* List every definition of the candidates, keeping each conflict's definitions
* so a registry that includes this list decides the name in its own place.
* @param candidates - candidates by name.
* @returns definitions in candidate order.
*/
function listToolCandidates(candidates) {
	return [...candidates.values()].flatMap((candidate) => candidate instanceof AmbiguousCandidate ? candidate.definitions : [candidate]);
}
/**
* Resolve a registry listing to one definition per name.
* @param definitions - a registry's `getAll()` result.
* @returns definitions in first-seen order.
* @throws ToolCompositionError when the listing offers several definitions under one name.
*/
function resolveToolList(definitions) {
	return resolveToolCandidates(collectToolCandidates(definitions, [], void 0));
}
/**
* Build the failure for a name with several definitions in the place that
* decides it. The message quotes the first line of each definition's
* description so a developer can find the plugins that register them.
*/
function ambiguousTool(name, candidate) {
	return new ToolCompositionError(`tool "${name}" has several definitions in the scope that decides it (described as ${candidate.definitions.map((definition) => JSON.stringify(summaryLine(definition.description))).join(", ")}); register or include one definition per name`);
}
/** The first line of a description, shortened for a diagnostic. */
function summaryLine(description) {
	const line = description.split("\n", 1).join("");
	return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}
/**
* Execute raw calls with ordered policy and results around overlapping tool bodies.
* Abort drains started calls and synthesizes results for skipped calls. Internal
* failures drain before rejecting with the already committed results and context.
* Concurrency-safe calls run at most `input.maxParallelToolCalls` at once, or
* {@link DEFAULT_MAX_PARALLEL_TOOL_CALLS} without an override.
* @param input - raw calls, optional concurrency override, and optional Session owner.
* @param pipeline - invocation stages that resolve each call's definition.
* @returns model-ordered outcomes after every started body has settled.
* @throws RangeError when the explicit concurrency override is not a positive integer.
*/
async function executeToolBatch(input, pipeline) {
	const { calls: toolCalls, signal, agent, toolStep, maxParallelToolCalls } = input;
	if (maxParallelToolCalls !== void 0 && (!Number.isInteger(maxParallelToolCalls) || maxParallelToolCalls < 1)) throw new RangeError("maxParallelToolCalls must be a positive integer");
	const settlement = new BatchSettlement(input);
	try {
		const planned = toolCalls.map((block) => ({
			block,
			exec: {
				callId: block.id,
				name: block.name,
				arguments: parseArguments(block.arguments),
				...agent === void 0 ? {} : { agent },
				...toolStep === void 0 ? {} : { toolStep },
				signal
			}
		}));
		let next = 0;
		let concluded = false;
		while (next < planned.length) {
			const first = planned[next];
			const mode = pipeline.executionMode(first.exec).kind;
			const group = mode === "parallel" ? planned.slice(next) : [first];
			const outcome = await runGroup(pipeline, settlement, maxParallelToolCalls ?? 10, group, mode, signal);
			next += outcome.consumed;
			concluded ||= outcome.concluded;
			if (outcome.aborted) {
				for (const call of planned.slice(next)) settlement.skip(call.block);
				return settlement.result(concluded);
			}
		}
		return settlement.result(concluded);
	} catch (error) {
		throw new ToolBatchExecutionError(error, settlement.result());
	}
}
/** Parse model arguments, preserving invalid JSON as text and mapping empty input to `{}`. */
function parseArguments(raw) {
	try {
		return raw ? JSON.parse(raw) : {};
	} catch (_error) {
		return raw;
	}
}
/**
* Run one exclusive barrier or parallel pool. Later calls are reclassified
* before start; an exclusive reclassification waits for the current pool to
* drain and remains for the caller's next barrier. Results and contexts commit
* in model order. Abort stops starts, drains and commits started calls, accepts
* their contexts into the owning batch, records results for skipped calls, and
* returns an aborted outcome. Scheduler failure drains dispatches and rejects
* for the owning step to record recovery results.
*/
async function runGroup(pipeline, settlement, maxParallelToolCalls, group, mode, signal) {
	const slots = group.map(() => void 0);
	const callSeqs = group.map(() => void 0);
	let nextToStart = 0;
	let committed = 0;
	let started = 0;
	let aborted = signal.aborted;
	let concluded = false;
	let schedulerFailure;
	const throwSchedulerFailure = () => {
		if (schedulerFailure !== void 0) throw schedulerFailure.error;
	};
	const commitReady = async () => {
		while (committed < group.length) {
			const slot = slots[committed];
			if (slot === void 0) break;
			const call = group[committed];
			const result = await pipeline.complete(slot.exec, slot);
			settlement.commit(call.block, result, callSeqs[committed]);
			concluded ||= result.concludesTurn === true;
			committed++;
		}
	};
	const inFlight = /* @__PURE__ */ new Map();
	const startCall = async (index) => {
		const call = group[index];
		callSeqs[index] = settlement.start(call.block);
		started++;
		const prepared = await pipeline.prepare(call.exec);
		throwSchedulerFailure();
		switch (prepared.kind) {
			case "dispatch": {
				const promise = pipeline.dispatch(prepared.exec).then((outcome) => {
					slots[index] = {
						...outcome,
						exec: prepared.exec
					};
					return index;
				}, (error) => {
					schedulerFailure ??= { error };
					return index;
				});
				inFlight.set(index, promise);
				break;
			}
			case "post-result":
			case "final-result":
				slots[index] = prepared;
				break;
			/* v8 ignore next -- closed-union exhaustiveness guard */
			default: assertNever(prepared, "tool-call scheduler prepare result");
		}
	};
	const fillPool = async () => {
		while (!aborted && nextToStart < group.length && inFlight.size < maxParallelToolCalls) {
			const nextCall = group[nextToStart];
			if (nextToStart > 0 && mode === "parallel" && pipeline.executionMode(nextCall.exec).kind !== "parallel") break;
			await startCall(nextToStart);
			nextToStart++;
			throwSchedulerFailure();
			await commitReady();
			throwSchedulerFailure();
			if (signal.aborted) aborted = true;
		}
	};
	try {
		await fillPool();
		while (inFlight.size > 0) {
			const settledIndex = await Promise.race(inFlight.values());
			inFlight.delete(settledIndex);
			throwSchedulerFailure();
			await commitReady();
			throwSchedulerFailure();
			if (signal.aborted) aborted = true;
			await fillPool();
		}
	} catch (error) {
		schedulerFailure ??= { error };
		await Promise.allSettled(inFlight.values());
		throw schedulerFailure.error;
	}
	if (aborted) {
		for (const call of group.slice(started)) settlement.skip(call.block);
		return {
			consumed: group.length,
			aborted: true,
			concluded
		};
	}
	/* v8 ignore next -- unreachable: a non-aborted group commits every started call */
	if (committed !== started) throw new Error("tool-call scheduler: uncommitted settled calls");
	return {
		consumed: started,
		aborted: false,
		concluded
	};
}
/** Collect committed results and optionally append their durable Session events. */
var BatchSettlement = class {
	input;
	results = [];
	contexts = [];
	constructor(input) {
		this.input = input;
	}
	start(block) {
		if (this.input.log === void 0) return void 0;
		const { agent, log: { turn, step } } = this.input;
		return agent.session.append("tool/call", {
			turn,
			step,
			callId: block.id,
			name: block.name,
			arguments: block.arguments
		}).seq;
	}
	commit(block, result, callSeq) {
		if (this.input.log !== void 0) {
			const { agent, log: { turn, step } } = this.input;
			agent.session.append("tool/result", {
				turn,
				step,
				message: createToolResultMessage({
					callId: block.id,
					content: result.content,
					isError: result.isError
				}),
				...result.error?.info ? { error: result.error.info } : {},
				...result.meta !== void 0 ? { meta: result.meta } : {}
			}, {
				surfaceOp: "append",
				sourceEventSeqs: [callSeq]
			});
		}
		this.results.push({
			callId: block.id,
			result
		});
		this.contexts.push(...result.additionalContexts ?? []);
	}
	skip(block) {
		this.commit(block, {
			content: [{
				type: "text",
				text: "Error: tool call aborted before dispatch"
			}],
			isError: true,
			error: {
				message: "tool call aborted before dispatch",
				info: {
					name: "AbortError",
					code: TOOL_ABORTED_BEFORE_DISPATCH
				}
			}
		}, this.start(block));
	}
	result(concluded = this.results.some(({ result }) => result.concludesTurn === true)) {
		return {
			results: this.results,
			additionalContexts: this.contexts,
			concluded
		};
	}
};
/**
* Shared invocation stages for batch and program schedulers. Schedulers order
* prepare and complete calls while dispatch may overlap. Use executeToolBatch
* for complete calls, including a single-call batch.
*/
var ToolExecutionPipeline = class {
	ctx;
	source;
	tools;
	/**
	* @param ctx - registry context owning policy events and approval lookup.
	* @param source - registry lookup and refusals for every call this pipeline runs.
	*/
	constructor(ctx, source) {
		this.ctx = ctx;
		this.source = source;
		this.tools = ctx.tools;
	}
	resolveExecution(exec) {
		return this.source.get(exec.name, exec.agent, exec.toolStep);
	}
	/**
	* Run one source lookup or refusal for a call being prepared or dispatched.
	* A composition failure, such as two definitions that appear under the
	* call's name during a step, is logged once with its message, and the call
	* fails with a message the model can act on.
	* @param call - name, call id, and Agent of the call the lookup serves.
	* @param lookup - source lookup or refusal.
	* @returns the lookup result.
	* @throws ToolCompositionError with the model-facing message when the lookup meets a composition failure.
	*/
	lookup(call, lookup) {
		try {
			return lookup();
		} catch (error) {
			if (!(error instanceof ToolCompositionError)) throw error;
			const caller = call.agent === void 0 ? "" : ` from Agent ${call.agent.id}`;
			this.ctx.logger.warn(`tool "${call.name}" (call ${call.callId}${caller}) cannot run: ${error.message}`);
			throw new ToolCompositionError(`tool "${call.name}" cannot run because it is misconfigured in this environment; do not retry it; use another tool or tell the user`);
		}
	}
	/**
	* The definition prepare captured for one call, while the source still offers exactly it; checked as dispatch starts.
	* @throws ToolNotFoundError when prepare captured none or the source now resolves another definition or none.
	* @throws ToolCompositionError when the lookup meets a composition failure.
	*/
	capturedDefinition(exec) {
		const definition = this.dispatchedDefinition(exec);
		if (this.lookup(exec, () => this.resolveExecution(exec)) !== definition) throw new ToolNotFoundError(exec.name);
		return definition;
	}
	/**
	* The definition whose output contract a dispatched call's result follows. A
	* call that started keeps it even if its source withdraws the tool meanwhile.
	* @throws ToolNotFoundError when prepare captured no definition.
	*/
	dispatchedDefinition(exec) {
		const definition = exec.definition;
		if (definition === void 0) throw new ToolNotFoundError(exec.name);
		return definition;
	}
	/** Context deferred by a running tool body, keyed by its scheduler-owned execution. */
	deferredContexts = /* @__PURE__ */ new WeakMap();
	/** Executions whose tool body declared the current turn complete. */
	concludingExecutions = /* @__PURE__ */ new WeakSet();
	/** Original caller cancellation, kept outside the wrapper-mutable execution object. */
	cancellationStates = /* @__PURE__ */ new WeakMap();
	/** Definition-owned final content transform snapshotted before policy begins. */
	contentFinalizers = /* @__PURE__ */ new WeakMap();
	/** Execution-prepared content installed before post-execute policy. */
	contentProjectors = /* @__PURE__ */ new WeakMap();
	/**
	* Classify a pending call through the caller's visible tool definition. Only
	* an exact `true` is parallel; unknown, hidden, undeclared, invalid, or
	* throwing classifiers are exclusive, and so is a call whose lookup throws,
	* which preparation then fails alone.
	* @param exec - call name, parsed arguments, and optional agent scope.
	* @returns the fail-closed scheduling mode.
	*/
	executionMode(exec) {
		try {
			const tool = this.resolveExecution(exec);
			if (!tool?.isConcurrencySafe) return { kind: "exclusive" };
			return tool.isConcurrencySafe(exec.arguments) === true ? { kind: "parallel" } : { kind: "exclusive" };
		} catch {
			return { kind: "exclusive" };
		}
	}
	createExecution(exec) {
		const deferredContexts = [];
		const token = createExecutionToken();
		const callId = exec.callId;
		const rootCallId = exec.rootCallId ?? callId;
		const name = exec.name;
		const agent = exec.agent;
		const parent = exec.parent;
		const signal = exec.signal;
		let visible;
		let refusal;
		try {
			const call = {
				name,
				callId,
				...agent !== void 0 ? { agent } : {}
			};
			visible = this.lookup(call, () => this.source.get(name, agent, exec.toolStep));
			const rejection = this.lookup(call, () => this.source.reject?.(exec));
			if (rejection !== void 0) refusal = { error: rejection };
		} catch (error) {
			refusal = { error };
		}
		if (refusal !== void 0) visible = void 0;
		let capturedFinalizer = visible?.finalizeContent?.bind(visible);
		const capturedProjector = visible?.projectContent?.bind(visible);
		let args;
		try {
			const detached = snapshotJsonValue(exec.arguments);
			if (detached === void 0) throw new TypeError("tool execution arguments must be losslessly JSON-serializable");
			args = { value: deepFreeze(detached) };
		} catch (error) {
			args = { error };
		}
		let host;
		if (visible !== void 0 && "value" in args) try {
			host = this.resolveCallHost({
				callId,
				rootCallId,
				name,
				signal,
				arguments: args.value,
				...agent !== void 0 ? { agent } : {},
				...exec.toolStep !== void 0 ? { toolStep: exec.toolStep } : {},
				...parent !== void 0 ? { parent } : {}
			}, visible);
		} catch (error) {
			refusal = { error };
			visible = void 0;
			capturedFinalizer = void 0;
		}
		const concludingExecutions = this.concludingExecutions;
		const base = {
			token,
			callId,
			rootCallId,
			name,
			signal,
			...agent !== void 0 ? { agent } : {},
			...exec.toolStep !== void 0 ? { toolStep: exec.toolStep } : {},
			...visible !== void 0 ? { definition: visible } : {},
			...parent !== void 0 ? { parent } : {},
			...exec.schema !== void 0 ? { schema: exec.schema } : {},
			...host !== void 0 ? { host } : {},
			deferContext(context) {
				deferredContexts.push(context);
			},
			concludeTurn() {
				concludingExecutions.add(this);
			}
		};
		if ("error" in args) {
			const execution = {
				...base,
				arguments: void 0
			};
			this.contentFinalizers.set(execution, capturedFinalizer);
			return {
				kind: "final-result",
				exec: execution,
				result: toolErrorResult(args.error)
			};
		}
		const execution = {
			...base,
			arguments: args.value
		};
		this.deferredContexts.set(execution, deferredContexts);
		this.contentFinalizers.set(execution, capturedFinalizer);
		this.cancellationStates.set(execution, {
			callerSignal: signal,
			bodyInvoked: false
		});
		if (refusal !== void 0) return {
			kind: "final-result",
			exec: execution,
			result: signal.aborted ? toolAbortedBeforeDispatchResult() : toolErrorResult(refusal.error)
		};
		this.contentProjectors.set(execution, capturedProjector);
		return {
			kind: "ready",
			exec: execution
		};
	}
	/**
	* The target one call runs on: none for an `'explicit'` or `'independent'`
	* tool; otherwise a program call inherits the target its enclosing execution
	* was prepared with, and a root call asks its definition. The definition must
	* support it.
	* @param exec - the call with its snapshotted arguments.
	* @param definition - the definition the call resolved.
	* @returns the target, or undefined for the local host.
	* @throws HostUnsupportedError when the definition does not support the host.
	*/
	resolveCallHost(exec, definition) {
		if (definition.host === "explicit" || definition.host === "independent") return void 0;
		const host = exec.parent === void 0 ? definition.resolveHost?.(exec.arguments, exec) : exec.parent.host;
		if (host !== void 0 && definition.host !== "bound") throw new HostUnsupportedError(definition.name, host.id);
		return host;
	}
	/**
	* Snapshot input, assign its correlation token, settle a call the source
	* refuses, and run ordered pre-execute policy and guards for the others.
	* A refused call reaches no policy, approval, guard, or execution wrapper.
	* Cancellation skips a body that has not started and takes precedence over
	* a refusal.
	* @param input - the caller-supplied execution input.
	* @returns the prepared execution plus the next scheduler stage.
	*/
	async prepare(input) {
		const created = this.createExecution(input);
		if (created.kind !== "ready") return created;
		const exec = created.exec;
		if (this.callerCancelled(exec)) return {
			kind: "final-result",
			exec,
			result: toolAbortedBeforeDispatchResult()
		};
		try {
			const carrier = scopeTarget(this.tools, exec.agent);
			const gate = await this.ctx.waterfall(carrier, "tools/pre-execute", exec, () => Promise.resolve({ kind: "allow" }));
			const askResolution = gate.kind === "ask" ? await this.serviceAsk(exec, gate) : {
				decision: gate,
				approvalCancelled: false
			};
			const { decision } = askResolution;
			if (this.callerCancelled(exec) && askResolution.approvalCancelled) return {
				kind: "post-result",
				exec,
				result: toolAbortedBeforeDispatchResult()
			};
			if (decision.kind === "cancel") return {
				kind: "post-result",
				exec,
				result: toolAbortedBeforeDispatchResult()
			};
			const denial = decision.kind === "allow" ? this.tools.checkGuards(exec) : decision;
			if (denial !== void 0) {
				const { reason: denialReason, info: denialInfo } = denial;
				return {
					kind: "post-result",
					exec,
					result: this.materializeFinalResult({
						content: [{
							type: "text",
							text: `Error: ${denialReason}`
						}],
						isError: true,
						error: {
							message: denialReason,
							...denialInfo === void 0 ? {} : { info: denialInfo }
						}
					})
				};
			}
			if (this.callerCancelled(exec)) return {
				kind: "post-result",
				exec,
				result: toolAbortedBeforeDispatchResult()
			};
			return {
				kind: "dispatch",
				exec
			};
		} catch (error) {
			return {
				kind: "final-result",
				exec,
				result: toolErrorResult(error)
			};
		}
	}
	/** Whether the original caller signal is currently aborted. */
	callerCancelled(exec) {
		const state = this.cancellationStates.get(exec);
		/* v8 ignore next -- only registry-minted executions reach the staged scheduler methods */
		if (state === void 0) throw new Error("tool registry scheduler invariant violated: missing cancellation state");
		return state.callerSignal.aborted;
	}
	/** Canonical cancellation outcome selected by whether the tool body started. */
	cancellationResult(exec, prior) {
		const state = this.cancellationStates.get(exec);
		/* v8 ignore next -- only registry-minted executions reach the staged scheduler methods */
		if (state === void 0) throw new Error("tool registry scheduler invariant violated: missing cancellation state");
		return state.bodyInvoked ? toolAbortedResult(prior) : toolAbortedBeforeDispatchResult(prior);
	}
	/**
	* Dispatch the registered body with the original caller signal fused back
	* into any around-wrapper replacement. Cancellation never abandons the body:
	* a started promise reaches quiescence before its outcome becomes `ABORTED`.
	* After cancellation, a thrown signal reason or an `Error` named
	* `AbortError` without `HarnessError` identity keeps its message, or the
	* canonical abort message for a messageless reason object, and gains the
	* `ABORTED` identity, whichever operation inside the body aborted; a
	* thrown `HarnessError` and any other failure stay unchanged.
	*/
	async dispatchToolBody(exec) {
		const state = this.cancellationStates.get(exec);
		/* v8 ignore next -- only registry-minted executions reach the staged scheduler methods */
		if (state === void 0) throw new Error("tool registry scheduler invariant violated: missing cancellation state");
		const wrapperSignal = exec.signal;
		const fused = fuseToolSignals(state.callerSignal, wrapperSignal);
		const signal = fused.signal;
		if (isAborted(signal)) {
			fused.dispose();
			return toolAbortedBeforeDispatchResult();
		}
		exec.signal = signal;
		try {
			const tool = this.capturedDefinition(exec);
			state.bodyInvoked = true;
			const returned = await tool.execute(exec.arguments, exec);
			const result = this.createSuccessResult(exec, tool, returned);
			return isAborted(signal) ? toolAbortedResult(result) : result;
		} catch (error) {
			return isAborted(signal) && isUnclassifiedCancellation(error, signal) ? cancellationErrorResult(error, true) : toolErrorResult(error);
		} finally {
			fused.dispose();
			exec.signal = wrapperSignal;
		}
	}
	/**
	* Run around-dispatch and the tool body. Tool and unknown-tool failures still
	* receive post-execute; pipeline failures are already final. Started bodies
	* drain on cancellation before a successful outcome becomes `ABORTED`. After
	* caller cancellation, a wrapper that throws the caller signal's reason or an
	* `Error` named `AbortError` without `HarnessError` identity keeps its message,
	* or the canonical abort message for a messageless reason object, and gains
	* `ABORTED`, or `ABORTED_BEFORE_DISPATCH` when the body never started; a
	* wrapper's `HarnessError` and other failures stay unchanged.
	* @param exec - the execution returned by this pipeline's prepare stage.
	* @returns whether the result still needs post-execute.
	*/
	async dispatch(exec) {
		try {
			const mutableExec = exec;
			const carrier = scopeTarget(this.tools, exec.agent);
			const result = await this.ctx.waterfall(carrier, "tools/execute", mutableExec, () => this.dispatchToolBody(mutableExec));
			const normalized = this.normalizeDispatchResult(exec, result);
			const deferredContexts = this.deferredContexts.get(exec);
			/* v8 ignore next -- dispatch only receives executions minted by this registry's prepare stage */
			if (deferredContexts === void 0) throw new Error("tool registry scheduler invariant violated: unprepared execution");
			const resultWithDeferredContexts = deferredContexts.length === 0 ? normalized : this.markCanonical(exec, {
				...normalized,
				additionalContexts: [...deferredContexts, ...normalized.additionalContexts ?? []]
			});
			return {
				kind: "post-result",
				result: this.callerCancelled(exec) && !resultWithDeferredContexts.isError ? this.cancellationResult(exec, resultWithDeferredContexts) : resultWithDeferredContexts
			};
		} catch (error) {
			return {
				kind: "final-result",
				result: this.wrapperFailureResult(exec, error)
			};
		}
	}
	/** Classify a failure thrown around dispatch; see {@link dispatch}. */
	wrapperFailureResult(exec, error) {
		const state = this.cancellationStates.get(exec);
		/* v8 ignore next -- only registry-minted executions reach the staged scheduler methods */
		if (state === void 0) throw new Error("tool registry scheduler invariant violated: missing cancellation state");
		if (!isAborted(state.callerSignal) || !isUnclassifiedCancellation(error, state.callerSignal)) return toolErrorResult(error);
		return cancellationErrorResult(error, state.bodyInvoked);
	}
	/**
	* Run post-execute when required, apply definition-owned content finalization,
	* and publish the lossless, frozen result. Policy and finalization failures
	* become error results. Cancellation replaces a successful outcome before
	* final materialization; tool-owned errors remain intact.
	* @param exec - the execution returned by this pipeline's prepare stage.
	* @param outcome - the preparation or dispatch result awaiting completion.
	* @returns the same materialized result delivered to final observers.
	*/
	async complete(exec, outcome) {
		switch (outcome.kind) {
			case "final-result": return this.finish(exec, outcome.result);
			case "post-result": break;
			/* v8 ignore next -- closed-union exhaustiveness guard */
			default: return assertNever(outcome, "scheduled tool outcome");
		}
		const { result } = outcome;
		try {
			const project = this.contentProjectors.get(exec);
			this.contentProjectors.delete(exec);
			const content = project?.(exec, result);
			const projected = content === void 0 ? result : this.markCanonical(exec, this.materializeFinalResult({
				...result,
				content
			}));
			const postResult = await this.postExecute(exec, projected);
			return this.finish(exec, this.callerCancelled(exec) && !postResult.isError ? this.cancellationResult(exec, postResult) : postResult);
		} catch (error) {
			return this.finish(exec, toolErrorResult(error));
		}
	}
	/**
	* Materialize the candidate, apply definition-owned content finalization,
	* then materialize and notify the authoritative result.
	* @param exec - the prepared execution.
	* @param result - final result.
	* @returns the materialized final result.
	* @internal
	*/
	finish(exec, result) {
		let materializedResult;
		try {
			materializedResult = this.materializeFinalResult(result);
		} catch (error) {
			materializedResult = this.materializeFinalResult(toolErrorResult(error));
		}
		let finalResult;
		try {
			finalResult = this.materializeFinalResult(this.applyFinalContent(exec, materializedResult));
		} catch (error) {
			finalResult = this.materializeFinalResult(toolErrorResult(error));
		}
		this.notifyResult(exec, finalResult);
		return finalResult;
	}
	/** Apply the snapshotted tool-owned content transform without exposing other result fields. */
	applyFinalContent(exec, result) {
		const finalizeContent = this.contentFinalizers.get(exec);
		if (finalizeContent === void 0) return result;
		const content = finalizeContent(exec, result);
		return content === void 0 ? result : {
			...result,
			content
		};
	}
	/** Notify observers without exposing a mutation or error channel into the outcome. */
	notifyResult(exec, result) {
		Object.freeze(exec);
		const { name: toolName, callId } = exec;
		const reportFailure = (error) => {
			this.ctx.logger.warn(`tool "${toolName}" (${callId}): tools/result observer failed: ${errorMessage(error)}`);
		};
		const callbacks = this.ctx.events.dispatch("emit", [
			scopeTarget(this.tools, exec.agent),
			"tools/result",
			exec,
			result
		]);
		for (const callback of callbacks) try {
			const returned = callback(exec, result);
			Promise.resolve(returned).catch(reportFailure);
		} catch (error) {
			reportFailure(error);
		}
	}
	/**
	* Resolve an `ask` decision to allow/deny through the approval seam. The
	* seam is consumed opportunistically with `ctx.get('approval')` — a
	* deployment that composes no ApprovalService keeps the historical degrade
	* to deny, and an unmount mid-session degrades the same way on the next ask.
	* An agent-less execution also degrades: without an agent there is no
	* session to audit to and no UI to route to. Otherwise the outcome maps
	* one-to-one — `allowed-once` proceeds; the three non-grants deny with
	* distinct reasons so the model can tell a human "no" from an absent
	* approval channel. Every denial carries `ApprovalError` with
	* `APPROVAL_REJECTED`, `APPROVAL_CANCELLED`, or `APPROVAL_UNAVAILABLE`.
	*/
	async serviceAsk(exec, ask) {
		const approval = this.ctx.get("approval");
		if (approval === void 0) return {
			decision: approvalDenial(ask.reason ?? `tool "${exec.name}" requires approval (not yet supported)`, APPROVAL_UNAVAILABLE),
			approvalCancelled: false
		};
		if (exec.agent === void 0) return {
			decision: approvalDenial(`tool "${exec.name}" requires approval, but the call has no agent to route it through`, APPROVAL_UNAVAILABLE),
			approvalCancelled: false
		};
		const outcome = await approval.request({
			agent: exec.agent,
			toolName: exec.name,
			callId: exec.callId,
			...ask.reason !== void 0 ? { reason: ask.reason } : {},
			...ask.displayReason !== void 0 ? { displayReason: ask.displayReason } : {},
			signal: exec.signal
		});
		switch (outcome) {
			case "allowed-once": return {
				decision: { kind: "allow" },
				approvalCancelled: false
			};
			case "rejected": return {
				decision: approvalDenial(`the user rejected tool "${exec.name}"`, APPROVAL_REJECTED),
				approvalCancelled: false
			};
			case "cancelled": return {
				decision: approvalDenial(`approval for tool "${exec.name}" was cancelled`, APPROVAL_CANCELLED),
				approvalCancelled: true
			};
			case "unavailable": return {
				decision: approvalDenial(`tool "${exec.name}" requires approval, but no approval channel is available`, APPROVAL_UNAVAILABLE),
				approvalCancelled: false
			};
			default: return assertNever(outcome, "ApprovalOutcome");
		}
	}
	/**
	* Run the `tools/post-execute` waterfall over a dispatched `result` and apply
	* its {@link PostToolDecision}: `accept` keeps the call successful (replacing
	* `content` when given), `block` turns it into an `isError` whose content is
	* the corrective `feedback`. Either decision may attach `additionalContexts`,
	* which are ferried on the returned result for the loop's active-batch FIFO.
	* Context deferred by the tool body survives an accepted result but is
	* discarded when the outer call is blocked; a block exposes only context the
	* blocking decision explicitly supplied.
	* Runs inside `execute`'s outer try/catch (a throwing listener → isError).
	*/
	async postExecute(exec, result) {
		const decision = await this.ctx.waterfall(scopeTarget(this.tools, exec.agent), "tools/post-execute", exec, result, () => Promise.resolve({ kind: "accept" }));
		const decisionContexts = decision.additionalContexts ?? [];
		if (decision.kind === "block") {
			const message = failureMessageFromContent(decision.feedback);
			return this.markCanonical(exec, {
				content: decision.feedback,
				isError: true,
				error: {
					message,
					...decision.info === void 0 ? {} : { info: decision.info }
				},
				...decisionContexts.length > 0 ? { additionalContexts: decisionContexts } : {}
			});
		}
		if (Object.hasOwn(decision, "content") && Object.hasOwn(decision, "value")) throw new TypeError("tools/post-execute accept decision cannot replace both value and content");
		const additionalContexts = [...result.additionalContexts ?? [], ...decisionContexts];
		if (Object.hasOwn(decision, "value")) {
			if (result.isError) throw new TypeError("tools/post-execute cannot replace the value of a failed result");
			const replaced = this.createSuccessResult(exec, this.dispatchedDefinition(exec), decision.value);
			return this.markCanonical(exec, {
				...replaced,
				...additionalContexts.length > 0 ? { additionalContexts } : {}
			});
		}
		return this.markCanonical(exec, {
			...result,
			...decision.content !== void 0 ? { content: decision.content } : {},
			...additionalContexts.length > 0 ? { additionalContexts } : {}
		});
	}
	/** Registry-normalized results and the exact dispatch that validated each value. */
	canonicalResults = /* @__PURE__ */ new WeakMap();
	/** Mark one registry-normalized result as canonical only for its owning dispatch. */
	markCanonical(exec, result) {
		this.canonicalResults.set(result, exec.token);
		return result;
	}
	/** Snapshot, validate, render, and optionally project one successful body value. */
	createSuccessResult(exec, tool, candidate) {
		const detached = snapshotToolValue(tool.name, candidate);
		const violations = validateJsonSchemaValue(tool.output.schema, detached, "value");
		if (violations.length > 0) throw new ToolOutputError(tool.name, violations);
		const value = deepFreeze(detached);
		let rendered;
		try {
			rendered = tool.output.render(exec.arguments, value);
		} catch (error) {
			throw projectionError(tool.name, "render", error);
		}
		const content = snapshotProjection(tool.name, "render", rendered);
		let meta;
		if (tool.output.presentationMeta !== void 0) {
			let projected;
			try {
				projected = tool.output.presentationMeta(exec.arguments, value);
			} catch (error) {
				throw projectionError(tool.name, "presentationMeta", error);
			}
			meta = snapshotProjection(tool.name, "presentationMeta", projected);
		}
		const concludesTurn = this.concludingExecutions.has(exec);
		return this.markCanonical(exec, this.materializeFinalResult({
			isError: false,
			value,
			content,
			...meta !== void 0 ? { meta } : {},
			...concludesTurn ? { concludesTurn: true } : {}
		}));
	}
	/** Normalize an around-dispatch wrapper's authored result through the owning output contract. */
	normalizeDispatchResult(exec, result) {
		if (this.canonicalResults.get(result) === exec.token) return result;
		if (result.isError) return this.markCanonical(exec, {
			isError: true,
			error: result.error,
			content: result.content,
			...result.meta !== void 0 ? { meta: result.meta } : {},
			...result.additionalContexts !== void 0 ? { additionalContexts: result.additionalContexts } : {}
		});
		const normalized = this.createSuccessResult(exec, this.dispatchedDefinition(exec), result.value);
		return this.markCanonical(exec, {
			...normalized,
			...result.additionalContexts !== void 0 ? { additionalContexts: result.additionalContexts } : {}
		});
	}
	/** Materialize the authoritative commit outcome once, immediately before `tools/result`. */
	materializeFinalResult(result) {
		const presentation = {
			content: result.content,
			...result.meta !== void 0 ? { meta: result.meta } : {},
			...result.additionalContexts !== void 0 ? { additionalContexts: result.additionalContexts } : {}
		};
		if (result.isError) return materializePresentation({
			isError: true,
			error: result.error,
			...presentation
		});
		return deepFreeze({
			...materializePresentation({
				isError: false,
				...presentation,
				...result.concludesTurn === true ? { concludesTurn: true } : {}
			}),
			value: result.value
		});
	}
};
/** Convert one projector exception into the canonical invalid-output failure. */
function projectionError(toolName, projector, error) {
	return new ToolOutputError(toolName, [`output.${projector} failed: ${errorMessage(error)}`]);
}
/** Snapshot one projector result before later durable-result materialization. */
function snapshotProjection(toolName, projector, candidate) {
	try {
		const detached = snapshotJsonValue(candidate);
		if (detached === void 0) throw new ToolOutputError(toolName, [`output.${projector} returned non-lossless JSON`]);
		return detached;
	} catch (error) {
		if (error instanceof ToolOutputError) throw error;
		throw projectionError(toolName, projector, error);
	}
}
/** Snapshot one body or policy value into the canonical invalid-output failure class. */
function snapshotToolValue(toolName, candidate) {
	try {
		const detached = snapshotJsonValue(candidate);
		if (detached === void 0) throw new ToolOutputError(toolName, ["value is not lossless JSON"]);
		return detached;
	} catch (error) {
		if (error instanceof ToolOutputError) throw error;
		throw new ToolOutputError(toolName, [`value snapshot failed: ${errorMessage(error)}`]);
	}
}
/** Derive one failure message from policy feedback without changing its rendered blocks. */
function failureMessageFromContent(content) {
	const text = content.map((block) => block.type === "text" ? block.text : `[${block.type} content]`).join("\n");
	return text.length > 0 ? text : "tool result blocked by post-execute policy";
}
/** Snapshot and freeze one durable tool-result projection or reject lossy data. */
function materializePresentation(candidate) {
	const detached = snapshotJsonValue(candidate);
	if (detached === void 0) throw new TypeError("tool result must be losslessly JSON-serializable");
	return deepFreeze(detached);
}
/** Structured `{ name, code }` for a thrown HarnessError, else undefined. */
function errorInfo(error) {
	try {
		return error instanceof HarnessError ? {
			name: error.name,
			code: error.code
		} : void 0;
	} catch {
		return;
	}
}
/** Materialize a non-granting approval outcome as a denial with routable `ApprovalError` identity. */
function approvalDenial(reason, code) {
	return {
		kind: "deny",
		reason,
		info: {
			name: APPROVAL_ERROR_NAME,
			code
		}
	};
}
/** Whether a value thrown after cancellation is that cancellation and carries no identity of its own. */
function isUnclassifiedCancellation(error, signal) {
	if (errorInfo(error) !== void 0) return false;
	try {
		return error === signal.reason || error instanceof Error && error.name === "AbortError";
	} catch {
		return false;
	}
}
/**
* Result for a recognized cancellation: the thrown message, or the canonical
* abort message when the thrown value is an object without a string `message`,
* such as an `AgentCancelCause` signal reason.
*/
function cancellationErrorResult(error, bodyInvoked) {
	if (isMessagelessObject(error)) return bodyInvoked ? toolAbortedResult() : toolAbortedBeforeDispatchResult();
	return toolErrorResult(error, {
		name: "AbortError",
		code: bodyInvoked ? TOOL_ABORTED : TOOL_ABORTED_BEFORE_DISPATCH
	});
}
/** Whether a thrown value is a non-Error object without a string `message`; its own `toString` is not consulted. */
function isMessagelessObject(error) {
	try {
		return typeof error === "object" && error !== null && !(error instanceof Error) && !("message" in error && typeof error.message === "string");
	} catch {
		return false;
	}
}
/** Mint a same-process correlation token whose identity is its value. */
function createExecutionToken() {
	return Symbol("dsh.tool.execution");
}
function toolErrorResult(error, info = errorInfo(error)) {
	const message = errorMessage(error);
	return {
		content: [{
			type: "text",
			text: `Error: ${message}`
		}],
		isError: true,
		error: {
			message,
			...info ? { info } : {}
		}
	};
}
/** Read live abort state across an await without treating it as synchronously immutable. */
function isAborted(signal) {
	return signal.aborted;
}
/**
* Fuse caller and wrapper cancellation without nesting `AbortSignal.any`.
* Keeping the relay dispatch-scoped also removes listeners when work settles.
*/
function fuseToolSignals(caller, wrapper) {
	if (caller === wrapper) return {
		signal: caller,
		dispose() {}
	};
	const controller = new AbortController();
	let listening = false;
	const dispose = () => {
		if (!listening) return;
		listening = false;
		caller.removeEventListener("abort", abortFromCaller);
		wrapper.removeEventListener("abort", abortFromWrapper);
	};
	const abortFrom = (source) => {
		const reason = source.reason;
		controller.abort(reason);
		dispose();
	};
	const abortFromCaller = () => {
		abortFrom(caller);
	};
	const abortFromWrapper = () => {
		abortFrom(wrapper);
	};
	if (wrapper.aborted) abortFromWrapper();
	else if (caller.aborted) abortFromCaller();
	else {
		listening = true;
		caller.addEventListener("abort", abortFromCaller, { once: true });
		wrapper.addEventListener("abort", abortFromWrapper, { once: true });
	}
	return {
		signal: controller.signal,
		dispose
	};
}
/** Canonical result when cancellation supersedes success after body invocation. */
function toolAbortedResult(prior) {
	const additionalContexts = prior?.additionalContexts ?? [];
	return {
		content: [{
			type: "text",
			text: "Error: tool call aborted"
		}],
		isError: true,
		error: {
			message: "tool call aborted",
			info: {
				name: "AbortError",
				code: TOOL_ABORTED
			}
		},
		...additionalContexts.length > 0 ? { additionalContexts } : {}
	};
}
/** Canonical result when cancellation prevents tool body invocation. */
function toolAbortedBeforeDispatchResult(prior) {
	const additionalContexts = prior?.additionalContexts ?? [];
	return {
		content: [{
			type: "text",
			text: "Error: tool call aborted before dispatch"
		}],
		isError: true,
		error: {
			message: "tool call aborted before dispatch",
			info: {
				name: "AbortError",
				code: TOOL_ABORTED_BEFORE_DISPATCH
			}
		},
		...additionalContexts.length > 0 ? { additionalContexts } : {}
	};
}
//#endregion
//#region node_modules/@deepseek-ai/dsh-tools/lib/index.js
/** Unified JSON-value schema DSL, inference, compilation, and tool definition helpers. @module dsh-tools/schema */
const ANNOTATION_KEYS = [
	"description",
	"title",
	"default",
	"examples"
];
/** Throw one author-schema violation through the shared schema error type. */
function authorError(message) {
	throw new JsonSchemaError([message]);
}
/** Copy own annotation fields for validation by the raw-schema boundary. */
function copyAnnotations(source, target) {
	if (Object.hasOwn(source, "description")) target.description = source.description;
	if (Object.hasOwn(source, "title")) target.title = source.title;
	if (Object.hasOwn(source, "default")) target.default = source.default;
	if (Object.hasOwn(source, "examples")) target.examples = source.examples;
}
/** Reject author-only keys outside one node's declared vocabulary. */
function assertAuthorKeys(source, path, allowed) {
	for (const key of Object.keys(source)) if (!allowed.includes(key)) authorError(`${path}.${key} is not supported by the value schema DSL`);
}
/** Install a compiled node without giving `__proto__` assignment semantics. */
function assignCompiledNode(destination, node) {
	switch (destination.kind) {
		case "root":
			destination.holder.value = node;
			break;
		case "property":
			Object.defineProperty(destination.target, destination.key, {
				value: node,
				enumerable: true,
				configurable: true,
				writable: true
			});
			break;
		case "item":
			destination.target.items = node;
			break;
		case "one-of":
			destination.target[destination.index] = node;
			break;
	}
}
/** Install a compiled property map at its root or containing object node. */
function assignCompiledPropertyMap(destination, compiled) {
	if (destination.kind === "root") destination.holder.value = compiled;
	else destination.target.properties = compiled.properties;
}
/** Execute an author-schema compilation task graph without recursive descent. */
function runSchemaCompiler(initial) {
	const seen = /* @__PURE__ */ new Set();
	const tasks = [initial];
	for (let task = tasks.pop(); task !== void 0; task = tasks.pop()) {
		if (task.kind === "leave") {
			seen.delete(task.input);
			continue;
		}
		if (task.kind === "property-map-tail") {
			if (task.required.length > 0) {
				task.compiled.required = task.required;
				if (task.destination.kind === "object") task.destination.target.required = task.required;
			}
			continue;
		}
		if (task.kind === "property") {
			if (!isJsonSchemaRecord(task.property)) authorError(`${task.path} must be a value schema object`);
			if (Object.hasOwn(task.property, "required") && task.property.required !== true) authorError(`${task.path}.required must be true when present`);
			if (Object.hasOwn(task.property, "required") && task.property.required === true) task.required.push(task.key);
			tasks.push({
				kind: "value",
				input: task.property,
				path: task.path,
				allowRequired: true,
				destination: {
					kind: "property",
					target: task.properties,
					key: task.key
				}
			});
			continue;
		}
		if (task.kind === "property-map") {
			if (!isJsonSchemaRecord(task.input)) authorError(`${task.path} must be an object of value schemas`);
			if (seen.has(task.input)) authorError(`${task.path} is circular`);
			seen.add(task.input);
			const compiled = { properties: {} };
			const required = [];
			assignCompiledPropertyMap(task.destination, compiled);
			tasks.push({
				kind: "leave",
				input: task.input
			});
			tasks.push({
				kind: "property-map-tail",
				compiled,
				required,
				destination: task.destination
			});
			const entries = Object.entries(task.input);
			for (let index = entries.length - 1; index >= 0; index--) {
				const entry = entries[index];
				/* v8 ignore next -- the loop is bounded by the captured entry count. */
				if (entry === void 0) continue;
				tasks.push({
					kind: "property",
					property: entry[1],
					path: `${task.path}.${entry[0]}`,
					key: entry[0],
					properties: compiled.properties,
					required
				});
			}
			continue;
		}
		const { input, path } = task;
		if (!isJsonSchemaRecord(input)) authorError(`${path} must be a value schema object`);
		if (seen.has(input)) authorError(`${path} is circular`);
		seen.add(input);
		const authorKeys = [...ANNOTATION_KEYS, ...task.allowRequired ? ["required"] : []];
		const node = {};
		assignCompiledNode(task.destination, node);
		tasks.push({
			kind: "leave",
			input
		});
		if (Object.hasOwn(input, "oneOf")) {
			assertAuthorKeys(input, path, [
				...authorKeys,
				"oneOf",
				"type"
			]);
			if (Object.hasOwn(input, "type")) authorError(`${path} cannot declare both type and oneOf`);
			if (!isPlainJsonArray(input.oneOf)) authorError(`${path}.oneOf must be an array of at least two value schemas`);
			const branches = [];
			node.oneOf = branches;
			copyAnnotations(input, node);
			for (let index = input.oneOf.length - 1; index >= 0; index--) tasks.push({
				kind: "value",
				input: input.oneOf[index],
				path: `${path}.oneOf[${index}]`,
				allowRequired: false,
				destination: {
					kind: "one-of",
					target: branches,
					index
				}
			});
			continue;
		}
		const inputType = Object.hasOwn(input, "type") ? input.type : void 0;
		switch (inputType) {
			case "json":
				assertAuthorKeys(input, path, [...authorKeys, "type"]);
				copyAnnotations(input, node);
				break;
			case "object":
				assertAuthorKeys(input, path, [
					...authorKeys,
					"type",
					"properties",
					"additionalProperties"
				]);
				if (!Object.hasOwn(input, "additionalProperties") || typeof input.additionalProperties !== "boolean") authorError(`${path}.additionalProperties must be explicitly true or false`);
				node.type = "object";
				copyAnnotations(input, node);
				node.additionalProperties = input.additionalProperties;
				if (Object.hasOwn(input, "properties")) tasks.push({
					kind: "property-map",
					input: input.properties,
					path: `${path}.properties`,
					destination: {
						kind: "object",
						target: node
					}
				});
				break;
			case "array":
				assertAuthorKeys(input, path, [
					...authorKeys,
					"type",
					"items"
				]);
				node.type = "array";
				copyAnnotations(input, node);
				if (Object.hasOwn(input, "items")) tasks.push({
					kind: "value",
					input: input.items,
					path: `${path}.items`,
					allowRequired: false,
					destination: {
						kind: "item",
						target: node
					}
				});
				break;
			case "string":
			case "number":
			case "integer":
			case "boolean":
			case "null":
				assertAuthorKeys(input, path, [
					...authorKeys,
					"type",
					"enum",
					"const"
				]);
				node.type = inputType;
				copyAnnotations(input, node);
				if (Object.hasOwn(input, "enum")) {
					if (!isPlainJsonArray(input.enum)) authorError(`${path}.enum must be a non-empty array of scalar values`);
					node.enum = Array.from(input.enum, (entry) => entry);
				}
				if (Object.hasOwn(input, "const")) node.const = input.const;
				break;
			default: authorError(`${path}.type must be string/number/integer/boolean/null/array/object/json, or use oneOf`);
		}
	}
}
/** Compile one implicit property map, collecting per-property requiredness. */
function compilePropertyMap(input, path) {
	const holder = {};
	runSchemaCompiler({
		kind: "property-map",
		input,
		path,
		destination: {
			kind: "root",
			holder
		}
	});
	/* v8 ignore next -- the root task assigns before scheduling any descendants. */
	return holder.value ?? authorError(`${path} did not compile`);
}
/** Compile one author node without applying any consumer root restriction. */
function compileValueSchema(input, path) {
	const holder = {};
	runSchemaCompiler({
		kind: "value",
		input,
		path,
		allowRequired: false,
		destination: {
			kind: "root",
			holder
		}
	});
	/* v8 ignore next -- the root task assigns before scheduling any descendants. */
	return holder.value ?? authorError(`${path} did not compile`);
}
/**
* Compile one author-facing value schema to the enforced raw JSON Schema
* subset. The author-only `json` node becomes an annotation-only schema.
* @param spec - schema for any JSON-value root.
* @returns The asserted raw schema projection.
*/
function valueSchemaSpecToJsonSchema(spec) {
	const schema = compileValueSchema(spec, "schema");
	assertSupportedJsonSchema(schema);
	return schema;
}
/**
* Compile the implicit open parameter object into raw JSON Schema.
* @param spec - per-property parameter definitions.
* @returns An object-rooted raw schema with no implicit-root openness override.
*/
function parameterSchemaSpecToJsonSchema(spec) {
	const compiled = compilePropertyMap(spec, "parameters");
	const schema = {
		type: "object",
		properties: compiled.properties,
		...compiled.required === void 0 ? {} : { required: compiled.required }
	};
	assertSupportedJsonSchema(schema);
	return schema;
}
/** Invalid model-generated arguments for a typed tool. */
var ToolArgsError = class extends HarnessError {
	/** Individual violations in schema-walk order. */
	violations;
	constructor(violations) {
		super(`invalid arguments: ${violations.join("; ")}`, "INVALID_ARGS");
		this.name = "ToolArgsError";
		this.violations = violations;
	}
};
/**
* Define a first-party tool with inferred arguments and strict execution
* validation. Replay-only presenters validate softly and fall back to generic
* rendering for obsolete logged arguments.
* @param options - typed definition and optional finalizer and presenters.
* @returns A registry-ready definition.
*/
function defineTool(options) {
	const userExecute = options.execute;
	const userFinalizeContent = options.finalizeContent;
	const userProjectContent = options.projectContent;
	const userRender = options.output.render;
	const userPresentationMeta = options.output.presentationMeta;
	const userPresentCall = options.presentCall;
	const userPresentResult = options.presentResult;
	const userIsConcurrencySafe = options.isConcurrencySafe;
	if (options.timeoutMs !== void 0 && (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0)) throw new Error(`defineTool(${options.name}): timeoutMs must be a positive finite number`);
	const parameters = parameterSchemaSpecToJsonSchema(options.parameters);
	const outputSchema = valueSchemaSpecToJsonSchema(options.output.schema);
	const validate = (args) => validateJsonSchemaValue(parameters, args, "");
	const tool = {
		name: options.name,
		description: options.description,
		parameters,
		output: {
			schema: outputSchema,
			render(args, value) {
				return userRender(args, value);
			},
			...userPresentationMeta !== void 0 ? { presentationMeta(args, value) {
				return userPresentationMeta(args, value);
			} } : {}
		},
		...options.deferLoading === true ? { deferLoading: options.deferLoading } : {},
		...options.timeoutMs !== void 0 ? { timeoutMs: options.timeoutMs } : {},
		...options.guidance !== void 0 ? { guidance: options.guidance } : {},
		...options.host !== void 0 ? { host: options.host } : {},
		async execute(args, exec) {
			const violations = validate(args);
			if (violations.length > 0) throw new ToolArgsError(violations);
			return userExecute(args, exec);
		}
	};
	if (userProjectContent) tool.projectContent = (exec, result) => userProjectContent(exec, result);
	if (userFinalizeContent) tool.finalizeContent = (exec, result) => userFinalizeContent(exec, result);
	if (userPresentCall) tool.presentCall = (args) => {
		if (validate(args).length > 0) return void 0;
		return userPresentCall(args);
	};
	if (userPresentResult) tool.presentResult = (args, result) => {
		if (validate(args).length > 0) return void 0;
		return userPresentResult(args, result);
	};
	if (userIsConcurrencySafe) tool.isConcurrencySafe = (args) => {
		if (validate(args).length > 0) return false;
		return userIsConcurrencySafe(args);
	};
	return tool;
}
/**
* Omit execution and presentation callbacks from a tool definition.
* @param definition - visible capability or executor-owned transport.
* @param detachParameters - copy parameters for a caller-owned inspection result.
* @returns the model-facing schema fields.
*/
function projectToolSchema(definition, detachParameters) {
	const { name, description, parameters, deferLoading } = definition;
	const detached = detachParameters ? snapshotJsonValue(parameters) : parameters;
	if (detached === void 0) throw new Error(`tool "${name}" parameters must be lossless JSON before schema projection`);
	return {
		name,
		description,
		parameters: detached,
		...deferLoading === true ? { deferLoading } : {}
	};
}
/** Scoped tool contributions routed to the selected root registry, which answers lookups and dispatch. @module */
/** One scope's complete tool contribution. */
var ToolLayer = class {
	tools;
	includes = new AnonymousEntries();
	restrictions = new AnonymousEntries();
	constructor(scope) {
		this.tools = new NamedEntries((name) => /* @__PURE__ */ new Error(scope === void 0 ? `tool "${name}" is already registered (for a per-agent variant, register through that agent's \`agent.ctx\` instead)` : `tool "${name}" is already registered in this scope`));
	}
	/** Whether every contribution table in this layer is empty. */
	isEmpty() {
		return this.tools.isEmpty() && this.includes.isEmpty() && this.restrictions.isEmpty();
	}
	/** Whether every compiled restriction in this layer admits an inherited tool name. */
	admits(name) {
		for (const filter of this.restrictions.values()) if (filter.allow !== void 0 && !filter.allow.has(name) || filter.deny !== void 0 && filter.deny.has(name)) return false;
		return true;
	}
	/** Registrations, then included entries, as the viewing scope resolves them. */
	candidates(scope) {
		return collectToolCandidates(this.tools.values(), this.includes.values(), scope);
	}
	/** The registration or included entry with one name, as the viewing scope resolves it. */
	candidate(name, scope) {
		return findToolCandidate(this.tools.get(name), this.includes.values(), name, scope);
	}
	/** Every name this layer can offer: registrations plus each inclusion's unscoped entries. */
	names() {
		return [...this.tools.keys(), ...[...this.includes.values()].flatMap((source) => source.getAll().map((tool) => tool.name))];
	}
};
var GuardLayer = class {
	guards = new AnonymousEntries();
	isEmpty() {
		return this.guards.isEmpty();
	}
};
(class extends Service {
	static inject = ["systemPrompt"];
	static Config = z.object({
		mode: z.never().description("Removed. Mount a native or PTC root tool registry instead."),
		maxParallelSubCalls: z.never().description("Moved to the PTC tool registry configuration.")
	});
	/** Emit `tools/change` from this service's own context, which outlives a caller that unloads. */
	notifyChange = () => {
		this.ctx.emit("tools/change");
	};
	layers = new ScopedLayers((scope) => new ToolLayer(scope), this.notifyChange);
	/** Root selections by scope key; ended scopes release theirs, while an unloaded selection stays recorded. */
	roots = /* @__PURE__ */ new WeakMap();
	/** The `roots` key of the unscoped selection, which serves every scope without its own. */
	unscoped = {};
	/** Host registries by scope key, keyed like `roots`. */
	hosts = /* @__PURE__ */ new WeakMap();
	guards = new ScopedLayers(() => new GuardLayer(), () => {});
	viewing = false;
	/** Whether `ctx.tools` is calling into a root, which must not read `ctx.tools`. */
	callingRoot = false;
	/** Roots that already include the registrations, which serve every scope that selects them. */
	includedRoots = /* @__PURE__ */ new WeakSet();
	/** Registered tools with guidance by section name; their registrations render the shared section. */
	guidanceTools = /* @__PURE__ */ new Map();
	/** The registrations each scope sees, which every selected root includes. */
	registrations = {
		get: (name, scope) => this.registered(name, scope),
		getAll: (scope) => listToolCandidates(this.visible(scope))
	};
	constructor(ctx) {
		super(ctx, "tools");
		ctx.systemPrompt.tools(({ scope, toolStep }) => {
			const declared = toolStep !== void 0 && toolStep.agent === scope ? toolStep.declarations : this.getAll(scope);
			return {
				schemas: declared.map((definition) => projectToolSchema(definition, false)),
				knownNames: [.../* @__PURE__ */ new Set([...declared.map((definition) => definition.name), ...this.names(scope).known])]
			};
		});
	}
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
	register(tool) {
		assertToolDefinition(tool);
		this.read(() => {
			const offered = findToolCandidate(void 0, this.ownLayer()?.includes.values() ?? [], tool.name, void 0);
			if (offered !== void 0) resolveToolCandidate(tool.name, mergeToolCandidate(offered, tool));
		});
		const guidance = tool.guidance;
		if (guidance === void 0) return this.layers.effect(this.ctx, (layer) => layer.tools.insert(tool.name, tool), { label: "tools.register()" });
		const section = guidance.section ?? `tool:${tool.name}`;
		return this.ctx.effect(function* () {
			yield this.layers.effect(this.ctx, (layer) => layer.tools.insert(tool.name, tool), { label: "tools.register()" });
			const tools = this.guidanceTools.get(section) ?? [];
			this.guidanceTools.set(section, tools);
			tools.push(tool);
			yield () => {
				tools.splice(tools.indexOf(tool), 1);
				if (tools.length === 0) this.guidanceTools.delete(section);
			};
			yield this.ctx.systemPrompt.section({
				name: section,
				order: this.ctx.systemPrompt.getSectionOrder(guidance.order),
				interpolate: false,
				...guidance.retirement === void 0 ? {} : { retirement: guidance.retirement },
				text: (context) => this.guidanceText(tools, guidance, context)
			});
		}.bind(this), "tools.register()");
	}
	/**
	* Render a guidance section for the viewing scope.
	* @param tools - the tools that share the section.
	* @param guidance - guidance of the registration the system prompt renders.
	* @param context - the assembly context, whose scope views the tools.
	* @returns the section text, or empty text when the scope's registrations resolve none of the tools.
	* @throws ToolCompositionError when the deciding scope offers several definitions under one of the names.
	*/
	guidanceText(tools, guidance, context) {
		const available = new Set(tools.filter((tool) => this.registered(tool.name, context.scope) === tool).map((tool) => tool.name));
		if (available.size === 0) return "";
		return typeof guidance.text === "string" ? guidance.text : guidance.text([...available].sort());
	}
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
	include(registry) {
		this.read(() => {
			const layer = this.ownLayer();
			const sources = [...layer?.includes.values() ?? [], registry];
			for (const name of new Set(registry.getAll().map((definition) => definition.name))) resolveToolCandidate(name, findToolCandidate(layer?.tools.get(name), sources, name, void 0));
		});
		return this.layers.effect(this.ctx, (layer) => layer.includes.append(registry), { label: "tools.include()" });
	}
	/**
	* The calling scope's existing layer; the global layer for an unscoped context.
	* Conflicts are checked against every name a contribution can offer, before it
	* publishes, so a conflicting plugin fails at load. Later changes inside an
	* included registry fail the queries that reach them.
	*/
	ownLayer() {
		const scope = scopeOf(this.ctx);
		return scope === void 0 ? this.layers.global : this.layers.peek(scope);
	}
	/**
	* Run one read of contributions, rejecting a read that re-enters through an inclusion.
	* @param read - lookup over this service's layers and their inclusions.
	* @returns the lookup result.
	* @throws ToolCompositionError when an included registry reads this service again.
	*/
	read(read) {
		if (this.viewing) throw inclusionCycle();
		this.viewing = true;
		try {
			return read();
		} finally {
			this.viewing = false;
		}
	}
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
	restrict(filter) {
		const scope = scopeOf(this.ctx);
		if (scope === void 0) throw new Error("tools.restrict() requires a scoped context (agent.ctx): a context-global restriction would mask every agent — deny the tool for the intended agent instead");
		const allow = filter.allow;
		const deny = filter.deny;
		if (allow === void 0 && deny === void 0) throw new Error("tools.restrict({}) is a no-op: pass `allow` and/or `deny` (an empty filter is almost always a materialized-empty-config bug)");
		const compiled = {
			...allow !== void 0 ? { allow: new Set(allow) } : {},
			...deny !== void 0 ? { deny: new Set(deny) } : {}
		};
		if ([...allow ?? [], ...deny ?? []].includes("run_code")) throw new Error(`tools.restrict() cannot name reserved PTC program entry "${RUN_CODE_NAME}"; restrict the tools programs call instead`);
		const known = this.names(scope).restrictable;
		const unknown = (allow ?? []).filter((name) => !known.has(name));
		if (unknown.length > 0) throw new Error(`tools.restrict() names unknown inherited tool${unknown.length > 1 ? "s" : ""} ${unknown.map((n) => `"${n}"`).join(", ")}; known inherited tools: ${[...known].sort().join(", ") || "(none)"}`);
		return this.layers.effect(this.ctx, (layer) => layer.restrictions.append(compiled), { label: "tools.restrict()" });
	}
	/**
	* Resolve the deciding candidates a scope sees. Restrictions across the scope
	* chain intersect over inherited tools; the viewing scope's own contributions
	* remain exempt. The nearest place offering a name decides it.
	* @param scope - the viewing scope, or undefined for the unscoped view.
	* @returns visible candidates by name.
	*/
	visible(scope) {
		return this.read(() => {
			const layers = this.layers.chainLayers(scope);
			const own = this.layers.peek(scope);
			const inherited = this.layers.global.candidates(scope);
			for (const layer of layers) {
				if (layer === own) continue;
				for (const [name, candidate] of layer.candidates(scope)) inherited.set(name, candidate);
			}
			const visible = /* @__PURE__ */ new Map();
			for (const [name, candidate] of inherited) if (layers.every((layer) => layer.admits(name))) visible.set(name, candidate);
			for (const [name, candidate] of own?.candidates(scope) ?? []) visible.set(name, candidate);
			return visible;
		});
	}
	/**
	* Collect the names a scope's contributions can offer before restrictions,
	* including every entry its inclusions offer to any Agent.
	* @param scope - the viewing scope, or undefined for the unscoped view.
	* @returns known and restrictable names.
	*/
	names(scope) {
		return this.read(() => {
			const layers = this.layers.chainLayers(scope);
			const own = this.layers.peek(scope);
			const inheritedLayers = [this.layers.global, ...layers.filter((layer) => layer !== own)];
			const restrictable = new Set(inheritedLayers.flatMap((layer) => layer.names()));
			return {
				restrictable,
				known: /* @__PURE__ */ new Set([...restrictable, ...own?.names() ?? []])
			};
		});
	}
	/**
	* Resolve one registration as a scope sees it: nearer contributions shadow
	* farther ones, and a restricted inherited tool reads as absent.
	* @param name - the tool name as registered or included.
	* @param scope - the viewing scope (the agent); omitted selects the unscoped view.
	* @returns the registration the scope resolves, or undefined when none is visible.
	* @throws ToolCompositionError when the deciding scope offers several definitions.
	*/
	registered(name, scope) {
		return resolveToolCandidate(name, this.read(() => {
			const layers = this.layers.chainLayers(scope);
			const own = this.layers.peek(scope);
			const owned = own?.candidate(name, scope);
			if (owned !== void 0) return owned;
			if (!layers.every((layer) => layer.admits(name))) return void 0;
			for (const layer of layers.toReversed()) {
				if (layer === own) continue;
				const inherited = layer.candidate(name, scope);
				if (inherited !== void 0) return inherited;
			}
			return this.layers.global.candidate(name, scope);
		}));
	}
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
	get(name, scope) {
		return this.callRoot(() => this.selectRoot(scope).get(name, scope));
	}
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
	getAll(scope) {
		return this.callRoot(() => resolveToolList(this.selectRoot(scope).getAll(scope)));
	}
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
	callRoot(call) {
		if (this.viewing) throw inclusionCycle();
		if (this.callingRoot) throw new ToolCompositionError("a root tool registry must not include or read ctx.tools; ctx.tools.setRoot() gives the root the registrations each scope sees");
		this.callingRoot = true;
		try {
			return call();
		} finally {
			this.callingRoot = false;
		}
	}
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
	setRoot(registry) {
		const scope = scopeOf(this.ctx);
		const key = scope ?? this.unscoped;
		const existing = this.roots.get(key);
		if (existing?.registry !== void 0) throw new Error("Only one root tool registry may be installed in each scope");
		const record = { registry };
		const select = (selection) => {
			if (selection === void 0) this.roots.delete(key);
			else this.roots.set(key, selection);
		};
		return this.ctx.effect(function* () {
			const undo = this.callRoot(() => {
				const removeInclusion = this.includedRoots.has(registry) ? void 0 : registry.include(this.registrations);
				try {
					resolveToolList(registry.getAll(scope));
				} catch (error) {
					removeInclusion?.();
					throw error;
				}
				return removeInclusion;
			});
			select(record);
			let committed = false;
			yield () => {
				if (committed) record.registry = void 0;
				else {
					select(existing);
					undo?.();
				}
				this.notifyChange();
			};
			this.notifyChange();
			committed = true;
			this.includedRoots.add(registry);
		}.bind(this), "tools.setRoot()");
	}
	/**
	* Resolve the nearest root selected along the scope chain, ending with the unscoped selection.
	* @param scope - Agent or preset scope; omitted reads only the unscoped selection.
	* @returns the selected root; throws when it is missing or unloaded.
	*/
	selectBaseRoot(scope) {
		const record = [...scopeChainOf(scope), this.unscoped].map((key) => this.roots.get(key)).find((found) => found !== void 0);
		if (record?.registry === void 0) throw new ToolRegistryUnavailableError();
		return record.registry;
	}
	/**
	* The registry that answers a scope's lookups: the nearest host
	* registry, which reads the scope's root, else the root itself.
	* @param scope - Agent or preset scope; omitted reads only the unscoped selections.
	* @throws ToolRegistryUnavailableError when the scope's root is missing or unloaded.
	*/
	selectRoot(scope) {
		const root = this.selectBaseRoot(scope);
		return [...scopeChainOf(scope), this.unscoped].map((key) => this.hosts.get(key)).find((found) => found !== void 0) ?? root;
	}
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
	setHosts(registry) {
		const scope = scopeOf(this.ctx);
		const key = scope ?? this.unscoped;
		if (this.hosts.has(key)) throw new Error("Only one tool host registry may be set in each scope");
		return this.ctx.effect(function* () {
			const removeInclusion = this.callRoot(() => registry.include({
				get: (name, viewer) => this.selectBaseRoot(viewer).get(name, viewer),
				getAll: (viewer) => this.selectBaseRoot(viewer).getAll(viewer)
			}));
			this.hosts.set(key, registry);
			yield () => {
				this.hosts.delete(key);
				removeInclusion();
				this.notifyChange();
			};
			if ([...scopeChainOf(scope), this.unscoped].map((found) => this.roots.get(found)).find((found) => found !== void 0)?.registry !== void 0) this.callRoot(() => resolveToolList(registry.getAll(scope)));
			this.notifyChange();
		}.bind(this), "tools.setHosts()");
	}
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
	async execute(input) {
		const root = this.selectRoot(input.agent);
		return executeToolBatch(input, new ToolExecutionPipeline(this.ctx, {
			get: (name, scope, toolStep) => {
				const entry = this.callRoot(() => root.get(name, scope));
				return entry !== void 0 && (toolStep?.declares(entry) ?? true) ? entry : void 0;
			},
			reject: (exec) => {
				if (this.callRoot(() => root.get(exec.name, exec.agent)) !== void 0) return void 0;
				if (this.registered(exec.name, exec.agent) === void 0) return void 0;
				const callable = exec.toolStep === void 0 ? this.callRoot(() => root.getAll(exec.agent)) : exec.toolStep.declarations.filter((entry) => this.callRoot(() => root.get(entry.name, exec.agent)) === entry);
				return new ToolNotFoundError(exec.name, [...new Set(callable.map((entry) => entry.name))]);
			}
		}));
	}
	/**
	* Register a monotonic denial in the calling scope.
	* @param guard - evaluated after extensible pre-execute policy by the shared pipeline.
	* @returns the effect disposer that removes this guard.
	*/
	guard(guard) {
		return this.guards.effect(this.ctx, (layer) => layer.guards.append(guard), { label: "tools.guard()" });
	}
	/**
	* Check global and inherited guards after pre-execute policy and approval resolve.
	* @param exec - invocation whose guards are checked before dispatch.
	* @returns the first denial with its optional structured identity, or undefined when no guard denies.
	*/
	checkGuards(exec) {
		for (const layer of [this.guards.global, ...this.guards.chainLayers(exec.agent)]) for (const guard of layer.guards.values()) {
			const denial = guard(exec);
			if (denial !== void 0) return typeof denial === "string" ? { reason: denial } : denial;
		}
	}
});
/** The failure of a read that re-enters `ctx.tools` through an included registry. */
function inclusionCycle() {
	return new ToolCompositionError("tool registry inclusion cycle reaches ctx.tools");
}
//#endregion
//#region src/tools.ts
/** Model-facing tools registered only inside the single-brain-chat preset scope. */
function integerAtLeast(value, minimum, name) {
	if (!Number.isInteger(value) || value < minimum) throw new OneBrainError("INVALID_ARGS", `${name} must be an integer greater than or equal to ${String(minimum)}.`);
}
/**
* Validate tool-level message arguments shared by the send tool and direct callers.
* @param target Validated target chat id.
* @param args Raw send arguments.
* @returns Normalized semantic content.
*/
function normalizeSendContent(target, args) {
	if (typeof args.text !== "string" || args.text.trim().length === 0) throw new OneBrainError("INVALID_ARGS", "Message text must not be empty or whitespace-only.");
	if (args.reply_to !== void 0 && (typeof args.reply_to !== "string" || args.reply_to.trim().length === 0)) throw new OneBrainError("INVALID_ARGS", "reply_to must be a non-empty message_id when provided.");
	const parsedTarget = parseChatId(target);
	if (parsedTarget === void 0) throw new OneBrainError("INVALID_CHAT_ID", `Invalid target "${target}".`);
	let mentionIds;
	if (args.mentions !== void 0) {
		if (!Array.isArray(args.mentions)) throw new OneBrainError("INVALID_ARGS", "mentions must be an array of user ids.");
		if (args.mentions.length > 0 && parsedTarget.kind === "private") throw new OneBrainError("INVALID_ARGS", "Mentions are only allowed in group messages.");
		mentionIds = requireMentionUserIds(args.mentions);
	}
	const replyTo = args.reply_to === void 0 ? void 0 : args.reply_to.trim();
	return {
		text: args.text,
		...replyTo === void 0 ? {} : { replyTo },
		...mentionIds === void 0 || mentionIds.length === 0 ? {} : { mentions: mentionIds }
	};
}
/**
* Create the always-available OneBot chat tools bound to one host runtime.
* @param service Host runtime providing unread state and sending.
* @returns Fresh tool definitions ready for scoped registration.
*/
function createCoreOneBrainTools(service) {
	return [
		defineTool({
			name: "get_unread_count",
			host: "independent",
			description: "Count unread OneBot events. Without a target, returns the total unread event count and the conversation keys with unread events: each is a group key (g-<group number>) or a user id (u-<user number>). With a target, returns the unread count for that conversation. A group key identifies a group chat; a user id identifies a private-chat user or a message sender.",
			parameters: { target: {
				type: "string",
				description: "Optional conversation key: a group key (g-<group number>) or a user id (u-<user number>). Omit it to return the total unread count and the conversation keys with unread events."
			} },
			output: {
				schema: {
					type: "object",
					additionalProperties: false,
					properties: {
						count: {
							type: "integer",
							required: true
						},
						targets: {
							type: "array",
							items: { type: "string" }
						}
					}
				},
				render(_args, value) {
					if (value.targets === void 0) return [{
						type: "text",
						text: `This conversation has ${String(value.count)} unread ${value.count === 1 ? "event" : "events"}.`
					}];
					const targets = value.targets.length === 0 ? "(none)" : value.targets.join(", ");
					return [{
						type: "text",
						text: `There are ${String(value.count)} unread ${value.count === 1 ? "event" : "events"} in total. Unread conversation targets: ${targets}`
					}];
				}
			},
			async execute(args) {
				if (args.target !== void 0) {
					const target = requireChatId(args.target);
					return { count: service.unreadCount(target) };
				}
				return {
					count: service.unreadCount(),
					targets: service.unreadChatIds()
				};
			}
		}),
		defineTool({
			name: "read_unread_events",
			host: "independent",
			description: "Read and clear unread events from one conversation in arrival order. The target selects the conversation: a group key (g-<group number>) or a user id (u-<user number>). Returns a list of message and poke items. A message item has kind \"message\", sender_id (u-<user number>), sender_name, text, mentions_self (whether the message mentions the character), and mentions (mentioned user ids). It may also include message_id (use it with send_message reply_to to quote the message), reply_to (the message_id this message quotes), and quoted_text (the quoted message text when available). A poke item has kind \"poke\", sender_id, sender_name, and target (\"self\" when the character was poked, otherwise the poked user id).",
			parameters: {
				target: {
					type: "string",
					required: true,
					description: "Conversation to read: a group key (g-<group number>) or a user id (u-<user number>)."
				},
				limit: {
					type: "integer",
					default: 0,
					description: "Maximum number of events to read; 0 means no limit. Defaults to 0."
				}
			},
			output: {
				schema: {
					type: "array",
					items: {
						type: "object",
						additionalProperties: false,
						properties: {
							kind: {
								type: "string",
								enum: ["message", "poke"],
								required: true
							},
							sender_id: {
								type: "string",
								required: true
							},
							sender_name: {
								type: "string",
								required: true
							},
							message_id: { type: "string" },
							text: { type: "string" },
							reply_to: { type: "string" },
							quoted_text: { type: "string" },
							mentions_self: { type: "boolean" },
							mentions: {
								type: "array",
								items: { type: "string" }
							},
							target: { type: "string" }
						}
					}
				},
				render(_args, value) {
					return [{
						type: "text",
						text: JSON.stringify(value)
					}];
				}
			},
			async execute(args) {
				const target = requireChatId(args.target);
				const limit = args.limit ?? 0;
				integerAtLeast(limit, 0, "limit");
				return service.readUnread(target, limit);
			}
		}),
		defineTool({
			name: "send_message",
			host: "independent",
			description: "Send one text message to a whitelisted OneBot conversation. Use a group key (g-<group number>) for a group chat or a user id (u-<user number>) for a private chat. reply_to quotes a message using a message_id from read_unread_events or a previous send_message. mentions lists user ids to @ in a group message.",
			parameters: {
				target: {
					type: "string",
					required: true,
					description: "Target group key (g-<group number>) or user id (u-<user number>). The conversation must be whitelisted."
				},
				text: {
					type: "string",
					required: true,
					description: "Text content to send. Must not be empty or whitespace-only."
				},
				reply_to: {
					type: "string",
					description: "Optional message_id to quote; must be a non-empty message_id from read_unread_events or a previous send_message."
				},
				mentions: {
					type: "array",
					items: { type: "string" },
					description: "Optional user ids to @ in a group message, each a user id (u-<user number>); not allowed for private chats. Duplicates are ignored."
				}
			},
			output: {
				schema: {
					type: "object",
					additionalProperties: false,
					properties: {
						sent: {
							type: "boolean",
							required: true
						},
						target: {
							type: "string",
							required: true
						},
						message_id: { type: "string" }
					}
				},
				render(_args, value) {
					const suffix = value.message_id === void 0 ? "" : ` (message_id: ${value.message_id})`;
					return [{
						type: "text",
						text: `Sent to ${value.target}${suffix}.`
					}];
				}
			},
			async execute(args, exec) {
				const target = requireChatId(args.target);
				const content = normalizeSendContent(target, args);
				const result = await service.sendMessage(target, content, exec.signal);
				return {
					sent: true,
					target,
					...result.messageId === void 0 ? {} : { message_id: result.messageId }
				};
			}
		})
	];
}
/**
* Create the blocking sleep tool for the current configured maximum. The
* preset re-creates this definition when the volatile maximum changes.
* @param service Host runtime providing the current limit and blocking sleep.
* @returns A fresh sleep tool definition.
*/
function createSleepTool(service) {
	const maxSeconds = service.maxSleepSeconds;
	if (maxSeconds <= 0) throw new OneBrainError("INVALID_ARGS", "Sleep is currently disabled.");
	return defineTool({
		name: "sleep",
		host: "independent",
		description: "Put the character to sleep for the specified number of seconds. sleep is literal rest, not a way to wait for, poll, or check messages: while asleep, the character processes no messages or other content. Call sleep only when your character's SOUL.md defines a sleep habit for the character. A qualifying incoming OneBot event wakes the character early; if unread events already exist, sleep returns immediately.",
		parameters: { seconds: {
			type: "integer",
			required: true,
			description: `Sleep duration in seconds, an integer from 1 to ${String(maxSeconds)}.`
		} },
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					reason: {
						type: "string",
						enum: ["timeout", "message"],
						required: true
					},
					unread: {
						type: "integer",
						required: true
					}
				}
			},
			render(_args, value) {
				return [{
					type: "text",
					text: `${value.reason === "message" ? "The character woke early because a qualifying new event arrived." : "The character woke after the sleep duration elapsed."} There are currently ${String(value.unread)} unread ${value.unread === 1 ? "event" : "events"}.`
				}];
			}
		},
		async execute(args, exec) {
			integerAtLeast(args.seconds, 1, "seconds");
			const currentMaximum = service.maxSleepSeconds;
			if (currentMaximum <= 0) throw new OneBrainError("INVALID_ARGS", "Sleep is currently disabled.");
			if (args.seconds > currentMaximum) throw new OneBrainError("INVALID_ARGS", `Seconds must not exceed ${String(currentMaximum)}.`);
			return service.sleep(args.seconds, exec.signal);
		}
	});
}
//#endregion
//#region src/preset.ts
/** Cordis plugin name. */
const name = "one-brain-preset";
/** The preset-scoped tools and shared host runtime this plugin requires. */
const inject = [
	"tools",
	"oneBrainChat",
	"systemPrompt"
];
/**
* Whether a message came from the DSH user composer or its retry action.
* @param message Candidate user-role message.
* @returns True for direct human input that this preset must not deliver to the model.
*/
function isDirectUserInput(message) {
	const kind = message.source.kind;
	return kind === "user" || kind === "retry";
}
/**
* Register scoped chat tools and reject direct DSH input before it reaches
* this preset's model.
* @param ctx Preset-scoped Cordis context.
*/
function apply(ctx) {
	const service = ctx.oneBrainChat;
	ctx.systemPrompt.section({
		name: PERSONA_PREFIX_SECTION,
		order: ctx.systemPrompt.getSectionOrder("DEPLOYMENT_PERSONA_PREFIX"),
		text: (assembly) => buildPersonaPrompt(assembly.agent === void 0 ? void 0 : service.soulText?.(assembly.agent)),
		interpolate: false,
		complete: true
	});
	ctx.systemPrompt.suppressRuntimeContext();
	ctx.tools.guard((exec) => {
		if (typeof service.isBoundAgent === "function" && service.isBoundAgent(exec.agent) === true) return void 0;
		return {
			reason: "Only the bound one-brain-chat Session may call tools.",
			info: {
				name: "OneBrainError",
				code: "BOUND_SESSION_REQUIRED"
			}
		};
	});
	for (const tool of createCoreOneBrainTools(service)) ctx.tools.register(tool);
	let disposeSleep;
	let registeredMaximum;
	const syncSleepTool = () => {
		const maximum = service.maxSleepSeconds;
		if (maximum === registeredMaximum) return;
		registeredMaximum = maximum;
		disposeSleep?.();
		disposeSleep = void 0;
		if (maximum > 0) disposeSleep = ctx.tools.register(createSleepTool(service));
	};
	syncSleepTool();
	ctx.effect(() => service.onConfigChange(syncSleepTool), "one-brain-chat: live sleep tool");
	ctx.on("agent/inbox/inserted", ({ agent, message }) => {
		if (!isDirectUserInput(message)) return;
		try {
			if (agent.inbox.remove(message.id)) ctx.logger.info("one-brain-chat: 已丢弃通过 DSH 直接发送的用户消息；该模式只接受 OneBot 会话消息。");
		} catch (error) {
			ctx.logger.warn("one-brain-chat: 无法移除直接输入的用户消息；pre-step 仍会拦截它。", error);
		}
	});
	ctx.on("agent/pre-step", async ({ agent, messages }, next) => {
		try {
			await service.refreshSoul?.(agent);
		} catch (error) {
			ctx.logger.warn("one-brain-chat: 刷新 SOUL.md 角色设定失败，将继续使用缓存的角色设定。", error);
		}
		const decision = await next();
		if (decision.kind !== "enter") return decision;
		const kept = decision.messages.filter((message) => !isDirectUserInput(message));
		if (kept.length === decision.messages.length) return decision;
		if (kept.length === 0) return { kind: "reject" };
		return {
			...decision,
			messages: kept
		};
	});
}
//#endregion
export { apply, inject, isDirectUserInput, name };

//# sourceMappingURL=preset.js.map