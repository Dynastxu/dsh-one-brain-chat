window.__ModuleLoader__.load({
	id: "@dynastxu/dsh-one-brain-chat",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/defaults.ts
		/** Plain configuration defaults shared by the Host schema and browser settings form. */
		const DEFAULT_WS_URL = "ws://127.0.0.1:3001";
		const DEFAULT_RECONNECT_MS = 5e3;
		const DEFAULT_REQUEST_TIMEOUT_MS = 3e4;
		const DEFAULT_MAX_SLEEP_SECONDS = 28800;
		const DEFAULT_ALLOWED_GROUPS = [];
		const DEFAULT_ALLOWED_USERS = [];
		const POKE_WAKE_MODES = [
			"never",
			"any",
			"self-only"
		];
		const DEFAULT_POKE_WAKE = "self-only";
		const MESSAGE_WAKE_MODES = [
			"all",
			"mention-only",
			"mention-window"
		];
		const RATE_LIMIT_MODES = ["queue", "error"];
		const DEFAULT_RATE_LIMIT_MODE = "queue";
		//#endregion
		//#region src/client/draft.ts
		/** Pure draft parsing and config-form operation builders for the OneBot settings page. */
		const SETTINGS_FIELDS = [
			"wsUrl",
			"accessToken",
			"reconnectMs",
			"requestTimeoutMs",
			"notifyDebounceMs",
			"maxSleepSeconds",
			"allowedGroups",
			"allowedUsers",
			"pokeWake",
			"messageWake",
			"mentionWindowSeconds",
			"rateLimitSeconds",
			"rateLimitMode",
			"actionDelaySeconds",
			"actionDelayJitterMs",
			"sessionId",
			"workspaceId"
		];
		const DEFAULT_VALUES = {
			wsUrl: DEFAULT_WS_URL,
			accessToken: "",
			reconnectMs: DEFAULT_RECONNECT_MS,
			requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
			notifyDebounceMs: 250,
			maxSleepSeconds: DEFAULT_MAX_SLEEP_SECONDS,
			allowedGroups: [...DEFAULT_ALLOWED_GROUPS],
			allowedUsers: [...DEFAULT_ALLOWED_USERS],
			pokeWake: DEFAULT_POKE_WAKE,
			messageWake: "all",
			mentionWindowSeconds: 300,
			rateLimitSeconds: 5,
			rateLimitMode: DEFAULT_RATE_LIMIT_MODE,
			actionDelaySeconds: 1,
			actionDelayJitterMs: 500,
			sessionId: "",
			workspaceId: ""
		};
		function enumOrDefault(value, allowed, fallback) {
			return value !== void 0 && allowed.includes(value) ? value : fallback;
		}
		/** Empty/default text draft used before the Host's resolved configuration arrives. */
		function defaultDraft() {
			return {
				wsUrl: DEFAULT_VALUES.wsUrl,
				accessToken: DEFAULT_VALUES.accessToken,
				reconnectMs: String(DEFAULT_VALUES.reconnectMs),
				requestTimeoutMs: String(DEFAULT_VALUES.requestTimeoutMs),
				notifyDebounceMs: String(DEFAULT_VALUES.notifyDebounceMs),
				maxSleepSeconds: String(DEFAULT_VALUES.maxSleepSeconds),
				allowedGroups: DEFAULT_VALUES.allowedGroups.join(", "),
				allowedUsers: DEFAULT_VALUES.allowedUsers.join(", "),
				pokeWake: DEFAULT_VALUES.pokeWake,
				messageWake: DEFAULT_VALUES.messageWake,
				mentionWindowSeconds: String(DEFAULT_VALUES.mentionWindowSeconds),
				rateLimitSeconds: String(DEFAULT_VALUES.rateLimitSeconds),
				rateLimitMode: DEFAULT_VALUES.rateLimitMode,
				actionDelaySeconds: String(DEFAULT_VALUES.actionDelaySeconds),
				actionDelayJitterMs: String(DEFAULT_VALUES.actionDelayJitterMs),
				sessionId: DEFAULT_VALUES.sessionId,
				workspaceId: DEFAULT_VALUES.workspaceId
			};
		}
		/**
		* Convert accepted resolved settings into controlled input text.
		* @param value Resolved settings from a config form snapshot, when available.
		* @returns Draft text for the form.
		*/
		function draftFrom(value) {
			if (value === void 0) return defaultDraft();
			return {
				wsUrl: value.wsUrl ?? DEFAULT_VALUES.wsUrl,
				accessToken: value.accessToken ?? DEFAULT_VALUES.accessToken,
				reconnectMs: String(value.reconnectMs ?? DEFAULT_VALUES.reconnectMs),
				requestTimeoutMs: String(value.requestTimeoutMs ?? DEFAULT_VALUES.requestTimeoutMs),
				notifyDebounceMs: String(value.notifyDebounceMs ?? DEFAULT_VALUES.notifyDebounceMs),
				maxSleepSeconds: String(value.maxSleepSeconds ?? DEFAULT_VALUES.maxSleepSeconds),
				allowedGroups: (value.allowedGroups ?? DEFAULT_VALUES.allowedGroups).join(", "),
				allowedUsers: (value.allowedUsers ?? DEFAULT_VALUES.allowedUsers).join(", "),
				pokeWake: enumOrDefault(value.pokeWake, POKE_WAKE_MODES, DEFAULT_VALUES.pokeWake),
				messageWake: enumOrDefault(value.messageWake, MESSAGE_WAKE_MODES, DEFAULT_VALUES.messageWake),
				mentionWindowSeconds: String(value.mentionWindowSeconds ?? DEFAULT_VALUES.mentionWindowSeconds),
				rateLimitSeconds: String(value.rateLimitSeconds ?? DEFAULT_VALUES.rateLimitSeconds),
				rateLimitMode: enumOrDefault(value.rateLimitMode, RATE_LIMIT_MODES, DEFAULT_VALUES.rateLimitMode),
				actionDelaySeconds: String(value.actionDelaySeconds ?? DEFAULT_VALUES.actionDelaySeconds),
				actionDelayJitterMs: String(value.actionDelayJitterMs ?? DEFAULT_VALUES.actionDelayJitterMs),
				sessionId: value.sessionId ?? DEFAULT_VALUES.sessionId,
				workspaceId: value.workspaceId ?? DEFAULT_VALUES.workspaceId
			};
		}
		function parseInteger(text, minimum, field, errorKey, errors) {
			const normalized = text.trim();
			if (!/^\d+$/u.test(normalized)) {
				errors[field] = errorKey;
				return;
			}
			const value = Number(normalized);
			if (!Number.isSafeInteger(value) || value < minimum) {
				errors[field] = errorKey;
				return;
			}
			return value;
		}
		function parseWhitelist(text, prefix, field, errorKey, errors) {
			const pattern = prefix === "g" ? /^g-(\d+)$/u : /^u-(\d+)$/u;
			const values = [];
			const seen = /* @__PURE__ */ new Set();
			for (const token of text.split(/[\s,，;；]+/u)) {
				if (token.length === 0) continue;
				const match = pattern.exec(token);
				if (match === null) {
					errors[field] = errorKey;
					return;
				}
				const numeric = Number(match[1]);
				if (!Number.isSafeInteger(numeric) || numeric < 1) {
					errors[field] = errorKey;
					return;
				}
				const canonical = `${prefix}-${numeric}`;
				if (!seen.has(canonical)) {
					seen.add(canonical);
					values.push(canonical);
				}
			}
			return values;
		}
		function parseEnum(text, allowed, field, errorKey, errors) {
			const normalized = text.trim();
			if (allowed.includes(normalized)) return normalized;
			errors[field] = errorKey;
		}
		/**
		* Validate every controlled input without mutating the draft.
		* @param draft Current input text.
		* @returns Parsed values when valid, plus field-specific error keys.
		*/
		function parseDraft(draft) {
			const errors = {};
			const wsUrl = draft.wsUrl.trim();
			let validUrl = false;
			try {
				const parsed = new URL(wsUrl);
				validUrl = parsed.protocol === "ws:" || parsed.protocol === "wss:";
			} catch {}
			if (!validUrl) errors.wsUrl = "invalidWsUrl";
			const reconnectMs = parseInteger(draft.reconnectMs, 1, "reconnectMs", "invalidReconnectMs", errors);
			const requestTimeoutMs = parseInteger(draft.requestTimeoutMs, 1, "requestTimeoutMs", "invalidRequestTimeoutMs", errors);
			const notifyDebounceMs = parseInteger(draft.notifyDebounceMs, 0, "notifyDebounceMs", "invalidNotifyDebounceMs", errors);
			const maxSleepSeconds = parseInteger(draft.maxSleepSeconds, 0, "maxSleepSeconds", "invalidMaxSleepSeconds", errors);
			const allowedGroups = parseWhitelist(draft.allowedGroups, "g", "allowedGroups", "invalidAllowedGroups", errors);
			const allowedUsers = parseWhitelist(draft.allowedUsers, "u", "allowedUsers", "invalidAllowedUsers", errors);
			const pokeWake = parseEnum(draft.pokeWake, POKE_WAKE_MODES, "pokeWake", "invalidPokeWake", errors);
			const messageWake = parseEnum(draft.messageWake, MESSAGE_WAKE_MODES, "messageWake", "invalidMessageWake", errors);
			const mentionWindowSeconds = parseInteger(draft.mentionWindowSeconds, 0, "mentionWindowSeconds", "invalidMentionWindowSeconds", errors);
			const rateLimitSeconds = parseInteger(draft.rateLimitSeconds, 0, "rateLimitSeconds", "invalidRateLimitSeconds", errors);
			const rateLimitMode = parseEnum(draft.rateLimitMode, RATE_LIMIT_MODES, "rateLimitMode", "invalidRateLimitMode", errors);
			const actionDelaySeconds = parseInteger(draft.actionDelaySeconds, 0, "actionDelaySeconds", "invalidActionDelaySeconds", errors);
			const actionDelayJitterMs = parseInteger(draft.actionDelayJitterMs, 0, "actionDelayJitterMs", "invalidActionDelayJitterMs", errors);
			if (Object.keys(errors).length > 0 || reconnectMs === void 0 || requestTimeoutMs === void 0 || notifyDebounceMs === void 0 || maxSleepSeconds === void 0 || allowedGroups === void 0 || allowedUsers === void 0 || pokeWake === void 0 || messageWake === void 0 || mentionWindowSeconds === void 0 || rateLimitSeconds === void 0 || rateLimitMode === void 0 || actionDelaySeconds === void 0 || actionDelayJitterMs === void 0) return { errors };
			return {
				values: {
					wsUrl,
					accessToken: draft.accessToken,
					reconnectMs,
					requestTimeoutMs,
					notifyDebounceMs,
					maxSleepSeconds,
					allowedGroups,
					allowedUsers,
					pokeWake,
					messageWake,
					mentionWindowSeconds,
					rateLimitSeconds,
					rateLimitMode,
					actionDelaySeconds,
					actionDelayJitterMs,
					sessionId: draft.sessionId.trim(),
					workspaceId: draft.workspaceId.trim()
				},
				errors
			};
		}
		function sameValue(left, right) {
			if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((item, index) => item === right[index]);
			return left === right;
		}
		/**
		* Build one atomic operation list for fields whose validated value differs
		* from the Host's current resolved value. Values equal to the schema default
		* are unset so the configuration inherits rather than duplicating defaults.
		* @param values Validated draft values.
		* @param current Current resolved settings snapshot.
		* @returns Ordered atomic config-form operations.
		*/
		function draftOps(values, current) {
			const ops = [];
			for (const field of SETTINGS_FIELDS) {
				const next = values[field];
				const fallback = DEFAULT_VALUES[field];
				if (sameValue(next, current?.[field] ?? fallback)) continue;
				if (sameValue(next, fallback)) ops.push({
					op: "unset",
					path: [field]
				});
				else if (Array.isArray(next)) {
					const value = [...next];
					ops.push({
						op: "set",
						path: [field],
						value
					});
				} else ops.push({
					op: "set",
					path: [field],
					value: next
				});
			}
			return ops;
		}
		/** Operations that clear every user override and restore schema defaults. */
		const RESET_OPERATIONS = SETTINGS_FIELDS.map((field) => ({
			op: "unset",
			path: [field]
		}));
		//#endregion
		//#region src/client/locales.ts
		/** Settings-page copy for the single-brain OneBot plugin. */
		const NS = "one-brain-chat";
		const zh = {
			title: "OneBot 聊天",
			introTitle: "OneBot 连接",
			intro: "配置 OneBot v11 正向 WebSocket。保存后立即应用到正在运行的单脑聊天服务。",
			connection: "连接",
			wsUrl: "WebSocket 地址",
			wsUrlHint: "OneBot v11 正向 WebSocket，例如 ws://127.0.0.1:3001 或 wss://example.com/onebot。",
			accessToken: "Access Token",
			accessTokenHint: "可选。通过 Authorization: Bearer 请求头发送，留空表示不鉴权。",
			reconnectMs: "重连间隔（毫秒）",
			reconnectMsHint: "连接断开后等待多久重新连接。",
			requestTimeoutMs: "请求超时（毫秒）",
			requestTimeoutMsHint: "单次 OneBot 操作请求的超时时间。",
			behavior: "通知与睡眠",
			notifyDebounceMs: "新消息合并等待（毫秒）",
			notifyDebounceMsHint: "把连续到达的新消息合并为一次计数提示；0 表示立即调度。",
			maxSleepSeconds: "sleep 上限（秒）",
			maxSleepSecondsHint: "sleep 工具允许的最大睡觉时长（秒），默认 28800（8 小时）；0 表示不提供该工具。",
			whitelist: "白名单",
			allowedGroups: "允许的群聊",
			allowedGroupsHint: "用逗号、分号、空格或换行分隔的群号键，格式为 g-<正整数>，例如 g-123456，保存时会去重并规范化。留空表示拒绝所有群聊。",
			allowedUsers: "允许的私聊用户",
			allowedUsersHint: "用逗号、分号、空格或换行分隔的用户键，格式为 u-<正整数 QQ 号>，例如 u-10001，保存时会去重并规范化。留空表示拒绝所有私聊；群聊白名单与私聊用户白名单相互独立。",
			wakePolicy: "唤醒策略",
			pokeWake: "戳一戳唤醒",
			pokeWakeHint: "戳一戳是否唤醒角色：否、是（任意戳一戳），或仅对自己（仅当戳的是角色/Bot 自己时）。与消息唤醒策略相互独立。",
			pokeWakeNever: "否",
			pokeWakeAny: "是",
			pokeWakeSelfOnly: "仅对自己",
			messageWake: "消息唤醒",
			messageWakeHint: "决定哪些普通消息会唤醒 Agent（戳一戳由上方单独控制）：所有消息、仅被 @，或被 @ 后指定时间内来自同一发送者的群消息。私聊消息始终唤醒。",
			messageWakeAll: "所有消息",
			messageWakeMentionOnly: "仅被 @",
			messageWakeMentionWindow: "被 @ 后指定时间内",
			mentionWindowSeconds: "唤醒时间窗（秒）",
			mentionWindowSecondsHint: "仅当消息唤醒为“被 @ 后指定时间内”时生效：同一会话中，在 @ 发出后这段时间内来自 @ 发送者的群消息也会唤醒 Agent。私聊消息始终视为对己。",
			wakeNote: "戳一戳唤醒与消息唤醒策略相互独立；私聊消息始终视为对己；@ 时间窗仅对同一会话内的群聊生效。",
			rateLimit: "限速与拟人延迟",
			rateLimitSeconds: "操作间隔（秒）",
			rateLimitSecondsHint: "全局所有 OneBot 出站操作共用的最小间隔，默认 5 秒；0 表示关闭限速。",
			rateLimitMode: "超限时处理",
			rateLimitModeHint: "未达到操作间隔时：阻塞排队会等待到允许再执行，报错返回则立即返回错误。",
			rateLimitModeQueue: "阻塞排队",
			rateLimitModeError: "报错返回",
			actionDelaySeconds: "动作前延迟（秒）",
			actionDelaySecondsHint: "执行实际 OneBot 动作前等待的时间，默认 1 秒；0 表示不延迟。",
			actionDelayJitterMs: "延迟抖动（毫秒）",
			actionDelayJitterMsHint: "在动作前延迟上叠加 ± 该毫秒数的随机抖动，默认 500 毫秒；0 表示无抖动，仅当延迟大于 0 时生效。",
			session: "绑定与目标",
			sessionId: "Session ID",
			sessionIdHint: "优先级高于工作区。填写后直接绑定该 Session，工作区设置不再生效；留空时自动创建会话，并把新 Session ID 写回这里。",
			workspaceId: "工作区",
			workspaceIdHint: "仅在 Session ID 留空时生效：保存后在该工作区创建并绑定一个新会话；留空则使用默认工作区。",
			workspaceAutoOption: "自动（默认工作区）",
			workspaceMissingOption: "当前工作区不可用",
			workspaceDefaultName: "默认工作区",
			bindingNote: "优先级：Session ID > 工作区。两者都为空时在默认工作区创建；新建会话后会自动回填 Session ID。",
			save: "保存",
			reset: "恢复默认",
			saving: "正在保存…",
			saved: "已保存并立即生效。",
			resetDone: "已恢复默认值。",
			saveFailed: "保存失败：当前 profile 不允许修改，或配置与更高优先级层冲突。",
			resetFailed: "恢复默认失败，请检查当前 profile 的写权限。",
			loading: "正在读取 OneBot 配置…",
			unavailable: "当前 profile 没有暴露 OneBot 设置。请确认插件已安装并启用。",
			readonly: "当前配置为只读，无法在设置页修改。",
			invalidWsUrl: "WebSocket 地址必须是 ws:// 或 wss:// URL。",
			invalidReconnectMs: "重连间隔必须是大于 0 的整数。",
			invalidRequestTimeoutMs: "请求超时必须是大于 0 的整数。",
			invalidNotifyDebounceMs: "新消息合并等待必须是非负整数。",
			invalidMaxSleepSeconds: "sleep 上限必须是非负整数，0 表示禁用。",
			invalidAllowedGroups: "允许的群聊只能包含 g-<正整数> 形式的群号，用逗号、分号、空格或换行分隔。",
			invalidAllowedUsers: "允许的私聊用户只能包含 u-<正整数> 形式的用户号，用逗号、分号、空格或换行分隔。",
			invalidPokeWake: "戳一戳唤醒只能是“否”、“是”或“仅对自己”。",
			invalidMessageWake: "消息唤醒只能是“所有消息”、“仅被 @”或“被 @ 后指定时间内”。",
			invalidMentionWindowSeconds: "唤醒时间窗必须是非负整数（秒）。",
			invalidRateLimitSeconds: "操作间隔必须是非负整数（秒），0 表示关闭限速。",
			invalidRateLimitMode: "超限时处理只能是“阻塞排队”或“报错返回”。",
			invalidActionDelaySeconds: "动作前延迟必须是非负整数（秒），0 表示不延迟。",
			invalidActionDelayJitterMs: "延迟抖动必须是非负整数（毫秒），0 表示无抖动。",
			note: "配置会写入当前 profile 的插件配置；保存连接参数会立即重连 OneBot，留空的 Session ID 会在需要时自动创建并回填。",
			tokenNote: "Access Token 保存在 profile 配置中，不会写入日志。"
		};
		const en = {
			title: "OneBot chat",
			introTitle: "OneBot connection",
			intro: "Configure the OneBot v11 forward WebSocket. Saved values apply immediately to the running single-brain chat service.",
			connection: "Connection",
			wsUrl: "WebSocket URL",
			wsUrlHint: "OneBot v11 forward WebSocket, for example ws://127.0.0.1:3001 or wss://example.com/onebot.",
			accessToken: "Access token",
			accessTokenHint: "Optional. Sent as Authorization: Bearer; leave empty when the endpoint has no authentication.",
			reconnectMs: "Reconnect delay (ms)",
			reconnectMsHint: "How long to wait before reconnecting after a disconnect.",
			requestTimeoutMs: "Request timeout (ms)",
			requestTimeoutMsHint: "Timeout for one OneBot action request.",
			behavior: "Notifications and sleep",
			notifyDebounceMs: "Notice coalescing delay (ms)",
			notifyDebounceMsHint: "Merge consecutive arrivals into one count notice; 0 schedules immediately.",
			maxSleepSeconds: "Sleep maximum (seconds)",
			maxSleepSecondsHint: "Longest sleep duration accepted by the sleep tool, default 28800 (8 hours); 0 removes the tool.",
			whitelist: "Whitelist",
			allowedGroups: "Allowed groups",
			allowedGroupsHint: "Group keys separated by commas, semicolons, spaces, or newlines in the form g-<positive integer>, for example g-123456; duplicates are removed and keys are normalized on save. Leave empty to reject every group chat.",
			allowedUsers: "Allowed private users",
			allowedUsersHint: "User keys separated by commas, semicolons, spaces, or newlines in the form u-<positive QQ number>, for example u-10001; duplicates are removed and keys are normalized on save. Leave empty to reject every private chat; the group and private-user whitelists are independent.",
			wakePolicy: "Wake policy",
			pokeWake: "Poke wake",
			pokeWakeHint: "Whether a poke wakes the character: Never, Any, or Self only (only when the character itself is poked). Independent of the message wake policy.",
			pokeWakeNever: "Never",
			pokeWakeAny: "Any",
			pokeWakeSelfOnly: "Self only",
			messageWake: "Message wake",
			messageWakeHint: "Which ordinary messages wake the agent (pokes are controlled separately above): all messages, mentions only, or group messages from the same sender within a mention window. Private messages always wake.",
			messageWakeAll: "All messages",
			messageWakeMentionOnly: "Mentions only",
			messageWakeMentionWindow: "Within a mention window",
			mentionWindowSeconds: "Mention window (seconds)",
			mentionWindowSecondsHint: "Applies only when message wake is within a mention window: in the same conversation, group messages from the mentioning sender within this duration after a mention also wake the agent. Private messages always count as addressed.",
			wakeNote: "Poke wake and message wake are independent; private messages always count as addressed; the mention window applies only to group chat in the same conversation.",
			rateLimit: "Rate limits and human-like delay",
			rateLimitSeconds: "Action interval (seconds)",
			rateLimitSecondsHint: "Minimum interval shared by every OneBot outbound action across all conversations, default 5 seconds; 0 disables rate limiting.",
			rateLimitMode: "When the limit is reached",
			rateLimitModeHint: "When the interval has not elapsed: queue and wait blocks until the action is allowed; return an error fails immediately.",
			rateLimitModeQueue: "Queue and wait",
			rateLimitModeError: "Return an error",
			actionDelaySeconds: "Pre-action delay (seconds)",
			actionDelaySecondsHint: "Wait before performing the actual OneBot action, default 1 second; 0 disables the delay.",
			actionDelayJitterMs: "Delay jitter (ms)",
			actionDelayJitterMsHint: "Adds random ± jitter of this many milliseconds to the pre-action delay, default 500 ms; 0 means no jitter, and jitter applies only while the delay is greater than 0.",
			session: "Binding and target",
			sessionId: "Session ID",
			sessionIdHint: "Takes precedence over workspace. When set, this Session is bound directly and workspace is ignored. When empty, a session is created automatically and its new Session ID is written back here.",
			workspaceId: "Workspace",
			workspaceIdHint: "Used only while Session ID is empty: a new session is created and bound in this workspace after saving. Leave empty to use the default workspace.",
			workspaceAutoOption: "Automatic (default workspace)",
			workspaceMissingOption: "Current workspace unavailable",
			workspaceDefaultName: "Default workspace",
			bindingNote: "Priority: Session ID > workspace. When both are empty, the session is created in the default workspace; the new Session ID is written back automatically.",
			save: "Save",
			reset: "Restore defaults",
			saving: "Saving…",
			saved: "Saved and applied.",
			resetDone: "Defaults restored.",
			saveFailed: "Save failed: this profile is not writable or a higher-priority layer overrides these values.",
			resetFailed: "Could not restore defaults; check whether this profile is writable.",
			loading: "Reading OneBot settings…",
			unavailable: "This profile does not expose OneBot settings. Confirm that the plugin is installed and enabled.",
			readonly: "This configuration is read-only here.",
			invalidWsUrl: "WebSocket URL must use ws:// or wss://.",
			invalidReconnectMs: "Reconnect delay must be an integer greater than 0.",
			invalidRequestTimeoutMs: "Request timeout must be an integer greater than 0.",
			invalidNotifyDebounceMs: "Notice coalescing delay must be a non-negative integer.",
			invalidMaxSleepSeconds: "Sleep maximum must be a non-negative integer; 0 disables the tool.",
			invalidAllowedGroups: "Allowed groups accepts only g-<positive integer> group keys separated by commas, semicolons, spaces, or newlines.",
			invalidAllowedUsers: "Allowed private users accepts only u-<positive integer> user keys separated by commas, semicolons, spaces, or newlines.",
			invalidPokeWake: "Poke wake must be never, any, or self only.",
			invalidMessageWake: "Message wake must be all messages, mentions only, or within a mention window.",
			invalidMentionWindowSeconds: "Mention window must be a non-negative integer in seconds.",
			invalidRateLimitSeconds: "Action interval must be a non-negative integer in seconds; 0 disables rate limiting.",
			invalidRateLimitMode: "When the limit is reached, the mode must be queue and wait or return an error.",
			invalidActionDelaySeconds: "Pre-action delay must be a non-negative integer in seconds; 0 disables the delay.",
			invalidActionDelayJitterMs: "Delay jitter must be a non-negative integer in milliseconds; 0 disables jitter.",
			note: "Values are written to this profile’s plugin configuration; saving connection fields reconnects OneBot immediately, and an empty Session ID is created and filled in automatically when needed.",
			tokenNote: "The access token stays in profile configuration and is never written to logs."
		};
		//#endregion
		//#region src/client/styles.ts
		/** Settings-page styles expressed with DSH theme tokens. */
		const STYLE_MARKER = "dsh-one-brain-chat";
		const CSS = `
.obc-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 8px 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 22px;
}
.obc-intro {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 2px 0;
}
.obc-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
  color: var(--dsw-alias-label-primary);
}
.obc-subtitle {
  margin: 0;
  max-width: 720px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
  line-height: 20px;
}
.obc-card {
  padding: 4px 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-settings-card-fill);
}
.obc-card-title {
  margin: 0;
  padding: 12px 0 0;
  font-size: 14px;
  font-weight: 500;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}
.obc-rows {
  display: flex;
  flex-direction: column;
}
.obc-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 14px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.obc-rows > .obc-row:last-child {
  border-bottom: none;
}
.obc-row-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 24px;
}
.obc-row-title {
  font-size: 14px;
  font-weight: 400;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}
.obc-row-desc {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.obc-row-control {
  flex: 0 0 280px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
}
.obc-input {
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
}
.obc-input::placeholder { color: var(--dsw-alias-label-dimmed); }
.obc-input:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.obc-input:disabled { opacity: 0.5; cursor: not-allowed; }
.obc-input[aria-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}
.obc-textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 76px;
  padding: 8px 12px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  resize: vertical;
}
.obc-textarea::placeholder { color: var(--dsw-alias-label-dimmed); }
.obc-textarea:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.obc-textarea:disabled { opacity: 0.5; cursor: not-allowed; }
.obc-textarea[aria-invalid='true'] {
  border-color: var(--dsw-alias-state-error-primary);
}
.obc-select {
  cursor: pointer;
  padding-right: 28px;
}
.obc-select:disabled { cursor: not-allowed; }
.obc-binding-note {
  margin: 0;
  padding: 10px 0 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
.obc-error {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
.obc-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 2px;
}
.obc-actions-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}
.obc-message {
  min-height: 20px;
  font-size: 12px;
  line-height: 20px;
}
.obc-message-ok { color: var(--dsw-alias-state-success-primary); }
.obc-message-error { color: var(--dsw-alias-state-error-primary); }
.obc-button {
  flex: none;
  height: 36px;
  padding: 0 14px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
@media (hover: hover) {
  .obc-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.obc-button:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.obc-button:disabled { cursor: not-allowed; opacity: 0.4; }
.obc-button-primary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
  font-weight: 500;
}
@media (hover: hover) {
  .obc-button-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
}
.obc-loading {
  margin: 0;
  padding: 8px 2px;
  color: var(--dsw-alias-label-tertiary);
}
.obc-status {
  margin: 0;
  padding: 8px 2px;
  font-size: 13px;
  line-height: 22px;
}
.obc-status-error { color: var(--dsw-alias-state-error-primary); }
.obc-note {
  margin: 0;
  padding: 0 2px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
@media (max-width: 767px) {
  .obc-row {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .obc-row-text { padding-right: 0; }
  .obc-row-control { flex: none; }
}
@media (pointer: coarse) {
  .obc-input,
  .obc-textarea { font-size: 16px; }
}
`;
		//#endregion
		//#region src/client/index.tsx
		/** Browser half: OneBot settings page over the Host plugin's volatile Config fields. */
		const SAVED_NOTICE_MS = 2500;
		const POKE_WAKE_OPTIONS = [
			{
				value: "never",
				label: "pokeWakeNever"
			},
			{
				value: "any",
				label: "pokeWakeAny"
			},
			{
				value: "self-only",
				label: "pokeWakeSelfOnly"
			}
		];
		const MESSAGE_WAKE_OPTIONS = [
			{
				value: "all",
				label: "messageWakeAll"
			},
			{
				value: "mention-only",
				label: "messageWakeMentionOnly"
			},
			{
				value: "mention-window",
				label: "messageWakeMentionWindow"
			}
		];
		const RATE_LIMIT_MODE_OPTIONS = [{
			value: "queue",
			label: "rateLimitModeQueue"
		}, {
			value: "error",
			label: "rateLimitModeError"
		}];
		function FieldRow({ label, hint, error, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "obc-row",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "obc-row-text",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "obc-row-title",
						children: label
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "obc-row-desc",
						children: hint
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "obc-row-control",
					children: [children, error === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "obc-error",
						role: "alert",
						children: error
					})]
				})]
			});
		}
		function SettingsSection({ t, form, workspaces }) {
			const snapshot = (0, react.useSyncExternalStore)((listener) => form.subscribe(listener), () => form.getSnapshot());
			const workspaceSnapshot = (0, react.useSyncExternalStore)((listener) => workspaces.list.subscribe(listener), () => workspaces.list.getSnapshot());
			const [draft, setDraft] = (0, react.useState)(() => draftFrom(snapshot.value));
			const [dirty, setDirty] = (0, react.useState)(false);
			const [saving, setSaving] = (0, react.useState)(false);
			const [message, setMessage] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				if (!dirty) setDraft(draftFrom(snapshot.value));
			}, [snapshot.value, dirty]);
			(0, react.useEffect)(() => {
				if (message === null || message.kind !== "ok") return;
				const timer = setTimeout(() => {
					setMessage(null);
				}, SAVED_NOTICE_MS);
				return () => {
					clearTimeout(timer);
				};
			}, [message]);
			const parsed = parseDraft(draft);
			const ops = parsed.values === void 0 ? [] : draftOps(parsed.values, snapshot.value);
			const editable = snapshot.status === "ready" && snapshot.writable;
			const savingOrBusy = saving || !editable;
			const hasErrors = Object.keys(parsed.errors).length > 0;
			const canSave = editable && !saving && !hasErrors && ops.length > 0;
			const errors = parsed.errors;
			const errorText = (field, key) => key === void 0 ? void 0 : t(key);
			const mentionWindowDisabled = parsed.values?.messageWake !== "mention-window" && draft.messageWake.trim() !== "mention-window";
			const rateLimitDisabled = parsed.values?.rateLimitSeconds === 0 || draft.rateLimitSeconds.trim() === "0";
			const actionDelayDisabled = parsed.values?.actionDelaySeconds === 0 || draft.actionDelaySeconds.trim() === "0";
			const update = (field, value) => {
				setDraft((current) => ({
					...current,
					[field]: value
				}));
				setDirty(true);
				setMessage(null);
			};
			const save = async () => {
				if (!editable || saving) return;
				if (!parsed.values) {
					const first = SETTINGS_FIELDS.map((field) => errors[field]).find((key) => key !== void 0);
					setMessage({
						kind: "error",
						text: t(first ?? "saveFailed")
					});
					return;
				}
				if (ops.length === 0) {
					setDirty(false);
					setDraft(draftFrom(parsed.values));
					return;
				}
				setSaving(true);
				setMessage(null);
				try {
					if (!await form.mutate(ops)) {
						setMessage({
							kind: "error",
							text: t("saveFailed")
						});
						return;
					}
					setDraft(draftFrom(parsed.values));
					setDirty(false);
					setMessage({
						kind: "ok",
						text: t("saved")
					});
				} catch {
					setMessage({
						kind: "error",
						text: t("saveFailed")
					});
				} finally {
					setSaving(false);
				}
			};
			const reset = async () => {
				if (!editable || saving) return;
				setSaving(true);
				setMessage(null);
				try {
					if (!await form.mutate(RESET_OPERATIONS)) {
						setMessage({
							kind: "error",
							text: t("resetFailed")
						});
						return;
					}
					setDraft(defaultDraft());
					setDirty(false);
					setMessage({
						kind: "ok",
						text: t("resetDone")
					});
				} catch {
					setMessage({
						kind: "error",
						text: t("resetFailed")
					});
				} finally {
					setSaving(false);
				}
			};
			if (snapshot.status === "loading") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "obc-loading",
				role: "status",
				children: t("loading")
			});
			if (snapshot.status === "unavailable") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "obc-status obc-status-error",
				role: "alert",
				children: t("unavailable")
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "obc-settings",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "obc-intro",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
							className: "obc-title",
							children: t("introTitle")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: "obc-subtitle",
							children: t("intro")
						})]
					}),
					!snapshot.writable ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "obc-status obc-status-error",
						role: "alert",
						children: t("readonly")
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "obc-card",
						"aria-label": t("connection"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: "obc-card-title",
							children: t("connection")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "obc-rows",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("wsUrl"),
									hint: t("wsUrlHint"),
									error: errorText("wsUrl", errors.wsUrl),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "text",
										inputMode: "url",
										spellCheck: false,
										"aria-label": t("wsUrl"),
										"aria-invalid": errors.wsUrl !== void 0,
										placeholder: DEFAULT_VALUES.wsUrl,
										value: draft.wsUrl,
										disabled: !editable || saving,
										onChange: (event) => {
											update("wsUrl", event.currentTarget.value);
										}
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("accessToken"),
									hint: t("accessTokenHint"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "password",
										autoComplete: "off",
										spellCheck: false,
										"aria-label": t("accessToken"),
										value: draft.accessToken,
										disabled: !editable || saving,
										onChange: (event) => {
											update("accessToken", event.currentTarget.value);
										}
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("reconnectMs"),
									hint: t("reconnectMsHint"),
									error: errorText("reconnectMs", errors.reconnectMs),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "text",
										inputMode: "numeric",
										"aria-label": t("reconnectMs"),
										"aria-invalid": errors.reconnectMs !== void 0,
										value: draft.reconnectMs,
										disabled: !editable || saving,
										onChange: (event) => {
											update("reconnectMs", event.currentTarget.value);
										}
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("requestTimeoutMs"),
									hint: t("requestTimeoutMsHint"),
									error: errorText("requestTimeoutMs", errors.requestTimeoutMs),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "text",
										inputMode: "numeric",
										"aria-label": t("requestTimeoutMs"),
										"aria-invalid": errors.requestTimeoutMs !== void 0,
										value: draft.requestTimeoutMs,
										disabled: !editable || saving,
										onChange: (event) => {
											update("requestTimeoutMs", event.currentTarget.value);
										}
									})
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "obc-card",
						"aria-label": t("behavior"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: "obc-card-title",
							children: t("behavior")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "obc-rows",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
								label: t("notifyDebounceMs"),
								hint: t("notifyDebounceMsHint"),
								error: errorText("notifyDebounceMs", errors.notifyDebounceMs),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "obc-input",
									type: "text",
									inputMode: "numeric",
									"aria-label": t("notifyDebounceMs"),
									"aria-invalid": errors.notifyDebounceMs !== void 0,
									value: draft.notifyDebounceMs,
									disabled: !editable || saving,
									onChange: (event) => {
										update("notifyDebounceMs", event.currentTarget.value);
									}
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
								label: t("maxSleepSeconds"),
								hint: t("maxSleepSecondsHint"),
								error: errorText("maxSleepSeconds", errors.maxSleepSeconds),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "obc-input",
									type: "text",
									inputMode: "numeric",
									"aria-label": t("maxSleepSeconds"),
									"aria-invalid": errors.maxSleepSeconds !== void 0,
									value: draft.maxSleepSeconds,
									disabled: !editable || saving,
									onChange: (event) => {
										update("maxSleepSeconds", event.currentTarget.value);
									}
								})
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "obc-card",
						"aria-label": t("whitelist"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: "obc-card-title",
							children: t("whitelist")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "obc-rows",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
								label: t("allowedGroups"),
								hint: t("allowedGroupsHint"),
								error: errorText("allowedGroups", errors.allowedGroups),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: "obc-textarea",
									rows: 3,
									spellCheck: false,
									"aria-label": t("allowedGroups"),
									"aria-invalid": errors.allowedGroups !== void 0,
									value: draft.allowedGroups,
									disabled: !editable || saving,
									onChange: (event) => {
										update("allowedGroups", event.currentTarget.value);
									}
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
								label: t("allowedUsers"),
								hint: t("allowedUsersHint"),
								error: errorText("allowedUsers", errors.allowedUsers),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: "obc-textarea",
									rows: 3,
									spellCheck: false,
									"aria-label": t("allowedUsers"),
									"aria-invalid": errors.allowedUsers !== void 0,
									value: draft.allowedUsers,
									disabled: !editable || saving,
									onChange: (event) => {
										update("allowedUsers", event.currentTarget.value);
									}
								})
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "obc-card",
						"aria-label": t("wakePolicy"),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: "obc-card-title",
								children: t("wakePolicy")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "obc-rows",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
										label: t("pokeWake"),
										hint: t("pokeWakeHint"),
										error: errorText("pokeWake", errors.pokeWake),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
											className: "obc-input obc-select",
											"aria-label": t("pokeWake"),
											"aria-invalid": errors.pokeWake !== void 0,
											value: draft.pokeWake,
											disabled: !editable || saving,
											onChange: (event) => {
												update("pokeWake", event.currentTarget.value);
											},
											children: POKE_WAKE_OPTIONS.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: option.value,
												children: t(option.label)
											}, option.value))
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
										label: t("messageWake"),
										hint: t("messageWakeHint"),
										error: errorText("messageWake", errors.messageWake),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
											className: "obc-input obc-select",
											"aria-label": t("messageWake"),
											"aria-invalid": errors.messageWake !== void 0,
											value: draft.messageWake,
											disabled: !editable || saving,
											onChange: (event) => {
												update("messageWake", event.currentTarget.value);
											},
											children: MESSAGE_WAKE_OPTIONS.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: option.value,
												children: t(option.label)
											}, option.value))
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
										label: t("mentionWindowSeconds"),
										hint: t("mentionWindowSecondsHint"),
										error: errorText("mentionWindowSeconds", errors.mentionWindowSeconds),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											className: "obc-input",
											type: "text",
											inputMode: "numeric",
											"aria-label": t("mentionWindowSeconds"),
											"aria-invalid": errors.mentionWindowSeconds !== void 0,
											value: draft.mentionWindowSeconds,
											disabled: !editable || saving || mentionWindowDisabled,
											onChange: (event) => {
												update("mentionWindowSeconds", event.currentTarget.value);
											}
										})
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "obc-binding-note",
								children: t("wakeNote")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "obc-card",
						"aria-label": t("rateLimit"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: "obc-card-title",
							children: t("rateLimit")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "obc-rows",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("rateLimitSeconds"),
									hint: t("rateLimitSecondsHint"),
									error: errorText("rateLimitSeconds", errors.rateLimitSeconds),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "text",
										inputMode: "numeric",
										"aria-label": t("rateLimitSeconds"),
										"aria-invalid": errors.rateLimitSeconds !== void 0,
										value: draft.rateLimitSeconds,
										disabled: !editable || saving,
										onChange: (event) => {
											update("rateLimitSeconds", event.currentTarget.value);
										}
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("rateLimitMode"),
									hint: t("rateLimitModeHint"),
									error: errorText("rateLimitMode", errors.rateLimitMode),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
										className: "obc-input obc-select",
										"aria-label": t("rateLimitMode"),
										"aria-invalid": errors.rateLimitMode !== void 0,
										value: draft.rateLimitMode,
										disabled: !editable || saving || rateLimitDisabled,
										onChange: (event) => {
											update("rateLimitMode", event.currentTarget.value);
										},
										children: RATE_LIMIT_MODE_OPTIONS.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: option.value,
											children: t(option.label)
										}, option.value))
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("actionDelaySeconds"),
									hint: t("actionDelaySecondsHint"),
									error: errorText("actionDelaySeconds", errors.actionDelaySeconds),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "text",
										inputMode: "numeric",
										"aria-label": t("actionDelaySeconds"),
										"aria-invalid": errors.actionDelaySeconds !== void 0,
										value: draft.actionDelaySeconds,
										disabled: !editable || saving,
										onChange: (event) => {
											update("actionDelaySeconds", event.currentTarget.value);
										}
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("actionDelayJitterMs"),
									hint: t("actionDelayJitterMsHint"),
									error: errorText("actionDelayJitterMs", errors.actionDelayJitterMs),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "text",
										inputMode: "numeric",
										"aria-label": t("actionDelayJitterMs"),
										"aria-invalid": errors.actionDelayJitterMs !== void 0,
										value: draft.actionDelayJitterMs,
										disabled: !editable || saving || actionDelayDisabled,
										onChange: (event) => {
											update("actionDelayJitterMs", event.currentTarget.value);
										}
									})
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "obc-card",
						"aria-label": t("session"),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: "obc-card-title",
								children: t("session")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "obc-rows",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("sessionId"),
									hint: t("sessionIdHint"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "obc-input",
										type: "text",
										spellCheck: false,
										"aria-label": t("sessionId"),
										value: draft.sessionId,
										disabled: !editable || saving,
										onChange: (event) => {
											update("sessionId", event.currentTarget.value);
										}
									})
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldRow, {
									label: t("workspaceId"),
									hint: t("workspaceIdHint"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
										className: "obc-input obc-select",
										"aria-label": t("workspaceId"),
										value: draft.workspaceId,
										disabled: !editable || saving,
										onChange: (event) => {
											update("workspaceId", event.currentTarget.value);
										},
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "",
												children: t("workspaceAutoOption")
											}),
											workspaceSnapshot.items.map((workspace) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: workspace.workspaceId,
												children: workspaceOptionLabel(workspace, t("workspaceDefaultName"))
											}, workspace.workspaceId)),
											draft.workspaceId.length > 0 && !workspaceSnapshot.items.some((workspace) => workspace.workspaceId === draft.workspaceId) ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
												value: draft.workspaceId,
												children: [
													t("workspaceMissingOption"),
													" · ",
													draft.workspaceId
												]
											}) : null
										]
									})
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "obc-binding-note",
								children: t("bindingNote")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "obc-actions",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: `obc-message${message === null ? "" : message.kind === "ok" ? " obc-message-ok" : " obc-message-error"}`,
							role: message?.kind === "error" ? "alert" : "status",
							children: message?.text ?? ""
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "obc-actions-buttons",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								className: "obc-button",
								type: "button",
								disabled: savingOrBusy,
								onClick: () => {
									reset();
								},
								children: t("reset")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								className: "obc-button obc-button-primary",
								type: "button",
								disabled: !canSave,
								onClick: () => {
									save();
								},
								children: saving ? t("saving") : t("save")
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
						className: "obc-note",
						children: [
							t("note"),
							" ",
							t("tokenNote")
						]
					})
				]
			});
		}
		/** Required browser services. */
		function workspaceOptionLabel(workspace, defaultWorkspaceName) {
			return `${workspace.title === "default-workspace" ? defaultWorkspaceName : workspace.title.length > 0 ? workspace.title : workspace.path} — ${workspace.path}`;
		}
		const inject = [
			"slots",
			"locale",
			"configForms",
			"workspaces"
		];
		/**
		* Register the OneBot dictionaries, scoped styles, and Settings page.
		* @param ctx Browser plugin context.
		*/
		function apply(ctx) {
			const slots = ctx.get("slots");
			const locale = ctx.get("locale");
			const configForms = ctx.get("configForms");
			const workspaces = ctx.get("workspaces");
			if (slots === void 0 || locale === void 0 || configForms === void 0 || workspaces === void 0) return;
			ctx.effect(() => locale.register(NS, {
				zh,
				en
			}), "one-brain-chat: dictionaries");
			ctx.effect(() => {
				const style = document.createElement("style");
				style.dataset.plugin = STYLE_MARKER;
				style.textContent = CSS;
				document.head.appendChild(style);
				return () => {
					style.remove();
				};
			}, "one-brain-chat: settings styles");
			const t = locale.bind(NS);
			const form = configForms.get(NS);
			ctx.effect(() => configForms.whileServed([NS], () => slots.inject("settings.section", () => slots.register({
				name: "settings.section",
				id: "one-brain-chat",
				order: 130,
				label: () => t("title"),
				locale: NS,
				inject: () => ({
					form,
					workspaces
				})
			}, SettingsSection))), "one-brain-chat: settings page");
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map