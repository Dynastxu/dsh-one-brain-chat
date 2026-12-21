/** Browser half: OneBot settings page over the Host plugin's volatile Config fields. */

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import {
  DEFAULT_VALUES,
  RESET_OPERATIONS,
  SETTINGS_FIELDS,
  defaultDraft,
  draftFrom,
  draftOps,
  parseDraft,
  type ConfigPathOp,
  type Draft,
  type DraftErrorKey,
  type OneBotSettings,
  type SettingsField,
} from './draft.ts'
import type { MessageWakeMode, PokeWakeMode, RateLimitMode } from '../defaults.ts'
import { en, NS, zh, type CopyKey, type Translate } from './locales.ts'
import { CSS, STYLE_MARKER } from './styles.ts'

const SAVED_NOTICE_MS = 2500

interface SelectOption<T extends string> {
  readonly value: T
  readonly label: CopyKey
}

const POKE_WAKE_OPTIONS: readonly SelectOption<PokeWakeMode>[] = [
  { value: 'never', label: 'pokeWakeNever' },
  { value: 'any', label: 'pokeWakeAny' },
  { value: 'self-only', label: 'pokeWakeSelfOnly' },
]

const MESSAGE_WAKE_OPTIONS: readonly SelectOption<MessageWakeMode>[] = [
  { value: 'all', label: 'messageWakeAll' },
  { value: 'mention-only', label: 'messageWakeMentionOnly' },
  { value: 'mention-window', label: 'messageWakeMentionWindow' },
]

const RATE_LIMIT_MODE_OPTIONS: readonly SelectOption<RateLimitMode>[] = [
  { value: 'queue', label: 'rateLimitModeQueue' },
  { value: 'error', label: 'rateLimitModeError' },
]

interface ConfigFormSnapshot<T> {
  readonly status: 'loading' | 'ready' | 'unavailable'
  readonly value: T | undefined
  readonly writable: boolean
}

interface ConfigForm<T> {
  getSnapshot(): ConfigFormSnapshot<T>
  subscribe(listener: () => void): () => void
  mutate(ops: readonly ConfigPathOp[]): Promise<boolean>
}

interface ConfigFormsService {
  get<T>(namespace: string): ConfigForm<T>
  whileServed(namespaces: readonly string[], register: (served: ReadonlySet<string>) => () => void): () => void
}

interface LocaleService {
  register(namespace: string, dictionaries: { zh: typeof zh; en: typeof zh }): () => void
  bind(namespace: string): Translate
}

interface SlotsService {
  inject(name: string, register: () => () => void): () => void
  register(definition: {
    readonly name: 'settings.section'
    readonly id: string
    readonly order: number
    readonly label: () => string
    readonly locale: string
    readonly inject: () => { readonly form: ConfigForm<OneBotSettings> }
  }, component: (props: SettingsSectionProps) => ReactNode): () => void
}

interface WorkspaceView {
  readonly workspaceId: string
  readonly title: string
  readonly path: string
}

interface WorkspacesSnapshot {
  readonly items: readonly WorkspaceView[]
}

interface WorkspacesService {
  readonly list: {
    getSnapshot(): WorkspacesSnapshot
    subscribe(listener: () => void): () => void
  }
}

interface SettingsSectionProps {
  readonly t: Translate
  readonly form: ConfigForm<OneBotSettings>
  readonly workspaces: WorkspacesService
}

function FieldRow({ label, hint, error, children }: {
  readonly label: string
  readonly hint: string
  readonly error?: string | undefined
  readonly children: ReactNode
}): ReactNode {
  return (
    <div className="obc-row">
      <div className="obc-row-text">
        <span className="obc-row-title">{label}</span>
        <span className="obc-row-desc">{hint}</span>
      </div>
      <div className="obc-row-control">
        {children}
        {error === undefined ? null : <span className="obc-error" role="alert">{error}</span>}
      </div>
    </div>
  )
}

