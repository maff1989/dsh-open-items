/**
 * Pure Phase 2 queue derivations: urgency-first order with its reasons, the
 * session/workspace grouping projection, the "showing X of Y — filtered by …"
 * facts, and candidate sibling grouping.
 *
 * Everything here is synchronous and dependency-free apart from the existing
 * pure derivations in `./inbox-view`, so the rules are testable without a DOM.
 * The Phase 4 page composes these; no component re-implements a rule, and no
 * shape here carries copy — the copy module (`../data/copy-contract`) owns the
 * words.
 *
 * Ordering has two distinct meanings, deliberately:
 *
 * - `compareUrgencyFirst` is the Phase 4 page order (D1): blocking first, then
 *   severity, then longest waiting. It is applied to the loaded section.
 * - `sortInboxItems` (in `./inbox-view`) mirrors the Host's wire `InboxSort`
 *   total order exactly, so client paging never disagrees with the Host. The
 *   wire's `urgency` does not know about `blocking`.
 *
 * Reasons explain why a row is near the top, not what to do: `blocking`,
 * `severity` (urgent), `age` (waited past the threshold) and `new` (inside the
 * last-visit window).
 *
 * @module dsh-open-items/client/derive/queue
 */
import type { InboxSnapshot, OpenItemRecord } from '../../shared/schema'
import {
  ALL_WORKSPACES,
  UNGROUPED_WORKSPACE,
  type GroupBy,
  type PageFilters,
} from '../data/page-store'
import type { SessionTitleResolver } from '../format'
import {
  compareItems,
  groupBySession,
  groupByWorkspace,
  isCandidate,
  isNewSince,
  itemsForTab,
  type InboxView,
  type SessionGroupView,
  type WorkspaceGroupView,
} from './inbox-view'

/** Why one row is ranked where it is (Phase 4 row "why"). */
export type QueueReasonKind = 'blocking' | 'severity' | 'age' | 'new'

/** One reason a queue row is surfaced; `value` carries the dated moment/severity. */
export interface QueueReason {
  readonly kind: QueueReasonKind
  /**
   * `severity`: the item's severity (1–3). `age`: epoch ms the item was first
   * seen. Absent for `blocking` and `new`.
   */
  readonly value?: number
}

/** One item and the reasons it sits where it does. */
export interface QueuedItem {
  readonly item: OpenItemRecord
  readonly reasons: readonly QueueReason[]
}

/** A record that has waited at least this long earns the `age` reason. */
export const AGE_REASON_THRESHOLD_MS = 24 * 60 * 60 * 1000

/** Inputs to reason derivation (all optional so derivation stays pure). */
export interface QueueReasonOptions {
  /** Current epoch ms; absent disables the `age` reason. */
  readonly now?: number
  /** Last-visit watermark; absent/0 disables the `new` reason. */
  readonly watermark?: number
  /** Override the age threshold for tests or a different density. */
  readonly ageThresholdMs?: number
}

/**
 * The reasons one record is in the queue, in display order.
 *
 * `severity` is reported only for an urgent (severity 1) row: severity 2/3 are
 * the baseline, so claiming them as a reason would explain nothing.
 * @param item - durable record.
 * @param options - clock, watermark and age threshold.
 * @returns the applicable reasons (possibly empty).
 */
export function queueReasonsOf(
  item: OpenItemRecord,
  options: QueueReasonOptions = {},
): readonly QueueReason[] {
  const reasons: QueueReason[] = []
  if (item.blocking) reasons.push({ kind: 'blocking' })
  if (item.severity === 1) reasons.push({ kind: 'severity', value: item.severity })
  const threshold = options.ageThresholdMs ?? AGE_REASON_THRESHOLD_MS
  if (options.now !== undefined && item.firstSeenAt > 0 && options.now - item.firstSeenAt >= threshold) {
    reasons.push({ kind: 'age', value: item.firstSeenAt })
  }
  if (options.watermark !== undefined && isNewSince(item, options.watermark)) {
    reasons.push({ kind: 'new' })
  }
  return reasons
}

/**
 * The Phase 4 urgency-first comparator (D1): blocking first, then the shipped
 * triage order (severity, longest waiting, id). Total, so a render is stable.
 * @param left - first record.
 * @param right - second record.
 * @returns negative when `left` sorts first.
 */
export function compareUrgencyFirst(left: OpenItemRecord, right: OpenItemRecord): number {
  if (left.blocking !== right.blocking) return left.blocking ? -1 : 1
  return compareItems(left, right)
}

