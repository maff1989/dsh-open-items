// @vitest-environment jsdom
/**
 * The Phase 4 page at the component level: the urgency-first queue, the three
 * sections, the one filter band, the triage loop, bulk triage and the state
 * matrix.
 *
 * The fakes are intentionally local and copied from the legacy page suite's
 * pattern (an observable inbox source, a real page store and hand-written
 * injected seams) rather than imported, so this suite keeps working when the old
 * page is deleted.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('./primitives-mock'))
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore } from 'react'

import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'

import { QueuePageV2 } from '../../src/client/ui/page-v2'
import type { InboxPageInjected, InboxPageProps, SnoozeOptions } from '../../src/client/ui/page-contract'
import { answerNotices } from '../../src/client/ui/answer/notices'
import { createAnswerSignalStore } from '../../src/client/data/answer-signal'
import { createFeatureFlags } from '../../src/client/data/flags'
import { createDiagnostics } from '../../src/client/data/diagnostics'
import { createPageStore } from '../../src/client/data/page-store'
import type { InboxState } from '../../src/client/data/inbox-store'
import type { AnswerPlan, SettleController } from '../../src/client/data/settle'
import type { CandidateActions, CandidateResult } from '../../src/client/data/candidate-actions'
import {
  decayReasonKindOf,
  hiddenSiblingItemIdsOf,
  reviewNodesOf,
  siblingKeysByItemIdOf,
  snoozeCountOf,
} from '../../src/client/ui/page-v2/review'
import type {
  CandidateExpiryReport,
  HelloValue,
  OpenItemsCapabilities,
  ReplyValue,
} from '../../src/shared/protocol'
import type { InboxSnapshot, OpenItemRecord } from '../../src/shared/schema'
import { makeItem, makeSessionRow, makeSnapshot, makeWorkspaceRow } from './fixtures'
import { t } from './components/test-translate'

afterEach(() => {
  const notice = answerNotices.getSnapshot()
  if (notice !== undefined) answerNotices.dismiss(notice.id)
  cleanup()
})

/** Hand-writable inbox source so each case states exactly one load state. */
class FakeInbox {
  private state: InboxState
  private readonly listeners = new Set<() => void>()
  constructor(state: InboxState) {
    this.state = state
  }
  readonly source: ObservableSnapshot<InboxState> = {
    getSnapshot: () => this.state,
    subscribe: (listener: () => void) => {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }
  set(state: InboxState): void {
    this.state = state
    for (const listener of [...this.listeners]) listener()
  }
}

/** State for a ready snapshot; counts are recomputed by the fixture. */
function readyState(snapshot: InboxSnapshot, patch: Partial<InboxState> = {}): InboxState {
  return {
    status: 'ready',
    snapshot,
    hello: undefined,
    error: undefined,
    offline: false,
    lastReadAt: 4_000,
    refreshing: false,
    ...patch,
  }
}

/** Render the page over one fake inbox and one page store. */
function renderPage(
  inbox: FakeInbox,
  page = createPageStore(),
  extra: Partial<InboxPageInjected> = {},
): ReturnType<typeof render> {
  /** The registration's `hooks` compartment, bound for the test. */
  function useSnap<S>(selector: (state: InboxState) => S): S {
    return useSyncExternalStore(inbox.source.subscribe, () => selector(inbox.source.getSnapshot()))
  }
  const initial = inbox.source.getSnapshot()
  if (initial.snapshot !== undefined && initial.readKey === undefined) {
    inbox.set({ ...initial, readKey: page.getSnapshot().filters.tab })
  }
  const props = { t, page, refresh: vi.fn(), useSnap, ...extra } as unknown as InboxPageProps
  return render(<QueuePageV2 {...props} />)
}

/** One section-strip tab by its visible label; its name may carry the count. */
function sectionTab(name: string): HTMLElement {
  return screen.getByRole('tab', { name: new RegExp(name, 'u') })
}

/** Complete the pending section read for one tab. */
function markRead(inbox: FakeInbox, tab: string): void {
  inbox.set({ ...inbox.source.getSnapshot(), readKey: tab })
}

/** Counts record with an explicit needs-you count (the fixture derives 0/1 oddly). */
function countsOf(overrides: Partial<InboxSnapshot['counts']> = {}): InboxSnapshot['counts'] {
  return {
    needsYou: 0,
    candidates: 0,
    awaiting: 0,
    snoozed: 0,
    resolved: 0,
    newSinceLastVisit: 0,
    earlierRecordsPruned: false,
    ...overrides,
  }
}

/** A capability probe at the shipped protocol/domain versions. */
function helloWith(capabilities: Partial<OpenItemsCapabilities> = {}): HelloValue {
  return {
    protocol: 1,
    domainVersion: 1,
    schemaVersion: 3,
    installId: 'test-install',
    capabilities: {
      canSettleClient: false,
      canHostSettle: false,
      canDeliver: true,
      canRegister: true,
      hasContextLine: false,
      ...capabilities,
    },
    counts: { needsYou: 0, candidates: 0, awaiting: 0 },
    earlierRecordsPruned: false,
  }
}

/** A settle plan: the action answers in place and costs no turn. */
const settlePlan: AnswerPlan = { track: 'client-settle', settles: true, steers: false, requiresWakeConfirmation: false }

/** A message plan: the action sends and would resume an idle session. */
const messagePlan: AnswerPlan = { track: 'message', settles: false, steers: false, requiresWakeConfirmation: true }

/** Route reply stub. */
const reply = {} as ReplyValue

/** One recorded controller call. */
interface AnswerCall {
  readonly itemId: string
  readonly payload: unknown
  readonly options: { readonly confirmedWake?: boolean; readonly deliveryId?: string } | undefined
}

/** One settle controller double that records what the page asked it to do. */
function fakeSettle(overrides: Partial<SettleController> = {}): { readonly settle: SettleController; readonly answers: AnswerCall[] } {
  const answers: AnswerCall[] = []
  const settle: SettleController = {
    capabilities: () => ({ clientSettle: false, hostSettle: false, message: true }),
    routeFor: () => 'message',
    planFor: () => settlePlan,
    canAnswer: () => true,
    canDecideApproval: () => true,
    answer: async (item, payload, options) => {
      answers.push({ itemId: item.id, payload, options })
      return { kind: 'refused', code: 'conflict', message: 'stale item', deliveryId: 'test-delivery' }
    },
    ...overrides,
  }
  return { settle, answers }
}

/** Candidate seam double; promote/suppress succeed unless overridden. */
function fakeCandidates(options: {
  readonly promote?: (item: OpenItemRecord) => Promise<CandidateResult>
  readonly suppress?: (item: OpenItemRecord) => Promise<CandidateResult>
} = {}): CandidateActions {
  return {
    promote: options.promote ?? (async () => ({ ok: true } as const)),
    suppress: options.suppress ?? (async () => ({ ok: true } as const)),
    promoteMany: async targets => ({ confirmed: targets.length, failed: 0, failures: [] }),
    suppressMany: async targets => ({ confirmed: targets.length, failed: 0, failures: [] }),
  }
}

/** A question with two exclusive choices. */
function questionItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    id: 'question-1',
    kind: 'question',
    title: 'Ship before Friday?',
    reply: { controls: ['option'], options: ['Yes', 'No'], freeText: false, requiresConfirm: false },
    ...overrides,
  })
}

/** An authored approval (no live card): the decision travels as a session message. */
function approvalItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    id: 'approval-1',
    kind: 'approval',
    title: 'Approve the release?',
    detectedBy: ['tool'],
    dedupeKey: 'authored|approval|session-1|raise-1',
    source: { sessionId: 'session-1', sessionTitle: 'Mock query builder', turn: 4 },
    reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
    ...overrides,
  })
}

/** One live prose candidate (the end-of-turn check's shape). */
function candidateItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    id: 'candidate-1',
    tier: 'candidate',
    severity: 3,
    title: 'Update the docs',
    quote: 'Maybe we should also update the docs?',
    detectedBy: ['regex-gate'],
    source: { sessionId: 'session-1', sessionTitle: 'Docs review', turn: 4 },
    ...overrides,
  })
}

/** The one sibling set of a test list, by session/turn/detector. */
function siblingCandidates(): OpenItemRecord[] {
  return [
    candidateItem({ id: 'ask-1', title: 'Update the docs', firstSeenAt: 1_000 }),
    candidateItem({ id: 'ask-2', title: 'Add a changelog note', firstSeenAt: 2_000 }),
    candidateItem({ id: 'ask-3', title: 'Fix the typo', firstSeenAt: 3_000 }),
    // Same Session, another turn: a lone suggestion, never folded in.
    candidateItem({
      id: 'solo-turn',
      title: 'Solo ask from turn five',
      firstSeenAt: 4_000,
      source: { sessionId: 'session-1', sessionTitle: 'Docs review', turn: 5 },
    }),
    // Same turn and detector, another Session: never collapsed across Sessions.
    candidateItem({
      id: 'other-session',
      title: 'Other session ask',
      firstSeenAt: 5_000,
      source: { sessionId: 'session-2', sessionTitle: 'Other review', turn: 4 },
    }),
  ]
}

/** The group disclosure button of one test page. */
function groupToggle(name: string | RegExp): HTMLElement {
  return screen.getByRole('button', { name })
}

/** Install a ResizeObserver that reports one fixed page width. */
function installWidth(width: number): () => void {
  const original = (globalThis as { ResizeObserver?: unknown }).ResizeObserver
  class FakeResizeObserver {
    private readonly callback: (entries: { contentRect: { width: number } }[]) => void
    constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
      this.callback = callback
    }
    observe(): void {
      this.callback([{ contentRect: { width } }])
    }
    disconnect(): void {
      // no-op
    }
  }
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver
  return () => {
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = original
  }
}

/** The row-selection button of one record. */
function rowSelect(title: string): HTMLElement {
  return screen.getByRole('button', { name: t('a11y.selectItem', { title }) })
}

/** Titles of the rendered queue rows, in render order. */
function renderedRowTitles(): string[] {
  return [...document.querySelectorAll<HTMLElement>('.dsh-oi-qrow[data-item-id]')].map((row) => {
    const title = row.querySelector('.dsh-oi-qrowTitle')
    return title?.textContent ?? ''
  })
}

