/**
 * Phase 2 queue derivations: urgency-first order with reasons, explicit
 * `InboxSort` helpers, the grouping projection (and its count invariant), the
 * showing-X-of-Y facts, the new-since view and candidate sibling grouping.
 *
 * Negative-first where a claim is involved: filtering must never change the
 * Host's counts, grouping must never lose a row, and a new-since view with no
 * watermark must select nothing rather than everything.
 */
import { describe, expect, it } from 'vitest'

import {
  AGE_REASON_THRESHOLD_MS,
  candidateSiblingKeyOf,
  compareUrgencyFirst,
  groupCandidateSiblings,
  groupQueue,
  groupedItemCount,
  groupingCountInvariant,
  orderByUrgency,
  queueReasonsOf,
  showingFactsOf,
  urgencyView,
} from '../../src/client/derive/queue'
import {
  ALL_WORKSPACES,
  UNGROUPED_WORKSPACE,
  INITIAL_FILTERS,
  type PageFilters,
} from '../../src/client/data/page-store'
import {
  compareInboxSort,
  deriveInboxView,
  isInboxSort,
  isNewSince,
  newSinceCount,
  newSinceItems,
  sortInboxItems,
  workspaceCountInvariant,
} from '../../src/client/derive/inbox-view'
import {
  compareRegisterSort,
  sortRegisterItemsBy,
} from '../../src/client/derive/register-view'
import { makeItem, makeSessionRow, makeSnapshot, makeWorkspaceRow } from './fixtures'

const FILTERS: PageFilters = { tab: 'needs-you', groupBy: 'session', workspace: ALL_WORKSPACES, search: '' }

describe('urgency-first ordering (D1)', () => {
  it('puts blocking first, then severity, then longest waiting, then id', () => {
    const items = [
      makeItem({ id: 'normal', severity: 2, firstSeenAt: 1, blocking: false }),
      makeItem({ id: 'blocking-low', severity: 3, firstSeenAt: 9, blocking: true }),
      makeItem({ id: 'urgent', severity: 1, firstSeenAt: 5, blocking: false }),
      makeItem({ id: 'urgent-older', severity: 1, firstSeenAt: 2, blocking: false }),
      makeItem({ id: 'tie-b', severity: 2, firstSeenAt: 1, blocking: false }),
    ]
    expect(orderByUrgency(items).map(item => item.id)).toEqual([
      'blocking-low',
      'urgent-older',
      'urgent',
      'normal',
      'tie-b',
    ])
    // The comparator is a total order, so a second sort cannot move rows.
    const once = orderByUrgency(items)
    expect(orderByUrgency(once).map(item => item.id)).toEqual(once.map(item => item.id))
    expect(compareUrgencyFirst(items[0]!, items[0]!)).toBe(0)
  })

  it('explains why a row is near the top without inventing reasons', () => {
    const now = 1_000 + AGE_REASON_THRESHOLD_MS
    const blockingUrgent = makeItem({ id: 'a', severity: 1, blocking: true, firstSeenAt: 500 })
    expect(queueReasonsOf(blockingUrgent, { now })).toEqual([
      { kind: 'blocking' },
      { kind: 'severity', value: 1 },
      { kind: 'age', value: 500 },
    ])
    // A normal row that just arrived has no "why": it is simply in the queue.
    expect(queueReasonsOf(makeItem({ id: 'b', severity: 2, firstSeenAt: now - 1_000, blocking: false }), { now }))
      .toEqual([])
    // New is only claimed inside a real watermark window.
    expect(queueReasonsOf(makeItem({ id: 'c', firstSeenAt: 4_000 }), { watermark: 3_000 }))
      .toEqual([{ kind: 'new' }])
    expect(queueReasonsOf(makeItem({ id: 'd', firstSeenAt: 4_000 }), { watermark: 0 })).toEqual([])
  })

  it('attaches reasons in the same order as the queue', () => {
    const view = urgencyView([
      makeItem({ id: 'plain', severity: 2 }),
      makeItem({ id: 'blocking', severity: 3, blocking: true }),
    ])
    expect(view.map(row => row.item.id)).toEqual(['blocking', 'plain'])
    expect(view[0]?.reasons).toEqual([{ kind: 'blocking' }])
  })
})

