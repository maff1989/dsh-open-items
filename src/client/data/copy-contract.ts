/**
 * Copy/state bindings for the ratified Phase 0 UX contract.
 *
 * One module maps the contract's semantic names — sections, claims, actions,
 * states, keyboard, sort/reason labels and the scope line — to locale keys and
 * typed param helpers. Surfaces import this module instead of spelling their own
 * keys or strings, so a copy change has exactly one place to edit and a missing
 * translation is a compile error (`en`/`zh` are keyed by the same union).
 *
 * Additive contract: existing surfaces keep rendering their current keys. The
 * keys here are the ones the contract's own wording needs and the old copy does
 * not already have (see `PHASE-0` Appendix A–F); where the existing string is
 * already the ratified wording the mapping points at it rather than duplicating
 * it. No current copy is rewritten by importing this module.
 *
 * The claim matrix is deliberately literal: `applied`, `sent`, `recorded`,
 * `failed`, `awaiting`, `acknowledged` and `unknown` are separate statuses and
 * get separate strings. Nothing here upgrades a claim, and a surface must pass
 * the status it actually received.
 *
 * Scope note: the in-session card keeps its own `openItemsCard` namespace and
 * its bindings land with the Phase 5 card rewrite; that file is outside this
 * foundation wave's write scope. The page/inbox namespace is fully covered.
 *
 * @module dsh-open-items/client/data/copy-contract
 */
import type { InboxSort } from '../../shared/schema'
import type { PageTranslate } from '../format'
import type { OpenItemsKey } from '../locales'
import type { QueueReason } from '../derive/queue'
import type { ShowingFacts, ShowingFilter } from '../derive/queue'

/** Version of the ratified UX contract these bindings implement. */
export const UX_CONTRACT_VERSION = 1

/** The page's sections, in the contract's words. */
export type SectionName = 'needsYou' | 'review' | 'snoozed' | 'history'

/** One claim of the Phase 0 claim matrix. */
export type ClaimName =
  | 'sending'
  | 'applied'
  | 'sent'
  | 'recorded'
  | 'failed'
  | 'awaiting'
  | 'acknowledged'
  | 'unknown'

/** One action of the Phase 0 action/confirmation matrix. */
export type ActionName =
  | 'answer'
  | 'send'
  | 'sendResume'
  | 'allowOnce'
  | 'deny'
  | 'snooze'
  | 'wakeNow'
  | 'dismiss'
  | 'promote'
  | 'suppress'
  | 'reopen'
  | 'delete'
  | 'export'
  | 'retry'
  | 'undo'
  | 'clearFilters'
  | 'batchDismiss'
  | 'batchSnooze'
  | 'openSession'

/** One state a surface can be in (Phase 0 state matrix, page/panel subset). */
export type StateName =
  | 'loading'
  | 'empty'
  | 'filteredEmpty'
  | 'offline'
  | 'error'
  | 'skewProtocol'
  | 'skewDomain'
  | 'pending'
  | 'refreshing'
  | 'conflict'
  | 'answeredHere'
  | 'answeredElsewhere'
  | 'unavailable'
  | 'stale'

/** One keyboard action of the Phase 0 keyboard map. */
export type KeyboardAction =
  | 'next'
  | 'previous'
  | 'select'
  | 'clear'
  | 'send'
  | 'snooze'
  | 'dismiss'
  | 'sheet'

/** Optional filters named by the scope line. */
export type ScopeFilterName = 'search' | 'workspace' | 'session' | 'newSince'