describe('queue ordering (D1)', () => {
  it('orders blocking first, then severity, then longest waiting, and states why', () => {
    const items = [
      makeItem({ id: 'old-normal', title: 'Older normal', severity: 2, firstSeenAt: 1_000, blocking: false, source: { sessionId: 'session-1', sessionTitle: 'One session' } }),
      makeItem({ id: 'blocking', title: 'Blocking approval', severity: 2, firstSeenAt: 3_000, blocking: true, source: { sessionId: 'session-1', sessionTitle: 'One session' } }),
      makeItem({ id: 'urgent', title: 'Urgent question', severity: 1, firstSeenAt: 2_000, blocking: false, source: { sessionId: 'session-1', sessionTitle: 'One session' } }),
    ]
    renderPage(new FakeInbox(readyState(makeSnapshot(items))))

    expect(renderedRowTitles()).toEqual(['Blocking approval', 'Urgent question', 'Older normal'])
    // The row states the ranking fact in words, never colour alone.
    expect(screen.getAllByText(t('contract.reason.blocking')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(t('detail.urgent')).length).toBeGreaterThan(0)
  })

  it('ranks a blocking item from an older session above a newer non-urgent item, and groups only on request', () => {
    const older = makeItem({
      id: 'older-blocking',
      title: 'Older blocking approval',
      blocking: true,
      severity: 2,
      firstSeenAt: 1_000,
      updatedAt: 1_000,
      source: { sessionId: 'session-old', sessionTitle: 'Older session' },
    })
    const newer = makeItem({
      id: 'newer-quiet',
      title: 'Newer quiet decision',
      blocking: false,
      severity: 2,
      firstSeenAt: 4_000,
      updatedAt: 9_000,
      source: { sessionId: 'session-new', sessionTitle: 'Newer session' },
    })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(makeSnapshot([newer, older]))), page)

    // The default is one flat queue ordered by urgency across sessions: the
    // older session's blocking item leads although the other session is newer
    // (a group-recency-first render would have put the newer session on top).
    expect(page.getSnapshot().filters.groupBy).toBe('none')
    expect(document.querySelector('.dsh-oi-v2group')).toBeNull()
    expect(renderedRowTitles()).toEqual(['Older blocking approval', 'Newer quiet decision'])
    // Counts are the Host's global numbers and grouping never moves them.
    expect(screen.getByText(t('page.count.needsYou.other', { count: 2 }))).toBeTruthy()

    // Session is a reader choice: groups appear and stay ordered as today
    // (newest activity first), with each group's rows in the same page order.
    fireEvent.click(screen.getByRole('button', {
      name: `${t('controls.groupBy')}: ${t('controls.groupBy.none')}`,
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('controls.groupBy.session') }))
    expect(page.getSnapshot().filters.groupBy).toBe('session')
    expect([...document.querySelectorAll<HTMLElement>('.dsh-oi-v2group')]
      .map(group => group.getAttribute('aria-label')))
      .toEqual(['Newer session', 'Older session'])
    expect(renderedRowTitles()).toEqual(['Newer quiet decision', 'Older blocking approval'])
    expect(screen.getByText(t('page.count.needsYou.other', { count: 2 }))).toBeTruthy()
  })

  it('auto-advances into the next flat row across sessions', async () => {
    const older = questionItem({
      id: 'older-question',
      title: 'Older session question',
      blocking: true,
      firstSeenAt: 1_000,
      updatedAt: 1_000,
      source: { sessionId: 'session-old', sessionTitle: 'Older session' },
    })
    const newer = makeItem({
      id: 'newer-item',
      title: 'Newer session item',
      firstSeenAt: 4_000,
      updatedAt: 9_000,
      source: { sessionId: 'session-new', sessionTitle: 'Newer session' },
    })
    const { settle } = fakeSettle({
      answer: async () => ({ kind: 'settled', reply, deliveryId: 'flat-delivery' }),
    })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(makeSnapshot([newer, older]))), page, {
      settle,
      refresh: vi.fn(),
    })

    fireEvent.click(rowSelect('Older session question'))
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))

    // The next row in the flat order, even though it belongs to another
    // session; grouped rendering would have had no "next row" here.
    await waitFor(() => {
      expect(page.getSnapshot().selectedId).toBe('newer-item')
    })
  })
})

describe('sections', () => {
  it('switches between Needs you, Review and History', async () => {
    const candidate = makeItem({
      id: 'candidate-1',
      tier: 'candidate',
      severity: 3,
      title: 'Suggested thing',
      quote: 'Maybe we should also update the docs?',
      detectedBy: ['llm'],
      source: { sessionId: 'session-1', sessionTitle: 'Docs review', turn: 4 },
    })
    const inbox = new FakeInbox(readyState(makeSnapshot([candidate])))
    const page = createPageStore()
    renderPage(inbox, page, { candidates: fakeCandidates() })

    fireEvent.click(sectionTab(t('contract.section.review')))
    expect(page.getSnapshot().filters.tab).toBe('candidates')
    markRead(inbox, 'candidates')
    await waitFor(() => {
      expect(screen.getByText('Suggested thing')).toBeTruthy()
    })
    expect(screen.getByRole('button', { name: t('candidate.action.promote') })).toBeTruthy()

    fireEvent.click(sectionTab(t('contract.section.history')))
    expect(page.getSnapshot().filters.tab).toBe('resolved')
    expect(sectionTab(t('contract.section.history')).getAttribute('aria-selected')).toBe('true')
    // The reused register explains its absence honestly in a composition that
    // does not inject the register store.
    expect(screen.getByText(t('register.error.unavailable.title'))).toBeTruthy()
  })

  it('turns Snoozed into a filter chip inside Needs you', async () => {
    const deferred = makeItem({
      id: 'snoozed-1',
      state: 'snoozed',
      title: 'Deferred decision',
      snoozedUntil: Date.now() + 2 * 3_600_000,
    })
    const actionable = makeItem({ id: 'needs-1', title: 'Actionable item' })
    const inbox = new FakeInbox(readyState(makeSnapshot([deferred, actionable])))
    const page = createPageStore()
    renderPage(inbox, page)

    expect(sectionTab(t('tabs.needsYou')).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: t('page.count.snoozed.one', { count: 1 }) }))
    expect(page.getSnapshot().filters.tab).toBe('snoozed')
    markRead(inbox, 'snoozed')
    await waitFor(() => {
      expect(screen.getByText('Deferred decision')).toBeTruthy()
    })
    expect(screen.getByText(/Wakes/u)).toBeTruthy()
    // Still the Needs-you frame, not a fourth section.
    expect(sectionTab(t('tabs.needsYou')).getAttribute('aria-selected')).toBe('true')
  })
})

describe('one filter band', () => {
  it('narrows with search and states "showing X of Y" plus the loaded-items scope', () => {
    const first = makeItem({ id: 'a', title: 'First thing' })
    const second = makeItem({ id: 'b', title: 'Second thing', firstSeenAt: 2_000 })
    renderPage(new FakeInbox(readyState(makeSnapshot([first, second]))))

    expect(screen.getByText(t('contract.search.scope.loaded'))).toBeTruthy()
    expect(screen.getByText(t('page.count.needsYou.other', { count: 2 }))).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: t('controls.filter.aria') }), {
      target: { value: 'First' },
    })

    // The header count is the Host's global number; a filter never moves it.
    expect(screen.getByText(t('page.count.needsYou.other', { count: 2 }))).toBeTruthy()
    expect(renderedRowTitles()).toEqual(['First thing'])
    expect(screen.getByText(t('contract.scope.line', {
      shown: 1,
      total: 2,
      filters: t('contract.scope.filter.search', { text: 'First' }),
    }))).toBeTruthy()
  })

  it('states whole-population search only when the flag and the Host capability both allow it', () => {
    const snapshot = makeSnapshot([makeItem()])
    const first = renderPage(
      new FakeInbox(readyState(snapshot, { hello: helloWith({ canSearch: true }) })),
      createPageStore(),
      { flags: createFeatureFlags({ 'search.sort': true }) },
    )
    expect(screen.getByText(t('contract.search.scope.all'))).toBeTruthy()
    first.unmount()

    renderPage(
      new FakeInbox(readyState(snapshot, { hello: helloWith({ canSearch: true }) })),
      createPageStore(),
      { flags: createFeatureFlags({ 'search.sort': false }) },
    )
    expect(screen.getByText(t('contract.search.scope.loaded'))).toBeTruthy()
  })

  it('changes the order and keeps the active sort visible', () => {
    const older = makeItem({ id: 'a', title: 'Older', firstSeenAt: 1_000, source: { sessionId: 'session-1', sessionTitle: 'One' } })
    const newer = makeItem({ id: 'b', title: 'Newer', firstSeenAt: 2_000, source: { sessionId: 'session-1', sessionTitle: 'One' } })
    renderPage(new FakeInbox(readyState(makeSnapshot([older, newer]))))

    expect(renderedRowTitles()).toEqual(['Older', 'Newer'])
    fireEvent.click(screen.getByRole('button', {
      name: `${t('contract.sort.label')}: ${t('contract.sort.urgency')}`,
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('contract.sort.newest') }))

    expect(renderedRowTitles()).toEqual(['Newer', 'Older'])
    expect(screen.getByRole('button', { name: `${t('contract.sort.label')}: ${t('contract.sort.newest')}` })).toBeTruthy()
    // The band's own trigger states the order; no second readout exists.
    expect(screen.getByRole('button', {
      name: `${t('contract.sort.label')}: ${t('contract.sort.newest')}`,
    }).textContent).toContain(t('contract.sort.newest'))
    expect(screen.queryByText(new RegExp(`${t('contract.sort.label')}: ${t('contract.sort.newest')} ·`, 'u'))).toBeNull()
  })

  it('narrows by kind and names the extra filter beside the standard scope line', () => {
    const decision = makeItem({ id: 'd1', title: 'A decision' })
    const question = makeItem({ id: 'q1', kind: 'question', title: 'A question' })
    renderPage(new FakeInbox(readyState(makeSnapshot([decision, question]))))

    fireEvent.click(screen.getByRole('button', { name: `${t('controls.filter.placeholder')}: ${t('panel.filter.all')}` }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('kind.question') }))

    expect(renderedRowTitles()).toEqual(['A question'])
    expect(screen.getByText(t('filters.extra', {
      filters: t('scope.filter.kind', { kind: t('kind.question') }),
    }))).toBeTruthy()
    // The global count is untouched by a facet.
    expect(screen.getByText(t('page.count.needsYou.other', { count: 2 }))).toBeTruthy()
  })

  it('toggles the new-since view from its filter-band chip without moving the counts', () => {
    const fresh = makeItem({ id: 'fresh', title: 'Fresh item', firstSeenAt: 3_000 })
    const old = makeItem({ id: 'old', title: 'Old item', firstSeenAt: 1_000 })
    const snapshot = makeSnapshot([fresh, old], { counts: countsOf({ needsYou: 2, newSinceLastVisit: 1 }) })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(snapshot)), page, { lastVisit: () => 2_000 })

    const chip = screen.getByRole('button', { name: t('contract.newSince.chip') })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(chip)
    expect(page.getSnapshot().filters.newSince).toBe(2_000)
    expect(renderedRowTitles()).toEqual(['Fresh item'])
    expect(screen.getByText(t('page.count.needsYou.other', { count: 2 }))).toBeTruthy()
    expect(screen.getAllByText(/new since last visit/u).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: t('contract.newSince.chip') }).getAttribute('aria-pressed')).toBe('true')
  })

  it('groups by workspace independently of the active filters', () => {
    const items = [
      makeItem({ id: 'a', title: 'Workspace item', source: { sessionId: 's1', sessionTitle: 'Session one', workspace: { workspaceId: 'workspace-1', title: 'Hookshot' } } }),
    ]
    const snapshot = makeSnapshot(items, {
      sessions: [makeSessionRow({ sessionId: 's1', title: 'Session one' })],
      workspaces: [makeWorkspaceRow({ workspaceId: 'workspace-1', title: 'Hookshot' })],
    })
    renderPage(new FakeInbox(readyState(snapshot)))

    fireEvent.click(screen.getByRole('button', { name: `${t('controls.groupBy')}: ${t('controls.groupBy.none')}` }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('controls.groupBy.workspace') }))

    expect(screen.getByRole('button', { name: 'Hookshot' })).toBeTruthy()
    expect(screen.getByText('Workspace item')).toBeTruthy()
  })
})