/**
 * Order items urgency-first (blocking, severity, longest waiting, id).
 * @param items - records to order.
 * @returns a new, totally ordered array.
 */
export function orderByUrgency(items: readonly OpenItemRecord[]): readonly OpenItemRecord[] {
  return [...items].sort(compareUrgencyFirst)
}

/**
 * Order items urgency-first and attach each item's reasons.
 * @param items - records to order.
 * @param options - clock, watermark and age threshold for the reasons.
 * @returns the ordered queue rows.
 */
export function urgencyView(
  items: readonly OpenItemRecord[],
  options: QueueReasonOptions = {},
): readonly QueuedItem[] {
  return orderByUrgency(items).map(item => ({ item, reasons: queueReasonsOf(item, options) }))
}

/** The grouping projection of one item list. */
export type QueueGrouping =
  | { readonly by: 'session'; readonly groups: readonly SessionGroupView[] }
  | { readonly by: 'workspace'; readonly groups: readonly WorkspaceGroupView[] }

/** Options of {@link groupQueue}. */
export interface GroupQueueOptions {
  readonly snapshot?: InboxSnapshot
  readonly resolveSessionTitle?: SessionTitleResolver
  /** Item order inside each group; defaults to the shipped triage order. */
  readonly compare?: (left: OpenItemRecord, right: OpenItemRecord) => number
}

/**
 * Project one item list through a grouping axis.
 *
 * The projection is lossless: every input item appears in exactly one leaf
 * group, which is what `groupingCountInvariant` asserts. It never filters, so
 * it cannot change a section count.
 * @param items - items after all narrowing, in the order the surface wants.
 * @param groupBy - session or workspace grouping.
 * @param options - snapshot for labels, title resolver and item comparator.
 * @returns the grouped projection.
 */
export function groupQueue(
  items: readonly OpenItemRecord[],
  groupBy: GroupBy,
  options: GroupQueueOptions = {},
): QueueGrouping {
  if (groupBy === 'workspace') {
    return {
      by: 'workspace',
      groups: groupByWorkspace(items, options.snapshot, options.resolveSessionTitle, options.compare),
    }
  }
  return {
    by: 'session',
    groups: groupBySession(items, options.snapshot, options.resolveSessionTitle, options.compare),
  }
}

/** How many leaf rows a grouping projection holds. */
export function groupedItemCount(grouping: QueueGrouping): number {
  if (grouping.by === 'session') {
    return grouping.groups.reduce((total, group) => total + group.items.length, 0)
  }
  return grouping.groups.reduce((total, group) => total + group.itemCount, 0)
}

/**
 * The grouping invariant: the projection holds exactly the items it was given.
 * The Phase 2 gate asserts this for both axes and for every filter combination,
 * so a grouping change can never silently hide a row that the counts still
 * include.
 * @param items - the input list.
 * @param grouping - its projection.
 * @returns both sides of the invariant.
 */
export function groupingCountInvariant(
  items: readonly OpenItemRecord[],
  grouping: QueueGrouping,
): { grouped: number; total: number } {
  return { grouped: groupedItemCount(grouping), total: items.length }
}

/** One active filter named by the scope line. */
export type ShowingFilter =
  | { readonly kind: 'search'; readonly value: string }
  | { readonly kind: 'workspace'; readonly key: string; readonly title?: string }
  | { readonly kind: 'session'; readonly sessionId: string; readonly title?: string }
  | { readonly kind: 'newSince' }

/** Facts behind "showing X of Y — filtered by …". */
export interface ShowingFacts {
  /** Rows the surface actually renders. */
  readonly shown: number
  /** Section size before any narrowing (the honest denominator). */
  readonly total: number
  /** Active filters, in copy order. */
  readonly filters: readonly ShowingFilter[]
  /** True when at least one filter hides rows. */
  readonly narrowed: boolean
}

/**
 * Compose the facts of the scope line for one derived page view.
 *
 * `total` is the section size before search/workspace/session/new-since narrowing
 * — not `view.sectionTotal`, which is already narrowed by search and session and
 * would make every filtered page say "showing 3 of 3". The counts themselves do
 * not change with a filter; this line only states the window.
 * @param view - derived page view.
 * @param filters - filters the view was derived with.
 * @param snapshot - current Host snapshot, used for titles and the denominator.
 * @returns the scope facts.
 */
