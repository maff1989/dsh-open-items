/**
 * Phase 6 projections of the Review queue and the deferral record: candidate
 * sibling collapse, the decay-report reason families, and the snooze count a
 * deferred row can prove from its own history.
 *
 * Everything here is pure and carries no copy. The page composes these with the
 * Phase 2 derivation (`groupCandidateSiblings`) and the locale dictionary, so
 * the grouping rule is testable without a DOM and no surface re-implements it.
 *
 * Sibling collapse is deliberately session-scoped: the key is the Phase 2
 * `candidateSiblingKeyOf` value, which starts with the Session id, so two
 * suggestions from different Sessions can never share a row. Only a set of two
 * or more live candidates collapses; a lone suggestion is rendered as itself.
 *
 * @module dsh-open-items/client/ui/page-v2/review
 */
import type { HistoryEntry, OpenItemRecord } from '../../../shared/schema'
import {
  candidateSiblingKeyOf,
  groupCandidateSiblings,
  type CandidateSiblingGroup,
} from '../../derive/queue'

/** Page-store collapse-key prefix of one sibling group. */
const SIBLING_KEY_PREFIX = 'review-siblings:'

/**
 * The page-store disclosure key of one sibling group key.
 *
 * The grouping key contains a NUL separator (the Phase 2 derivation joins with
 * it), so it is used for identity only; this prefix keeps it out of the
 * workspace/session disclosure namespace.
 * @param groupKey - the Phase 2 sibling key.
 * @returns the collapse key the page store toggles.
 */
export function siblingCollapseKeyOf(groupKey: string): string {
  return `${SIBLING_KEY_PREFIX}${groupKey}`
}

/**
 * The collapse key of the sibling group one candidate belongs to.
 * @param item - candidate record.
 * @returns the page-store collapse key.
 */
export function reviewSiblingKeyOf(item: OpenItemRecord): string {
  return siblingCollapseKeyOf(candidateSiblingKeyOf(item))
}

/** DOM id of the expanded list of one sibling group. */
export function siblingContentIdOf(groupKey: string): string {
  // The grouping key is identity, not markup: fold every byte outside the id
  // grammar to `-` so `aria-controls` is a valid, stable reference.
  return `dsh-oi-v2-siblings-${groupKey.replace(/[^A-Za-z0-9_-]/gu, '-')}`
}

/** One rendered node of the Review queue: a lone suggestion or a sibling set. */
export type ReviewNode =
  | { readonly kind: 'single'; readonly item: OpenItemRecord }
  | {
    readonly kind: 'siblings'
    /** The Phase 2 group (members re-ordered to the section order). */
    readonly group: CandidateSiblingGroup
    /** The page-store disclosure key of the group. */
    readonly collapseKey: string
  }

/**
 * Project one ordered Review list to render nodes.
 *
 * Nodes follow the caller's order: a sibling group occupies the position of its
 * first member and its members keep the section order, so the Review list keeps
 * the active sort. Non-candidates (never expected in Review, but tolerated) are
 * rendered as singles and never join a group. Groups of one stay singles: a
 * disclosure header for a single suggestion would hide nothing and cost a click.
 * @param items - Review items in render order.
 * @returns the nodes in render order.
 */
export function reviewNodesOf(items: readonly OpenItemRecord[]): readonly ReviewNode[] {
  const position = new Map<string, number>()
  items.forEach((item, index) => { position.set(item.id, index) })
  const groupOfItem = new Map<string, CandidateSiblingGroup>()
  for (const group of groupCandidateSiblings(items)) {
    for (const item of group.items) groupOfItem.set(item.id, group)
  }
  const emitted = new Set<string>()
  const nodes: ReviewNode[] = []
  for (const item of items) {
    const group = groupOfItem.get(item.id)
    if (group === undefined || group.items.length < 2) {
      nodes.push({ kind: 'single', item })
      continue
    }
    if (emitted.has(group.key)) continue
    emitted.add(group.key)
    const members = [...group.items].sort(
      (left, right) => (position.get(left.id) ?? 0) - (position.get(right.id) ?? 0),
    )
    nodes.push({
      kind: 'siblings',
      group: { ...group, items: members },
      collapseKey: reviewSiblingKeyOf(item),
    })
  }
  return nodes
}

/**
 * The ids a collapsed sibling disclosure hides.
 * @param nodes - Review nodes in render order.
 * @param isOpen - whether one page-store disclosure key is expanded.
 * @returns ids excluded from the visible list (empty when every group is open).
 */
export function hiddenSiblingItemIdsOf(
  nodes: readonly ReviewNode[],
  isOpen: (key: string) => boolean,
): ReadonlySet<string> {
  const hidden = new Set<string>()
  for (const node of nodes) {
    if (node.kind !== 'siblings' || isOpen(node.collapseKey)) continue
    for (const item of node.group.items) hidden.add(item.id)
  }
  return hidden
}

/**
 * The collapse key that gates each grouped item, for auto-advance.
 *
 * The page appends this key to a row's `groupKeys`, so advancing into a
 * collapsed sibling set opens it before the next row receives focus — the same
 * rule the Session/workspace disclosures follow.
 * @param nodes - Review nodes in render order.
 * @returns item id to collapse key (only for items inside a sibling group).
 */
export function siblingKeysByItemIdOf(
  nodes: readonly ReviewNode[],
): ReadonlyMap<string, string> {
  const keys = new Map<string, string>()
  for (const node of nodes) {
    if (node.kind !== 'siblings') continue
    for (const item of node.group.items) keys.set(item.id, node.collapseKey)
  }
  return keys
}

/** The reason families the decay notice can name. */
export type DecayReasonKind = 'superseded' | 'cap' | 'duplicate' | 'expired' | 'other'

/**
 * The named family of one detector closure code.
 *
 * The wire vocabulary is open (`CandidateExpiryReason.code`), so an unknown code
 * is stated generically rather than guessed. The order matters:
 * `prose-gate:superseded-by-cap` contains "superseded" and must resolve to the
 * cap family first.
 * @param code - the detector closure code the Host recorded.
 * @returns the family the copy module has a sentence for.
 */
export function decayReasonKindOf(code: string): DecayReasonKind {
  const normalized = code.toLowerCase()
  if (normalized === 'prose-gate:duplicate-of-promoted') return 'duplicate'
  if (normalized === 'prose-gate:expired-unreviewed') return 'expired'
  if (normalized.endsWith('superseded-by-cap')) return 'cap'
  if (normalized.includes('superseded')) return 'superseded'
  return 'other'
}

/** Every `snoozed` entry of one record's own audit history. */
export function snoozeEntriesOf(
  item: Pick<OpenItemRecord, 'history'>,
): readonly HistoryEntry[] {
  return item.history.filter(entry => entry.action === 'snoozed')
}

/**
 * How many times a deferred record was snoozed, according to its own history.
 *
 * The count is evidence, not an estimate: the Host appends one `snoozed` entry
 * per deferral (the history is bounded at 50 entries, so an unusually long-lived
 * record could under-report — it never invents a count). A record whose history
 * carries no snooze entry counts 0, and the page says nothing.
 * @param item - the durable record.
 * @returns the number of recorded deferrals.
 */
export function snoozeCountOf(item: Pick<OpenItemRecord, 'history'>): number {
  return snoozeEntriesOf(item).length
}

/**
 * When the record was last deferred, for the hint's absolute-time title.
 * @param item - the durable record.
 * @returns the last `snoozed` entry's timestamp, or undefined.
 */
export function lastSnoozedAt(item: Pick<OpenItemRecord, 'history'>): number | undefined {
  return snoozeEntriesOf(item).at(-1)?.at
}