describe('selection and the triage loop', () => {
  it('opens the detail when a row is selected', () => {
    renderPage(new FakeInbox(readyState(makeSnapshot([makeItem({ title: 'Pick me' })]))))
    fireEvent.click(rowSelect('Pick me'))
    const detail = screen.getByRole('region', { name: t('detail.aria') })
    expect(within(detail).getByRole('heading', { name: 'Pick me' })).toBeTruthy()
    expect(within(detail).getByRole('textbox', { name: t('detail.reply') })).toBeTruthy()
  })

  it('selects, focuses and leaves exactly one notice after a successful answer', async () => {
    const first = questionItem({ id: 'first', title: 'First question' })
    const second = makeItem({ id: 'second', title: 'Second item', firstSeenAt: 2_000 })
    const { settle } = fakeSettle({
      answer: async () => ({ kind: 'settled', reply, deliveryId: 'delivery-1' }),
    })
    const answerSignal = createAnswerSignalStore(() => 0)
    const diagnostics = createDiagnostics({ now: () => 0 })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(makeSnapshot([first, second]))), page, {
      settle,
      refresh: vi.fn(),
      answerSignal,
      diagnostics,
    })

    fireEvent.click(rowSelect('First question'))
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))

    await waitFor(() => {
      expect(page.getSnapshot().selectedId).toBe('second')
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(rowSelect('Second item'))
    })
    const outcomes = document.querySelectorAll<HTMLElement>('.dsh-oi-ux-outcome')
    expect(outcomes).toHaveLength(1)
    expect(outcomes[0]?.textContent).toContain(t('contract.claim.applied'))
    await waitFor(() => {
      expect(answerNotices.getSnapshot()?.text).toBe(t('contract.claim.applied'))
    })
    // The one app-scoped signal and the local-only diagnostics see the write.
    expect(answerSignal.answeredElsewhere(first.id, first.version)).toBe(true)
    expect(diagnostics.getSnapshot().counts['answer.applied']).toBe(1)
  })

  it('cannot answer twice: the first click disarms the form while the write runs', async () => {
    const item = questionItem({ id: 'one-answer', title: 'One answer only' })
    let finish!: (value: { kind: 'settled'; reply: ReplyValue; deliveryId: string }) => void
    const { settle, answers } = fakeSettle({
      answer: async (target, payload, options) => {
        answers.push({ itemId: target.id, payload, options })
        return new Promise((resolve) => { finish = resolve })
      },
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([item]))), createPageStore(), { settle, refresh: vi.fn() })

    fireEvent.click(rowSelect('One answer only'))
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    const answerButton = screen.getByRole('button', { name: t('answer.action.settle') })
    fireEvent.click(answerButton)
    fireEvent.click(answerButton)
    expect(answers).toHaveLength(1)

    finish({ kind: 'settled', reply, deliveryId: 'delivery-once' })
    await waitFor(() => {
      expect(answerNotices.getSnapshot()?.text).toBe(t('contract.claim.applied'))
    })
    expect(answers).toHaveLength(1)
  })

  it('requires the inline wake confirmation before resuming an idle session', async () => {
    const item = makeItem({
      id: 'cold-1',
      title: 'Cold session decision',
      reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    })
    const { settle, answers } = fakeSettle({
      planFor: () => messagePlan,
      answer: async (target, payload, options) => {
        answers.push({ itemId: target.id, payload, options })
        return { kind: 'sent', reply, deliveryId: 'delivery-2' }
      },
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([item]))), createPageStore(), { settle, refresh: vi.fn() })

    fireEvent.click(rowSelect('Cold session decision'))
    fireEvent.change(screen.getByRole('textbox', { name: t('detail.reply') }), {
      target: { value: 'resume it' },
    })
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.send') }))

    expect(answers).toEqual([])
    expect(screen.getByRole('group', { name: t('answer.wake.confirmTitle') })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('answer.wake.confirm') }))

    await waitFor(() => {
      expect(answers).toEqual([{
        itemId: item.id,
        payload: { type: 'text', text: 'resume it' },
        options: { confirmedWake: true },
      }])
    })
  })

  it('sends an authored approval with confirmedWake after its dialog, without a dead wake step', async () => {
    const item = approvalItem()
    const next = makeItem({ id: 'next', title: 'Next item', firstSeenAt: 2_000 })
    const page = createPageStore()
    const { settle, answers } = fakeSettle({
      planFor: () => messagePlan,
      answer: async (target, payload, options) => {
        answers.push({ itemId: target.id, payload, options })
        return { kind: 'sent', reply, deliveryId: 'approval-sent' }
      },
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([item, next]))), page, { settle, refresh: vi.fn() })

    fireEvent.click(rowSelect('Approve the release?'))
    fireEvent.click(screen.getByRole('button', { name: t('answer.approval.allowTitle') }))
    expect(answers).toHaveLength(0)
    const dialog = screen.getByRole('dialog', { name: t('answer.approval.allowTitle') })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: t('answer.approval.acknowledgeToSession') }))
    fireEvent.click(within(dialog).getByRole('button', { name: t('answer.approval.allowConfirm') }))

    await waitFor(() => {
      expect(answers).toHaveLength(1)
    })
    expect(answers).toEqual([{
      itemId: item.id,
      payload: { type: 'approval', outcome: 'allow-once' },
      options: { confirmedWake: true },
    }])
    expect(screen.queryByRole('group', { name: t('answer.wake.confirmTitle') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.sending') })).toBeNull()
    await waitFor(() => {
      expect(page.getSnapshot().selectedId).toBe('next')
    })
  })

  it('sends an authored denial with confirmedWake after its dialog, without a dead wake step', async () => {
    const item = approvalItem({ id: 'approval-2', title: 'Deny the release?' })
    const next = makeItem({ id: 'next-deny', title: 'Next after deny', firstSeenAt: 2_000 })
    const page = createPageStore()
    const { settle, answers } = fakeSettle({
      planFor: () => messagePlan,
      answer: async (target, payload, options) => {
        answers.push({ itemId: target.id, payload, options })
        return { kind: 'sent', reply, deliveryId: 'approval-denied' }
      },
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([item, next]))), page, { settle, refresh: vi.fn() })

    fireEvent.click(rowSelect('Deny the release?'))
    fireEvent.click(screen.getByRole('button', { name: t('row.action.deny') }))
    expect(answers).toHaveLength(0)
    const dialog = screen.getByRole('dialog', { name: t('answer.approval.denyTitle') })
    fireEvent.click(within(dialog).getByRole('button', { name: t('answer.approval.denyConfirm') }))

    await waitFor(() => {
      expect(answers).toHaveLength(1)
    })
    expect(answers).toEqual([{
      itemId: item.id,
      payload: { type: 'approval', outcome: 'deny' },
      options: { confirmedWake: true },
    }])
    expect(screen.queryByRole('group', { name: t('answer.wake.confirmTitle') })).toBeNull()
    await waitFor(() => {
      expect(page.getSnapshot().selectedId).toBe('next-deny')
    })
  })

  it('turns a wake-confirmation refusal into the wake step and reuses its delivery id', async () => {
    const item = questionItem({ id: 'race-refusal', title: 'Race refusal' })
    const page = createPageStore()
    const refresh = vi.fn()
    const answerSignal = createAnswerSignalStore(() => 0)
    const diagnostics = createDiagnostics({ now: () => 0 })
    const { settle, answers } = fakeSettle({
      planFor: () => settlePlan,
      answer: async (target, payload, options) => {
        answers.push({ itemId: target.id, payload, options })
        return answers.length === 1
          ? { kind: 'refused', code: 'confirmation-required', message: 'that session is idle', deliveryId: 'delivery-refused' }
          : { kind: 'sent', reply, deliveryId: 'delivery-refused' }
      },
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([item]))), page, {
      settle,
      refresh,
      answerSignal,
      diagnostics,
    })

    fireEvent.click(rowSelect('Race refusal'))
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))

    await waitFor(() => {
      expect(screen.getByRole('group', { name: t('answer.wake.confirmTitle') })).toBeTruthy()
    })
    expect(answers).toHaveLength(1)
    expect(answers[0]?.options).toEqual({ confirmedWake: false })
    expect(page.getSnapshot().selectedId).toBe(item.id)
    expect(document.querySelectorAll('.dsh-oi-ux-outcome')).toHaveLength(0)
    expect(answerNotices.getSnapshot()).toBeUndefined()
    expect(screen.queryByRole('button', { name: t('answer.sending') })).toBeNull()
    expect(refresh).not.toHaveBeenCalled()
    expect(answerSignal.answeredElsewhere(item.id, item.version)).toBe(false)
    expect(Object.values(diagnostics.getSnapshot().counts).every(count => count === 0)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: t('answer.wake.confirm') }))
    await waitFor(() => {
      expect(answers).toHaveLength(2)
    })
    expect(answers[1]).toEqual({
      itemId: item.id,
      payload: { type: 'option', option: 'Yes' },
      options: { confirmedWake: true, deliveryId: 'delivery-refused' },
    })
  })

  it('shows a recorded outcome honestly and offers no post-record send action', async () => {
    const item = makeItem({
      id: 'record-only',
      title: 'Record only',
      reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    })
    const refresh = vi.fn()
    const answerSignal = createAnswerSignalStore(() => 0)
    const { settle, answers } = fakeSettle({
      planFor: () => ({ ...messagePlan, steers: true, requiresWakeConfirmation: false }),
      answer: async (target, payload, options) => {
        answers.push({ itemId: target.id, payload, options })
        return { kind: 'recorded', reply, deliveryId: 'recorded-1' }
      },
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([item]))), createPageStore(), {
      settle,
      refresh,
      answerSignal,
    })

    fireEvent.click(rowSelect('Record only'))
    fireEvent.change(screen.getByRole('textbox', { name: t('detail.reply') }), {
      target: { value: 'save this' },
    })
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.send') }))

    await waitFor(() => {
      expect(document.querySelectorAll('.dsh-oi-ux-outcome')).toHaveLength(1)
    })
    const recordedText = t('contract.claim.recorded', { session: 'dsh-highlights review' })
    const outcome = document.querySelector<HTMLElement>('.dsh-oi-ux-outcome')
    expect(outcome?.textContent).toContain(recordedText)
    expect(outcome?.textContent).not.toContain('will see')
    expect(screen.queryByRole('button', { name: t('answer.wake.confirm') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.retry') })).toBeNull()
    await waitFor(() => {
      expect(answerNotices.getSnapshot()?.text).toBe(recordedText)
    })
    expect(answerNotices.getSnapshot()?.action).toBeUndefined()
    expect(answers).toEqual([{
      itemId: item.id,
      payload: { type: 'text', text: 'save this' },
      options: { confirmedWake: false },
    }])
    expect(refresh).toHaveBeenCalled()
    expect(answerSignal.answeredElsewhere(item.id, item.version)).toBe(true)
  })

  it('keeps an ordinary refusal as a failed claim with a retry that reuses its delivery id', async () => {
    const item = questionItem({ id: 'stale-question', title: 'Stale question' })
    const refresh = vi.fn()
    const answerSignal = createAnswerSignalStore(() => 0)
    const { settle, answers } = fakeSettle({
      planFor: () => settlePlan,
      answer: async (target, payload, options) => {
        answers.push({ itemId: target.id, payload, options })
        return answers.length === 1
          ? { kind: 'refused', code: 'conflict', message: 'stale item', deliveryId: 'conflict-delivery' }
          : { kind: 'sent', reply, deliveryId: 'conflict-delivery' }
      },
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([item]))), createPageStore(), {
      settle,
      refresh,
      answerSignal,
    })

    fireEvent.click(rowSelect('Stale question'))
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))

    const failedText = t('contract.claim.failed', { reason: t('answer.refusal.conflict') })
    await waitFor(() => {
      expect(answerNotices.getSnapshot()?.text).toBe(failedText)
    })
    const outcome = document.querySelector<HTMLElement>('.dsh-oi-ux-outcome')
    expect(outcome?.getAttribute('data-outcome-claim')).toBe('failed')
    expect(outcome?.textContent).toContain(t('answer.refusal.conflict'))
    expect(answerNotices.getSnapshot()?.tone).toBe('error')
    expect(answerNotices.getSnapshot()?.action?.label).toBe(t('answer.retry'))
    expect(refresh).not.toHaveBeenCalled()
    expect(answerSignal.answeredElsewhere(item.id, item.version)).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: t('answer.retry') }))
    await waitFor(() => {
      expect(answers).toHaveLength(2)
    })
    expect(answers[1]).toEqual({
      itemId: item.id,
      payload: { type: 'option', option: 'Yes' },
      options: { confirmedWake: false, deliveryId: 'conflict-delivery' },
    })
  })

  it('keeps a failed dismiss in place with its reason, focus and Retry', async () => {
    const item = makeItem({ id: 'keep-me', title: 'Keep me' })
    const dismiss = vi.fn()
      .mockRejectedValueOnce(new Error('the harness is unreachable'))
      .mockResolvedValueOnce({ item })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(makeSnapshot([item]))), page, { dismiss })

    fireEvent.click(rowSelect('Keep me'))
    fireEvent.click(screen.getByRole('button', { name: t('detail.dismiss') }))

    await waitFor(() => {
      // The inline failure and the assertive live region state the same fact.
      expect(screen.getAllByText(t('write.failed', { reason: 'the harness is unreachable' })).length)
        .toBeGreaterThan(0)
    })
    expect(document.querySelector('[data-item-id="keep-me"]')).toBeTruthy()
    expect(page.getSnapshot().selectedId).toBe('keep-me')
    await waitFor(() => {
      expect(document.activeElement).toBe(rowSelect('Keep me'))
    })
    expect(answerNotices.getSnapshot()).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: t('answer.retry') }))
    await waitFor(() => {
      expect(dismiss).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(page.getSnapshot().selectedId).toBeNull()
    })
  })

  it('offers no answer control for a record another surface already settled', () => {
    const item = questionItem({ id: 'answered-elsewhere', title: 'Answered elsewhere' })
    const answerSignal = createAnswerSignalStore(() => 0)
    answerSignal.publish(item.id, item.version)
    const { settle } = fakeSettle()
    renderPage(
      new FakeInbox(readyState(makeSnapshot([item]))),
      createPageStore(),
      { settle, answerSignal },
    )

    fireEvent.click(rowSelect('Answered elsewhere'))
    expect(screen.queryByRole('button', { name: t('answer.action.settle') })).toBeNull()
    expect(screen.getByText(t('panel.answeredElsewhere'))).toBeTruthy()
  })
})

