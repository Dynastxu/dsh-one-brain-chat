import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ACTION_DELAY_JITTER_MS,
  DEFAULT_ACTION_DELAY_SECONDS,
  DEFAULT_ALLOWED_GROUPS,
  DEFAULT_ALLOWED_USERS,
  DEFAULT_MENTION_WINDOW_SECONDS,
  DEFAULT_MESSAGE_WAKE,
  DEFAULT_POKE_WAKE,
  DEFAULT_RATE_LIMIT_MODE,
  DEFAULT_RATE_LIMIT_SECONDS,
  type MessageWakeMode,
  type PokeWakeMode,
  type RateLimitMode,
} from '../src/defaults.ts'
import {
  DEFAULT_VALUES,
  RESET_OPERATIONS,
  SETTINGS_FIELDS,
  defaultDraft,
  draftFrom,
  draftOps,
  parseDraft,
  type Draft,
  type DraftValues,
  type OneBotSettings,
} from '../src/client/draft.ts'

describe('OneBot settings draft', () => {
  it('round-trips the resolved defaults', () => {
    expect(DEFAULT_VALUES.allowedGroups).toEqual(DEFAULT_ALLOWED_GROUPS)
    expect(DEFAULT_VALUES.allowedUsers).toEqual(DEFAULT_ALLOWED_USERS)
    expect(DEFAULT_VALUES.pokeWake).toBe(DEFAULT_POKE_WAKE)
    expect(DEFAULT_VALUES.messageWake).toBe(DEFAULT_MESSAGE_WAKE)
    expect(DEFAULT_VALUES.mentionWindowSeconds).toBe(DEFAULT_MENTION_WINDOW_SECONDS)
    expect(DEFAULT_VALUES.rateLimitSeconds).toBe(DEFAULT_RATE_LIMIT_SECONDS)
    expect(DEFAULT_VALUES.rateLimitMode).toBe(DEFAULT_RATE_LIMIT_MODE)
    expect(DEFAULT_VALUES.actionDelaySeconds).toBe(DEFAULT_ACTION_DELAY_SECONDS)
    expect(DEFAULT_VALUES.actionDelayJitterMs).toBe(DEFAULT_ACTION_DELAY_JITTER_MS)
    expect(DEFAULT_VALUES).toMatchObject({
      allowedGroups: [],
      allowedUsers: [],
      pokeWake: 'self-only',
      messageWake: 'all',
      mentionWindowSeconds: 300,
      rateLimitSeconds: 5,
      rateLimitMode: 'queue',
      actionDelaySeconds: 1,
      actionDelayJitterMs: 500,
    })

    const draft = defaultDraft()
    expect(draft).toEqual({
      wsUrl: 'ws://127.0.0.1:3001',
      accessToken: '',
      reconnectMs: '5000',
      requestTimeoutMs: '30000',
      notifyDebounceMs: '250',
      maxSleepSeconds: '28800',
      allowedGroups: '',
      allowedUsers: '',
      pokeWake: 'self-only',
      messageWake: 'all',
      mentionWindowSeconds: '300',
      rateLimitSeconds: '5',
      rateLimitMode: 'queue',
      actionDelaySeconds: '1',
      actionDelayJitterMs: '500',
      sessionId: '',
      workspaceId: '',
    })
    expect(draft).toEqual(draftFrom(DEFAULT_VALUES))
    expect(draftFrom(undefined)).toEqual(draft)
    expect(draftFrom({})).toEqual(draft)

    const parsed = parseDraft(draft)
    expect(parsed.errors).toEqual({})
    expect(parsed.values).toEqual(DEFAULT_VALUES)
    expect(draftOps(parsed.values!, DEFAULT_VALUES)).toEqual([])
    expect(RESET_OPERATIONS.map(op => op.path[0])).toEqual([...SETTINGS_FIELDS])
    expect(RESET_OPERATIONS.every(op => op.op === 'unset')).toBe(true)
    expect(SETTINGS_FIELDS).toEqual(expect.arrayContaining([
      'allowedGroups',
      'allowedUsers',
      'pokeWake',
      'messageWake',
      'mentionWindowSeconds',
      'rateLimitSeconds',
      'rateLimitMode',
      'actionDelaySeconds',
      'actionDelayJitterMs',
    ]))
  })

  it('parses a full valid draft with canonical whitelists, wake modes, and limits', () => {
    const draft: Draft = {
      ...defaultDraft(),
      wsUrl: ' wss://bot.example.com/onebot ',
      accessToken: 'token',
      reconnectMs: ' 2500 ',
      requestTimeoutMs: '15000',
      notifyDebounceMs: '0',
      maxSleepSeconds: '0',
      allowedGroups: ' g-001, g-2，g-002;g-3\ng-4  g-5；g-001 ',
      allowedUsers: 'u-7; u-0008\nu-7，u-10 ',
      pokeWake: 'any',
      messageWake: 'mention-window',
      mentionWindowSeconds: '600',
      rateLimitSeconds: '0',
      rateLimitMode: 'error',
      actionDelaySeconds: '0',
      actionDelayJitterMs: '0',
      sessionId: '  session-1  ',
      workspaceId: '  workspace-1  ',
    }
    const parsed = parseDraft(draft)
    expect(parsed.errors).toEqual({})
    expect(parsed.values).toEqual({
      wsUrl: 'wss://bot.example.com/onebot',
      accessToken: 'token',
      reconnectMs: 2500,
      requestTimeoutMs: 15000,
      notifyDebounceMs: 0,
      maxSleepSeconds: 0,
      allowedGroups: ['g-1', 'g-2', 'g-3', 'g-4', 'g-5'],
      allowedUsers: ['u-7', 'u-8', 'u-10'],
      pokeWake: 'any',
      messageWake: 'mention-window',
      mentionWindowSeconds: 600,
      rateLimitSeconds: 0,
      rateLimitMode: 'error',
      actionDelaySeconds: 0,
      actionDelayJitterMs: 0,
      sessionId: 'session-1',
      workspaceId: 'workspace-1',
    })
    expect(draftFrom(parsed.values)).toEqual({
      ...defaultDraft(),
      wsUrl: 'wss://bot.example.com/onebot',
      accessToken: 'token',
      reconnectMs: '2500',
      requestTimeoutMs: '15000',
      notifyDebounceMs: '0',
      maxSleepSeconds: '0',
      allowedGroups: 'g-1, g-2, g-3, g-4, g-5',
      allowedUsers: 'u-7, u-8, u-10',
      pokeWake: 'any',
      messageWake: 'mention-window',
      mentionWindowSeconds: '600',
      rateLimitSeconds: '0',
      rateLimitMode: 'error',
      actionDelaySeconds: '0',
      actionDelayJitterMs: '0',
      sessionId: 'session-1',
      workspaceId: 'workspace-1',
    })
  })

  it('treats empty whitelists as deny-all and rejects malformed whitelist tokens', () => {
    const base = defaultDraft()
    const empty = parseDraft({ ...base, allowedGroups: '   ', allowedUsers: ',，;；\n\t' })
    expect(empty.errors).toEqual({})
    expect(empty.values).toMatchObject({ allowedGroups: [], allowedUsers: [] })

    const invalidGroups = ['g-0', 'g-abc', 'g-', 'g--1', 'g-1.5', '123456', 'u-1', 'g-9007199254740993', 'g-1 bad']
    for (const allowedGroups of invalidGroups) {
      const parsed = parseDraft({ ...base, allowedGroups })
      expect(parsed.errors).toEqual({ allowedGroups: 'invalidAllowedGroups' })
      expect(parsed.values).toBeUndefined()
    }

    const invalidUsers = ['u-0', 'u-x', 'u-', 'g-1', 'u-9007199254740993', 'u-1 bad']
    for (const allowedUsers of invalidUsers) {
      const parsed = parseDraft({ ...base, allowedUsers })
      expect(parsed.errors).toEqual({ allowedUsers: 'invalidAllowedUsers' })
      expect(parsed.values).toBeUndefined()
    }
  })

  it('reports field-specific errors for invalid URLs and integer bounds', () => {
    const base = defaultDraft()
    expect(parseDraft({ ...base, wsUrl: 'http://example.com' }).errors.wsUrl).toBe('invalidWsUrl')
    expect(parseDraft({ ...base, wsUrl: 'wss://example.com/onebot' }).errors.wsUrl).toBeUndefined()
    expect(parseDraft({ ...base, reconnectMs: '0' }).errors.reconnectMs).toBe('invalidReconnectMs')
    expect(parseDraft({ ...base, requestTimeoutMs: '1.5' }).errors.requestTimeoutMs).toBe('invalidRequestTimeoutMs')
    expect(parseDraft({ ...base, notifyDebounceMs: '-1' }).errors.notifyDebounceMs).toBe('invalidNotifyDebounceMs')
    expect(parseDraft({ ...base, maxSleepSeconds: '-3' }).errors.maxSleepSeconds).toBe('invalidMaxSleepSeconds')
    expect(parseDraft({ ...base, maxSleepSeconds: '0' }).errors.maxSleepSeconds).toBeUndefined()

    expect(parseDraft({ ...base, mentionWindowSeconds: '-1' }).errors.mentionWindowSeconds).toBe('invalidMentionWindowSeconds')
    expect(parseDraft({ ...base, mentionWindowSeconds: '1.5' }).errors.mentionWindowSeconds).toBe('invalidMentionWindowSeconds')
    expect(parseDraft({ ...base, mentionWindowSeconds: '0' }).errors.mentionWindowSeconds).toBeUndefined()
    expect(parseDraft({ ...base, rateLimitSeconds: '-1' }).errors.rateLimitSeconds).toBe('invalidRateLimitSeconds')
    expect(parseDraft({ ...base, rateLimitSeconds: 'abc' }).errors.rateLimitSeconds).toBe('invalidRateLimitSeconds')
    expect(parseDraft({ ...base, rateLimitSeconds: '0' }).errors.rateLimitSeconds).toBeUndefined()
    expect(parseDraft({ ...base, actionDelaySeconds: '-1' }).errors.actionDelaySeconds).toBe('invalidActionDelaySeconds')
    expect(parseDraft({ ...base, actionDelaySeconds: '3.5' }).errors.actionDelaySeconds).toBe('invalidActionDelaySeconds')
    expect(parseDraft({ ...base, actionDelaySeconds: '0' }).errors.actionDelaySeconds).toBeUndefined()
    expect(parseDraft({ ...base, actionDelayJitterMs: '-1' }).errors.actionDelayJitterMs).toBe('invalidActionDelayJitterMs')
    expect(parseDraft({ ...base, actionDelayJitterMs: '1.5' }).errors.actionDelayJitterMs).toBe('invalidActionDelayJitterMs')
    expect(parseDraft({ ...base, actionDelayJitterMs: '0' }).errors.actionDelayJitterMs).toBeUndefined()

    expect(parseDraft({ ...base, wsUrl: 'bad', reconnectMs: '0' }).values).toBeUndefined()
  })

  it('rejects unknown enum values and accepts every defined mode', () => {
    const base = defaultDraft()
    expect(parseDraft({ ...base, pokeWake: 'sometimes' }).errors).toEqual({ pokeWake: 'invalidPokeWake' })
    expect(parseDraft({ ...base, pokeWake: '' }).errors.pokeWake).toBe('invalidPokeWake')
    expect(parseDraft({ ...base, messageWake: 'mentions' }).errors).toEqual({ messageWake: 'invalidMessageWake' })
    expect(parseDraft({ ...base, rateLimitMode: 'drop' }).errors).toEqual({ rateLimitMode: 'invalidRateLimitMode' })
    const multiple = parseDraft({
      ...base,
      allowedGroups: 'g-0',
      pokeWake: 'sometimes',
      messageWake: 'mentions',
      mentionWindowSeconds: '-1',
      rateLimitMode: 'drop',
    })
    expect(multiple.values).toBeUndefined()
    expect(multiple.errors).toEqual({
      allowedGroups: 'invalidAllowedGroups',
      pokeWake: 'invalidPokeWake',
      messageWake: 'invalidMessageWake',
      mentionWindowSeconds: 'invalidMentionWindowSeconds',
      rateLimitMode: 'invalidRateLimitMode',
    })

    for (const pokeWake of ['never', 'any', 'self-only'] as const) {
      expect(parseDraft({ ...base, pokeWake }).values?.pokeWake).toBe(pokeWake)
    }
    for (const messageWake of ['all', 'mention-only', 'mention-window'] as const) {
      expect(parseDraft({ ...base, messageWake }).values?.messageWake).toBe(messageWake)
    }
    for (const rateLimitMode of ['queue', 'error'] as const) {
      expect(parseDraft({ ...base, rateLimitMode }).values?.rateLimitMode).toBe(rateLimitMode)
    }
    expect(parseDraft({ ...base, pokeWake: ' any ', messageWake: ' mention-only ' }).values).toMatchObject({
      pokeWake: 'any',
      messageWake: 'mention-only',
    })
  })

  it('falls back to defaults for unknown stored enum values and formats stored whitelists as text', () => {
    const storedModes: { pokeWake: string; messageWake: string; rateLimitMode: string } = {
      pokeWake: 'sometimes',
      messageWake: 'nothing',
      rateLimitMode: 'wait',
    }
    const draft = draftFrom({
      ...DEFAULT_VALUES,
      allowedGroups: ['g-1', 'g-2'],
      allowedUsers: ['u-3'],
      pokeWake: storedModes.pokeWake as PokeWakeMode,
      messageWake: storedModes.messageWake as MessageWakeMode,
      rateLimitMode: storedModes.rateLimitMode as RateLimitMode,
    })
    expect(draft.allowedGroups).toBe('g-1, g-2')
    expect(draft.allowedUsers).toBe('u-3')
    expect(draft.pokeWake).toBe('self-only')
    expect(draft.messageWake).toBe('all')
    expect(draft.rateLimitMode).toBe('queue')
    expect(parseDraft(draft).values).toMatchObject({
      allowedGroups: ['g-1', 'g-2'],
      allowedUsers: ['u-3'],
      pokeWake: 'self-only',
      messageWake: 'all',
      rateLimitMode: 'queue',
    })
  })

  it('writes changed fields atomically and unsets values that return to schema defaults', () => {
    const current: OneBotSettings = {
      ...DEFAULT_VALUES,
      accessToken: 'secret',
      sessionId: 'old-session',
      workspaceId: 'old-workspace',
    }
    const draft = {
      ...defaultDraft(),
      wsUrl: 'wss://bot.example.com/onebot',
      accessToken: '',
      reconnectMs: '2500',
      maxSleepSeconds: '0',
      sessionId: '',
      workspaceId: 'new-workspace',
    }
    const parsed = parseDraft(draft)
    expect(parsed.errors).toEqual({})
    expect(draftOps(parsed.values!, current)).toEqual([
      { op: 'set', path: ['wsUrl'], value: 'wss://bot.example.com/onebot' },
      { op: 'unset', path: ['accessToken'] },
      { op: 'set', path: ['reconnectMs'], value: 2500 },
      { op: 'set', path: ['maxSleepSeconds'], value: 0 },
      { op: 'unset', path: ['sessionId'] },
      { op: 'set', path: ['workspaceId'], value: 'new-workspace' },
    ])
    const unchanged = parseDraft({ ...defaultDraft(), accessToken: 'secret', sessionId: 'old-session', workspaceId: 'old-workspace' })
    expect(draftOps(unchanged.values!, current)).toEqual([])
  })

  it('compares whitelist arrays by content and emits fresh arrays for set operations', () => {
    const current: OneBotSettings = {
      ...DEFAULT_VALUES,
      allowedGroups: ['g-1'],
      allowedUsers: ['u-1'],
      pokeWake: 'never',
      messageWake: 'mention-only',
      mentionWindowSeconds: 60,
      rateLimitSeconds: 2,
      rateLimitMode: 'error',
      actionDelaySeconds: 0,
      actionDelayJitterMs: 100,
    }
    const values: DraftValues = {
      ...DEFAULT_VALUES,
      allowedGroups: ['g-1', 'g-2'],
      allowedUsers: ['u-1'],
      pokeWake: 'any',
      messageWake: 'mention-window',
      mentionWindowSeconds: 300,
      rateLimitSeconds: 0,
      rateLimitMode: 'queue',
      actionDelaySeconds: 1,
      actionDelayJitterMs: 250,
    }
    const ops = draftOps(values, current)
    expect(ops).toEqual([
      { op: 'set', path: ['allowedGroups'], value: ['g-1', 'g-2'] },
      { op: 'set', path: ['pokeWake'], value: 'any' },
      { op: 'set', path: ['messageWake'], value: 'mention-window' },
      { op: 'unset', path: ['mentionWindowSeconds'] },
      { op: 'set', path: ['rateLimitSeconds'], value: 0 },
      { op: 'unset', path: ['rateLimitMode'] },
      { op: 'unset', path: ['actionDelaySeconds'] },
      { op: 'set', path: ['actionDelayJitterMs'], value: 250 },
    ])
    const groupsOp = ops[0]
    expect(groupsOp?.op).toBe('set')
    if (groupsOp?.op === 'set') {
      expect(Array.isArray(groupsOp.value)).toBe(true)
      expect(groupsOp.value).not.toBe(values.allowedGroups)
      expect(groupsOp.value).not.toBe(current.allowedGroups)
    }

    expect(draftOps({
      ...DEFAULT_VALUES,
      allowedGroups: ['g-1', 'g-2'],
      allowedUsers: ['u-1'],
    }, {
      ...DEFAULT_VALUES,
      allowedGroups: ['g-1', 'g-2'],
      allowedUsers: ['u-1'],
    })).toEqual([])

    expect(draftOps({
      ...DEFAULT_VALUES,
      allowedGroups: [],
      allowedUsers: ['u-2'],
    }, {
      ...DEFAULT_VALUES,
      allowedGroups: ['g-1'],
      allowedUsers: ['u-1'],
    })).toEqual([
      { op: 'unset', path: ['allowedGroups'] },
      { op: 'set', path: ['allowedUsers'], value: ['u-2'] },
    ])

    expect(draftOps({ ...DEFAULT_VALUES, allowedGroups: ['g-7'], rateLimitMode: 'error' }, undefined)).toEqual([
      { op: 'set', path: ['allowedGroups'], value: ['g-7'] },
      { op: 'set', path: ['rateLimitMode'], value: 'error' },
    ])
  })

  it('trims workspace and Session ids and can clear the workspace back to the default', () => {
    const base = defaultDraft()
    const parsed = parseDraft({ ...base, sessionId: '  session-1  ', workspaceId: '  workspace-1  ' })
    expect(parsed.errors).toEqual({})
    expect(parsed.values).toMatchObject({ sessionId: 'session-1', workspaceId: 'workspace-1' })
    expect(draftOps({ ...parsed.values!, workspaceId: '' }, { ...DEFAULT_VALUES, sessionId: 'session-1', workspaceId: 'workspace-1' })).toEqual([
      { op: 'unset', path: ['workspaceId'] },
    ])
  })
})