describe('explicit InboxSort helpers', () => {
  const items = [
    makeItem({ id: 'b', severity: 2, firstSeenAt: 20 }),
    makeItem({ id: 'a', severity: 1, firstSeenAt: 30 }),
    makeItem({ id: 'c', severity: 1, firstSeenAt: 10 }),
  ]

  it('mirrors the wire total order, including the id tie-break', () => {
    expect(sortInboxItems(items, 'urgency').map(item => item.id)).toEqual(['c', 'a', 'b'])
    expect(sortInboxItems(items, 'oldest').map(item => item.id)).toEqual(['c', 'b', 'a'])
    expect(sortInboxItems(items, 'newest').map(item => item.id)).toEqual(['a', 'b', 'c'])
    const tied = [
      makeItem({ id: 'z', firstSeenAt: 5 }),
      makeItem({ id: 'a', firstSeenAt: 5 }),
    ]
    expect(sortInboxItems(tied, 'newest').map(item => item.id)).toEqual(['a', 'z'])
    expect(compareInboxSort(tied[0]!, tied[1]!, 'newest')).toBeGreaterThan(0)
    expect(isInboxSort('newest')).toBe(true)
    expect(isInboxSort('sideways')).toBe(false)
  })

  it('sorts the derived page view without changing its counts or facets', () => {
    const snapshot = makeSnapshot(items, {
      counts: { needsYou: 3, candidates: 0, awaiting: 0, snoozed: 0, resolved: 0, newSinceLastVisit: 0, earlierRecordsPruned: false },
      workspaces: [
        makeWorkspaceRow({ workspaceId: 'workspace-1', title: 'Hookshot', itemCount: 3 }),
      ],
    })
    const urgency = deriveInboxView(snapshot, FILTERS)
    const newest = deriveInboxView(snapshot, { ...FILTERS, sort: 'newest' })
    const oldest = deriveInboxView(snapshot, { ...FILTERS, sort: 'oldest' })
    expect(urgency.items.map(item => item.id)).toEqual(['c', 'a', 'b'])
    expect(newest.items.map(item => item.id)).toEqual(['a', 'b', 'c'])
    expect(oldest.items.map(item => item.id)).toEqual(['c', 'b', 'a'])
    for (const view of [urgency, newest, oldest]) {
      expect(view.counts).toEqual(urgency.counts)
      expect(view.sectionTotal).toBe(3)
      expect(workspaceCountInvariant(view)).toEqual({ facets: 3, items: 3 })
    }
  })

  it('carries the explicit sort through session grouping', () => {
    const snapshot = makeSnapshot([
      makeItem({ id: 'old', source: { sessionId: 's1' }, firstSeenAt: 10 }),
      makeItem({ id: 'new', source: { sessionId: 's1' }, firstSeenAt: 20 }),
    ])
    const view = deriveInboxView(snapshot, { ...FILTERS, sort: 'newest' })
    expect(view.sessionGroups[0]?.items.map(item => item.id)).toEqual(['new', 'old'])
    const grouped = groupQueue(view.items, 'session', { snapshot, compare: compareUrgencyFirst })
    expect(groupingCountInvariant(view.items, grouped)).toEqual({ grouped: 2, total: 2 })
  })

  it('has a total register order for the same sort vocabulary', () => {
    const records = [
      makeItem({ id: 'b', state: 'resolved', resolvedAt: 10, retention: { class: 'active' } }),
      makeItem({ id: 'a', state: 'resolved', resolvedAt: 10, retention: { class: 'active' } }),
      makeItem({ id: 'c', state: 'resolved', resolvedAt: 20, retention: { class: 'active' } }),
    ]
    expect(sortRegisterItemsBy(records, 'newest').map(record => record.id)).toEqual(['c', 'a', 'b'])
    expect(sortRegisterItemsBy(records, 'urgency').map(record => record.id)).toEqual(['c', 'a', 'b'])
    expect(sortRegisterItemsBy(records, 'oldest').map(record => record.id)).toEqual(['a', 'b', 'c'])
    expect(compareRegisterSort(records[0]!, records[1]!, 'oldest')).toBeGreaterThan(0)
  })
})

describe('new-since view over the last-visit watermark', () => {
  const items = [
    makeItem({ id: 'old', firstSeenAt: 1_000 }),
    makeItem({ id: 'new', firstSeenAt: 5_000 }),
    makeItem({ id: 'newer', firstSeenAt: 9_000 }),
  ]

  it('selects records at or after the watermark and nothing without one', () => {
    expect(newSinceItems(items, 5_000).map(item => item.id)).toEqual(['new', 'newer'])
    expect(newSinceCount(items, 5_000)).toBe(2)
    expect(isNewSince(items[1]!, 5_000)).toBe(true)
    // A missing marker never means "everything is new".
    expect(newSinceItems(items, 0)).toEqual([])
    expect(isNewSince(items[0]!, -1)).toBe(false)
  })

  it('narrows the page view without touching the Host counts', () => {
    const snapshot = makeSnapshot(items, {
      counts: { needsYou: 3, candidates: 0, awaiting: 0, snoozed: 0, resolved: 0, newSinceLastVisit: 2, earlierRecordsPruned: false },
    })
    const view = deriveInboxView(snapshot, { ...FILTERS, newSince: 5_000 })
    expect(view.items.map(item => item.id)).toEqual(['new', 'newer'])
    expect(view.narrowed).toBe(true)
    expect(view.counts.needsYou).toBe(3)
    expect(workspaceCountInvariant(view)).toEqual({ facets: 2, items: 2 })
  })
})