describe('responsive layouts', () => {
  it('expands the selected row in place at medium width and closes it explicitly', async () => {
    const restore = installWidth(700)
    try {
      const page = createPageStore()
      renderPage(new FakeInbox(readyState(makeSnapshot([makeItem({ id: 'inline', title: 'Inline me' })]))), page)
      fireEvent.click(rowSelect('Inline me'))

      await waitFor(() => {
        expect(document.querySelector('.dsh-oi-v2inlineDetail')).toBeTruthy()
      })
      expect(screen.getAllByRole('region', { name: t('detail.aria') })).toHaveLength(1)
      expect(rowSelect('Inline me').getAttribute('aria-expanded')).toBe('true')
      fireEvent.click(screen.getByRole('button', { name: t('detail.close') }))
      expect(page.getSnapshot().selectedId).toBeNull()
    } finally {
      restore()
    }
  })

  it('advances to the next item and focuses the pushed detail in the narrow layout', async () => {
    const restore = installWidth(390)
    try {
      const first = questionItem({ id: 'narrow-first', title: 'Narrow first' })
      const second = makeItem({ id: 'narrow-second', title: 'Narrow second', firstSeenAt: 2_000 })
      const { settle } = fakeSettle({
        answer: async () => ({ kind: 'settled', reply, deliveryId: 'narrow-delivery' }),
      })
      const page = createPageStore()
      renderPage(
        new FakeInbox(readyState(makeSnapshot([first, second]))),
        page,
        { settle, refresh: vi.fn() },
      )
      fireEvent.click(rowSelect('Narrow first'))
      fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
      fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))

      await waitFor(() => {
        expect(page.getSnapshot().selectedId).toBe('narrow-second')
      })
      const pushed = document.querySelector<HTMLElement>('.dsh-oi-v2detail')
      expect(pushed).toBeTruthy()
      expect(within(pushed as HTMLElement).getByRole('heading', { name: 'Narrow second' })).toBeTruthy()
      await waitFor(() => {
        expect(document.activeElement).toBe(within(pushed as HTMLElement).getByRole('button', { name: t('detail.back') }))
      })
    } finally {
      restore()
    }
  })

  it('pushes the detail over the list at narrow width and keeps the section counts', async () => {
    const restore = installWidth(390)
    try {
      const page = createPageStore()
      renderPage(new FakeInbox(readyState(makeSnapshot([makeItem({ id: 'pushed', title: 'Pushed me' })]))), page)
      fireEvent.click(rowSelect('Pushed me'))

      await waitFor(() => {
        expect(screen.getByRole('button', { name: t('detail.back') })).toBeTruthy()
      })
      expect(document.querySelector('.dsh-oi-v2listScroll')).toBeNull()
      expect(screen.getByText(t('page.count.needsYou.one', { count: 1 }))).toBeTruthy()
      const detail = screen.getByRole('region', { name: t('detail.aria') })
      expect(within(detail).getByRole('heading', { name: 'Pushed me' })).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: t('detail.back') }))
      expect(page.getSnapshot().selectedId).toBeNull()
      expect(document.querySelector('.dsh-oi-v2listScroll')).toBeTruthy()
    } finally {
      restore()
    }
  })
})

describe('handoffs', () => {
  it('keeps a handoff selection while its section read is pending', () => {
    const candidate = makeItem({
      id: 'candidate-1',
      tier: 'candidate',
      severity: 3,
      title: 'Inferred decision',
      source: { sessionId: 'session-1', sessionTitle: 'Docs review', turn: 4 },
    })
    const page = createPageStore({ tab: 'candidates' })
    page.actions.select('candidate-1')
    // The snapshot/read identity still belongs to Needs you: the candidates
    // handoff must not be discarded as "handled" before its read lands.
    renderPage(new FakeInbox(readyState(makeSnapshot([candidate]), { readKey: 'needs-you' })), page)

    const detail = screen.getByRole('region', { name: t('detail.aria') })
    expect(within(detail).getByRole('heading', { name: 'Inferred decision' })).toBeTruthy()
    expect(screen.queryByText(t('detail.handled.title'))).toBeNull()
  })
})