export function showingFactsOf(
  view: InboxView,
  filters: PageFilters,
  snapshot?: InboxSnapshot,
): ShowingFacts {
  const filtersNamed: ShowingFilter[] = []
  const search = filters.search.trim()
  if (search !== '') filtersNamed.push({ kind: 'search', value: search })
  if (filters.workspace !== ALL_WORKSPACES) {
    const facet = view.facets.find(candidate => candidate.key === filters.workspace)
    const title = facet?.title
      ?? (filters.workspace === UNGROUPED_WORKSPACE
        ? undefined
        : snapshot?.workspaces.find(row => row.workspaceId === filters.workspace)?.title)
    filtersNamed.push({
      kind: 'workspace',
      key: filters.workspace,
      ...(title === undefined ? {} : { title }),
    })
  }
  if (filters.sessionId !== undefined) {
    const title = snapshot?.sessions.find(row => row.sessionId === filters.sessionId)?.title
    filtersNamed.push({
      kind: 'session',
      sessionId: filters.sessionId,
      ...(title === undefined ? {} : { title }),
    })
  }
  if (filters.newSince !== undefined && filters.newSince > 0) filtersNamed.push({ kind: 'newSince' })
  const total = snapshot === undefined
    ? view.sectionTotal
    : itemsForTab(snapshot.items, filters.tab).length
  return {
    shown: view.items.length,
    total,
    filters: filtersNamed,
    narrowed: filtersNamed.length > 0,
  }
}

/** One group of candidate siblings (same session, turn and detector). */
export interface CandidateSiblingGroup {
  /** Stable group key (`session`, `turn`, detectors). */
  readonly key: string
  readonly sessionId: string
  readonly turn: number | undefined
  /** Detector ids that produced the candidates, sorted for a stable key. */
  readonly detectors: readonly string[]
  /** The candidates in the group, in triage order. */
  readonly items: readonly OpenItemRecord[]
}

/** Stable detector list of one candidate: sorted and de-duplicated. */
function detectorsOf(item: OpenItemRecord): readonly string[] {
  return [...new Set(item.detectedBy)].sort()
}

/**
 * The sibling key of one candidate: same session, turn and detector set.
 *
 * A candidate with no turn or no detector still groups by what it does know, so
 * two siblings discovered in the same pass collapse together and a candidate
 * from a different pass does not. The key is for identity only — never copy.
 * @param item - candidate record.
 * @returns the stable key.
 */
export function candidateSiblingKeyOf(item: OpenItemRecord): string {
  const turn = item.source.turn === undefined ? '' : String(item.source.turn)
  return [item.source.sessionId, turn, ...detectorsOf(item)].join('\u0000')
}

/**
 * Group candidate rows by session/turn/detector (Phase 6 collapses them; this
 * is the derivation only, so the rule is tested before the UI exists).
 *
 * Only live candidate-tier rows are grouped: a structural item is never a
 * sibling of a suggestion, and a tombstone is not rendered.
 * @param items - records to group; non-candidates are ignored.
 * @returns groups sorted by session, turn and detector; items in triage order.
 */
export function groupCandidateSiblings(
  items: readonly OpenItemRecord[],
): readonly CandidateSiblingGroup[] {
  const groups = new Map<string, { sessionId: string; turn: number | undefined; detectors: readonly string[]; items: OpenItemRecord[] }>()
  for (const item of items) {
    if (!isCandidate(item) || item.deletedAt !== undefined) continue
    const key = candidateSiblingKeyOf(item)
    const existing = groups.get(key)
    if (existing === undefined) {
      groups.set(key, {
        sessionId: item.source.sessionId,
        turn: item.source.turn,
        detectors: detectorsOf(item),
        items: [item],
      })
    } else {
      existing.items.push(item)
    }
  }
  const views: CandidateSiblingGroup[] = []
  for (const [key, group] of groups) {
    views.push({
      key,
      sessionId: group.sessionId,
      turn: group.turn,
      detectors: group.detectors,
      items: [...group.items].sort(compareItems),
    })
  }
  return views.sort((left, right) => {
    if (left.sessionId !== right.sessionId) return left.sessionId.localeCompare(right.sessionId)
    const leftTurn = left.turn ?? Number.POSITIVE_INFINITY
    const rightTurn = right.turn ?? Number.POSITIVE_INFINITY
    if (leftTurn !== rightTurn) return leftTurn - rightTurn
    return left.detectors.join(',').localeCompare(right.detectors.join(','))
  })
}