/** Locale keys of every contract semantic, checked against the dictionary. */
export const CONTRACT_KEYS = {
  section: {
    needsYou: 'tabs.needsYou',
    review: 'contract.section.review',
    snoozed: 'tabs.snoozed',
    history: 'contract.section.history',
  },
  claim: {
    sending: 'delivery.sending',
    applied: 'contract.claim.applied',
    sent: 'contract.claim.sent',
    recorded: 'contract.claim.recorded',
    failed: 'contract.claim.failed',
    awaiting: 'contract.claim.awaiting',
    acknowledged: 'contract.claim.acknowledged',
    unknown: 'contract.claim.unknown',
  },
  action: {
    answer: 'answer.action.settle',
    send: 'answer.action.send',
    sendResume: 'answer.wake.confirm',
    allowOnce: 'answer.approval.allowTitle',
    deny: 'row.action.deny',
    snooze: 'detail.snooze',
    wakeNow: 'detail.snooze.wakeNow',
    dismiss: 'detail.dismiss',
    promote: 'candidate.action.promote',
    suppress: 'candidate.action.suppress',
    reopen: 'register.detail.reopen',
    delete: 'register.detail.delete',
    export: 'contract.action.export',
    retry: 'answer.retry',
    undo: 'inbox.undo',
    clearFilters: 'empty.filtered.clear',
    batchDismiss: 'contract.action.batchDismiss',
    batchSnooze: 'contract.action.batchSnooze',
    openSession: 'detail.openSession',
  },
  state: {
    loading: 'contract.state.loading',
    empty: 'contract.state.empty',
    filteredEmpty: 'empty.filtered.title',
    offline: 'banner.offline',
    error: 'banner.error',
    skewProtocol: 'banner.skew.protocol',
    skewDomain: 'banner.skew.domain',
    pending: 'delivery.sending',
    refreshing: 'a11y.refreshing',
    conflict: 'panel.delivery.conflict',
    answeredHere: 'contract.state.answeredHere',
    answeredElsewhere: 'panel.answeredElsewhere',
    unavailable: 'contract.state.unavailable',
    stale: 'detail.stale',
  },
  keyboard: {
    next: 'shortcut.next',
    previous: 'shortcut.previous',
    select: 'shortcut.select',
    clear: 'shortcut.clear',
    send: 'shortcut.send',
    snooze: 'shortcut.snooze',
    dismiss: 'shortcut.dismiss',
    sheet: 'contract.keyboard.sheet',
  },
  sort: {
    label: 'contract.sort.label',
    urgency: 'contract.sort.urgency',
    oldest: 'contract.sort.oldest',
    newest: 'contract.sort.newest',
  },
  reason: {
    blocking: 'contract.reason.blocking',
    /** Severity 1 is the contract's "Urgent"; 2/3 use the neutral severity copy. */
    severity: 'detail.urgent',
    /** `age` is composed with the elapsed-time helper, not a static string. */
    age: 'row.waiting',
    new: 'contract.reason.new',
  },
  scope: {
    showing: 'contract.scope.showing',
    line: 'contract.scope.line',
    search: 'contract.scope.filter.search',
    workspace: 'contract.scope.filter.workspace',
    session: 'contract.scope.filter.session',
    newSince: 'contract.scope.filter.newSince',
    newSinceChip: 'contract.newSince.chip',
  },
  searchScope: {
    all: 'contract.search.scope.all',
    loaded: 'contract.search.scope.loaded',
  },
} as const satisfies {
  section: Record<SectionName, OpenItemsKey>
  claim: Record<ClaimName, OpenItemsKey>
  action: Record<ActionName, OpenItemsKey>
  state: Record<StateName, OpenItemsKey>
  keyboard: Record<KeyboardAction, OpenItemsKey>
  sort: Record<'label' | InboxSort, OpenItemsKey>
  reason: Record<'blocking' | 'severity' | 'age' | 'new', OpenItemsKey>
  scope: Record<'showing' | 'line' | ScopeFilterName | 'newSinceChip', OpenItemsKey>
  searchScope: Record<'all' | 'loaded', OpenItemsKey>
}

/** Parameters of each claim's fixed gloss. */
export interface ClaimParameters {
  readonly sending: Record<string, never>
  readonly applied: Record<string, never>
  readonly sent: { readonly session: string }
  readonly recorded: { readonly session: string }
  readonly failed: { readonly reason: string }
  readonly awaiting: Record<string, never>
  readonly acknowledged: Record<string, never>
  readonly unknown: { readonly session: string }
}