describe('bulk triage', () => {
  it('selects a shift range and states the count before and after', () => {
    const items = [
      makeItem({ id: 'range-1', title: 'Range one', firstSeenAt: 1_000 }),
      makeItem({ id: 'range-2', title: 'Range two', firstSeenAt: 2_000 }),
      makeItem({ id: 'range-3', title: 'Range three', firstSeenAt: 3_000 }),
    ]
    renderPage(new FakeInbox(readyState(makeSnapshot(items))), createPageStore(), {
      dismiss: async item => ({ item }),
    })

    // Selection is possible before any row is ticked: the toolbar states the
    // loaded count and offers select-all from the first render.
    expect(screen.getByText(t('bulk.selectedOf.none', { loaded: 3 }))).toBeTruthy()
    expect(screen.getByRole('button', { name: t('bulk.selectAll', { count: 3 }) })).toBeTruthy()

    fireEvent.click(screen.getByRole('checkbox', { name: t('bulk.select', { title: 'Range one' }) }))
    fireEvent.click(
      screen.getByRole('checkbox', { name: t('bulk.select', { title: 'Range three' }) }),
      { shiftKey: true },
    )
    expect(screen.getByText(t('bulk.selectedOf', { selected: 3, loaded: 3 }))).toBeTruthy()
  })

  it('snoozes the selection with one shared horizon and reports the batch', async () => {
    const first = makeItem({ id: 'b1', title: 'Snooze one' })
    const second = makeItem({ id: 'b2', title: 'Snooze two' })
    const undo = vi.fn(async () => undefined)
    const snooze = vi.fn(async (item: OpenItemRecord, _until: number) => ({ item, undo }))
    renderPage(new FakeInbox(readyState(makeSnapshot([first, second]))), createPageStore(), { snooze })

    fireEvent.click(screen.getByRole('checkbox', { name: t('bulk.select', { title: 'Snooze one' }) }))
    fireEvent.click(screen.getByRole('checkbox', { name: t('bulk.select', { title: 'Snooze two' }) }))
    fireEvent.click(screen.getByRole('button', { name: t('contract.action.batchSnooze') }))
    const horizons = screen.getByRole('group', { name: t('bulk.snooze.prompt') })
    fireEvent.click(within(horizons).getByRole('button', { name: t('detail.snooze.tomorrow') }))

    await waitFor(() => {
      expect(snooze).toHaveBeenCalledTimes(2)
    })
    const firstUntil = snooze.mock.calls[0]?.[1]
    const secondUntil = snooze.mock.calls[1]?.[1]
    expect(firstUntil).toBe(secondUntil)
    const results = document.querySelector('.dsh-oi-v2bulkResults')
    expect(results).toBeTruthy()
    expect(within(results as HTMLElement).getByText(t('bulk.result.snoozed.other', { count: 2 }))).toBeTruthy()
  })

  it('reports per-item failures, keeps failed rows selected and offers one Undo', async () => {
    const first = makeItem({ id: 'bulk-1', title: 'Bulk one' })
    const second = makeItem({ id: 'bulk-2', title: 'Bulk two' })
    const undo = vi.fn(async () => undefined)
    const dismiss = vi.fn(async (item: OpenItemRecord) => {
      if (item.id === 'bulk-2') throw new Error('changed elsewhere')
      return { item, undo }
    })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(makeSnapshot([first, second]))), page, { dismiss })

    fireEvent.click(screen.getByRole('checkbox', { name: t('bulk.select', { title: 'Bulk one' }) }))
    fireEvent.click(screen.getByRole('checkbox', { name: t('bulk.select', { title: 'Bulk two' }) }))
    expect(screen.getByText(t('bulk.selectedOf', { selected: 2, loaded: 2 }))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('contract.action.batchDismiss') }))

    const partial = t('bulk.result.partial', { done: 1, total: 2, failed: 1 })
    await waitFor(() => {
      const results = document.querySelector('.dsh-oi-v2bulkResults')
      expect(results).toBeTruthy()
      expect(within(results as HTMLElement).getByText(partial)).toBeTruthy()
    })
    expect(screen.getByText(t('bulk.failure.line', {
      title: 'Bulk two',
      reason: 'changed elsewhere',
    }))).toBeTruthy()
    // The failure is named per item, and only the failed row stays ticked.
    await waitFor(() => {
      expect(screen.getByText(t('bulk.selectedOf', { selected: 1, loaded: 2 }))).toBeTruthy()
    })
    expect(answerNotices.getSnapshot()?.text).toBe(partial)

    fireEvent.click(screen.getByRole('button', { name: t('inbox.undo') }))
    await waitFor(() => {
      expect(undo).toHaveBeenCalledTimes(1)
    })
  })
})

describe('review batch decisions', () => {
  /** Candidate seams whose batch writes are spied. */
  function reviewBatch(): {
    readonly promoteMany: ReturnType<typeof vi.fn<CandidateActions['promoteMany']>>
    readonly suppressMany: ReturnType<typeof vi.fn<CandidateActions['suppressMany']>>
    readonly candidates: CandidateActions
  } {
    const promoteMany = vi.fn<CandidateActions['promoteMany']>(
      async targets => ({ confirmed: targets.length, failed: 0, failures: [] }),
    )
    const suppressMany = vi.fn<CandidateActions['suppressMany']>(
      async targets => ({ confirmed: targets.length, failed: 0, failures: [] }),
    )
    return { promoteMany, suppressMany, candidates: { ...fakeCandidates(), promoteMany, suppressMany } }
  }

  /** Two suggestions in one Review section. */
  function twoSuggestions(): OpenItemRecord[] {
    return [
      candidateItem({ id: 'c1', title: 'First suggestion', firstSeenAt: 1_000 }),
      candidateItem({ id: 'c2', title: 'Second suggestion', firstSeenAt: 2_000 }),
    ]
  }

  /** Tick both suggestions through the always-visible row checkboxes. */
  function tickBoth(): void {
    for (const title of ['First suggestion', 'Second suggestion']) {
      fireEvent.click(screen.getByRole('checkbox', { name: t('bulk.select', { title }) }))
    }
  }

  it('selects suggestions from the rows and confirms the batch after reviewing kinds', async () => {
    const { promoteMany, candidates } = reviewBatch()
    renderPage(
      new FakeInbox(readyState(makeSnapshot(twoSuggestions()))),
      createPageStore({ tab: 'candidates' }),
      { candidates },
    )
    expect(screen.getByText(t('bulk.selectedOf.none', { loaded: 2 }))).toBeTruthy()
    tickBoth()
    expect(screen.getByText(t('bulk.selectedOf', { selected: 2, loaded: 2 }))).toBeTruthy()

    fireEvent.click(screen.getByRole('button', {
      name: t('candidate.bulk.confirm.other', { count: 2 }),
    }))
    const sheet = screen.getByRole('dialog', { name: t('candidate.bulk.review.title') })
    fireEvent.click(within(sheet).getByRole('button', {
      name: t('candidate.kind.choose', { title: 'First suggestion' }),
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('kind.task') }))
    fireEvent.click(within(sheet).getByRole('button', {
      name: t('candidate.bulk.confirm.other', { count: 2 }),
    }))

    await waitFor(() => {
      expect(promoteMany).toHaveBeenCalledTimes(1)
    })
    const targets = promoteMany.mock.calls[0]?.[0] ?? []
    expect(targets).toHaveLength(2)
    expect(targets.find(target => target.item.id === 'c1')?.patch?.kind).toBe('task')
    // The result is stated once in the seat and once in the live region.
    expect(screen.getAllByText(t('candidate.bulk.promoted.other', { count: 2 })).length).toBeGreaterThan(0)
  })

  it('requires the acknowledgement before batch-refusing suggestions', async () => {
    const { suppressMany, candidates } = reviewBatch()
    renderPage(
      new FakeInbox(readyState(makeSnapshot(twoSuggestions()))),
      createPageStore({ tab: 'candidates' }),
      { candidates },
    )
    tickBoth()
    const bar = screen.getByRole('group', { name: t('bulk.aria') })
    fireEvent.click(within(bar).getByRole('button', { name: t('candidate.action.suppress') }))

    const dialog = screen.getByRole('dialog', {
      name: t('candidate.bulk.suppress.title', { count: 2 }),
    })
    const confirm = within(dialog).getByRole('button', { name: t('candidate.action.suppress') })
    expect(confirm).toHaveProperty('disabled', true)
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(confirm)

    await waitFor(() => {
      expect(suppressMany).toHaveBeenCalledTimes(1)
    })
    expect(screen.getAllByText(t('candidate.bulk.suppressed.other', { count: 2 })).length).toBeGreaterThan(0)
  })

  it('announces the selection the section change clears', async () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot([makeItem({ id: 'cleared', title: 'Cleared one' })]))),
      createPageStore(),
      { dismiss: async item => ({ item }) },
    )
    fireEvent.click(screen.getByRole('checkbox', { name: t('bulk.select', { title: 'Cleared one' }) }))
    fireEvent.click(sectionTab(t('contract.section.review')))
    await waitFor(() => {
      expect(screen.getByText(t('bulk.sectionCleared.one', { count: 1 }))).toBeTruthy()
    })
  })
})

describe('states and restoration', () => {
  it('renders the loading state for the first read', () => {
    renderPage(new FakeInbox({
      status: 'loading',
      snapshot: undefined,
      hello: undefined,
      error: undefined,
      offline: false,
      lastReadAt: 0,
      refreshing: false,
    }))
    expect(screen.getByRole('status', { name: t('state.loadingAria') })).toBeTruthy()
    expect(screen.getByText(t('contract.state.loading'))).toBeTruthy()
  })

  it('renders the section empty copy', () => {
    renderPage(new FakeInbox(readyState(makeSnapshot([]))))
    expect(screen.getByText(t('empty.needsYou.title'))).toBeTruthy()
  })

  it('reports answers waiting on the session and links to History', () => {
    const awaiting = makeItem({ id: 'awaiting-1', state: 'awaiting', title: 'Sent answer' })
    const snapshot = makeSnapshot([awaiting], { counts: countsOf({ awaiting: 1 }) })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(snapshot)), page)
    expect(screen.getByText(t('needsYou.awaiting.one', { count: 1 }))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('page.awaiting.action') }))
    expect(page.getSnapshot().filters.tab).toBe('resolved')
  })

  it('keeps the last list with an offline reason, disables sends and offers a retry', () => {
    const snapshot = makeSnapshot([makeItem({ title: 'Offline item' })])
    const refresh = vi.fn()
    const { settle } = fakeSettle()
    renderPage(
      new FakeInbox(readyState(snapshot, { offline: true, error: 'offline', lastReadAt: 5_000 })),
      createPageStore(),
      { refresh, settle },
    )
    expect(screen.getByText(/Can't reach the harness/u)).toBeTruthy()
    expect(screen.getByText('Offline item')).toBeTruthy()
    fireEvent.click(rowSelect('Offline item'))
    expect(screen.getByRole('button', { name: t('answer.action.settle') })).toHaveProperty('disabled', true)
    expect(screen.getByText(t('detail.offline'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('banner.offline.retry') }))
    expect(refresh).toHaveBeenCalled()
  })

  it('names protocol skew and offers the supported reload action', () => {
    const snapshot = makeSnapshot([makeItem({ title: 'Skew item' })])
    const hello = { ...helloWith(), protocol: 999 }
    renderPage(new FakeInbox(readyState(snapshot, { hello })), createPageStore(), { refresh: vi.fn() })
    expect(screen.getByText(t('banner.skew.protocol', { protocol: 999 }))).toBeTruthy()
    expect(screen.getByText('Skew item')).toBeTruthy()
    expect(screen.getByRole('button', { name: t('banner.offline.retry') })).toBeTruthy()
  })

  it('renders a hard error when no snapshot ever arrived, not an empty section', () => {
    renderPage(new FakeInbox({
      status: 'error',
      snapshot: undefined,
      hello: undefined,
      error: 'route refused the request',
      offline: false,
      lastReadAt: 0,
      refreshing: false,
    }))
    const alerts = screen.getAllByRole('alert')
    expect(alerts.some(node => node.textContent?.includes('route refused the request'))).toBe(true)
    expect(screen.queryByText(t('empty.needsYou.title'))).toBeNull()
  })

  it('never renders the previous section while a section read is pending', () => {
    const snapshot = makeSnapshot([makeItem({ title: 'Still waiting' })])
    renderPage(
      new FakeInbox(readyState(snapshot, { requestedKey: 'snoozed', readKey: 'needs-you' })),
      createPageStore({ tab: 'snoozed' }),
    )
    expect(screen.queryByText(t('empty.snoozed.title'))).toBeNull()
    expect(screen.queryByText('Still waiting')).toBeNull()
    expect(screen.getByRole('status', { name: t('state.loadingAria') })).toBeTruthy()
  })

  it('renders the filtered-empty state with its clear action', () => {
    const page = createPageStore({ search: 'nothing-matches' })
    renderPage(new FakeInbox(readyState(makeSnapshot([makeItem()]))), page)
    expect(screen.getByText(t('empty.filtered.title'))).toBeTruthy()
    expect(screen.getAllByRole('button', { name: t('empty.filtered.clear') }).length).toBeGreaterThan(0)
  })

  it('keeps FYI collapsed, out of the Needs-you count and at the end', () => {
    const fyi = makeItem({ id: 'fyi-1', kind: 'follow-up', severity: 3, title: 'FYI item' })
    const needs = makeItem({ id: 'needs-1', title: 'Needs item' })
    const snapshot = makeSnapshot([fyi, needs], { counts: countsOf({ needsYou: 1 }) })
    renderPage(new FakeInbox(readyState(snapshot)))

    expect(screen.getByText(t('page.count.needsYou.one', { count: 1 }))).toBeTruthy()
    expect(screen.queryByText(t('page.count.needsYou.other', { count: 2 }))).toBeNull()
    expect(screen.queryByText('FYI item')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('severity.fyi') }))
    expect(screen.getByText('FYI item')).toBeTruthy()
  })
})