describe('grouping projection', () => {
  const items = [
    makeItem({ id: 'a', source: { sessionId: 's1', workspace: { workspaceId: 'workspace-1', title: 'Hookshot' } } }),
    makeItem({ id: 'b', source: { sessionId: 's1', workspace: { workspaceId: 'workspace-1', title: 'Hookshot' } } }),
    makeItem({ id: 'c', source: { sessionId: 's2' } }),
  ]
  const snapshot = makeSnapshot(items, {
    workspaces: [
      makeWorkspaceRow({ workspaceId: 'workspace-1', title: 'Hookshot' }),
      makeWorkspaceRow({ workspaceId: undefined, title: 'Ungrouped' }),
    ],
    sessions: [makeSessionRow({ sessionId: 's1' }), makeSessionRow({ sessionId: 's2' })],
  })

  it('projects every item into exactly one leaf group', () => {
    const bySession = groupQueue(items, 'session', { snapshot })
    expect(bySession.by).toBe('session')
    expect(groupedItemCount(bySession)).toBe(3)
    expect(groupingCountInvariant(items, bySession)).toEqual({ grouped: 3, total: 3 })

    const byWorkspace = groupQueue(items, 'workspace', { snapshot })
    expect(byWorkspace.by).toBe('workspace')
    expect(groupedItemCount(byWorkspace)).toBe(3)
    expect(groupingCountInvariant(items, byWorkspace)).toEqual({ grouped: 3, total: 3 })
    const workspaceGroups = byWorkspace.by === 'workspace' ? byWorkspace.groups : []
    expect(workspaceGroups.map(group => group.key)).toEqual(['workspace-1', UNGROUPED_WORKSPACE])
  })

  it('is lossless for the derived page view in both axes', () => {
    const sessionView = deriveInboxView(snapshot, FILTERS)
    const workspaceView = deriveInboxView(snapshot, { ...FILTERS, groupBy: 'workspace' })
    expect(groupingCountInvariant(sessionView.items, groupQueue(sessionView.items, 'session', { snapshot })))
      .toEqual({ grouped: 3, total: 3 })
    expect(groupingCountInvariant(workspaceView.items, groupQueue(workspaceView.items, 'workspace', { snapshot })))
      .toEqual({ grouped: 3, total: 3 })
  })
})

describe('showing X of Y facts', () => {
  const items = [
    makeItem({
      id: 'a',
      title: 'Alpha migration',
      source: { sessionId: 's1', workspace: { workspaceId: 'w1', title: 'Hookshot' } },
    }),
    makeItem({
      id: 'b',
      title: 'Beta',
      source: { sessionId: 's1', workspace: { workspaceId: 'w1', title: 'Hookshot' } },
    }),
    makeItem({
      id: 'c',
      title: 'Gamma',
      source: { sessionId: 's2', workspace: { workspaceId: 'w2', title: 'NX2navi' } },
    }),
  ]
  const snapshot = makeSnapshot(items, {
    workspaces: [
      makeWorkspaceRow({ workspaceId: 'w1', title: 'Hookshot' }),
      makeWorkspaceRow({ workspaceId: 'w2', title: 'NX2navi' }),
    ],
    sessions: [
      makeSessionRow({ sessionId: 's1', title: 'Hookshot review' }),
      makeSessionRow({ sessionId: 's2', title: 'Design pass' }),
    ],
  })

  it('names the shown window against the unfiltered section total', () => {
    const filters: PageFilters = { ...FILTERS, search: 'alpha', workspace: 'w1', sessionId: 's1' }
    const view = deriveInboxView(snapshot, filters)
    expect(view.items.map(item => item.id)).toEqual(['a'])
    // sectionTotal is already narrowed (1); the honest denominator is the section (3).
    expect(view.sectionTotal).toBe(1)
    const facts = showingFactsOf(view, filters, snapshot)
    expect(facts).toEqual({
      shown: 1,
      total: 3,
      narrowed: true,
      filters: [
        { kind: 'search', value: 'alpha' },
        { kind: 'workspace', key: 'w1', title: 'Hookshot' },
        { kind: 'session', sessionId: 's1', title: 'Hookshot review' },
      ],
    })
  })

  it('says 3 of 3 when nothing narrows, and still names a new-since view', () => {
    const view = deriveInboxView(snapshot, FILTERS)
    expect(showingFactsOf(view, FILTERS, snapshot)).toEqual({ shown: 3, total: 3, narrowed: false, filters: [] })

    const since = deriveInboxView(snapshot, { ...FILTERS, newSince: 2_000 })
    const facts = showingFactsOf(since, { ...FILTERS, newSince: 2_000 }, snapshot)
    expect(facts.total).toBe(3)
    expect(facts.filters).toEqual([{ kind: 'newSince' }])
  })
})