/**
 * The localized text of one section name.
 * @param t - namespace-bound translator.
 * @param section - contract section.
 * @returns the section's label.
 */
export function sectionText(t: PageTranslate, section: SectionName): string {
  return t(CONTRACT_KEYS.section[section])
}

/**
 * The localized text of one claim, with the placeholder that claim requires.
 * @param t - namespace-bound translator.
 * @param claim - claim status the surface actually observed.
 * @returns the fixed gloss of that claim.
 */
export function claimText(t: PageTranslate, claim: 'sending' | 'applied' | 'awaiting' | 'acknowledged'): string
export function claimText(t: PageTranslate, claim: 'sent' | 'recorded' | 'unknown', params: { readonly session: string }): string
export function claimText(t: PageTranslate, claim: 'failed', params: { readonly reason: string }): string
export function claimText(
  t: PageTranslate,
  claim: ClaimName,
  params: Readonly<Record<string, string>> = {},
): string {
  return t(CONTRACT_KEYS.claim[claim], params)
}

/**
 * The localized label of one action.
 * @param t - namespace-bound translator.
 * @param action - contract action.
 * @returns the control label.
 */
export function actionText(t: PageTranslate, action: ActionName): string {
  return t(CONTRACT_KEYS.action[action])
}

/**
 * The localized line of one surface state.
 * @param t - namespace-bound translator.
 * @param state - state the surface is in.
 * @param params - placeholders that state's copy requires (offline time, error
 *   message, protocol version).
 * @returns the state's line.
 */
export function stateText(t: PageTranslate, state: 'offline', params: { readonly time: string }): string
export function stateText(t: PageTranslate, state: 'error', params: { readonly message: string }): string
export function stateText(t: PageTranslate, state: 'skewProtocol', params: { readonly protocol: string | number }): string
export function stateText(t: PageTranslate, state: 'skewDomain', params: { readonly domain: string | number }): string
export function stateText(t: PageTranslate, state: Exclude<StateName, 'offline' | 'error' | 'skewProtocol' | 'skewDomain'>): string
export function stateText(
  t: PageTranslate,
  state: StateName,
  params: Readonly<Record<string, string | number>> = {},
): string {
  return t(CONTRACT_KEYS.state[state], params)
}

/**
 * The localized name of one keyboard action.
 * @param t - namespace-bound translator.
 * @param action - keyboard action.
 * @returns the action's label.
 */
export function keyboardText(t: PageTranslate, action: KeyboardAction): string {
  return t(CONTRACT_KEYS.keyboard[action])
}

/** Platform-aware keycaps per action (`{primary}` is replaced at render). */
export const KEYBOARD_KEYCAPS: Readonly<Record<KeyboardAction, readonly string[]>> = {
  next: ['J'],
  previous: ['K'],
  select: ['↵'],
  clear: ['Esc'],
  send: ['{primary}', '↵'],
  snooze: ['S'],
  dismiss: ['D'],
  sheet: ['?'],
}

/**
 * The keycap labels of one action, with the platform's primary modifier.
 * @param action - keyboard action.
 * @param primary - `⌘` on macOS, `Ctrl` elsewhere (from the shortcuts seam).
 * @returns the keycaps in render order.
 */
export function keycapsOf(action: KeyboardAction, primary: string): readonly string[] {
  return KEYBOARD_KEYCAPS[action].map(keycap => (keycap === '{primary}' ? primary : keycap))
}

/**
 * The foot-of-list keyboard hint.
 * @param t - namespace-bound translator.
 * @param primary - platform primary modifier label.
 * @returns the hint sentence.
 */
export function keyboardHintText(t: PageTranslate, primary: string): string {
  return t('shortcut.hint', { primary })
}

/**
 * The localized name of one explicit sort.
 * @param t - namespace-bound translator.
 * @param sort - wire sort name.
 * @returns the sort control's option label.
 */
export function sortText(t: PageTranslate, sort: InboxSort): string {
  return t(CONTRACT_KEYS.sort[sort])
}