describe('keyboard', () => {
  it('maps J/K through the injected shortcut service and opens the sheet with ?', async () => {
    let hooks: { onShortcut(action: string): void } | undefined
    const dismiss = vi.fn(async (item: OpenItemRecord) => ({ item }))
    const first = makeItem({ id: 'first', title: 'First row' })
    const second = makeItem({ id: 'second', title: 'Second row', firstSeenAt: 2_000 })
    const page = createPageStore()
    renderPage(new FakeInbox(readyState(makeSnapshot([first, second]))), page, {
      dismiss,
      shortcuts: {
        bind: (next) => {
          hooks = next as unknown as typeof hooks
          return () => undefined
        },
        keys: () => ({ next: ['J'], previous: ['K'], select: ['↵'], clear: ['Esc'], send: ['Ctrl', '↵'], snooze: ['S'], dismiss: ['D'] }),
      },
    })

    hooks?.onShortcut('next')
    expect(page.getSnapshot().selectedId).toBe('first')
    await waitFor(() => {
      expect(document.activeElement).toBe(rowSelect('First row'))
    })

    hooks?.onShortcut('next')
    expect(page.getSnapshot().selectedId).toBe('second')
    await waitFor(() => {
      expect(document.activeElement).toBe(rowSelect('Second row'))
    })
    hooks?.onShortcut('dismiss')
    await waitFor(() => {
      expect(dismiss).toHaveBeenCalledTimes(1)
    })
    expect(dismiss.mock.calls[0]?.[0]).toMatchObject({ id: 'second' })

    hooks?.onShortcut('clear')
    expect(page.getSnapshot().selectedId).toBeNull()

    fireEvent.keyDown(document, { key: '?', code: 'Slash' })
    expect(screen.getByRole('dialog', { name: t('contract.keyboard.sheet') })).toBeTruthy()
  })

  it('maps J/K from the DOM when no shortcut service is injected and ignores typing', async () => {
    const page = createPageStore()
    const first = makeItem({ id: 'first', title: 'First row' })
    const second = makeItem({ id: 'second', title: 'Second row', firstSeenAt: 2_000 })
    renderPage(new FakeInbox(readyState(makeSnapshot([first, second]))), page)

    fireEvent.keyDown(document, { key: 'j', code: 'KeyJ' })
    expect(page.getSnapshot().selectedId).toBe('first')
    fireEvent.keyDown(document, { key: 'j', code: 'KeyJ' })
    expect(page.getSnapshot().selectedId).toBe('second')

    const editor = screen.getByRole('textbox', { name: t('detail.reply') })
    editor.focus()
    fireEvent.keyDown(document, { key: 'j', code: 'KeyJ' })
    expect(page.getSnapshot().selectedId).toBe('second')
  })

  it('shows the permanent platform-aware shortcut hint', () => {
    renderPage(new FakeInbox(readyState(makeSnapshot([makeItem()]))))
    expect(screen.getByText(t('shortcut.hint', { primary: 'Ctrl' }))).toBeTruthy()
  })
})

describe('review projections (R2/R3/R5 pure rules)', () => {
  it('collapses only sibling sets within one session, turn and detector', () => {
    const items = siblingCandidates()
    const nodes = reviewNodesOf(items)
    expect(nodes.map(node => node.kind === 'siblings'
      ? node.group.items.map(item => item.id)
      : node.item.id)).toEqual([
      ['ask-1', 'ask-2', 'ask-3'],
      'solo-turn',
      'other-session',
    ])
    // Members keep the section order, wherever the group sits in it.
    expect(reviewNodesOf([...items].reverse()).map(node => node.kind === 'siblings'
      ? node.group.items.map(item => item.id)
      : node.item.id)).toEqual([
      'other-session',
      'solo-turn',
      ['ask-3', 'ask-2', 'ask-1'],
    ])
  })

  it('hides exactly the members of a collapsed group and names their disclosure key', () => {
    const nodes = reviewNodesOf(siblingCandidates())
    const keys = siblingKeysByItemIdOf(nodes)
    const key = keys.get('ask-1')
    expect(key).toBeTruthy()
    expect(keys.get('solo-turn')).toBeUndefined()
    expect(hiddenSiblingItemIdsOf(nodes, () => true).size).toBe(0)
    expect([...hiddenSiblingItemIdsOf(nodes, candidate => candidate !== key)].sort())
      .toEqual(['ask-1', 'ask-2', 'ask-3'])
  })

  it('names the decay families it knows and stays generic for unknown codes', () => {
    expect(decayReasonKindOf('user/message:superseded')).toBe('superseded')
    expect(decayReasonKindOf('prose-gate:superseded-by-cap')).toBe('cap')
    expect(decayReasonKindOf('prose-gate:duplicate-of-promoted')).toBe('duplicate')
    expect(decayReasonKindOf('activation:retired')).toBe('other')
  })

  it('counts only the deferrals the record can prove', () => {
    expect(snoozeCountOf(makeItem({ history: [{ at: 1, action: 'raised' }] }))).toBe(0)
    expect(snoozeCountOf(makeItem({
      history: [
        { at: 1, action: 'raised' },
        { at: 2, action: 'snoozed' },
        { at: 3, action: 'woken' },
        { at: 4, action: 'snoozed' },
      ],
    }))).toBe(2)
  })
})

