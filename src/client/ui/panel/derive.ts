/**
 * Pure derivations behind the session digest: what the panel shows, which of it
 * the panel may answer, and what each row's control is.
 *
 * React-free and transport-free so the rules are unit-testable. The panel
 * renders only what these functions return; no component re-derives a rule.
 *
 * Rules (UI.md §7.2-§7.3, DESIGN.md §5.9, Phase 5 S6):
 * - Needs you = the page's one predicate (`isNeedsYou`): structural severity 1|2
 *   in `open`/`stale`. Candidates (tier `candidate`) are not rows here — the
 *   digest shows them as the Review hand-off, so the page owns the decision.
 * - Waiting on the agent = `awaiting` (answered, not yet acknowledged). It is
 *   its own band, never counted as "open in this chat".
 * - History = the register page (active resolutions), newest first; the panel
 *   never renders archived rows.
 * - Snoozed items are deliberately absent: the panel is "what this chat still
 *   owes me", and a snoozed item is one the reader deferred (the page owns it).
 * - Only an item raised by the `open_items` tool is answerable in the panel. A
 *   live harness ask (approval/question/plan review) is hand-off only: the panel
 *   never renders a second Allow/Deny surface for it.
 *
 * @module dsh-open-items/client/ui/panel/derive
 */
import type { OpenItemRecord, ReplyDescriptor } from '../../../shared/schema'
import { compareItems, isCandidate, isNeedsYou, isResolved } from '../../derive/inbox-view'

export { isResolved }

/** What a row is allowed to do, from the non-duplication rule. */
export type PanelControl = 'answerable' | 'handoff' | 'readonly'

/** The control model a row renders inside its action line. */
export type PanelChoice =
  | { readonly kind: 'approval' }
  | { readonly kind: 'options'; readonly options: readonly string[] }
  | { readonly kind: 'text' }
  | { readonly kind: 'none' }

/** Rows the digest renders per band before it offers "Show more". */
export const PANEL_ROW_LIMIT = 5
/** Rows one "Show more" click adds to each band. */
export const PANEL_ROW_STEP = 5

/** Maximum resolved rows shown inside the collapsed History disclosure. */
export const PANEL_RESOLVED_LIMIT = 5

/** Kinds a shipped harness surface can own (hand-off only in the panel). */
const SHIPPED_ASK_KINDS: readonly OpenItemRecord['kind'][] = ['approval', 'question', 'plan-review']

/**
 * An item still waiting on the user, using the page's one strict meaning:
 * structural severity 1|2 in open/stale. Candidates and severity-3 FYI items
 * are excluded so the panel and the page never show different numbers under the
 * same words; the page owns the Review and FYI surfaces.
 * @param item - the durable record.
 * @returns true when the item is "needs you" by the shared predicate.
 */
export function isOpenItem(item: OpenItemRecord): boolean {
  return isNeedsYou(item)
}

/** An item the user answered that the session has not acknowledged yet. */
export function isWaitingItem(item: OpenItemRecord): boolean {
  return item.deletedAt === undefined && item.state === 'awaiting'
}

/**
 * Whether the `open_items` tool raised this item and it therefore has its own
 * in-session card (DESIGN §5.9 non-duplication table).
 *
 * Detection source is authoritative, not `source.callId`: a *shipped* question
 * also carries its tool `callId`, and that is exactly the item the panel must
 * hand off rather than answer (the tool raise path stamps `detectedBy: ['tool']`
 * — `src/host/store.ts`, `src/host/tools.ts`).
 * @param item - the durable record.
 * @returns true when the tool owns the answer surface.
 */
export function isToolRaised(item: OpenItemRecord): boolean {
  return item.detectedBy.includes('tool')
}

/**
 * Whether this is a live harness ask whose answer surface is the shipped card
 * in the chat (so the panel must not render its own answer control).
 *
 * The kind check is not restricted to `blocking`: a harness-owned approval,
 * question or plan the reader can see is still answered in its own card, and
 * the panel's job is only to point at it. A record that names an `approvalId` is
 * a mirror of a live harness request even when a detector merged into it, so it
 * stays hand-off only.
 * @param item - the durable record.
 * @returns true when the row is hand-off only.
 */
export function isHandoffOnly(item: OpenItemRecord): boolean {
  if (!SHIPPED_ASK_KINDS.includes(item.kind)) return false
  return item.source.approvalId !== undefined || !isToolRaised(item)
}

/**
 * The control model of one row.
 * @param item - the durable record.
 * @returns the row's allowed action class.
 */
export function panelControlOf(item: OpenItemRecord): PanelControl {
  if (!isOpenItem(item)) return 'readonly'
  if (item.tier === 'candidate') return 'readonly'
  if (isHandoffOnly(item)) return 'handoff'
  if (isToolRaised(item)) {
    const descriptor = replyDescriptorOf(item)
    if (descriptor === undefined) return 'readonly'
    // A descriptor this panel cannot render (for example a task action the page
    // owns) is not a dead Answer control: it stays a read-only row.
    return choiceOfDescriptor(item, descriptor).kind === 'none' ? 'readonly' : 'answerable'
  }
  return 'readonly'
}

