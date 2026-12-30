/**
 * Pure derivations behind the current-chat panel.
 *
 * React-free and transport-free so the rules are unit-testable. The panel
 * renders only what these functions return; no component re-derives a rule.
 *
 * The panel is a view of one chat: Needs-you cards use the same predicate as
 * the inbox page (structural, severity 1 or 2, open or stale), and the one
 * Waiting-on-the-agent line counts `awaiting` records. Candidates, snoozed
 * records, resolved history and FYI notes are the page's surfaces, never this
 * panel's.
 *
 * Only an item raised by the `open_items` tool is answerable here. A live
 * harness ask (approval, question or plan review) is hand-off only: the panel
 * never renders a second Allow/Deny surface for it.
 *
 * @module dsh-open-items/client/ui/panel/derive
 */
import type { OpenItemRecord, ReplyDescriptor } from '../../../shared/schema'
import { compareItems, isNeedsYou } from '../../derive/inbox-view'

/** What a card is allowed to do, from the non-duplication rule. */
export type PanelControl = 'answerable' | 'handoff' | 'readonly'

/** The control model a card renders inside its answer surface. */
export type PanelChoice =
  | { readonly kind: 'approval' }
  | { readonly kind: 'options'; readonly options: readonly string[] }
  | { readonly kind: 'text' }
  | { readonly kind: 'none' }

/** Kinds a shipped harness surface can own (hand-off only in the panel). */
const SHIPPED_ASK_KINDS: readonly OpenItemRecord['kind'][] = ['approval', 'question', 'plan-review']

/**
 * An item still waiting on the user, using the page's one strict meaning:
 * structural severity 1 or 2 in open/stale.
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
 * in-session card.
 *
 * Detection source is authoritative, not `source.callId`: a shipped question
 * also carries its tool `callId`, and that is exactly the item the panel must
 * hand off rather than answer.
 * @param item - the durable record.
 * @returns true when the tool owns the answer surface.
 */
export function isToolRaised(item: OpenItemRecord): boolean {
  return item.detectedBy.includes('tool')
}

/**
 * Whether this is a live harness ask whose answer surface is the shipped card
 * in the chat, so the panel must not render its own answer control.
 *
 * The kind check is not restricted to `blocking`: a harness-owned approval,
 * question or plan the reader can see is still answered in its own card, and
 * the panel's job is only to point at it. A record that names an `approvalId`
 * is a mirror of a live harness request even when a detector merged into it.
 * @param item - the durable record.
 * @returns true when the card is hand-off only.
 */
export function isHandoffOnly(item: OpenItemRecord): boolean {
  if (!SHIPPED_ASK_KINDS.includes(item.kind)) return false
  return item.source.approvalId !== undefined || !isToolRaised(item)
}

/**
 * The control model of one card.
 * @param item - the durable record.
 * @returns the card's allowed action class.
 */
export function panelControlOf(item: OpenItemRecord): PanelControl {
  if (!isOpenItem(item)) return 'readonly'
  if (isHandoffOnly(item)) return 'handoff'
  if (isToolRaised(item)) {
    const descriptor = replyDescriptorOf(item)
    if (descriptor === undefined) return 'readonly'
    // A descriptor this panel cannot render (for example a task action the page
    // owns) is not a dead Answer control: it stays a read-only card.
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
 * The choice model a card renders.
 * @param item - the durable record.
 * @returns the choice model (never for a non-answerable record).
 */
export function choiceModelOf(item: OpenItemRecord): PanelChoice {
  if (!isOpenItem(item) || isHandoffOnly(item) || !isToolRaised(item)) {
    return { kind: 'none' }
  }
  const descriptor = replyDescriptorOf(item)
  return descriptor === undefined ? { kind: 'none' } : choiceOfDescriptor(item, descriptor)
}

/**
 * Render order of the Needs-you cards: the page's severity-then-longest-waiting
 * order.
 * @param left - first record.
 * @param right - second record.
 * @returns comparator result.
 */
export function compareNeedsYou(left: OpenItemRecord, right: OpenItemRecord): number {
  return compareItems(left, right)
}

/** What the current-chat panel renders for one read. */
export interface PanelView {
  /** Needs-you cards in render order. */
  readonly needsYou: readonly OpenItemRecord[]
  /** How many answers this chat is still waiting for the agent to acknowledge. */
  readonly waiting: number
}

/**
 * Split one chat's records into the Needs-you cards and the waiting count.
 * @param items - the session's stored records, any lifecycle state.
 * @returns the view.
 */
export function derivePanelView(items: readonly OpenItemRecord[]): PanelView {
  const live = items.filter(item => item.deletedAt === undefined)
  return {
    needsYou: live.filter(isOpenItem).slice().sort(compareNeedsYou),
    waiting: live.filter(isWaitingItem).length,
  }
}

/**
 * Copy key of a hand-off card's one action: reveal the native card when this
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