describe('review sibling groups (R2)', () => {
  it('renders one group per sibling set and never collapses across sessions', () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot(siblingCandidates(), {
        counts: countsOf({ candidates: 5 }),
      }))),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )

    // The section count is the Host's exact number, not the collapsed row count.
    expect(screen.getByText(t('page.count.candidates.other', { count: 5 }))).toBeTruthy()
    const toggle = groupToggle(/Suggestions from turn 4/u)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    // Heading and count are one announcement; the count is inside the button.
    expect(toggle.textContent).toContain(t('review.group.suggestions.other', { count: 3 }))

    for (const title of ['Update the docs', 'Add a changelog note', 'Fix the typo']) {
      expect(rowSelect(title)).toBeTruthy()
    }
    // A lone turn and another Session's same-turn ask stay individual rows.
    expect(rowSelect('Solo ask from turn five')).toBeTruthy()
    expect(rowSelect('Other session ask')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Suggestions from turn 4/u })).toHaveLength(1)
  })

  it('collapses and expands through aria-expanded/aria-controls and keeps focus sane', () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot(siblingCandidates(), {
        counts: countsOf({ candidates: 5 }),
      }))),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )

    const toggle = groupToggle(/Suggestions from turn 4/u)
    const contentId = toggle.getAttribute('aria-controls') ?? ''
    expect(contentId).not.toBe('')
    const content = document.getElementById(contentId)
    expect(content).toBeTruthy()
    expect(content?.hidden).toBe(false)

    toggle.focus()
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById(contentId)?.hidden).toBe(true)
    // Focus stays on the disclosure that was operated.
    expect(document.activeElement).toBe(toggle)
    // Hidden members leave the keyboard/accessibility order; they are not lost.
    expect(screen.queryByRole('button', {
      name: t('a11y.selectItem', { title: 'Update the docs' }),
    })).toBeNull()
    expect(screen.getByText(t('page.count.candidates.other', { count: 5 }))).toBeTruthy()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(rowSelect('Update the docs')).toBeTruthy()
  })

  it('reports a group decision per item: refusals stay on their rows and only landed decisions count', async () => {
    const diagnostics = createDiagnostics({ now: () => 0 })
    const promoteMany = vi.fn(async (_targets: readonly { readonly item: OpenItemRecord }[]) => ({
      confirmed: 2,
      failed: 1,
      failures: [{ itemId: 'ask-3', message: 'changed elsewhere' }],
    }))
    const candidates: CandidateActions = { ...fakeCandidates(), promoteMany }
    renderPage(
      new FakeInbox(readyState(makeSnapshot(siblingCandidates(), {
        counts: countsOf({ candidates: 5 }),
      }))),
      createPageStore({ tab: 'candidates' }),
      { candidates, diagnostics },
    )

    const actions = screen.getByRole('group', { name: t('review.group.actions.aria', { count: 3 }) })
    fireEvent.click(within(actions).getByRole('button', { name: t('candidate.action.promote') }))

    await waitFor(() => {
      expect(promoteMany).toHaveBeenCalledTimes(1)
    })
    // One batch for the whole group, never one read per suggestion.
    expect(promoteMany.mock.calls[0]?.[0]).toHaveLength(3)
    const partial = t('review.group.result.partial', { done: 2, total: 3, failed: 1 })
    await waitFor(() => {
      const result = document.querySelector('.dsh-oi-v2reviewGroupResult')
      expect(result).toBeTruthy()
      expect(within(result as HTMLElement).getByText(partial)).toBeTruthy()
    })
    // The refused row keeps its own reason, with its own retry.
    const result = document.querySelector('.dsh-oi-v2reviewGroupResult') as HTMLElement
    expect(within(result).getByText(t('bulk.failure.line', {
      title: 'Fix the typo',
      reason: 'changed elsewhere',
    }))).toBeTruthy()
    expect(screen.getByText(t('candidate.notice.failed', {
      title: 'Fix the typo',
      message: 'changed elsewhere',
    }))).toBeTruthy()
    expect(screen.getAllByRole('button', { name: t('answer.retry') }).length).toBeGreaterThan(0)
    // Per landed decision, not per group click and not per attempted item.
    expect(diagnostics.getSnapshot().counts['review.promoted']).toBe(2)
    expect(diagnostics.getSnapshot().counts['review.suppressed']).toBe(0)
  })

  it('marks every member pending while its write runs and reports the landed count', async () => {
    type BulkResult = Awaited<ReturnType<CandidateActions['promoteMany']>>
    let finish!: (result: BulkResult) => void
    const promoteMany = vi.fn((): Promise<BulkResult> => new Promise((resolve) => { finish = resolve }))
    const diagnostics = createDiagnostics({ now: () => 0 })
    const candidates: CandidateActions = { ...fakeCandidates(), promoteMany }
    renderPage(
      new FakeInbox(readyState(makeSnapshot(siblingCandidates(), {
        counts: countsOf({ candidates: 5 }),
      }))),
      createPageStore({ tab: 'candidates' }),
      { candidates, diagnostics },
    )

    const actions = screen.getByRole('group', { name: t('review.group.actions.aria', { count: 3 }) })
    const groupPromote = within(actions).getByRole('button', { name: t('candidate.action.promote') })
    fireEvent.click(groupPromote)

    // The group action and every member row show the pending state, disabled.
    expect(groupPromote).toHaveProperty('disabled', true)
    const group = document.querySelector('.dsh-oi-v2reviewGroup') as HTMLElement
    const memberPromote = within(group).getAllByRole('button', { name: t('candidate.action.promote') })
    expect(memberPromote).toHaveLength(4)
    for (const button of memberPromote) expect(button).toHaveProperty('disabled', true)
    expect(within(group).getAllByText(t('candidate.action.pending'))).toHaveLength(4)

    finish({ confirmed: 3, failed: 0, failures: [] })
    await waitFor(() => {
      const result = document.querySelector('.dsh-oi-v2reviewGroupResult')
      expect(result).toBeTruthy()
      expect(within(result as HTMLElement).getByText(
        t('review.group.promoted.other', { count: 3 }),
      )).toBeTruthy()
    })
    expect(diagnostics.getSnapshot().counts['review.promoted']).toBe(3)
  })

  it('confirms a group suppression, then reports every item it could not hide', async () => {
    const diagnostics = createDiagnostics({ now: () => 0 })
    const suppress = vi.fn(async (item: OpenItemRecord): Promise<CandidateResult> => (
      item.id === 'ask-2' ? { ok: false, message: 'changed elsewhere' } : { ok: true }
    ))
    const candidates: CandidateActions = { ...fakeCandidates(), suppress }
    renderPage(
      new FakeInbox(readyState(makeSnapshot(siblingCandidates(), {
        counts: countsOf({ candidates: 5 }),
      }))),
      createPageStore({ tab: 'candidates' }),
      { candidates, diagnostics },
    )

    const actions = screen.getByRole('group', { name: t('review.group.actions.aria', { count: 3 }) })
    fireEvent.click(within(actions).getByRole('button', { name: t('candidate.action.suppress') }))

    // The permanent action is acknowledgement-gated and states the count.
    const dialog = screen.getByRole('dialog', {
      name: t('review.group.suppress.title', { count: 3 }),
    })
    const confirm = within(dialog).getByRole('button', { name: t('candidate.action.suppress') })
    expect(confirm).toHaveProperty('disabled', true)
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(confirm)

    await waitFor(() => {
      expect(suppress).toHaveBeenCalledTimes(3)
    })
    await waitFor(() => {
      const result = document.querySelector('.dsh-oi-v2reviewGroupResult')
      expect(result).toBeTruthy()
      expect(within(result as HTMLElement).getByText(t('review.group.result.partial', {
        done: 2,
        total: 3,
        failed: 1,
      }))).toBeTruthy()
    })
    const result = document.querySelector('.dsh-oi-v2reviewGroupResult') as HTMLElement
    expect(within(result).getByText(t('bulk.failure.line', {
      title: 'Add a changelog note',
      reason: 'changed elsewhere',
    }))).toBeTruthy()
    expect(diagnostics.getSnapshot().counts['review.suppressed']).toBe(2)
    expect(diagnostics.getSnapshot().counts['review.promoted']).toBe(0)
  })

  it('nests a sibling group inside its own Session group when grouping is on', () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot(siblingCandidates(), {
        counts: countsOf({ candidates: 5 }),
      }))),
      createPageStore({ tab: 'candidates', groupBy: 'session' }),
      { candidates: fakeCandidates() },
    )

    const docs = screen.getByRole('region', { name: 'Docs review' })
    const toggle = within(docs).getByRole('button', { name: /Suggestions from turn 4/u })
    expect(toggle.textContent).toContain(t('review.group.suggestions.other', { count: 3 }))
    expect(within(docs).getByRole('button', {
      name: t('a11y.selectItem', { title: 'Solo ask from turn five' }),
    })).toBeTruthy()

    const other = screen.getByRole('region', { name: 'Other review' })
    expect(within(other).queryByRole('button', { name: /Suggestions from turn 4/u })).toBeNull()
    expect(within(other).getByRole('button', {
      name: t('a11y.selectItem', { title: 'Other session ask' }),
    })).toBeTruthy()
  })
})

describe('review decision pane', () => {
  it('shows the labelled decision pane for the selected suggestion', () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot([candidateItem({ title: 'Suggested thing' })]))),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )
    fireEvent.click(rowSelect('Suggested thing'))

    const detail = screen.getByRole('region', { name: t('detail.aria') })
    expect(within(detail).getByText(t('candidate.context.decision'))).toBeTruthy()
    expect(within(detail).getByText(t('candidate.source.title'))).toBeTruthy()
    expect(within(detail).getByText(t('candidate.decide.corrections'))).toBeTruthy()
    expect(within(detail).getByText(t('candidate.decide.consequences'))).toBeTruthy()
    // Wide keeps the row's one-click pair: the pane explains, it does not
    // duplicate the controls with an identical accessible name.
    expect(within(detail).queryByRole('button', { name: t('candidate.action.promote') })).toBeNull()
  })

  it('feeds the corrected kind and title into the promote write', async () => {
    const promote = vi.fn<CandidateActions['promote']>(async () => ({ ok: true }))
    renderPage(
      new FakeInbox(readyState(makeSnapshot([candidateItem({ title: 'Suggested thing' })]))),
      createPageStore({ tab: 'candidates' }),
      { candidates: { ...fakeCandidates(), promote } },
    )
    fireEvent.click(rowSelect('Suggested thing'))
    const detail = screen.getByRole('region', { name: t('detail.aria') })

    fireEvent.click(within(detail).getByRole('button', {
      name: t('candidate.kind.choose', { title: 'Suggested thing' }),
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('kind.task') }))
    fireEvent.click(within(detail).getByRole('button', { name: t('candidate.title.edit') }))
    fireEvent.change(within(detail).getByRole('textbox', { name: t('candidate.title.label') }), {
      target: { value: 'Corrected things' },
    })
    fireEvent.click(screen.getByRole('button', { name: t('candidate.action.promote') }))

    await waitFor(() => {
      expect(promote).toHaveBeenCalledTimes(1)
    })
    expect(promote.mock.calls[0]?.[1]).toMatchObject({ kind: 'task', title: 'Corrected things' })
  })

  it('carries the decision pair in the pushed narrow pane', async () => {
    const restore = installWidth(390)
    try {
      const promote = vi.fn<CandidateActions['promote']>(async () => ({ ok: true }))
      renderPage(
        new FakeInbox(readyState(makeSnapshot([candidateItem({ title: 'Pushed suggestion' })]))),
        createPageStore({ tab: 'candidates' }),
        { candidates: { ...fakeCandidates(), promote } },
      )
      fireEvent.click(rowSelect('Pushed suggestion'))
      const detail = screen.getByRole('region', { name: t('detail.aria') })
      fireEvent.click(within(detail).getByRole('button', { name: t('candidate.action.promote') }))
      await waitFor(() => {
        expect(promote).toHaveBeenCalledTimes(1)
      })
    } finally {
      restore()
    }
  })

  it('invites a selection with Review copy when nothing is selected', () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot([candidateItem()]))),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )
    expect(screen.getByText(t('review.pane.empty.title'))).toBeTruthy()
    expect(screen.getByText(t('review.pane.empty.body'))).toBeTruthy()
    expect(screen.queryByText(t('detail.empty.body'))).toBeNull()
  })

  it('states the section caption with the Host count', () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot([candidateItem()], { counts: countsOf({ candidates: 1 }) }))),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )
    expect(screen.getByText(t('candidates.caption', { count: 1 }))).toBeTruthy()
  })

  it('states an absent candidate seam instead of enabling a dead click', () => {
    renderPage(
      new FakeInbox(readyState(makeSnapshot([candidateItem({ title: 'No seam' })]))),
      createPageStore({ tab: 'candidates' }),
    )
    expect(screen.getByText(t('candidate.unavailable'))).toBeTruthy()
    expect(screen.getByRole('button', { name: t('candidate.action.promote') })).toHaveProperty('disabled', true)
  })

  it('names the automatic check for a plan-fold sibling group', () => {
    const plan = (id: string, firstSeenAt: number): OpenItemRecord => candidateItem({
      id,
      title: 'Plan left unfinished',
      quote: `Plan item ${id}`,
      detectedBy: ['log-fold'],
      history: [{ at: 1_000, action: 'raised', detail: 'todo/write:unfinished-plan' }],
      source: { sessionId: 'session-1', sessionTitle: 'Plan review', turn: 6 },
      firstSeenAt,
    })
    renderPage(
      new FakeInbox(readyState(makeSnapshot([plan('p1', 1_000), plan('p2', 2_000)]))),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )
    expect(screen.getByText(t('candidate.evidence.auto'))).toBeTruthy()
    expect(screen.queryByText(t('candidate.evidence.detail'))).toBeNull()
  })
})