/** The reply descriptor an answerable item exposes, when it exposes anything. */
function replyDescriptorOf(item: OpenItemRecord): ReplyDescriptor | undefined {
  const descriptor = item.reply
  const hasOptions = (descriptor.options ?? item.options ?? []).length > 0
  if (!descriptor.freeText && !hasOptions && descriptor.controls.length === 0) return undefined
  return descriptor
}

/**
 * The choice model one descriptor supports.
 * @param item - the durable record.
 * @param descriptor - the record's reply descriptor.
 * @returns the choice model (possibly `none`).
 */
function choiceOfDescriptor(item: OpenItemRecord, descriptor: ReplyDescriptor): PanelChoice {
  const options = descriptor.options ?? item.options ?? []
  if (descriptor.controls.includes('approve') || descriptor.controls.includes('deny')) {
    return { kind: 'approval' }
  }
  if (descriptor.controls.includes('option') && options.length > 0) return { kind: 'options', options }
  if (descriptor.freeText) return { kind: 'text' }
  if (options.length > 0) return { kind: 'options', options }
  return { kind: 'none' }
}

/**
 * The control model a row renders.
 * @param item - the durable record.
 * @returns the choice model (never for a non-answerable row).
 */
export function choiceModelOf(item: OpenItemRecord): PanelChoice {
  if (!isOpenItem(item) || item.tier === 'candidate' || isHandoffOnly(item) || !isToolRaised(item)) {
    return { kind: 'none' }
  }
  const descriptor = replyDescriptorOf(item)
  return descriptor === undefined ? { kind: 'none' } : choiceOfDescriptor(item, descriptor)
}

/**
 * Triage order of the Needs-you band: structural before candidate (candidates
 * never appear as rows), then the page's severity-then-longest-waiting order.
 * @param left - first record.
 * @param right - second record.
 * @returns comparator result.
 */
export function compareNeedsYou(left: OpenItemRecord, right: OpenItemRecord): number {
  const tierRank = (item: OpenItemRecord): number => (item.tier === 'structural' ? 0 : 1)
  if (tierRank(left) !== tierRank(right)) return tierRank(left) - tierRank(right)
  return compareItems(left, right)
}

/** Everything the session digest renders for one load. */
export interface PanelDigest {
  /** Needs-you rows in render order (capped at the current limit). */
  readonly needsYou: readonly OpenItemRecord[]
  /** Waiting-on-the-agent rows, newest first (capped at the current limit). */
  readonly waiting: readonly OpenItemRecord[]
  /** Resolved rows of the register page, newest first. */
  readonly resolved: readonly OpenItemRecord[]
  /** Total active resolutions in this session (register `total`). */
  readonly resolvedTotal: number
  /**
   * Inferred candidates this session raised and the reader has not confirmed
   * yet. Not rows: the digest only offers the Review hand-off to the page.
   */
  readonly candidateCount: number
  /** Totals for the header and band headings; a cap never changes them. */
  readonly counts: {
    readonly needsYou: number
    readonly waiting: number
    readonly candidates: number
  }
  /** True when a band cap hides rows (the digest says so and offers Show more). */
  readonly truncated: boolean
}

/**
 * Split one session's stored items into the digest bands and join the register
 * page the store already holds.
 * @param items - records for one session (any lifecycle state).
 * @param resolved - register page (newest first).
 * @param resolvedTotal - register total for this session.
 * @param limit - rows per band before truncation.
 * @returns the digest.
 */
export function derivePanelDigest(
  items: readonly OpenItemRecord[],
  resolved: readonly OpenItemRecord[],
  resolvedTotal: number,
  limit: number = PANEL_ROW_LIMIT,
): PanelDigest {
  const live = items.filter(item => item.deletedAt === undefined)
  const needsYou = live.filter(isOpenItem).slice().sort(compareNeedsYou)
  const waiting = live
    .filter(isWaitingItem)
    .slice()
    .sort((left, right) => right.updatedAt - left.updatedAt || compareItems(left, right))
  const limitedNeedsYou = needsYou.slice(0, limit)
  const limitedWaiting = waiting.slice(0, limit)
  // Candidates are counted for the Review hand-off but are never rows: they
  // only become items when the reader confirms them on the page.
  const candidateCount = live.filter(isCandidate).length
  return {
    needsYou: limitedNeedsYou,
    waiting: limitedWaiting,
    resolved: resolved.slice(0, PANEL_RESOLVED_LIMIT),
    resolvedTotal,
    candidateCount,
    counts: {
      needsYou: needsYou.length,
      waiting: waiting.length,
      candidates: candidateCount,
    },
    truncated: needsYou.length > limitedNeedsYou.length || waiting.length > limitedWaiting.length,
  }
}

/**
 * Copy key of a hand-off row's one action: reveal the native card when this
 * build has a seam for it, otherwise open the page's own path.
 * @param item - the live harness ask.
 * @param canRevealAsk - whether the shipped question card's reveal seam exists.
 * @returns the dictionary key for the action label.
 */
export function handoffActionKeyOf(
  item: OpenItemRecord,
  canRevealAsk: boolean,
): 'panel.action.answerInChat' | 'panel.action.openInbox' {
  return canRevealAsk && item.source.callId !== undefined
    ? 'panel.action.answerInChat'
    : 'panel.action.openInbox'
}