/**
 * The label of the sort control itself.
 * @param t - namespace-bound translator.
 * @returns "Sort".
 */
export function sortLabelText(t: PageTranslate): string {
  return t(CONTRACT_KEYS.sort.label)
}

/**
 * The localized "why this row" phrase.
 *
 * `age` is relative, so it is composed at render time from the same elapsed-time
 * formatter as the row's waiting label. The formatter is injected instead of
 * importing `../format` here: that module is the UI-primitive boundary, and this
 * copy module stays importable by pure data tests. Surfaces pass
 * `elapsedLabel` from `../format`.
 * @param t - namespace-bound translator.
 * @param reason - one derived queue reason.
 * @param context - current epoch ms and the elapsed-time formatter.
 * @returns the phrase to render.
 */
export function reasonText(
  t: PageTranslate,
  reason: QueueReason,
  context: ReasonTextContext,
): string {
  switch (reason.kind) {
    case 'blocking':
      return t(CONTRACT_KEYS.reason.blocking)
    case 'severity':
      return reason.value === undefined || reason.value === 1
        ? t(CONTRACT_KEYS.reason.severity)
        : t('detail.severity', { severity: reason.value })
    case 'age':
      return t(CONTRACT_KEYS.reason.age, {
        time: context.elapsed(reason.value ?? context.now, context.now),
      })
    case 'new':
      return t(CONTRACT_KEYS.reason.new)
  }
}

/** Render context of {@link reasonText}. */
export interface ReasonTextContext {
  /** Current epoch ms (the `age` reference). */
  readonly now: number
  /** Elapsed formatter, normally `elapsedLabel` from `../format`. */
  readonly elapsed: (at: number, now: number) => string
}

/** The localized fragment of one active scope filter. */
export function scopeFilterText(t: PageTranslate, filter: ShowingFilter): string {
  switch (filter.kind) {
    case 'search':
      return t(CONTRACT_KEYS.scope.search, { text: filter.value })
    case 'workspace':
      return t(CONTRACT_KEYS.scope.workspace, { title: filter.title ?? filter.key })
    case 'session':
      return t(CONTRACT_KEYS.scope.session, { title: filter.title ?? filter.sessionId })
    case 'newSince':
      return t(CONTRACT_KEYS.scope.newSince)
  }
}

/**
 * The "showing X of Y — filtered by …" line of one view.
 *
 * When nothing is narrowed it still states the window (`Showing 12 of 12`), so
 * a narrowed page always has an honest baseline to compare against and no page
 * claims to show "all" items it has not loaded.
 * @param t - namespace-bound translator.
 * @param facts - derived scope facts.
 * @returns the one-line scope statement.
 */
export function scopeText(t: PageTranslate, facts: ShowingFacts): string {
  if (!facts.narrowed) {
    return t(CONTRACT_KEYS.scope.showing, { shown: facts.shown, total: facts.total })
  }
  const filters = facts.filters.map(filter => scopeFilterText(t, filter)).join(' · ')
  return t(CONTRACT_KEYS.scope.line, { shown: facts.shown, total: facts.total, filters })
}

/**
 * The label of the new-since chip.
 * @param t - namespace-bound translator.
 * @returns "New since last visit".
 */
export function newSinceChipText(t: PageTranslate): string {
  return t(CONTRACT_KEYS.scope.newSinceChip)
}

/**
 * The honest search-scope line for the Host capability.
 *
 * When whole-population search is not advertised, the copy says the search
 * covers loaded items only. There is deliberately no variant that lets a client
 * claim a whole-population search it cannot prove.
 * @param t - namespace-bound translator.
 * @param wholePopulation - whether the Host advertises `canSearch`.
 * @returns the scope sentence.
 */
export function searchScopeText(t: PageTranslate, wholePopulation: boolean): string {
  return wholePopulation
    ? t(CONTRACT_KEYS.searchScope.all)
    : t(CONTRACT_KEYS.searchScope.loaded)
}
