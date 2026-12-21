//#region src/errors.ts
/** Structured runtime failure surfaced through tool results and logs. */
var OneBrainError = class extends Error {
	code;
	name = "OneBrainError";
	/** Milliseconds until the next outbound slot is admitted, when known. */
	retryAfterMs;
	/**
	* @param code Stable failure classification.
	* @param message Actionable failure summary.
	* @param options Optional original cause and retry hint.
	*/
	constructor(code, message, options) {
		super(message, options);
		this.code = code;
		this.retryAfterMs = options?.retryAfterMs;
	}
};
//#endregion
//#region src/chat-id.ts
/** Chat-id parsing shared by OneBot events and model-facing tools. */
const CHAT_ID_PATTERN = /^([gu])-(\d+)$/u;
/**
* Parse one chat id into its OneBot conversation kind and numeric target.
* @param value Candidate chat id.
* @returns The parsed id, or `undefined` when the format is invalid.
*/
function parseChatId(value) {
	const match = CHAT_ID_PATTERN.exec(value);
	if (match === null) return void 0;
	const numeric = Number(match[2]);
	if (!Number.isSafeInteger(numeric) || numeric <= 0) return void 0;
	return {
		id: value,
		kind: match[1] === "g" ? "group" : "private",
		target: numeric
	};
}
/**
* Validate a tool-supplied chat id.
* @param value Candidate chat id.
* @returns The validated branded id.
* @throws OneBrainError with code `INVALID_CHAT_ID` when malformed.
*/
function requireChatId(value) {
	const parsed = parseChatId(value);
	if (parsed === void 0) throw new OneBrainError("INVALID_CHAT_ID", `Invalid target "${value}": expected a group key (g-<group number>) or a user id (u-<user number>).`);
	return parsed.id;
}
/**
* Validate and canonicalize group-key whitelist entries, preserving first-seen order.
* @param entries Raw whitelist entries from configuration.
* @param optionName Configuration key named in validation errors.
* @returns Canonical, deduplicated group keys.
* @throws Error when an entry is not a group key (`g-<positive integer>`).
*/
function normalizeAllowedGroups(entries, optionName = "allowedGroups") {
	return normalizeWhitelist(entries, "group", optionName);
}
/**
* Validate and canonicalize private user-id whitelist entries, preserving first-seen order.
* @param entries Raw whitelist entries from configuration.
* @param optionName Configuration key named in validation errors.
* @returns Canonical, deduplicated user ids.
* @throws Error when an entry is not a private user id (`u-<positive integer>`).
*/
function normalizeAllowedUsers(entries, optionName = "allowedUsers") {
	return normalizeWhitelist(entries, "private", optionName);
}
function normalizeWhitelist(entries, kind, optionName) {
	const prefix = kind === "group" ? "g" : "u";
	const label = kind === "group" ? "group keys (g-<group number>)" : "user ids (u-<user number>)";
	const result = [];
	const seen = /* @__PURE__ */ new Set();
	for (const raw of entries) {
		if (typeof raw !== "string") throw new Error(`one-brain-chat: ${optionName} 的每一项都必须是字符串形式的 ${label}。`);
		const parsed = parseChatId(raw.trim());
		if (parsed === void 0 || parsed.kind !== kind) throw new Error(`one-brain-chat: ${optionName} 包含无效项 "${raw}"；只接受 ${label}。`);
		const canonical = `${prefix}-${parsed.target}`;
		if (seen.has(canonical)) continue;
		seen.add(canonical);
		result.push(canonical);
	}
	return result;
}
/**
* Validate mention targets as private user ids, deduplicating while preserving order.
* @param mentions Raw mention entries from a tool call or direct caller.
* @returns Numeric QQ user ids in first-seen order.
* @throws OneBrainError `INVALID_CHAT_ID` for malformed ids and `INVALID_ARGS` for group keys.
*/
function requireMentionUserIds(mentions) {
	const seen = /* @__PURE__ */ new Set();
	const result = [];
	for (const value of mentions) {
		if (typeof value !== "string") throw new OneBrainError("INVALID_ARGS", "Each mention must be a user id (u-<user number>).");
		const parsed = parseChatId(requireChatId(value));
		if (parsed?.kind !== "private") throw new OneBrainError("INVALID_ARGS", `Invalid mention "${value}": expected a user id (u-<user number>), not a group key.`);
		if (seen.has(parsed.target)) continue;
		seen.add(parsed.target);
		result.push(parsed.target);
	}
	return result;
}
//#endregion
export { requireMentionUserIds as a, requireChatId as i, normalizeAllowedUsers as n, OneBrainError as o, parseChatId as r, normalizeAllowedGroups as t };

//# sourceMappingURL=chat-id-CSFxZJe7.js.map