function SettingsSection({ t, form, workspaces }: SettingsSectionProps): ReactNode {
  const snapshot = useSyncExternalStore(
    listener => form.subscribe(listener),
    () => form.getSnapshot(),
  )
  const workspaceSnapshot = useSyncExternalStore(
    listener => workspaces.list.subscribe(listener),
    () => workspaces.list.getSnapshot(),
  )
  const [draft, setDraft] = useState<Draft>(() => draftFrom(snapshot.value))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ readonly kind: 'ok' | 'error'; readonly text: string } | null>(null)

  useEffect(() => {
    if (!dirty) setDraft(draftFrom(snapshot.value))
  }, [snapshot.value, dirty])

  useEffect(() => {
    if (message === null || message.kind !== 'ok') return
    const timer = setTimeout(() => { setMessage(null) }, SAVED_NOTICE_MS)
    return () => { clearTimeout(timer) }
  }, [message])

  const parsed = parseDraft(draft)
  const ops = parsed.values === undefined ? [] : draftOps(parsed.values, snapshot.value)
  const editable = snapshot.status === 'ready' && snapshot.writable
  const savingOrBusy = saving || !editable
  const hasErrors = Object.keys(parsed.errors).length > 0
  const canSave = editable && !saving && !hasErrors && ops.length > 0
  const errors = parsed.errors
  const errorText = (field: SettingsField, key: DraftErrorKey | undefined): string | undefined =>
    key === undefined ? undefined : t(key)
  const mentionWindowDisabled = parsed.values?.messageWake !== 'mention-window'
    && draft.messageWake.trim() !== 'mention-window'
  const rateLimitDisabled = parsed.values?.rateLimitSeconds === 0
    || draft.rateLimitSeconds.trim() === '0'
  const actionDelayDisabled = parsed.values?.actionDelaySeconds === 0
    || draft.actionDelaySeconds.trim() === '0'

  const update = (field: SettingsField, value: string): void => {
    setDraft(current => ({ ...current, [field]: value }))
    setDirty(true)
    setMessage(null)
  }

  const save = async (): Promise<void> => {
    if (!editable || saving) return
    if (!parsed.values) {
      const first = SETTINGS_FIELDS.map(field => errors[field]).find((key): key is DraftErrorKey => key !== undefined)
      setMessage({ kind: 'error', text: t(first ?? 'saveFailed') })
      return
    }
    if (ops.length === 0) {
      setDirty(false)
      setDraft(draftFrom(parsed.values))
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      if (!(await form.mutate(ops))) {
        setMessage({ kind: 'error', text: t('saveFailed') })
        return
      }
      setDraft(draftFrom(parsed.values))
      setDirty(false)
      setMessage({ kind: 'ok', text: t('saved') })
    } catch {
      setMessage({ kind: 'error', text: t('saveFailed') })
    } finally {
      setSaving(false)
    }
  }

  const reset = async (): Promise<void> => {
    if (!editable || saving) return
    setSaving(true)
    setMessage(null)
    try {
      if (!(await form.mutate(RESET_OPERATIONS))) {
        setMessage({ kind: 'error', text: t('resetFailed') })
        return
      }
      setDraft(defaultDraft())
      setDirty(false)
      setMessage({ kind: 'ok', text: t('resetDone') })
    } catch {
      setMessage({ kind: 'error', text: t('resetFailed') })
    } finally {
      setSaving(false)
    }
  }

  if (snapshot.status === 'loading') {
    return <p className="obc-loading" role="status">{t('loading')}</p>
  }
  if (snapshot.status === 'unavailable') {
    return <p className="obc-status obc-status-error" role="alert">{t('unavailable')}</p>
  }

  return (
    <div className="obc-settings">
      <div className="obc-intro">
        <h2 className="obc-title">{t('introTitle')}</h2>
        <p className="obc-subtitle">{t('intro')}</p>
      </div>
      {!snapshot.writable ? <p className="obc-status obc-status-error" role="alert">{t('readonly')}</p> : null}

      <section className="obc-card" aria-label={t('connection')}>
        <h3 className="obc-card-title">{t('connection')}</h3>
        <div className="obc-rows">
          <FieldRow label={t('wsUrl')} hint={t('wsUrlHint')} error={errorText('wsUrl', errors.wsUrl)}>
            <input
              className="obc-input"
              type="text"
              inputMode="url"
              spellCheck={false}
              aria-label={t('wsUrl')}
              aria-invalid={errors.wsUrl !== undefined}
              placeholder={DEFAULT_VALUES.wsUrl}
              value={draft.wsUrl}
              disabled={!editable || saving}
              onChange={event => { update('wsUrl', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('accessToken')} hint={t('accessTokenHint')}>
            <input
              className="obc-input"
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-label={t('accessToken')}
              value={draft.accessToken}
              disabled={!editable || saving}
              onChange={event => { update('accessToken', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('reconnectMs')} hint={t('reconnectMsHint')} error={errorText('reconnectMs', errors.reconnectMs)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('reconnectMs')}
              aria-invalid={errors.reconnectMs !== undefined}
              value={draft.reconnectMs}
              disabled={!editable || saving}
              onChange={event => { update('reconnectMs', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('requestTimeoutMs')} hint={t('requestTimeoutMsHint')} error={errorText('requestTimeoutMs', errors.requestTimeoutMs)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('requestTimeoutMs')}
              aria-invalid={errors.requestTimeoutMs !== undefined}
              value={draft.requestTimeoutMs}
              disabled={!editable || saving}
              onChange={event => { update('requestTimeoutMs', event.currentTarget.value) }}
            />
          </FieldRow>
        </div>
      </section>

      <section className="obc-card" aria-label={t('behavior')}>
        <h3 className="obc-card-title">{t('behavior')}</h3>
        <div className="obc-rows">
          <FieldRow label={t('notifyDebounceMs')} hint={t('notifyDebounceMsHint')} error={errorText('notifyDebounceMs', errors.notifyDebounceMs)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('notifyDebounceMs')}
              aria-invalid={errors.notifyDebounceMs !== undefined}
              value={draft.notifyDebounceMs}
              disabled={!editable || saving}
              onChange={event => { update('notifyDebounceMs', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('maxSleepSeconds')} hint={t('maxSleepSecondsHint')} error={errorText('maxSleepSeconds', errors.maxSleepSeconds)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('maxSleepSeconds')}
              aria-invalid={errors.maxSleepSeconds !== undefined}
              value={draft.maxSleepSeconds}
              disabled={!editable || saving}
              onChange={event => { update('maxSleepSeconds', event.currentTarget.value) }}
            />
          </FieldRow>
        </div>
      </section>

      <section className="obc-card" aria-label={t('whitelist')}>
        <h3 className="obc-card-title">{t('whitelist')}</h3>
        <div className="obc-rows">
          <FieldRow label={t('allowedGroups')} hint={t('allowedGroupsHint')} error={errorText('allowedGroups', errors.allowedGroups)}>
            <textarea
              className="obc-textarea"
              rows={3}
              spellCheck={false}
              aria-label={t('allowedGroups')}
              aria-invalid={errors.allowedGroups !== undefined}
              value={draft.allowedGroups}
              disabled={!editable || saving}
              onChange={event => { update('allowedGroups', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('allowedUsers')} hint={t('allowedUsersHint')} error={errorText('allowedUsers', errors.allowedUsers)}>
            <textarea
              className="obc-textarea"
              rows={3}
              spellCheck={false}
              aria-label={t('allowedUsers')}
              aria-invalid={errors.allowedUsers !== undefined}
              value={draft.allowedUsers}
              disabled={!editable || saving}
              onChange={event => { update('allowedUsers', event.currentTarget.value) }}
            />
          </FieldRow>
        </div>
      </section>

      <section className="obc-card" aria-label={t('wakePolicy')}>
        <h3 className="obc-card-title">{t('wakePolicy')}</h3>
        <div className="obc-rows">
          <FieldRow label={t('pokeWake')} hint={t('pokeWakeHint')} error={errorText('pokeWake', errors.pokeWake)}>
            <select
              className="obc-input obc-select"
              aria-label={t('pokeWake')}
              aria-invalid={errors.pokeWake !== undefined}
              value={draft.pokeWake}
              disabled={!editable || saving}
              onChange={event => { update('pokeWake', event.currentTarget.value) }}
            >
              {POKE_WAKE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{t(option.label)}</option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label={t('messageWake')} hint={t('messageWakeHint')} error={errorText('messageWake', errors.messageWake)}>
            <select
              className="obc-input obc-select"
              aria-label={t('messageWake')}
              aria-invalid={errors.messageWake !== undefined}
              value={draft.messageWake}
              disabled={!editable || saving}
              onChange={event => { update('messageWake', event.currentTarget.value) }}
            >
              {MESSAGE_WAKE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{t(option.label)}</option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label={t('mentionWindowSeconds')} hint={t('mentionWindowSecondsHint')} error={errorText('mentionWindowSeconds', errors.mentionWindowSeconds)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('mentionWindowSeconds')}
              aria-invalid={errors.mentionWindowSeconds !== undefined}
              value={draft.mentionWindowSeconds}
              disabled={!editable || saving || mentionWindowDisabled}
              onChange={event => { update('mentionWindowSeconds', event.currentTarget.value) }}
            />
          </FieldRow>
        </div>
        <p className="obc-binding-note">{t('wakeNote')}</p>
      </section>

      <section className="obc-card" aria-label={t('rateLimit')}>
        <h3 className="obc-card-title">{t('rateLimit')}</h3>
        <div className="obc-rows">
          <FieldRow label={t('rateLimitSeconds')} hint={t('rateLimitSecondsHint')} error={errorText('rateLimitSeconds', errors.rateLimitSeconds)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('rateLimitSeconds')}
              aria-invalid={errors.rateLimitSeconds !== undefined}
              value={draft.rateLimitSeconds}
              disabled={!editable || saving}
              onChange={event => { update('rateLimitSeconds', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('rateLimitMode')} hint={t('rateLimitModeHint')} error={errorText('rateLimitMode', errors.rateLimitMode)}>
            <select
              className="obc-input obc-select"
              aria-label={t('rateLimitMode')}
              aria-invalid={errors.rateLimitMode !== undefined}
              value={draft.rateLimitMode}
              disabled={!editable || saving || rateLimitDisabled}
              onChange={event => { update('rateLimitMode', event.currentTarget.value) }}
            >
              {RATE_LIMIT_MODE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{t(option.label)}</option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label={t('actionDelaySeconds')} hint={t('actionDelaySecondsHint')} error={errorText('actionDelaySeconds', errors.actionDelaySeconds)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('actionDelaySeconds')}
              aria-invalid={errors.actionDelaySeconds !== undefined}
              value={draft.actionDelaySeconds}
              disabled={!editable || saving}
              onChange={event => { update('actionDelaySeconds', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('actionDelayJitterMs')} hint={t('actionDelayJitterMsHint')} error={errorText('actionDelayJitterMs', errors.actionDelayJitterMs)}>
            <input
              className="obc-input"
              type="text"
              inputMode="numeric"
              aria-label={t('actionDelayJitterMs')}
              aria-invalid={errors.actionDelayJitterMs !== undefined}
              value={draft.actionDelayJitterMs}
              disabled={!editable || saving || actionDelayDisabled}
              onChange={event => { update('actionDelayJitterMs', event.currentTarget.value) }}
            />
          </FieldRow>
        </div>
      </section>

      <section className="obc-card" aria-label={t('session')}>
        <h3 className="obc-card-title">{t('session')}</h3>
        <div className="obc-rows">
          <FieldRow label={t('sessionId')} hint={t('sessionIdHint')}>
            <input
              className="obc-input"
              type="text"
              spellCheck={false}
              aria-label={t('sessionId')}
              value={draft.sessionId}
              disabled={!editable || saving}
              onChange={event => { update('sessionId', event.currentTarget.value) }}
            />
          </FieldRow>
          <FieldRow label={t('workspaceId')} hint={t('workspaceIdHint')}>
            <select
              className="obc-input obc-select"
              aria-label={t('workspaceId')}
              value={draft.workspaceId}
              disabled={!editable || saving}
              onChange={event => { update('workspaceId', event.currentTarget.value) }}
            >
              <option value="">{t('workspaceAutoOption')}</option>
              {workspaceSnapshot.items.map(workspace => (
                <option key={workspace.workspaceId} value={workspace.workspaceId}>
                  {workspaceOptionLabel(workspace, t('workspaceDefaultName'))}
                </option>
              ))}
              {draft.workspaceId.length > 0 && !workspaceSnapshot.items.some(workspace => workspace.workspaceId === draft.workspaceId)
                ? <option value={draft.workspaceId}>{t('workspaceMissingOption')} · {draft.workspaceId}</option>
                : null}
            </select>
          </FieldRow>
        </div>
        <p className="obc-binding-note">{t('bindingNote')}</p>
      </section>

      <div className="obc-actions">
        <span
          className={`obc-message${message === null ? '' : message.kind === 'ok' ? ' obc-message-ok' : ' obc-message-error'}`}
          role={message?.kind === 'error' ? 'alert' : 'status'}
        >
          {message?.text ?? ''}
        </span>
        <div className="obc-actions-buttons">
          <button
            className="obc-button"
            type="button"
            disabled={savingOrBusy}
            onClick={() => { void reset() }}
          >
            {t('reset')}
          </button>
          <button
            className="obc-button obc-button-primary"
            type="button"
            disabled={!canSave}
            onClick={() => { void save() }}
          >
            {saving ? t('saving') : t('save')}
          </button>
        </div>
      </div>
      <p className="obc-note">{t('note')} {t('tokenNote')}</p>
    </div>
  )
}

/** Required browser services. */
function workspaceOptionLabel(workspace: WorkspaceView, defaultWorkspaceName: string): string {
  const title = workspace.title === 'default-workspace'
    ? defaultWorkspaceName
    : workspace.title.length > 0 ? workspace.title : workspace.path
  return `${title} — ${workspace.path}`
}

export const inject = ['slots', 'locale', 'configForms', 'workspaces']

/**
 * Register the OneBot dictionaries, scoped styles, and Settings page.
 * @param ctx Browser plugin context.
 */
export function apply(ctx: Context): void {
  const slots = ctx.get('slots') as SlotsService | undefined
  const locale = ctx.get('locale') as LocaleService | undefined
  const configForms = ctx.get('configForms') as ConfigFormsService | undefined
  const workspaces = ctx.get('workspaces') as WorkspacesService | undefined
  if (slots === undefined || locale === undefined || configForms === undefined || workspaces === undefined) return

  ctx.effect(() => locale.register(NS, { zh, en }), 'one-brain-chat: dictionaries')
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.plugin = STYLE_MARKER
    style.textContent = CSS
    document.head.appendChild(style)
    return () => { style.remove() }
  }, 'one-brain-chat: settings styles')
  const t = locale.bind(NS)
  const form = configForms.get<OneBotSettings>(NS)
  ctx.effect(() => configForms.whileServed([NS], () => slots.inject('settings.section', () => slots.register({
    name: 'settings.section',
    id: 'one-brain-chat',
    order: 130,
    label: () => t('title'),
    locale: NS,
    inject: () => ({ form, workspaces }),
  }, SettingsSection))), 'one-brain-chat: settings page')
}