describe('candidate sibling grouping', () => {
  const makeCandidate = (overrides: Parameters<typeof makeItem>[0]): ReturnType<typeof makeItem> =>
    makeItem({ tier: 'candidate', severity: 3, detectedBy: ['regex-gate'], ...overrides })

  it('groups candidates by session, turn and detector', () => {
    const items = [
      makeCandidate({ id: 'a1', source: { sessionId: 's1', turn: 4 }, firstSeenAt: 2 }),
      makeCandidate({ id: 'a2', source: { sessionId: 's1', turn: 4 }, firstSeenAt: 1 }),
      makeCandidate({ id: 'b1', source: { sessionId: 's1', turn: 5 }, firstSeenAt: 3 }),
      makeCandidate({ id: 'c1', source: { sessionId: 's1', turn: 4 }, detectedBy: ['llm'] }),
      makeCandidate({ id: 'd1', source: { sessionId: 's2', turn: 4 } }),
      // A structural row is never a sibling, and a tombstone is not shown.
      makeItem({ id: 'structural', source: { sessionId: 's1', turn: 4 } }),
      makeCandidate({ id: 'deleted', source: { sessionId: 's1', turn: 4 }, deletedAt: 1 }),
    ]
    const groups = groupCandidateSiblings(items)
    expect(groups.map(group => group.items.map(item => item.id))).toEqual([
      ['c1'],
      ['a2', 'a1'],
      ['b1'],
      ['d1'],
    ])
    expect(groups[0]?.detectors).toEqual(['llm'])
    expect(groups[1]?.detectors).toEqual(['regex-gate'])
    expect(groups[1]?.turn).toBe(4)
    expect(candidateSiblingKeyOf(items[0]!)).toBe(candidateSiblingKeyOf(items[1]!))
    expect(candidateSiblingKeyOf(items[0]!)).not.toBe(candidateSiblingKeyOf(items[2]!))
  })

  it('keeps candidates without a turn or detector grouped by what is known', () => {
    const groups = groupCandidateSiblings([
      makeCandidate({ id: 'x', source: { sessionId: 's1' }, detectedBy: [] }),
      makeCandidate({ id: 'y', source: { sessionId: 's1' }, detectedBy: [] }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.items.map(item => item.id)).toEqual(['x', 'y'])
    expect(groups[0]?.turn).toBeUndefined()
  })
})

describe('counts invariant under every filter', () => {
  it('never changes the Host counts when search, workspace, session, sort or new-since narrow', () => {
    const snapshot = makeSnapshot([
      makeItem({
        id: 'a',
        title: 'Registry approval',
        firstSeenAt: 100,
        source: { sessionId: 's1', workspace: { workspaceId: 'w1', title: 'Hookshot' } },
      }),
      makeItem({ id: 'b', title: 'Colour count', firstSeenAt: 900, source: { sessionId: 's2' } }),
    ], {
      counts: { needsYou: 2, candidates: 0, awaiting: 0, snoozed: 0, resolved: 0, newSinceLastVisit: 1, earlierRecordsPruned: false },
    })
    const filters: PageFilters[] = [
      { ...FILTERS, search: 'registry' },
      { ...FILTERS, workspace: 'w1' },
      { ...FILTERS, sessionId: 's2' },
      { ...FILTERS, sort: 'newest' },
      { ...FILTERS, newSince: 500 },
      { ...FILTERS, search: 'nothing-matches' },
    ]
    for (const filter of filters) {
      const view = deriveInboxView(snapshot, filter)
      expect(view.counts, JSON.stringify(filter)).toEqual({
        needsYou: 2,
        candidates: 0,
        snoozed: 0,
        resolved: 0,
      })
      expect(workspaceCountInvariant(view), JSON.stringify(filter))
        .toEqual({ facets: view.sectionTotal, items: view.sectionTotal })
    }
  })

  it('keeps INITIAL_FILTERS free of the new optional fields for compatibility', () => {
    expect(INITIAL_FILTERS).not.toHaveProperty('sort')
    expect(INITIAL_FILTERS).not.toHaveProperty('newSince')
  })
})