describe('automatic closure notice (R3)', () => {
  /** The `hello` probe carrying one expiry report. */
  function helloWithExpiry(report: CandidateExpiryReport): HelloValue {
    return { ...helloWith({ hasExpiryReport: true }), candidateExpiry: report }
  }

  it('states the closed count and reasons and links to History without touching counts', () => {
    const snapshot = makeSnapshot([candidateItem()], {
      counts: countsOf({ needsYou: 2, candidates: 1 }),
    })
    const hello = helloWithExpiry({
      closed: 3,
      lastClosedAt: 5_000,
      reasons: [
        { code: 'user/message:superseded', count: 2 },
        { code: 'prose-gate:superseded-by-cap', count: 1 },
        { code: 'unknown:code', count: 0 },
      ],
    })
    const page = createPageStore({ tab: 'candidates' })
    renderPage(new FakeInbox(readyState(snapshot, { hello })), page, { candidates: fakeCandidates() })

    const notice = screen.getByRole('region', { name: t('review.decay.aria') })
    expect(within(notice).getByText(t('review.decay.notice.other', { count: 3 }))).toBeTruthy()
    // Closed suggestions are not Needs you: the Host's counts stand.
    expect(screen.getByText(t('page.count.needsYou.other', { count: 2 }))).toBeTruthy()
    expect(screen.getByText(t('page.count.candidates.one', { count: 1 }))).toBeTruthy()

    const why = within(notice).getByRole('button', { name: t('review.decay.why') })
    const contentId = why.getAttribute('aria-controls') ?? ''
    expect(document.getElementById(contentId)?.hidden).toBe(true)
    fireEvent.click(why)
    const content = document.getElementById(contentId)
    expect(content?.hidden).toBe(false)
    expect(within(content as HTMLElement).getByText(t('review.decay.reasonLine', {
      reason: t('review.decay.reason.superseded'),
      count: 2,
    }))).toBeTruthy()
    expect(within(content as HTMLElement).getByText(t('review.decay.reasonLine', {
      reason: t('review.decay.reason.cap'),
      count: 1,
    }))).toBeTruthy()
    // A zero bucket is not rendered as a claim.
    expect(screen.queryByText(t('review.decay.reasonLine', {
      reason: t('review.decay.reason.other'),
      count: 0,
    }))).toBeNull()

    fireEvent.click(within(notice).getByRole('button', { name: t('review.decay.history') }))
    expect(page.getSnapshot().filters.tab).toBe('resolved')
  })

  it('makes no expiry claim when the Host omits the report or reports zero', () => {
    const snapshot = makeSnapshot([candidateItem()], { counts: countsOf({ candidates: 1 }) })
    const first = renderPage(
      new FakeInbox(readyState(snapshot, { hello: helloWith() })),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )
    expect(screen.queryByRole('region', { name: t('review.decay.aria') })).toBeNull()
    expect(screen.queryByText(/closed automatically/u)).toBeNull()
    first.unmount()

    renderPage(
      new FakeInbox(readyState(snapshot, { hello: helloWithExpiry({ closed: 0, reasons: [] }) })),
      createPageStore({ tab: 'candidates' }),
      { candidates: fakeCandidates() },
    )
    expect(screen.queryByRole('region', { name: t('review.decay.aria') })).toBeNull()
    expect(screen.queryByText(/closed automatically/u)).toBeNull()
  })
})

describe('deferral: wake time, count, wake-now and change (R5)', () => {
  /** One snoozed record whose wake moment is two hours out. */
  function snoozedItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
    return makeItem({
      id: 'snoozed-1',
      state: 'snoozed',
      title: 'Deferred decision',
      snoozedUntil: Date.now() + 2 * 3_600_000 + 60_000,
      history: [{ at: 1_000, action: 'raised' }, { at: 2_000, action: 'snoozed' }],
      ...overrides,
    })
  }

  it('shows the Snoozed filter count and the wake time, and wakes now through the seam', async () => {
    const snooze = vi.fn(async (item: OpenItemRecord, _until: number, _options?: SnoozeOptions) => ({ item }))
    const diagnostics = createDiagnostics({ now: () => 0 })
    const inbox = new FakeInbox(readyState(
      makeSnapshot([snoozedItem()], { counts: countsOf({ needsYou: 0, snoozed: 1 }) }),
    ))
    const page = createPageStore()
    renderPage(inbox, page, { snooze, diagnostics })

    fireEvent.click(screen.getByRole('button', { name: t('page.count.snoozed.one', { count: 1 }) }))
    expect(page.getSnapshot().filters.tab).toBe('snoozed')
    markRead(inbox, 'snoozed')
    await waitFor(() => {
      expect(screen.getByText('Deferred decision')).toBeTruthy()
    })
    // The row states the wake promise in words.
    expect(screen.getByText(t('row.snoozed', { time: t('time.in.hours', { count: 2 }) }))).toBeTruthy()

    fireEvent.click(rowSelect('Deferred decision'))
    fireEvent.click(screen.getByRole('button', { name: /Snoozed — wakes/u }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('detail.snooze.wakeNow') }))

    await waitFor(() => {
      expect(snooze).toHaveBeenCalledTimes(1)
    })
    const call = snooze.mock.calls[0]
    expect(call?.[0]).toMatchObject({ id: 'snoozed-1' })
    expect(call?.[2]).toEqual({ wakeNow: true })
    await waitFor(() => {
      expect(answerNotices.getSnapshot()?.text).toBe(t('inbox.wakeNow', { title: 'Deferred decision' }))
    })
    // The composition root records snooze counters in its own handler; the page
    // must not record them a second time.
    expect(diagnostics.getSnapshot().counts['snooze.woken']).toBe(0)
    expect(diagnostics.getSnapshot().counts['snooze.set']).toBe(0)
  })

  it('changes the wake time from the SnoozeMenu keyboard path', async () => {
    const snooze = vi.fn(async (item: OpenItemRecord, _until: number, _options?: SnoozeOptions) => ({ item }))
    const diagnostics = createDiagnostics({ now: () => 0 })
    renderPage(
      new FakeInbox(readyState(makeSnapshot([snoozedItem()], {
        counts: countsOf({ needsYou: 0, snoozed: 1 }),
      }))),
      createPageStore({ tab: 'snoozed' }),
      { snooze, diagnostics },
    )

    fireEvent.keyDown(document, { key: 'j', code: 'KeyJ' })
    fireEvent.keyDown(document, { key: 's', code: 'KeyS' })
    await waitFor(() => {
      expect(screen.getByRole('menu')).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('menuitem', { name: t('detail.snooze.tomorrow') }))

    await waitFor(() => {
      expect(snooze).toHaveBeenCalledTimes(1)
    })
    const until = snooze.mock.calls[0]?.[1] ?? 0
    expect(until).toBeGreaterThan(Date.now() + 86_000_000)
    // A re-snooze is a plain snooze: no wake flag, and no page-owned counter.
    expect(snooze.mock.calls[0]?.[2]).toBeUndefined()
    expect(diagnostics.getSnapshot().counts['snooze.set']).toBe(0)
  })

  it('offers the one Undo for a snooze and reverses through the seam', async () => {
    const undo = vi.fn(async () => undefined)
    const snooze = vi.fn(async (item: OpenItemRecord) => ({ item, undo }))
    renderPage(
      new FakeInbox(readyState(makeSnapshot([snoozedItem()], {
        counts: countsOf({ needsYou: 0, snoozed: 1 }),
      }))),
      createPageStore({ tab: 'snoozed' }),
      { snooze },
    )

    fireEvent.click(rowSelect('Deferred decision'))
    fireEvent.click(screen.getByRole('button', { name: /Snoozed — wakes/u }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('detail.snooze.1h') }))

    await waitFor(() => {
      expect(snooze).toHaveBeenCalledTimes(1)
    })
    const notice = answerNotices.getSnapshot()
    expect(notice?.action?.label).toBe(t('inbox.undo'))
    notice?.action?.run()
    await waitFor(() => {
      expect(undo).toHaveBeenCalledTimes(1)
    })
  })

  it('shows the repeated-snooze hint only when the history proves it', async () => {
    const twice = snoozedItem({
      id: 'twice',
      title: 'Deferred twice',
      history: [
        { at: 1_000, action: 'raised' },
        { at: 2_000, action: 'snoozed' },
        { at: 3_000, action: 'woken' },
        { at: 4_000, action: 'snoozed' },
      ],
    })
    const once = snoozedItem({ id: 'once', title: 'Deferred once' })
    const first = renderPage(
      new FakeInbox(readyState(makeSnapshot([twice, once], {
        counts: countsOf({ needsYou: 0, snoozed: 2 }),
      }))),
      createPageStore({ tab: 'snoozed' }),
    )

    await waitFor(() => {
      expect(screen.getByText('Deferred twice')).toBeTruthy()
    })
    expect(screen.getByText(t('snooze.repeated', { count: 2 }))).toBeTruthy()
    // One deferral is not "snoozed more than once".
    expect(screen.getAllByText(t('snooze.repeated', { count: 2 }))).toHaveLength(1)
    expect(screen.getByText('Deferred once')).toBeTruthy()
    first.unmount()

    // A woken row keeps its history, but an open item makes no deferral claim.
    const open = makeItem({
      id: 'open',
      title: 'Open after waking',
      history: [
        { at: 1_000, action: 'raised' },
        { at: 2_000, action: 'snoozed' },
        { at: 3_000, action: 'snoozed' },
        { at: 4_000, action: 'woken' },
      ],
    })
    renderPage(new FakeInbox(readyState(makeSnapshot([open], {
      counts: countsOf({ needsYou: 1 }),
    }))))
    expect(screen.getByText('Open after waking')).toBeTruthy()
    expect(screen.queryByText(t('snooze.repeated', { count: 2 }))).toBeNull()
  })
})

describe('capture-settings discoverability', () => {
  it('points to the Settings section from the empty Review queue', () => {
    const page = createPageStore()
    page.actions.setTab('candidates')
    renderPage(new FakeInbox(readyState(makeSnapshot([]))), page)
    expect(screen.getByText(t('settings.pointer'))).toBeTruthy()
  })

  it('does not repeat the settings pointer on a non-empty Review queue', () => {
    const page = createPageStore()
    page.actions.setTab('candidates')
    renderPage(new FakeInbox(readyState(makeSnapshot([makeItem({
      id: 'suggested-1',
      tier: 'candidate',
      state: 'open',
      title: 'Suggested change',
    })]))), page)
    expect(screen.queryByText(t('settings.pointer'))).toBeNull()
  })
})
