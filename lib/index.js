import { a as object, i as number, n as array, o as string, p as createUserMessage, r as boolean, t as _enum } from "./schemas-BixoWU-y.js";
import { n as normalizeAllowedUsers, o as OneBrainError, r as parseChatId, t as normalizeAllowedGroups } from "./chat-id-CSFxZJe7.js";
import { Service } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import WebSocket from "ws";
import { open } from "node:fs/promises";
import { join } from "node:path";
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
/** Loader entry id and settings namespace of the Host plugin row. */
const ONE_BRAIN_CHAT_ENTRY_ID = "one-brain-chat";
//#endregion
//#region node_modules/@deepseek-ai/dsh-storage/lib/index.js
/**
* Backend-facing vocabulary of the storage hub: a backend owns one medium
* (a file-tree root, a database file) and exposes operation groups over it.
* This module defines the normative contract text for backend implementers; the shared
* conformance suite in `tests/contract.ts` checks every rule.
* @module @deepseek-ai/dsh-storage/src/backend
*/
/** Allowed format for unit and table names: safe as a file name and as a SQL identifier segment without escaping. */
const UNIT_NAME_RE = /^[a-z][a-z0-9_]*$/;
//#endregion
//#region node_modules/@deepseek-ai/dsh-storage-domain/lib/index.js
/**
* Identity helper that pins a spec's literal types and validates its fields.
* Misconfiguration fails loud at the owning package's module load, before any
* medium is touched: a domain or table name outside `UNIT_NAME_RE`, a version
* that is not a non-negative integer, or a global schema that accepts `null`
* all throw. The `null` rejection guards round-tripping: backends store the
* global as opaque JSON with `null` as the "never written" sentinel, so a
* nullable global would be indistinguishable from an absent one on reopen
* (a stored `null` silently reverts to `initial`).
* @param spec - The domain declaration.
* @returns the same spec, narrowed to its literal type.
*/
function defineDomain(spec) {
	if (!UNIT_NAME_RE.test(spec.name)) throw new Error(`domain name '${spec.name}' must match ${UNIT_NAME_RE}`);
	if (!Number.isInteger(spec.version) || spec.version < 0) throw new Error(`domain '${spec.name}' version must be a non-negative integer, got ${spec.version}`);
	for (const compat of spec.compatibleVersions ?? []) if (!Number.isInteger(compat) || compat < 0 || compat >= spec.version) throw new Error(`domain '${spec.name}' compatibleVersions entries must be non-negative integers below version ${spec.version}, got ${compat}`);
	if (spec.layout !== void 0) {
		const layout = spec.layout;
		if (layout !== "single" && layout !== "per-record") throw new Error(`domain '${spec.name}' layout must be 'single' or 'per-record', got ${layout}`);
	}
	if (spec.invalidRecords !== void 0) {
		const policy = spec.invalidRecords;
		if (policy !== "backup-and-skip") throw new Error(`domain '${spec.name}' invalidRecords must be 'backup-and-skip' when present, got ${policy}`);
	}
	for (const table of Object.keys(spec.tables)) if (!UNIT_NAME_RE.test(table)) throw new Error(`domain '${spec.name}' table name '${table}' must match ${UNIT_NAME_RE}`);
	if (spec.global !== void 0 && spec.global.schema.safeParse(null).success) throw new Error(`domain '${spec.name}' global schema must not accept null: null is the medium's "never written" sentinel, so a stored null could not round-trip`);
	return spec;
}
z.object({
	backend: z.string().required(),
	routes: z.dict(z.string()).default({})
});
//#endregion
//#region src/unread-store.ts
/** Durable unread-event queue with synchronous reads for model tools. */
/**
* Normalize one persisted record, migrating legacy private `s-` keys to `u-`
* user ids and filling message defaults for records written before event kinds.
* @param record Persisted or legacy unread record.
* @returns A current stored unread event.
* @throws Error when a poke record lacks its required poke fields.
*/
function normalizeStoredUnread(record) {
	if (record.kind === "poke") {
		if (record.senderUserId === void 0 || record.targetUserId === void 0 || record.targetsSelf === void 0) throw new Error(`one-brain-chat: 持久化的戳一戳记录 "${record.key}" 缺少必要字段。`);
		return {
			key: record.key,
			kind: "poke",
			chatId: record.chatId,
			senderUserId: record.senderUserId,
			name: record.name,
			targetUserId: record.targetUserId,
			targetsSelf: record.targetsSelf,
			seq: record.seq,
			receivedAt: record.receivedAt
		};
	}
	const chatId = record.chatId.startsWith("s-") ? `u-${record.chatId.slice(2)}` : record.chatId;
	let senderUserId = record.senderUserId;
	if (senderUserId === void 0) {
		const parsed = parseChatId(chatId);
		if (parsed?.kind === "private") senderUserId = parsed.target;
	}
	return {
		key: record.key,
		kind: "message",
		chatId,
		...senderUserId === void 0 ? {} : { senderUserId },
		name: record.name,
		msg: record.msg ?? "",
		...record.externalId === void 0 ? {} : { externalId: record.externalId },
		...record.replyTo === void 0 ? {} : { replyTo: record.replyTo },
		mentionsSelf: record.mentionsSelf ?? false,
		mentions: [...record.mentions ?? []],
		seq: record.seq,
		receivedAt: record.receivedAt
	};
}
function senderIdOf(record) {
	return record.senderUserId === void 0 ? record.chatId : `u-${record.senderUserId}`;
}
/**
* Convert one stored unread event into its model-facing item form.
* `quoted_text` is attached later by the service from its recent-message cache.
* @param record Stored unread event.
* @returns Model-facing event item.
*/
function toUnreadItem(record) {
	if (record.kind === "poke") return {
		kind: "poke",
		sender_id: senderIdOf(record),
		sender_name: record.name,
		target: record.targetsSelf ? "self" : `u-${record.targetUserId}`
	};
	return {
		kind: "message",
		sender_id: senderIdOf(record),
		sender_name: record.name,
		...record.externalId === void 0 ? {} : { message_id: record.externalId },
		text: record.msg,
		...record.replyTo === void 0 ? {} : { reply_to: record.replyTo },
		mentions_self: record.mentionsSelf,
		mentions: record.mentions.map((id) => `u-${id}`)
	};
}
/**
* Serializes all queue mutations, validates durable writes before publishing
* in-memory state, and keeps a failed persistence write visible without
* silently dropping an already-received chat event.
*/
var UnreadStore = class {
	persistence;
	onPersistError;
	records = /* @__PURE__ */ new Map();
	/** Records that could not be persisted and therefore have no table row to delete later. */
	unsaved = /* @__PURE__ */ new Set();
	nextSeq = 1;
	chain = Promise.resolve();
	/**
	* @param persistence Durable storage for unread records.
	* @param initial Previously persisted unread records loaded at startup.
	* @param onPersistError Called when an incoming event cannot be persisted and is retained in memory.
	*/
	constructor(persistence, initial = [], onPersistError) {
		this.persistence = persistence;
		this.onPersistError = onPersistError;
		for (const raw of initial) {
			const record = normalizeStoredUnread(raw);
			this.records.set(record.key, record);
			this.nextSeq = Math.max(this.nextSeq, record.seq + 1);
		}
	}
	/** Total unread events across every conversation. */
	get totalCount() {
		return this.records.size;
	}
	/**
	* Count unread events globally or in one conversation.
	* @param chatId Optional conversation filter.
	* @returns Number of unread events.
	*/
	count(chatId) {
		if (chatId === void 0) return this.records.size;
		let count = 0;
		for (const record of this.records.values()) if (record.chatId === chatId) count += 1;
		return count;
	}
	/**
	* List conversations with at least one unread event in a stable order.
	* @returns Lexicographically sorted chat ids.
	*/
	chatIds() {
		const ids = /* @__PURE__ */ new Set();
		for (const record of this.records.values()) ids.add(record.chatId);
		return [...ids].sort();
	}
	/**
	* Accept one incoming event after it is durably recorded when storage is healthy.
	* Duplicate platform message ids in one conversation are ignored.
	* @param input Incoming event metadata and rendered content.
	* @returns The committed unread record, or `undefined` for a duplicate.
	*/
	ingest(input) {
		return this.enqueue(async () => {
			const initialSeq = this.nextSeq;
			const key = input.kind === "message" ? input.externalId === void 0 ? `${input.chatId}:local:${initialSeq}` : `${input.chatId}:ext:${input.externalId}` : `${input.chatId}:poke:${initialSeq}`;
			if (this.records.has(key)) return void 0;
			const base = {
				key,
				chatId: input.chatId,
				senderUserId: input.senderUserId,
				name: input.name,
				seq: initialSeq,
				receivedAt: input.receivedAt
			};
			const record = input.kind === "poke" ? {
				...base,
				kind: "poke",
				targetUserId: input.targetUserId,
				targetsSelf: input.targetsSelf
			} : {
				...base,
				kind: "message",
				msg: input.msg,
				...input.externalId === void 0 ? {} : { externalId: input.externalId },
				...input.replyTo === void 0 ? {} : { replyTo: input.replyTo },
				mentionsSelf: input.mentionsSelf,
				mentions: [...input.mentions]
			};
			try {
				await this.persistence.put(key, record);
			} catch (error) {
				this.onPersistError?.(error, record);
				this.unsaved.add(key);
			}
			this.nextSeq = initialSeq + 1;
			this.records.set(key, record);
			return record;
		});
	}
	/**
	* Read and remove unread events from one conversation, oldest first.
	* @param chatId Conversation to read.
	* @param limit Maximum items to return; `0` means no limit.
	* @returns Removed unread events in model-facing form.
	*/
	read(chatId, limit) {
		return this.enqueue(async () => {
			const events = [...this.records.values()].filter((record) => record.chatId === chatId).sort((left, right) => left.seq - right.seq);
			const selected = limit === 0 ? events : events.slice(0, limit);
			const persistedKeys = selected.filter((record) => !this.unsaved.has(record.key)).map((record) => record.key);
			if (persistedKeys.length > 0) await this.persistence.deleteMany(persistedKeys);
			for (const record of selected) {
				this.records.delete(record.key);
				this.unsaved.delete(record.key);
			}
			return selected.map(toUnreadItem);
		});
	}
	/**
	* Durably remove every record matching one predicate.
	* @param predicate Selects records to discard.
	* @returns Number of removed records.
	*/
	purgeWhere(predicate) {
		return this.enqueue(async () => {
			const removed = [...this.records.values()].filter(predicate);
			if (removed.length === 0) return 0;
			const persistedKeys = removed.filter((record) => !this.unsaved.has(record.key)).map((record) => record.key);
			if (persistedKeys.length > 0) await this.persistence.deleteMany(persistedKeys);
			for (const record of removed) {
				this.records.delete(record.key);
				this.unsaved.delete(record.key);
			}
			return removed.length;
		});
	}
	/** Run one operation after every previously queued mutation settles. */
	enqueue(operation) {
		const result = this.chain.then(operation, operation);
		this.chain = result.then(() => void 0, () => void 0);
		return result;
	}
};
/** Unread events survive plugin reloads and host restarts until read. */
const oneBrainDomain = defineDomain({
	name: "one_brain_chat",
	version: 1,
	tables: { unread: { valueSchema: object({
		key: string(),
		chatId: string(),
		kind: _enum(["message", "poke"]).optional(),
		senderUserId: number().int().positive().optional(),
		name: string(),
		msg: string().optional(),
		externalId: string().optional(),
		replyTo: string().optional(),
		mentionsSelf: boolean().optional(),
		mentions: array(number().int().positive()).optional(),
		targetUserId: number().int().positive().optional(),
		targetsSelf: boolean().optional(),
		seq: number().int().positive(),
		receivedAt: number()
	}).strict().transform((value) => normalizeStoredUnread(value)) } }
});
//#endregion
//#region src/onebot.ts
/** OneBot v11 WebSocket client and inbound event normalization. */
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nonEmptyString(value) {
	if (typeof value === "string" && value.trim().length > 0) return value;
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
}
function numericId(value) {
	if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
	if (typeof value === "string" && /^\d+$/u.test(value)) {
		const parsed = Number(value);
		if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
	}
}
/** Decode the entity escapes OneBot uses inside CQ code parameters and text. */
function decodeCqEntity(value) {
	return value.replace(/&#91;/gu, "[").replace(/&#93;/gu, "]").replace(/&#44;/gu, ",").replace(/&amp;/gu, "&");
}
/** Split a CQ-code string into typed text/at/reply/... segments. */
function parseCqSegments(text) {
	const segments = [];
	const pattern = /\[CQ:([A-Za-z0-9_-]+)(?:,([^\]]*))?\]/gu;
	let lastIndex = 0;
	for (const match of text.matchAll(pattern)) {
		const index = match.index ?? 0;
		if (index > lastIndex) segments.push({
			type: "text",
			data: { text: decodeCqEntity(text.slice(lastIndex, index)) }
		});
		const type = match[1] ?? "unknown";
		const data = {};
		const rawParams = match[2];
		if (rawParams !== void 0) for (const pair of rawParams.split(",")) {
			const equals = pair.indexOf("=");
			if (equals === -1) continue;
			data[pair.slice(0, equals)] = decodeCqEntity(pair.slice(equals + 1));
		}
		segments.push({
			type,
			data
		});
		lastIndex = index + match[0].length;
	}
	if (lastIndex < text.length) segments.push({
		type: "text",
		data: { text: decodeCqEntity(text.slice(lastIndex)) }
	});
	return segments;
}
/** Normalize either a OneBot segment array or a CQ-code string into segments. */
function parseMessageSegments(message, rawMessage) {
	if (typeof message === "string") return parseCqSegments(message);
	if (Array.isArray(message)) {
		const segments = [];
		for (const item of message) {
			if (!isRecord(item)) continue;
			const type = typeof item.type === "string" ? item.type : "unknown";
			const data = isRecord(item.data) ? item.data : {};
			segments.push({
				type,
				data
			});
		}
		return segments;
	}
	if (typeof rawMessage === "string") return parseCqSegments(rawMessage);
	return [];
}
function renderSegmentValue(type, data) {
	switch (type) {
		case "text": return typeof data.text === "string" ? data.text : "";
		case "at": return `@${nonEmptyString(data.name) ?? nonEmptyString(data.qq) ?? ""}`;
		case "image": return "[image]";
		case "face": return "[face]";
		case "record": return "[voice]";
		case "video": return "[video]";
		case "file": return "[file]";
		case "reply": return "[reply]";
		case "json":
		case "xml": return "[card message]";
		case "forward": return "[forwarded message]";
		case "poke": return "[poke]";
		case "location": return "[location]";
		case "contact": return "[contact card]";
		default: return `[${type}]`;
	}
}
function renderSegments(segments) {
	return segments.map((segment) => renderSegmentValue(segment.type, segment.data)).join("");
}
function extractMessageMetadata(segments, selfId) {
	let replyTo;
	let mentionsSelf = false;
	const mentions = [];
	const seen = /* @__PURE__ */ new Set();
	for (const segment of segments) {
		if (segment.type === "reply") {
			if (replyTo === void 0) replyTo = nonEmptyString(segment.data.id);
			continue;
		}
		if (segment.type !== "at") continue;
		const mentioned = numericId(segment.data.qq);
		if (mentioned === void 0) continue;
		if (selfId !== void 0 && mentioned === selfId) {
			mentionsSelf = true;
			continue;
		}
		if (seen.has(mentioned)) continue;
		seen.add(mentioned);
		mentions.push(mentioned);
	}
	return {
		...replyTo === void 0 ? {} : { replyTo },
		mentionsSelf,
		mentions
	};
}
/**
* Parse one OneBot v11 event into an incoming chat message.
* Non-message events, the bot's own messages, and malformed ids return `undefined`.
* @param event Decoded JSON event frame.
* @param now Receipt time in Unix epoch milliseconds.
* @returns Incoming message metadata, when the frame is an eligible chat message.
*/
function parseOneBotMessage(event, now = Date.now()) {
	if (!isRecord(event) || event.post_type !== "message") return void 0;
	const sender = isRecord(event.sender) ? event.sender : {};
	const userId = numericId(event.user_id) ?? numericId(sender.user_id);
	const selfId = numericId(event.self_id);
	if (userId === void 0) return void 0;
	if (selfId !== void 0 && userId === selfId) return void 0;
	let chatId;
	if (event.message_type === "group") {
		const groupId = numericId(event.group_id);
		if (groupId === void 0) return void 0;
		chatId = `g-${groupId}`;
	} else if (event.message_type === "private") chatId = `u-${userId}`;
	else return;
	if (parseChatId(chatId) === void 0) return void 0;
	const name = nonEmptyString(sender.card) ?? nonEmptyString(sender.nickname) ?? nonEmptyString(sender.user_id) ?? nonEmptyString(userId) ?? "Unknown user";
	const externalId = nonEmptyString(event.message_id);
	const segments = parseMessageSegments(event.message, event.raw_message);
	const rendered = renderSegments(segments);
	const metadata = extractMessageMetadata(segments, selfId);
	return {
		kind: "message",
		chatId,
		senderUserId: userId,
		name,
		msg: rendered.length > 0 ? rendered : "[message]",
		...externalId === void 0 ? {} : { externalId },
		...metadata.replyTo === void 0 ? {} : { replyTo: metadata.replyTo },
		mentionsSelf: metadata.mentionsSelf,
		mentions: metadata.mentions,
		receivedAt: now
	};
}
/**
* Parse one OneBot v11 poke notice into an incoming poke event.
* Self-originated pokes and malformed ids return `undefined`.
* @param event Decoded JSON event frame.
* @param now Receipt time in Unix epoch milliseconds.
* @returns Incoming poke metadata, when the frame is an eligible poke notice.
*/
function parseOneBotPoke(event, now = Date.now()) {
	if (!isRecord(event) || event.post_type !== "notice") return void 0;
	if (event.notice_type !== "notify" || event.sub_type !== "poke") return void 0;
	const userId = numericId(event.user_id);
	const targetId = numericId(event.target_id);
	if (userId === void 0 || targetId === void 0) return void 0;
	const selfId = numericId(event.self_id);
	if (selfId !== void 0 && userId === selfId) return void 0;
	let chatId;
	if (event.group_id !== void 0 && event.group_id !== null) {
		const groupId = numericId(event.group_id);
		if (groupId === void 0) return void 0;
		chatId = `g-${groupId}`;
	} else chatId = `u-${userId}`;
	if (parseChatId(chatId) === void 0) return void 0;
	const sender = isRecord(event.sender) ? event.sender : {};
	const name = nonEmptyString(sender.card) ?? nonEmptyString(sender.nickname) ?? "Unknown user";
	return {
		kind: "poke",
		chatId,
		senderUserId: userId,
		name,
		targetUserId: targetId,
		targetsSelf: selfId !== void 0 && targetId === selfId,
		receivedAt: now
	};
}
/**
* Parse one OneBot v11 event into a normalized chat message or poke.
* @param event Decoded JSON event frame.
* @param now Receipt time in Unix epoch milliseconds.
* @returns Incoming event metadata, when the frame is an eligible chat event.
*/
function parseOneBotEvent(event, now = Date.now()) {
	return parseOneBotMessage(event, now) ?? parseOneBotPoke(event, now);
}
/**
* Extract the platform message id from a OneBot send action response.
* @param data Raw `data` field of a successful OneBot action response.
* @returns The non-empty message id as a string, when present.
*/
function extractOneBotMessageId(data) {
	if (!isRecord(data)) return void 0;
	return nonEmptyString(data.message_id);
}
/**
* OneBot v11 forward WebSocket transport. It reconnects after unexpected
* disconnects and correlates JSON action responses by `echo`.
*/
var OneBotClient = class {
	options;
	logger;
	onMessage;
	socket;
	stopped = true;
	reconnectTimer;
	requestCounter = 0;
	pending = /* @__PURE__ */ new Map();
	/**
	* @param options Endpoint, access token, and timing policy.
	* @param logger Plugin logger.
	* @param onMessage Callback for each eligible inbound chat message or poke.
	*/
	constructor(options, logger, onMessage) {
		this.options = options;
		this.logger = logger;
		this.onMessage = onMessage;
	}
	/** Whether the underlying WebSocket is currently open and able to send actions. */
	get connected() {
		return this.socket?.readyState === WebSocket.OPEN;
	}
	/** Start the connection loop. Repeated calls while active are ignored. */
	start() {
		if (!this.stopped) return;
		this.stopped = false;
		this.connect();
	}
	/** Stop without reconnecting and reject every in-flight action request. */
	stop() {
		if (this.stopped) return;
		this.stopped = true;
		if (this.reconnectTimer !== void 0) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = void 0;
		}
		this.rejectPending(new OneBrainError("SERVICE_STOPPED", "OneBot connection stopped."));
		const socket = this.socket;
		this.socket = void 0;
		if (socket !== void 0) {
			socket.removeAllListeners();
			socket.on("error", () => {});
			if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
		}
	}
	/**
	* Send one semantic text message through the OneBot v11 action endpoint.
	* Plain text without a quote or mentions is sent as a string for broad
	* compatibility; quotes and mentions use a OneBot v11 segment array.
	* @param chatId Validated group key (`g-...`) or user id (`u-...`).
	* @param content Semantic message content, or a plain text string.
	* @returns The OneBot action's response data.
	*/
	async sendMessage(chatId, content) {
		const parsed = parseChatId(chatId);
		if (parsed === void 0) throw new OneBrainError("INVALID_CHAT_ID", `Invalid conversation id "${chatId}".`);
		const normalized = typeof content === "string" ? { text: content } : content;
		const replyTo = normalized.replyTo !== void 0 && normalized.replyTo.length > 0 ? normalized.replyTo : void 0;
		const mentions = normalized.mentions ?? [];
		let message;
		if (replyTo === void 0 && mentions.length === 0) message = normalized.text;
		else {
			const segments = [];
			if (replyTo !== void 0) segments.push({
				type: "reply",
				data: { id: replyTo }
			});
			for (const mention of mentions) segments.push({
				type: "at",
				data: { qq: String(mention) }
			});
			segments.push({
				type: "text",
				data: { text: normalized.text }
			});
			message = segments;
		}
		if (parsed.kind === "group") return this.callAction("send_group_msg", {
			group_id: parsed.target,
			message
		});
		return this.callAction("send_private_msg", {
			user_id: parsed.target,
			message
		});
	}
	/** Send one JSON action and await its echoed response. */
	callAction(action, params) {
		const socket = this.socket;
		if (socket === void 0 || socket.readyState !== WebSocket.OPEN) return Promise.reject(new OneBrainError("ONEBOT_DISCONNECTED", "OneBot is not connected; the message was not sent."));
		const echo = `one-brain-${Date.now()}-${++this.requestCounter}`;
		const response = new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(echo);
				reject(new OneBrainError("ONEBOT_TIMEOUT", `OneBot ${action} request timed out; the delivery result is unknown.`));
			}, this.options.requestTimeoutMs);
			this.pending.set(echo, {
				resolve,
				reject,
				timer
			});
		});
		socket.send(JSON.stringify({
			action,
			params,
			echo
		}), (error) => {
			if (error === void 0 || error === null) return;
			const pending = this.pending.get(echo);
			if (pending === void 0) return;
			this.pending.delete(echo);
			clearTimeout(pending.timer);
			pending.reject(new OneBrainError("ONEBOT_PROTOCOL_ERROR", "Failed to send the OneBot request.", { cause: error }));
		});
		return response;
	}
	/** Open one forward WebSocket endpoint with the configured bearer token. */
	connect() {
		if (this.stopped) return;
		let socket;
		try {
			socket = new WebSocket(this.options.url, this.options.accessToken.length === 0 ? void 0 : { headers: { Authorization: `Bearer ${this.options.accessToken}` } });
		} catch (error) {
			this.logger.warn("OneBot WebSocket 创建失败，将重试。", error);
			this.scheduleReconnect();
			return;
		}
		this.socket = socket;
		socket.on("open", () => {
			if (this.socket !== socket) return;
			this.logger.info("OneBot WebSocket 已连接。");
		});
		socket.on("message", (data) => {
			if (this.socket !== socket) return;
			this.handleFrame(data);
		});
		socket.on("error", (error) => {
			if (this.socket !== socket) return;
			this.logger.warn("OneBot WebSocket 连接错误。", error);
		});
		socket.on("close", () => {
			if (this.socket !== socket) return;
			this.socket = void 0;
			this.rejectPending(new OneBrainError("ONEBOT_DISCONNECTED", "OneBot disconnected; unfinished deliveries have unknown results."));
			this.scheduleReconnect();
		});
	}
	/** Schedule one reconnection attempt after the configured quiet interval. */
	scheduleReconnect() {
		if (this.stopped || this.reconnectTimer !== void 0) return;
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = void 0;
			this.connect();
		}, this.options.reconnectMs);
	}
	/** Reject and clear every pending action request. */
	rejectPending(error) {
		for (const [echo, pending] of this.pending) {
			clearTimeout(pending.timer);
			pending.reject(error);
			this.pending.delete(echo);
		}
	}
	/** Decode and route one JSON WebSocket frame. */
	handleFrame(data) {
		let text;
		try {
			text = Array.isArray(data) ? Buffer.concat(data).toString("utf8") : Buffer.isBuffer(data) ? data.toString("utf8") : Buffer.from(data).toString("utf8");
		} catch (error) {
			this.logger.warn("OneBot 帧解码失败。", error);
			return;
		}
		let value;
		try {
			value = JSON.parse(text);
		} catch (error) {
			this.logger.warn("OneBot 返回了非 JSON 帧。", error);
			return;
		}
		if (!isRecord(value)) return;
		const echo = typeof value.echo === "string" ? value.echo : void 0;
		if (echo !== void 0) {
			const pending = this.pending.get(echo);
			if (pending !== void 0) {
				this.pending.delete(echo);
				clearTimeout(pending.timer);
				if (value.status === "failed" || typeof value.retcode === "number" && value.retcode !== 0 && value.status !== "async") {
					const detail = nonEmptyString(value.wording) ?? nonEmptyString(value.message) ?? `retcode=${String(value.retcode)}`;
					pending.reject(new OneBrainError("ONEBOT_ACTION_FAILED", `OneBot action failed: ${detail}`));
				} else pending.resolve(value.data);
				return;
			}
		}
		const incoming = parseOneBotEvent(value);
		if (incoming !== void 0) this.onMessage(incoming);
	}
};
//#endregion
//#region src/config.ts
/** Loader-facing volatile configuration schema and plain-value resolution. */
/**
* Loader-facing Config schema. Every field is volatile so the DSH Settings
* page can persist it through `configForms` and commit it into the running
* plugin without remounting the Host service.
*/
const ConfigSchema = z.object({
	wsUrl: z.string().default(DEFAULT_WS_URL).description("OneBot v11 正向 WebSocket 地址。").volatile(),
	accessToken: z.string().default("").description("可选的 OneBot access token，通过 Authorization: Bearer 请求头发送。").volatile(),
	reconnectMs: z.number().step(1).min(1).default(DEFAULT_RECONNECT_MS).description("OneBot 断线后的重连间隔，单位毫秒。").volatile(),
	requestTimeoutMs: z.number().step(1).min(1).default(DEFAULT_REQUEST_TIMEOUT_MS).description("单次 OneBot 操作请求的超时时间，单位毫秒。").volatile(),
	notifyDebounceMs: z.number().step(1).min(0).default(250).description("合并连续新事件计数的等待时间，单位毫秒。").volatile(),
	maxSleepSeconds: z.number().step(1).min(0).default(DEFAULT_MAX_SLEEP_SECONDS).description("sleep 工具允许的最大睡觉时长（秒），默认 28800（8 小时）；设为 0 时不提供 sleep 工具。").volatile(),
	sessionId: z.string().default("").description("要绑定为单脑的 Session id，优先级高于工作区；留空时在指定或默认工作区创建会话并自动回填。").volatile(),
	workspaceId: z.string().default("").description("Session id 留空时要创建单脑会话的工作区 id；也留空时使用默认工作区。").volatile(),
	allowedGroups: z.array(z.string()).default([...DEFAULT_ALLOWED_GROUPS]).description("允许参与收发事件的群号白名单，使用群键 g-<群号>；留空表示拒绝所有群聊。").volatile(),
	allowedUsers: z.array(z.string()).default([...DEFAULT_ALLOWED_USERS]).description("允许参与收发事件的私聊用户白名单，使用用户 id u-<QQ号>；留空表示拒绝所有私聊。").volatile(),
	pokeWake: z.union([...POKE_WAKE_MODES]).default(DEFAULT_POKE_WAKE).description("戳一戳的唤醒策略：never 从不唤醒，any 任意戳一戳都唤醒，self-only 仅在被戳自己时唤醒。").volatile(),
	messageWake: z.union([...MESSAGE_WAKE_MODES]).default("all").description("消息唤醒策略：all 全部唤醒，mention-only 仅提及自己时唤醒，mention-window 在提及自己后的时间窗内继续唤醒同群同发送者的消息。").volatile(),
	mentionWindowSeconds: z.number().step(1).min(0).default(300).description("mention-window 模式下，一次提及自己后保持唤醒的秒数；设为 0 表示不延长唤醒窗口。").volatile(),
	rateLimitSeconds: z.number().step(1).min(0).default(5).description("两次出站消息发送许可之间的最小间隔（秒）；设为 0 表示关闭限流。").volatile(),
	rateLimitMode: z.union([...RATE_LIMIT_MODES]).default(DEFAULT_RATE_LIMIT_MODE).description("触发限流时的行为：queue 排队等待，error 立即返回限流错误。").volatile(),
	actionDelaySeconds: z.number().step(1).min(0).default(1).description("每次出站发送前的基础拟人延迟（秒）；设为 0 时不延迟且忽略抖动。").volatile(),
	actionDelayJitterMs: z.number().step(1).min(0).default(500).description("出站发送延迟的随机抖动范围（毫秒），在 ±该值之间均匀取值。").volatile()
});
function isReadable(value) {
	return typeof value === "object" && value !== null && "get" in value && typeof value.get === "function";
}
function readField(value) {
	return isReadable(value) ? value.get() : value;
}
/**
* Read current plain values from volatile Loader references (or plain values
* supplied by tests/direct callers), filling schema defaults for absent fields.
* @param input Loader parsed configuration or plain values.
* @returns Detached plain values before URL and numeric validation.
*/
function readConfigValues(input = {}) {
	const allowedGroups = readField(input.allowedGroups) ?? DEFAULT_ALLOWED_GROUPS;
	const allowedUsers = readField(input.allowedUsers) ?? DEFAULT_ALLOWED_USERS;
	return {
		wsUrl: readField(input.wsUrl) ?? "ws://127.0.0.1:3001",
		accessToken: readField(input.accessToken) ?? "",
		reconnectMs: readField(input.reconnectMs) ?? 5e3,
		requestTimeoutMs: readField(input.requestTimeoutMs) ?? 3e4,
		notifyDebounceMs: readField(input.notifyDebounceMs) ?? 250,
		maxSleepSeconds: readField(input.maxSleepSeconds) ?? 28800,
		sessionId: (readField(input.sessionId) ?? "").trim(),
		workspaceId: (readField(input.workspaceId) ?? "").trim(),
		allowedGroups: [...allowedGroups],
		allowedUsers: [...allowedUsers],
		pokeWake: readField(input.pokeWake) ?? "self-only",
		messageWake: readField(input.messageWake) ?? "all",
		mentionWindowSeconds: readField(input.mentionWindowSeconds) ?? 300,
		rateLimitSeconds: readField(input.rateLimitSeconds) ?? 5,
		rateLimitMode: readField(input.rateLimitMode) ?? "queue",
		actionDelaySeconds: readField(input.actionDelaySeconds) ?? 1,
		actionDelayJitterMs: readField(input.actionDelayJitterMs) ?? 500
	};
}
function assertEnum(value, allowed, key) {
	if (!allowed.includes(value)) throw new Error(`one-brain-chat: ${key} 必须是 ${allowed.join("、")} 之一。`);
}
/**
* Validate and normalize the current configuration values.
* @param input Loader parsed configuration or plain values.
* @returns Validated plain configuration with fresh, canonical whitelist arrays.
* @throws Error when the URL, whitelist, enum, or numeric bound is invalid.
*/
function resolveConfig(input = {}) {
	const config = readConfigValues(input);
	let url;
	try {
		url = new URL(config.wsUrl);
	} catch (error) {
		throw new Error(`one-brain-chat: wsUrl 不是有效 URL：${String(config.wsUrl)}`, { cause: error });
	}
	if (url.protocol !== "ws:" && url.protocol !== "wss:") throw new Error("one-brain-chat: wsUrl 必须使用 ws:// 或 wss://。");
	for (const key of ["reconnectMs", "requestTimeoutMs"]) if (!Number.isInteger(config[key]) || config[key] < 1) throw new Error(`one-brain-chat: ${key} 必须是正整数。`);
	for (const key of [
		"notifyDebounceMs",
		"maxSleepSeconds",
		"mentionWindowSeconds",
		"rateLimitSeconds",
		"actionDelaySeconds",
		"actionDelayJitterMs"
	]) if (!Number.isInteger(config[key]) || config[key] < 0) throw new Error(`one-brain-chat: ${key} 必须是非负整数。`);
	assertEnum(config.pokeWake, POKE_WAKE_MODES, "pokeWake");
	assertEnum(config.messageWake, MESSAGE_WAKE_MODES, "messageWake");
	assertEnum(config.rateLimitMode, RATE_LIMIT_MODES, "rateLimitMode");
	if (!Array.isArray(config.allowedGroups)) throw new Error("one-brain-chat: allowedGroups 必须是字符串数组。");
	if (!Array.isArray(config.allowedUsers)) throw new Error("one-brain-chat: allowedUsers 必须是字符串数组。");
	return {
		...config,
		allowedGroups: normalizeAllowedGroups(config.allowedGroups),
		allowedUsers: normalizeAllowedUsers(config.allowedUsers)
	};
}
//#endregion
//#region src/rate-limit.ts
/**
* Construct an abort error without relying on the DOMException constructor.
* @returns Error named `AbortError`.
*/
function createAbortError() {
	const error = /* @__PURE__ */ new Error("Aborted");
	error.name = "AbortError";
	return error;
}
/**
* Resolve the rejection reason for one aborted signal.
* @param signal Aborted signal.
* @returns `signal.reason` when present, otherwise a fresh `AbortError`.
*/
function abortReason(signal) {
	return signal?.reason ?? createAbortError();
}
function defaultSleep(milliseconds, signal) {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(abortReason(signal));
			return;
		}
		let settled = false;
		const onAbort = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			reject(abortReason(signal));
		};
		const timer = setTimeout(() => {
			if (settled) return;
			settled = true;
			signal?.removeEventListener("abort", onAbort);
			resolve();
		}, Math.max(0, milliseconds));
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}
/**
* Serializes outbound sends across one service instance. Requests acquire a
* FIFO admission slot, then wait the configured human-like action delay before
* running the action. Aborts cancel either wait without running the action.
*/
var RateLimiter = class {
	policy;
	now;
	sleep;
	random;
	nextAllowedAt = 0;
	queue = [];
	wakeAt;
	wakeAbort;
	/**
	* @param policy Initial validated limiter configuration.
	* @param dependencies Optional clock, sleep, and randomness injections.
	*/
	constructor(policy, dependencies = {}) {
		this.policy = { ...policy };
		this.now = dependencies.now ?? (() => Date.now());
		this.sleep = dependencies.sleep ?? defaultSleep;
		this.random = dependencies.random ?? (() => Math.random());
	}
	/**
	* Adopt a new validated limiter configuration.
	* @param policy Current limiter configuration.
	*/
	updatePolicy(policy) {
		this.policy = { ...policy };
		if (policy.rateLimitSeconds <= 0) {
			this.nextAllowedAt = 0;
			this.pump();
		}
	}
	/**
	* Acquire admission, apply the human-like action delay, then run one action.
	* @param signal Optional cancellation signal for the waiting and delay phases.
	* @param action Outbound send action.
	* @returns The action's result.
	*/
	async run(signal, action) {
		if (signal?.aborted) throw abortReason(signal);
		await this.acquire(signal);
		await this.delay(signal);
		if (signal?.aborted) throw abortReason(signal);
		return action();
	}
	/** Wait until this request's FIFO admission slot is granted. */
	acquire(signal) {
		if (signal?.aborted) return Promise.reject(abortReason(signal));
		if (this.policy.rateLimitSeconds <= 0) return Promise.resolve();
		const now = this.now();
		if (this.policy.rateLimitMode === "error") {
			if (now < this.nextAllowedAt) {
				const retryAfterMs = Math.max(1, Math.ceil(this.nextAllowedAt - now));
				return Promise.reject(new OneBrainError("RATE_LIMITED", `Outbound rate limit exceeded; retry in ${String(Math.ceil(retryAfterMs / 1e3))} second(s).`, { retryAfterMs }));
			}
			this.nextAllowedAt = now + this.policy.rateLimitSeconds * 1e3;
			return Promise.resolve();
		}
		if (this.queue.length === 0 && now >= this.nextAllowedAt) {
			this.nextAllowedAt = now + this.policy.rateLimitSeconds * 1e3;
			return Promise.resolve();
		}
		return new Promise((resolve, reject) => {
			let settled = false;
			const waiter = {
				settled: false,
				resolve: () => {
					if (settled) return;
					settled = true;
					detach();
					resolve();
				},
				reject: (error) => {
					if (settled) return;
					settled = true;
					detach();
					reject(error);
				}
			};
			const onAbort = () => {
				if (settled) return;
				settled = true;
				waiter.settled = true;
				const index = this.queue.indexOf(waiter);
				if (index !== -1) this.queue.splice(index, 1);
				detach();
				reject(abortReason(signal));
				this.pump();
			};
			const detach = () => {
				signal?.removeEventListener("abort", onAbort);
			};
			signal?.addEventListener("abort", onAbort, { once: true });
			this.queue.push(waiter);
			this.pump();
		});
	}
	/** Admit queued requests in arrival order while slots are available. */
	pump() {
		while (this.queue.length > 0) {
			const now = this.now();
			if (now < this.nextAllowedAt) {
				this.ensureWake();
				return;
			}
			const waiter = this.queue.shift();
			if (waiter === void 0) return;
			if (waiter.settled) continue;
			waiter.settled = true;
			this.nextAllowedAt = now + this.policy.rateLimitSeconds * 1e3;
			waiter.resolve();
		}
		this.cancelWake();
	}
	/** Schedule one pump at the next admission time. */
	ensureWake() {
		if (this.wakeAt !== void 0) return;
		const wait = this.nextAllowedAt - this.now();
		if (wait <= 0) return;
		this.wakeAt = this.nextAllowedAt;
		const controller = new AbortController();
		this.wakeAbort = controller;
		const clear = () => {
			if (this.wakeAbort === controller) {
				this.wakeAbort = void 0;
				this.wakeAt = void 0;
			}
		};
		this.sleep(wait, controller.signal).then(() => {
			clear();
			this.pump();
		}, () => {
			clear();
			this.pump();
		});
	}
	/** Drop a pending admission timer once no queued request needs it. */
	cancelWake() {
		const controller = this.wakeAbort;
		this.wakeAbort = void 0;
		this.wakeAt = void 0;
		controller?.abort(createAbortError());
	}
	/** Apply the configured action delay with uniform integer jitter. */
	async delay(signal) {
		const { actionDelaySeconds, actionDelayJitterMs } = this.policy;
		if (actionDelaySeconds <= 0) return;
		const baseMs = actionDelaySeconds * 1e3;
		let offset = 0;
		if (actionDelayJitterMs > 0) {
			const raw = this.random();
			const bounded = Math.min(Math.max(Number.isFinite(raw) ? raw : .5, 0), 1);
			const span = 2 * actionDelayJitterMs + 1;
			offset = Math.min(actionDelayJitterMs, Math.max(-actionDelayJitterMs, Math.floor(bounded * span) - actionDelayJitterMs));
		}
		const total = Math.max(0, baseMs + offset);
		if (total <= 0) return;
		if (signal?.aborted) throw abortReason(signal);
		await this.sleep(total, signal);
	}
};
//#endregion
//#region src/types.ts
/** Preset id selected by sessions using single-brain chat mode. */
const ONE_BRAIN_PRESET_ID = "one-brain-chat";
//#endregion
//#region src/soul.ts
/** Character SOUL.md loading and per-Agent caching for single-brain chat mode. */
/** File name loaded from the Session working directory root. */
const SOUL_FILE_NAME = "SOUL.md";
/** Maximum accepted SOUL.md size in bytes (64 KiB). */
const SOUL_MAX_BYTES = 65536;
/**
* Whether an unknown thrown value carries one of the given Node error codes.
* @param error Caught value.
* @param codes Accepted `code` strings.
* @returns True when `error.code` matches one of the codes.
*/
function hasErrorCode(error, ...codes) {
	if (typeof error !== "object" || error === null || !("code" in error)) return false;
	const { code } = error;
	return typeof code === "string" && codes.includes(code);
}
/**
* Stable diagnostic identity for an unreadable soul state.
* @param error Caught value.
* @returns Compact identity used to suppress repeated identical warnings.
*/
function errorIdentity(error) {
	if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") return error.code;
	if (error instanceof Error) return `${error.name}:${error.message}`;
	return String(error);
}
/**
* Read only `<cwd>/SOUL.md`, decoding UTF-8 and removing one leading byte-order mark.
* Missing files and whitespace-only bodies are reported as structured no-soul results;
* files above {@link SOUL_MAX_BYTES} are rejected without decoding any content.
* @param cwd Session working directory; empty values produce a missing result.
* @returns Structured outcome of the read.
*/
async function readSoulFile(cwd) {
	const directory = cwd.trim();
	if (directory.length === 0) return { kind: "missing" };
	const path = join(directory, SOUL_FILE_NAME);
	let handle;
	try {
		handle = await open(path, "r");
		const stats = await handle.stat();
		if (!stats.isFile()) return {
			kind: "error",
			error: /* @__PURE__ */ new Error(`${path} is not a regular file.`)
		};
		if (stats.size > 65536) return {
			kind: "too-large",
			bytes: stats.size
		};
		const buffer = Buffer.allocUnsafe(65537);
		let total = 0;
		while (total < buffer.length) {
			const { bytesRead } = await handle.read(buffer, total, buffer.length - total, null);
			if (bytesRead === 0) break;
			total += bytesRead;
		}
		if (total > 65536) return {
			kind: "too-large",
			bytes: Math.max(stats.size, total)
		};
		let text = buffer.subarray(0, total).toString("utf8");
		if (text.startsWith("﻿")) text = text.slice(1);
		const trimmed = text.trim();
		if (trimmed.length === 0) return { kind: "empty" };
		return {
			kind: "content",
			text: trimmed,
			bytes: total
		};
	} catch (error) {
		if (hasErrorCode(error, "ENOENT")) return { kind: "missing" };
		return {
			kind: "error",
			error
		};
	} finally {
		if (handle !== void 0) await handle.close().catch((closeError) => {});
	}
}
/**
* Per-Session cache of loaded SOUL.md bodies. Refreshes for one key are serialized,
* missing or empty files clear the entry, and unreadable or oversized files retain
* the last known good body without emitting repeated warnings for the same failure.
*/
var SoulCache = class {
	logger;
	reader;
	entries = /* @__PURE__ */ new Map();
	pending = /* @__PURE__ */ new Map();
	/**
	* @param logger Destination for state-change and failure diagnostics.
	* @param reader File reader; defaults to {@link readSoulFile}.
	*/
	constructor(logger, reader = readSoulFile) {
		this.logger = logger;
		this.reader = reader;
	}
	/**
	* Return the cached non-empty SOUL.md body for a Session key.
	* @param key Stable Session cache key.
	* @returns Last known good body, or undefined when no soul is active.
	*/
	text(key) {
		return this.entries.get(key)?.text;
	}
	/**
	* Reload the root SOUL.md for one Session key and apply the structured outcome to its cache.
	* Refreshes for one key run in call order. This method never rejects.
	* @param key Stable Session cache key.
	* @param cwd Session working directory, or undefined when no directory is known.
	* @returns Fulfillment after this refresh has been applied.
	*/
	async refresh(key, cwd) {
		const task = (this.pending.get(key) ?? Promise.resolve()).catch(() => void 0).then(() => this.apply(key, cwd));
		this.pending.set(key, task);
		try {
			await task;
		} finally {
			if (this.pending.get(key) === task) this.pending.delete(key);
		}
	}
	/**
	* Apply one structured read outcome to the cache entry for a key.
	* @param key Stable Session cache key.
	* @param cwd Session working directory, or undefined when no directory is known.
	* @returns Fulfillment after logging and cache updates complete.
	*/
	async apply(key, cwd) {
		const previous = this.entries.get(key) ?? {};
		try {
			if (cwd === void 0 || cwd.trim().length === 0) {
				if (previous.text !== void 0) this.logger.info("one-brain-chat: 当前 Session 没有可用的工作目录，已清除缓存的 SOUL.md 角色设定。");
				this.entries.delete(key);
				return;
			}
			const directory = cwd.trim();
			const path = join(directory, SOUL_FILE_NAME);
			const result = await this.reader(directory);
			switch (result.kind) {
				case "content":
					this.entries.set(key, { text: result.text });
					if (previous.text !== result.text) this.logger.info(`one-brain-chat: 已加载角色设定文件 ${path}（${String(result.bytes)} 字节）。`);
					return;
				case "missing":
				case "empty":
					this.entries.delete(key);
					if (previous.text !== void 0) {
						const state = result.kind === "missing" ? "已不存在" : "为空";
						this.logger.info(`one-brain-chat: 角色设定文件 ${path} ${state}，已清除缓存的角色设定。`);
					}
					return;
				case "too-large": {
					const diagnostic = `too-large:${String(result.bytes)}`;
					if (previous.lastDiagnostic === diagnostic) return;
					this.entries.set(key, {
						...previous,
						lastDiagnostic: diagnostic
					});
					const kept = previous.text === void 0 ? "未注入任何角色设定。" : "继续使用上一次有效的角色设定。";
					this.logger.warn(`one-brain-chat: 角色设定文件 ${path} 为 ${String(result.bytes)} 字节，超过 ${String(SOUL_MAX_BYTES)} 字节上限，已忽略该文件；${kept}`);
					return;
				}
				case "error": {
					const diagnostic = `error:${errorIdentity(result.error)}`;
					if (previous.lastDiagnostic === diagnostic) return;
					this.entries.set(key, {
						...previous,
						lastDiagnostic: diagnostic
					});
					const kept = previous.text === void 0 ? "未注入任何角色设定。" : "继续使用上一次有效的角色设定。";
					this.logger.warn(`one-brain-chat: 读取角色设定文件 ${path} 失败，已忽略本次读取；${kept}`, result.error);
					return;
				}
			}
		} catch (error) {
			try {
				this.logger.warn("one-brain-chat: 刷新 SOUL.md 角色设定时发生意外错误；继续使用上一次有效的角色设定。", error);
			} catch (logError) {}
		}
	}
};
//#endregion
//#region src/service.ts
/** Host service owning OneBot connectivity, unread state, waking, and blocking sleep. */
/** Maximum quoted-message previews retained for `quoted_text`. */
const RECENT_MESSAGE_CACHE_SIZE = 256;
/**
* Host-side runtime for one-brain chat mode. It owns the OneBot connection and
* durable unread queue, injects or wakes the active preset session, and serves
* the blocking sleep tool.
*/
var OneBrainChatService = class extends Service {
	static inject = ["agents", "storageDomain"];
	static Config = ConfigSchema;
	configSource;
	config;
	configListeners = /* @__PURE__ */ new Set();
	soul;
	domain;
	store;
	client;
	boundAgent;
	autoBound;
	bindingTask;
	bindingGeneration = 0;
	pendingNoticeCount = 0;
	/** Whether at least one pending notice came from a wake-eligible event (or startup unread). */
	pendingWakeEligible = false;
	noticeTimer;
	noticing = false;
	stopping = false;
	sleepWaiters = /* @__PURE__ */ new Map();
	pendingInjected = /* @__PURE__ */ new Map();
	limiter;
	recentMessages = /* @__PURE__ */ new Map();
	/** Active mention windows keyed by `${chatId}:${senderUserId}`, valued by expiry epoch ms. */
	mentionWindows = /* @__PURE__ */ new Map();
	lastNoTargetNotice = 0;
	/**
	* @param ctx Cordis context providing agents and domain storage.
	* @param config Loader volatile configuration references, or plain values.
	*/
	constructor(ctx, config = {}) {
		super(ctx, "oneBrainChat");
		this.configSource = config;
		this.config = resolveConfig(config);
		this.soul = new SoulCache(ctx.logger);
		this.limiter = new RateLimiter({
			rateLimitSeconds: this.config.rateLimitSeconds,
			rateLimitMode: this.config.rateLimitMode,
			actionDelaySeconds: this.config.actionDelaySeconds,
			actionDelayJitterMs: this.config.actionDelayJitterMs
		});
	}
	/** Open durable unread state, wire agent lifecycle events, and start OneBot. */
	async [Service.init]() {
		const ctx = this.ctx;
		const domain = await ctx.storageDomain.open(oneBrainDomain);
		this.domain = domain;
		const table = domain.table("unread");
		const persistence = {
			put: (key, record) => table.put(key, record),
			deleteMany: (keys) => table.deleteMany(keys)
		};
		const initial = [...table.entries()].map(([, record]) => record);
		this.store = new UnreadStore(persistence, initial, (error, record) => {
			ctx.logger.warn(`one-brain-chat: 未能持久化来自 ${record.chatId} 的未读事件，已暂存在内存中。`, error);
		});
		await this.purgeDisallowed();
		ctx.effect(() => async () => {
			await this.stop();
		}, "one-brain-chat.runtime");
		ctx.on("agent/created", ({ agent }) => {
			this.onAgentCreated(agent);
			if (this.boundAgent === agent) this.refreshSoul(agent);
		});
		ctx.on("agent/disposed", ({ agent }) => {
			this.onAgentDisposed(agent);
		});
		ctx.on("agent/status", ({ agent, status }) => {
			if (status === "idle") this.rescueInjectedFor(agent);
		});
		ctx.on("agent/inbox/claimed", ({ message }) => {
			this.pendingInjected.delete(message.id);
		});
		ctx.on("agent/inbox/discarded", ({ message }) => {
			this.pendingInjected.delete(message.id);
		});
		ctx.on("loader/volatile-update", () => {
			this.applyVolatileUpdate();
		});
		this.pendingNoticeCount = this.store.totalCount;
		this.pendingWakeEligible = this.pendingNoticeCount > 0;
		this.startClient();
		if (this.pendingNoticeCount > 0) this.scheduleNotice(0);
	}
	/** Maximum seconds the preset's sleep tool accepts; zero means the tool is omitted. */
	get maxSleepSeconds() {
		return this.config.maxSleepSeconds;
	}
	/**
	* Observe accepted volatile configuration updates. The preset uses this to
	* add or remove its scoped sleep tool without remounting.
	* @param listener Called after the runtime has adopted a valid new configuration.
	* @returns Disposer that stops observing.
	*/
	onConfigChange(listener) {
		this.configListeners.add(listener);
		return () => {
			this.configListeners.delete(listener);
		};
	}
	/**
	* Reload the cached SOUL.md body for one Agent from its Session working directory.
	* Missing or empty files clear the soul; oversized or unreadable files keep the
	* last known good body. The returned promise never rejects.
	* @param agent Agent whose character soul is refreshed.
	* @returns Fulfillment after the cache has been updated.
	*/
	async refreshSoul(agent) {
		try {
			await this.soul.refresh(agent.id, this.resolveSoulDirectory(agent));
		} catch (error) {
			this.ctx.logger.warn("one-brain-chat: 刷新 SOUL.md 角色设定失败；继续使用上一次有效的角色设定。", error);
		}
	}
	/**
	* Read the cached SOUL.md body for one Agent without filesystem I/O.
	* @param agent Agent whose soul is requested.
	* @returns Cached non-empty body, or undefined when no soul is active.
	*/
	soulText(agent) {
		return this.soul.text(agent.id);
	}
	/**
	* Whether a conversation key is currently allowed by the configured whitelist.
	* Empty whitelists deny all targets; groups and private chats are independent.
	* @param chatId Candidate group key (`g-...`) or user id (`u-...`).
	* @returns True only for a valid, whitelisted target.
	*/
	isTargetAllowed(chatId) {
		const parsed = parseChatId(chatId);
		if (parsed === void 0) return false;
		const canonical = `${parsed.kind === "group" ? "g" : "u"}-${parsed.target}`;
		return parsed.kind === "group" ? this.config.allowedGroups.includes(canonical) : this.config.allowedUsers.includes(canonical);
	}
	/**
	* Whether an Agent is the single currently bound brain.
	* @param agent Candidate Agent, possibly undefined for calls outside a Session.
	* @returns True only when the identity equals the currently bound Agent.
	*/
	isBoundAgent(agent) {
		return agent !== void 0 && this.boundAgent === agent;
	}
	/**
	* Count unread events globally or in one whitelisted conversation.
	* @param chatId Optional validated conversation id.
	* @returns Current unread count.
	* @throws OneBrainError `TARGET_NOT_WHITELISTED` for a disallowed target.
	*/
	unreadCount(chatId) {
		this.assertStarted();
		if (chatId !== void 0) {
			this.assertTargetAllowed(chatId);
			return this.store.count(chatId);
		}
		let total = 0;
		for (const id of this.store.chatIds()) if (this.isTargetAllowed(id)) total += this.store.count(id);
		return total;
	}
	/** List whitelisted conversations that currently have at least one unread event. */
	unreadChatIds() {
		this.assertStarted();
		return this.store.chatIds().filter((id) => this.isTargetAllowed(id));
	}
	/**
	* Read and clear unread events from one whitelisted conversation.
	* @param chatId Conversation id.
	* @param limit Positive item cap, or `0` for all unread events.
	* @returns Removed events in arrival order, with `quoted_text` when cached.
	* @throws OneBrainError `TARGET_NOT_WHITELISTED` for a disallowed target.
	*/
	async readUnread(chatId, limit = 0) {
		this.assertStarted();
		this.assertTargetAllowed(chatId);
		if (!Number.isInteger(limit) || limit < 0) throw new OneBrainError("INVALID_ARGS", "limit must be a non-negative integer.");
		return (await this.store.read(chatId, limit)).map((item) => {
			if (item.kind !== "message" || item.reply_to === void 0) return item;
			const quoted = this.recentMessages.get(`${chatId}:${item.reply_to}`);
			return quoted === void 0 ? item : {
				...item,
				quoted_text: quoted
			};
		});
	}
	/**
	* Validate and send one semantic text message over the active OneBot connection.
	* Validation and whitelist checks happen before the global limiter and delay.
	* @param chatId Validated conversation id.
	* @param content Semantic text, optional reply target, and numeric mentions.
	* @param signal Optional tool-call cancellation signal.
	* @returns The platform message id when OneBot returned one.
	*/
	async sendMessage(chatId, content, signal) {
		this.assertStarted();
		const parsedTarget = parseChatId(chatId);
		if (parsedTarget === void 0) throw new OneBrainError("INVALID_CHAT_ID", `Invalid target "${chatId}": expected a group key (g-<group number>) or a user id (u-<user number>).`);
		this.assertTargetAllowed(chatId);
		if (typeof content.text !== "string" || content.text.trim().length === 0) throw new OneBrainError("INVALID_ARGS", "Message text must not be empty or whitespace-only.");
		let replyTo;
		if (content.replyTo !== void 0) {
			if (typeof content.replyTo !== "string" || content.replyTo.trim().length === 0) throw new OneBrainError("INVALID_ARGS", "reply_to must be a non-empty message_id when provided.");
			replyTo = content.replyTo.trim();
		}
		let mentionIds = [];
		if (content.mentions !== void 0) {
			if (!Array.isArray(content.mentions)) throw new OneBrainError("INVALID_ARGS", "mentions must be an array of user ids.");
			for (const mention of content.mentions) if (typeof mention !== "number" || !Number.isSafeInteger(mention) || mention <= 0) throw new OneBrainError("INVALID_ARGS", "Each mention must be a valid user id (u-<user number>).");
			if (parsedTarget.kind === "private" && content.mentions.length > 0) throw new OneBrainError("INVALID_ARGS", "Mentions are only allowed in group messages.");
			mentionIds = [...new Set(content.mentions)];
		}
		const client = this.client;
		if (client === void 0 || client.connected === false) throw new OneBrainError("ONEBOT_DISCONNECTED", "OneBot is not connected; the message was not sent.");
		const outgoing = {
			text: content.text,
			...replyTo === void 0 ? {} : { replyTo },
			...mentionIds.length === 0 ? {} : { mentions: mentionIds }
		};
		return this.limiter.run(signal, async () => {
			const messageId = extractOneBotMessageId(await client.sendMessage(chatId, outgoing));
			if (messageId !== void 0) this.cacheMessage(chatId, messageId, content.text);
			return messageId === void 0 ? {} : { messageId };
		});
	}
	/**
	* Put the character to sleep for the requested duration. Sleep is literal
	* rest, not a polling wait: existing unread messages end it immediately, and
	* an incoming message wakes the sleeper early. Nothing runs in the background.
	* @param seconds Positive sleep duration in seconds.
	* @param signal Tool-call cancellation signal.
	* @returns Why sleep ended and the total unread count at that moment.
	*/
	async sleep(seconds, signal) {
		this.assertStarted();
		if (!Number.isInteger(seconds) || seconds < 1 || seconds > this.config.maxSleepSeconds) throw new OneBrainError("INVALID_ARGS", `Sleep duration must be an integer from 1 to ${String(this.config.maxSleepSeconds)}.`);
		signal.throwIfAborted();
		if (this.store.totalCount > 0) return {
			reason: "message",
			unread: this.store.totalCount
		};
		const deadline = Date.now() + seconds * 1e3;
		return new Promise((resolve, reject) => {
			let settled = false;
			let timer;
			const cleanup = () => {
				if (timer !== void 0) clearTimeout(timer);
				this.sleepWaiters.delete(wake);
				signal.removeEventListener("abort", onAbort);
			};
			const finish = (reason) => {
				if (settled) return;
				settled = true;
				cleanup();
				if (reason === "timeout" && this.pendingNoticeCount > 0 && !this.stopping) this.scheduleNotice(0);
				resolve({
					reason,
					unread: this.store.totalCount
				});
			};
			const wake = () => {
				finish("message");
			};
			const cancel = (error) => {
				if (settled) return;
				settled = true;
				cleanup();
				reject(error);
			};
			const onAbort = () => {
				cancel(abortReason(signal));
			};
			const arm = () => {
				if (settled) return;
				const remaining = deadline - Date.now();
				if (remaining <= 0) {
					finish("timeout");
					return;
				}
				timer = setTimeout(arm, Math.min(remaining, 2147483647));
			};
			this.sleepWaiters.set(wake, cancel);
			signal.addEventListener("abort", onAbort, { once: true });
			arm();
			if (signal.aborted) onAbort();
		});
	}
	/**
	* Accept one inbound OneBot event, persist it, wake eligible sleepers, and notify the brain.
	* Disallowed targets are discarded before storage, caches, windows, or notices.
	* @param event Parsed OneBot message or poke event.
	*/
	async receiveEvent(event) {
		if (this.stopping) return;
		if (!this.isTargetAllowed(event.chatId)) return;
		try {
			if (await this.store.ingest(event) === void 0 || this.stopping) return;
			const now = Date.now();
			if (event.kind === "message") {
				if (event.externalId !== void 0) this.cacheMessage(event.chatId, event.externalId, event.msg);
				this.updateMentionWindow(event, now);
			}
			const eligible = this.isWakeEligible(event, now);
			this.pendingNoticeCount += 1;
			if (eligible) this.pendingWakeEligible = true;
			if (eligible) for (const wake of [...this.sleepWaiters.keys()]) wake();
			this.scheduleNotice(this.config.notifyDebounceMs);
		} catch (error) {
			this.ctx.logger.warn("one-brain-chat: 处理收到的 OneBot 事件失败。", error);
		}
	}
	/**
	* Backward-compatible alias for {@link receiveEvent}.
	* @param event Parsed OneBot message or poke event.
	*/
	async receiveMessage(event) {
		return this.receiveEvent(event);
	}
	/** Create and start an OneBot client from the current validated configuration. */
	startClient() {
		const ctx = this.ctx;
		this.client = new OneBotClient({
			url: this.config.wsUrl,
			accessToken: this.config.accessToken,
			reconnectMs: this.config.reconnectMs,
			requestTimeoutMs: this.config.requestTimeoutMs
		}, {
			info: (message) => {
				ctx.logger.info(message);
			},
			warn: (message, error) => {
				if (error === void 0) ctx.logger.warn(message);
				else ctx.logger.warn(message, error);
			}
		}, (event) => {
			this.receiveEvent(event);
		});
		this.client.start();
	}
	/**
	* Adopt a committed volatile configuration update. A changed connection is
	* restarted with the new URL/token policy, a changed Session binding is
	* cleared for rediscovery, and listeners synchronize dependent registrations
	* such as the preset's sleep tool.
	*/
	applyVolatileUpdate() {
		if (this.stopping) return;
		let next;
		try {
			next = resolveConfig(this.configSource);
		} catch (error) {
			this.ctx.logger.warn("one-brain-chat: 忽略了无效的设置更新，继续使用上一个有效配置。", error);
			return;
		}
		const previous = this.config;
		this.config = next;
		this.limiter.updatePolicy({
			rateLimitSeconds: next.rateLimitSeconds,
			rateLimitMode: next.rateLimitMode,
			actionDelaySeconds: next.actionDelaySeconds,
			actionDelayJitterMs: next.actionDelayJitterMs
		});
		if (next.messageWake !== "mention-window" || next.mentionWindowSeconds <= 0) this.mentionWindows.clear();
		if (previous.allowedGroups.join("\0") !== next.allowedGroups.join("\0") || previous.allowedUsers.join("\0") !== next.allowedUsers.join("\0")) this.purgeDisallowed();
		if (previous.wsUrl !== next.wsUrl || previous.accessToken !== next.accessToken || previous.reconnectMs !== next.reconnectMs || previous.requestTimeoutMs !== next.requestTimeoutMs) {
			this.client?.stop();
			this.client = void 0;
			this.startClient();
		}
		const sessionChanged = previous.sessionId !== next.sessionId;
		const workspaceChanged = previous.workspaceId !== next.workspaceId;
		let bindingChanged = false;
		if (sessionChanged) {
			const autoId = this.autoBound?.sessionId;
			if (autoId !== void 0 && next.sessionId === autoId) {} else {
				this.boundAgent = void 0;
				this.autoBound = void 0;
				bindingChanged = true;
			}
		} else if (workspaceChanged && next.sessionId.length === 0) {
			this.boundAgent = void 0;
			this.autoBound = void 0;
			bindingChanged = true;
		}
		if (bindingChanged) {
			this.bindingGeneration += 1;
			this.lastNoTargetNotice = 0;
			if (this.pendingNoticeCount > 0) this.scheduleNotice(0);
		}
		for (const listener of [...this.configListeners]) try {
			listener();
		} catch (error) {
			this.ctx.logger.warn("one-brain-chat: 应用设置变更的监听器失败。", error);
		}
	}
	/** Stop timers, sockets, sleepers, and the storage domain. */
	async stop() {
		if (this.stopping) return;
		this.stopping = true;
		if (this.noticeTimer !== void 0) {
			clearTimeout(this.noticeTimer);
			this.noticeTimer = void 0;
		}
		this.client?.stop();
		this.client = void 0;
		for (const cancel of [...this.sleepWaiters.values()]) cancel(new OneBrainError("SERVICE_STOPPED", "Single-brain chat service has stopped."));
		this.sleepWaiters.clear();
		this.mentionWindows.clear();
		this.recentMessages.clear();
		const domain = this.domain;
		this.domain = void 0;
		if (domain !== void 0) await domain.close();
	}
	/** Require an initialized, non-stopping runtime for tool-facing operations. */
	assertStarted() {
		if (this.stopping || this.store === void 0) throw new OneBrainError("SERVICE_STOPPED", "Single-brain chat service is not ready or has stopped.");
	}
	/** Require a whitelisted conversation target for tool-facing operations. */
	assertTargetAllowed(chatId) {
		if (!this.isTargetAllowed(chatId)) throw new OneBrainError("TARGET_NOT_WHITELISTED", `Target "${chatId}" is not in the OneBot whitelist.`);
	}
	/** Discard persisted unread events whose target is no longer whitelisted. */
	async purgeDisallowed() {
		if (this.stopping || this.store === void 0) return;
		try {
			await this.store.purgeWhere((record) => !this.isTargetAllowed(record.chatId));
		} catch (error) {
			this.ctx.logger.warn("one-brain-chat: 清理不在白名单内的未读事件失败。", error);
			return;
		}
		for (const key of [...this.mentionWindows.keys()]) {
			const chatId = key.slice(0, key.indexOf(":"));
			if (!this.isTargetAllowed(chatId)) this.mentionWindows.delete(key);
		}
		if (this.pendingNoticeCount > this.store.totalCount) this.pendingNoticeCount = this.store.totalCount;
		if (this.pendingNoticeCount <= 0) {
			this.pendingNoticeCount = 0;
			this.pendingWakeEligible = false;
		}
	}
	/** Remember one message's text for best-effort quoted-message previews. */
	cacheMessage(chatId, messageId, text) {
		const key = `${chatId}:${messageId}`;
		this.recentMessages.delete(key);
		this.recentMessages.set(key, text);
		while (this.recentMessages.size > RECENT_MESSAGE_CACHE_SIZE) {
			const oldest = this.recentMessages.keys().next().value;
			if (oldest === void 0) break;
			this.recentMessages.delete(oldest);
		}
	}
	/** Open or refresh the mention wake window for a group message that mentions self. */
	updateMentionWindow(event, now) {
		if (this.config.messageWake !== "mention-window") return;
		if (!event.mentionsSelf || !event.chatId.startsWith("g-")) return;
		this.pruneMentionWindows(now);
		const seconds = this.config.mentionWindowSeconds;
		if (seconds <= 0) return;
		this.mentionWindows.set(`${event.chatId}:${event.senderUserId}`, now + seconds * 1e3);
	}
	/** Drop expired mention windows. */
	pruneMentionWindows(now) {
		for (const [key, expiresAt] of this.mentionWindows) if (expiresAt <= now) this.mentionWindows.delete(key);
	}
	/** Whether a still-active mention window exists for one group sender. */
	isMentionWindowActive(chatId, senderUserId, now) {
		if (!chatId.startsWith("g-")) return false;
		this.pruneMentionWindows(now);
		const expiresAt = this.mentionWindows.get(`${chatId}:${senderUserId}`);
		return expiresAt !== void 0 && expiresAt > now;
	}
	/** Decide whether one accepted event is allowed to wake an idle or sleeping brain. */
	isWakeEligible(event, now) {
		if (event.kind === "poke") {
			if (this.config.pokeWake === "never") return false;
			if (this.config.pokeWake === "any") return true;
			return event.targetsSelf;
		}
		if (event.chatId.startsWith("u-")) return true;
		if (this.config.messageWake === "all") return true;
		if (this.config.messageWake === "mention-only") return event.mentionsSelf;
		return event.mentionsSelf || this.isMentionWindowActive(event.chatId, event.senderUserId, now);
	}
	/** Whether pending notices can currently be delivered to a bound or resolvable brain. */
	hasDeliverablePending() {
		if (this.pendingNoticeCount <= 0) return false;
		if (this.pendingWakeEligible) return true;
		if (this.sleepWaiters.size > 0) return false;
		const agent = this.boundAgent;
		return agent !== void 0 && agent.status === "running";
	}
	/** Whether one resolved Agent should receive the pending notice batch now. */
	canDeliverTo(agent, eligible) {
		if (this.sleepWaiters.size > 0) return eligible;
		if (agent.status === "running") return true;
		return eligible;
	}
	/** Bind a newly created matching Agent only when it is the currently targeted Session. */
	onAgentCreated(agent) {
		if (!this.isOneBrainAgent(agent)) return;
		const target = this.config.sessionId.length > 0 ? this.config.sessionId : this.autoBound?.sessionId;
		if (target === void 0 || agent.id !== target) return;
		this.boundAgent = agent;
		if (this.store.totalCount > this.pendingNoticeCount) this.pendingNoticeCount = this.store.totalCount;
		if (this.pendingNoticeCount > 0) this.scheduleNotice(0);
	}
	/** Release the active binding after its Agent is disposed. */
	onAgentDisposed(agent) {
		for (const [id, pending] of this.pendingInjected) if (pending.agent === agent) this.pendingInjected.delete(id);
		if (this.boundAgent === agent) this.boundAgent = void 0;
		if (this.pendingNoticeCount > 0 && !this.stopping) this.scheduleNotice(this.config.notifyDebounceMs);
	}
	/** Whether an Agent was composed with the single-brain-chat preset. */
	isOneBrainAgent(agent) {
		const presets = this.ctx.get("agentPresets");
		const recorded = presets?.presetForSession(agent.session);
		if (recorded !== void 0 && recorded !== null) return recorded === ONE_BRAIN_PRESET_ID;
		const composed = presets?.composedPreset(agent.ctx);
		if (composed !== void 0) return composed === ONE_BRAIN_PRESET_ID;
		return agent.session.header.agentPreset === ONE_BRAIN_PRESET_ID;
	}
	/**
	* Resolve the one Agent that receives new-event notices. An explicit
	* Session ID takes precedence over workspace. With no Session ID, a Session
	* created in the chosen (or default) Workspace is bound and persisted on
	* first use. Concurrent callers share one creation/binding attempt.
	*/
	async resolveBrainAgent() {
		if (this.bindingTask !== void 0) return this.bindingTask;
		const task = this.resolveBrainAgentOnce().then(async (agent) => {
			if (agent !== void 0) await this.refreshSoul(agent);
			return agent;
		}).finally(() => {
			if (this.bindingTask === task) this.bindingTask = void 0;
		});
		this.bindingTask = task;
		return task;
	}
	/**
	* Resolve the Session working directory whose root supplies SOUL.md. The
	* workingDirectory service is authoritative when present; the Session header's
	* original cwd is the fallback.
	* @param agent Agent whose Session directory is requested.
	* @returns Working directory, or undefined when none is recorded.
	*/
	resolveSoulDirectory(agent) {
		const workingDirectory = this.ctx.get("workingDirectory");
		if (workingDirectory !== void 0) try {
			const cwd = workingDirectory.get(agent.session);
			if (typeof cwd === "string" && cwd.trim().length > 0) return cwd;
		} catch (error) {
			this.ctx.logger.warn("one-brain-chat: 读取 Session 工作目录失败，将回退到 Session 头部记录的 cwd。", error);
		}
		const cwd = agent.session.header.cwd;
		return typeof cwd === "string" && cwd.trim().length > 0 ? cwd : void 0;
	}
	/** Resolve the configured Session, the auto-bound Session, or create a new binding. */
	async resolveBrainAgentOnce() {
		const configured = this.config.sessionId;
		if (configured.length > 0) {
			const live = this.ctx.agents.get(configured);
			if (live !== void 0) {
				if (!this.isOneBrainAgent(live)) {
					this.ctx.logger.warn(`one-brain-chat: Session "${configured}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`);
					return;
				}
				this.boundAgent = live;
				return live;
			}
			return this.resumeSession(configured);
		}
		if (this.autoBound !== void 0) if (this.autoBound.workspaceId !== this.config.workspaceId) {
			this.autoBound = void 0;
			this.boundAgent = void 0;
		} else {
			const sessionId = this.autoBound.sessionId;
			const live = this.ctx.agents.get(sessionId);
			if (live !== void 0) {
				if (!this.isOneBrainAgent(live)) {
					this.ctx.logger.warn(`one-brain-chat: Session "${sessionId}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`);
					return;
				}
				this.boundAgent = live;
				return live;
			}
			const resumed = await this.resumeSession(sessionId);
			if (resumed === void 0 && this.config.sessionId.length === 0) {
				this.autoBound = void 0;
				this.boundAgent = void 0;
			}
			return resumed;
		}
		return this.createAndBindSession();
	}
	/**
	* Create one new single-brain Session in the configured Workspace (or the
	* default/fallback Workspace), bind it, and write its Session ID back into
	* the plugin configuration through the Host settings service.
	*/
	async createAndBindSession() {
		const controller = this.ctx.get("sessionController");
		if (controller === void 0) {
			this.noteNoTarget("one-brain-chat: 缺少 sessionController，无法创建单脑会话。");
			return;
		}
		const generation = this.bindingGeneration;
		const configuredWorkspaceId = this.config.workspaceId;
		const workspaceId = configuredWorkspaceId.length > 0 ? configuredWorkspaceId : await this.resolveDefaultWorkspaceId();
		if (this.stopping) return void 0;
		let created;
		try {
			created = await controller.create({
				...workspaceId === void 0 ? {} : { workspaceId },
				agentPreset: ONE_BRAIN_PRESET_ID
			});
		} catch (error) {
			const location = configuredWorkspaceId.length > 0 ? `工作区 "${configuredWorkspaceId}"` : "默认工作区";
			this.ctx.logger.warn(`one-brain-chat: 无法在${location}创建单脑会话。`, error);
			return;
		}
		if (this.stopping) return void 0;
		if (this.bindingGeneration !== generation || this.config.sessionId.length > 0 || this.config.workspaceId !== configuredWorkspaceId) {
			this.ctx.logger.info(`one-brain-chat: 配置在创建会话 "${created.sessionId}" 期间发生变化，将按新配置重试。`);
			return;
		}
		const sessionId = created.sessionId;
		const agent = this.ctx.agents.get(sessionId) ?? await this.resumeSession(sessionId);
		if (agent === void 0) return void 0;
		if (!this.isOneBrainAgent(agent)) {
			this.ctx.logger.warn(`one-brain-chat: 新建会话 "${sessionId}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`);
			return;
		}
		this.boundAgent = agent;
		this.autoBound = {
			sessionId,
			workspaceId: configuredWorkspaceId
		};
		await this.persistSessionId(sessionId);
		return this.stopping ? void 0 : agent;
	}
	/**
	* Resolve the Workspace used when neither Session ID nor workspace is set:
	* DSH's initialized/first-use default Workspace when available, otherwise
	* the first registered Workspace. `undefined` lets SessionController use
	* its own default creation location.
	*/
	async resolveDefaultWorkspaceId() {
		const workspaceController = this.ctx.get("workspaceController");
		if (workspaceController !== void 0) try {
			const resolved = await workspaceController.initializeDefault(AbortSignal.timeout(2e4));
			if (resolved !== void 0) return resolved.workspace.workspaceId;
		} catch (error) {
			this.ctx.logger.warn("one-brain-chat: 解析默认工作区失败，将尝试回退到已有工作区。", error);
		}
		const registry = this.ctx.get("workspaceRegistry");
		if (registry !== void 0) {
			const first = registry.list()[0];
			if (first !== void 0) return first.id;
		}
	}
	/** Persist an auto-created Session ID so later activations reuse the binding. */
	async persistSessionId(sessionId) {
		const settings = this.ctx.get("settings");
		if (settings === void 0) {
			this.ctx.logger.warn(`one-brain-chat: 已自动创建并绑定会话 "${sessionId}"，但当前 Host 未提供 settings 服务，Session ID 无法回写到配置。`);
			return;
		}
		try {
			await settings.update(ONE_BRAIN_CHAT_ENTRY_ID, { sessionId });
		} catch (error) {
			this.ctx.logger.warn(`one-brain-chat: 已自动创建并绑定会话 "${sessionId}"，但自动回写 Session ID 失败；本次运行仍会使用该会话。`, error);
		}
	}
	/** Resume or resolve one Session through the host SessionController. */
	async resumeSession(sessionId) {
		const controller = this.ctx.get("sessionController");
		if (controller === void 0) {
			this.noteNoTarget("one-brain-chat: 缺少 sessionController，无法唤醒未运行的 Session。");
			return;
		}
		let resolved;
		try {
			resolved = await controller.resolveAgent(sessionId);
		} catch (error) {
			this.ctx.logger.warn(`one-brain-chat: 唤醒 Session "${sessionId}" 失败。`, error);
			return;
		}
		if ("error" in resolved) {
			this.ctx.logger.warn(`one-brain-chat: 唤醒 Session "${sessionId}" 失败：${resolved.error.message}`);
			return;
		}
		if (!this.isOneBrainAgent(resolved.agent)) {
			this.ctx.logger.warn(`one-brain-chat: Session "${sessionId}" 未使用 ${ONE_BRAIN_PRESET_ID} 预设，已忽略。`);
			return;
		}
		this.boundAgent = resolved.agent;
		return resolved.agent;
	}
	/** Throttle repeated no-target diagnostics produced by retry loops. */
	noteNoTarget(message) {
		const now = Date.now();
		if (now - this.lastNoTargetNotice < 6e4) return;
		this.lastNoTargetNotice = now;
		this.ctx.logger.info(message);
	}
	/** Schedule one coalesced notice drain. */
	scheduleNotice(delayMs) {
		if (this.stopping || this.pendingNoticeCount <= 0 || this.noticeTimer !== void 0) return;
		this.noticeTimer = setTimeout(() => {
			this.noticeTimer = void 0;
			this.drainNotices();
		}, Math.max(0, delayMs));
	}
	/** Deliver the current pending count to a running Agent by injection or to an idle one by follow-up. */
	async drainNotices() {
		if (this.noticing) return;
		this.noticing = true;
		try {
			while (this.pendingNoticeCount > 0 && !this.stopping) {
				if (!this.hasDeliverablePending()) return;
				const count = this.pendingNoticeCount;
				const wasEligible = this.pendingWakeEligible;
				this.pendingNoticeCount = 0;
				this.pendingWakeEligible = false;
				let agent;
				try {
					agent = await this.resolveBrainAgent();
				} catch (error) {
					this.pendingNoticeCount += count;
					if (wasEligible) this.pendingWakeEligible = true;
					this.ctx.logger.warn("one-brain-chat: 解析目标 Agent 失败。", error);
					this.scheduleNotice(this.config.reconnectMs);
					return;
				}
				if (this.stopping) {
					this.pendingNoticeCount += count;
					if (wasEligible) this.pendingWakeEligible = true;
					return;
				}
				if (agent === void 0) {
					this.pendingNoticeCount += count;
					if (wasEligible) this.pendingWakeEligible = true;
					this.scheduleNotice(this.config.reconnectMs);
					return;
				}
				if (!this.canDeliverTo(agent, wasEligible)) {
					this.pendingNoticeCount += count;
					if (wasEligible) this.pendingWakeEligible = true;
					return;
				}
				const message = createUserMessage({
					content: [{
						type: "text",
						text: `You have ${String(count)} new ${count === 1 ? "event" : "events"}.`
					}],
					source: { kind: "one-brain-chat" }
				});
				try {
					await this.refreshSoul(agent);
					this.deliverNotice(agent, message, count);
				} catch (error) {
					this.pendingNoticeCount += count;
					if (wasEligible) this.pendingWakeEligible = true;
					this.ctx.logger.warn("one-brain-chat: 注入或唤醒新事件计数失败，将重试。", error);
					this.scheduleNotice(Math.max(1e3, this.config.reconnectMs));
					return;
				}
			}
		} finally {
			this.noticing = false;
			if (!this.stopping && this.noticeTimer === void 0 && this.hasDeliverablePending()) this.scheduleNotice(0);
		}
	}
	/**
	* Deliver a count notice: inject into a running Agent for the next step, or
	* follow up to wake an idle/cold Agent. An injected item that loses its
	* driver race is removed and re-delivered as a follow-up.
	*/
	deliverNotice(agent, message, count) {
		if (agent.status === "running") {
			agent.inject(message);
			this.pendingInjected.set(message.id, {
				agent,
				message,
				count
			});
			queueMicrotask(() => {
				this.rescueInjected(message.id);
			});
			return;
		}
		agent.followup(message);
	}
	/** Ensure an injected notice still wakes an Agent that became idle before claiming it. */
	rescueInjected(id) {
		const pending = this.pendingInjected.get(id);
		if (pending === void 0) return;
		const { agent } = pending;
		if (this.ctx.agents.get(agent.id) !== agent || agent.status !== "idle") return;
		if (!agent.inbox.nextStep.some((message) => message.id === id)) {
			this.pendingInjected.delete(id);
			return;
		}
		try {
			if (!agent.inbox.remove(id)) {
				this.pendingInjected.delete(id);
				return;
			}
			this.pendingInjected.delete(id);
			this.refreshSoul(pending.agent);
			agent.followup(pending.message);
		} catch (error) {
			this.pendingInjected.delete(id);
			this.ctx.logger.warn("one-brain-chat: 将未领取的注入提示改为唤醒时失败，将重试。", error);
			this.pendingNoticeCount += pending.count;
			this.pendingWakeEligible = true;
			this.scheduleNotice(0);
		}
	}
	/** Re-check every injected notice belonging to an Agent that just became idle. */
	rescueInjectedFor(agent) {
		for (const [id, pending] of this.pendingInjected) if (pending.agent === agent) this.rescueInjected(id);
	}
};
//#endregion
export { ConfigSchema as Config, OneBrainChatService as default };

//# sourceMappingURL=index.js.map