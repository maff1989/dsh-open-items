/**
 * Which items in a raise are asks the *harness* owns, and therefore pointers
 * rather than answerable records.
 *
 * The distinction is the one the Host delivery engine and the settle controller
 * already share (`src/shared/item-origin.ts`): a mirrored artifact names the
 * shipped approval/question/plan request that can settle it, while an authored
 * item (`open_items`) has no live card behind it. The card may never render a
 * second Allow/Deny control (`docs/adrs/`, the no-second-control invariant), and
 * its copy may not claim the plugin owns a live request it does not.
 *
 * Ownership is read from the *record* only. A raise snapshot alone (a `meta`
 * row with no hydrated record) cannot tell authored from mirrored, so:
 *
 * - an approval is always a pointer (the plugin has never rendered Allow/Deny,
 *   and the request may well be live);
 * - a plan review is a pointer unless the record proves it was authored;
 * - a question is a pointer only when the record proves it was mirrored
 *   (`authored === false`); a raise-snapshot question is authored by definition,
 *   because the `open_items` call raised it.
 *
 * @module dsh-open-items/client/ui/card/ask
 */
import type { OpenItemsCardKey } from './card-locales'
import type { EffectiveItem } from './items'
import type { RevealHarnessAsk } from './slot-contracts'

/** The harness-owned ask kinds the card hands off. */
export type HarnessAskKind = 'approval' | 'question' | 'plan-review'

/** One follow-up a harness-ask pointer offers. */
export interface AskHandoff {
  /** Visible action label. */
  readonly label: OpenItemsCardKey
  /** Reveal the native card, or fall back to the record in Open items. */
  readonly run: () => void
}

/** What the pointer needs to build its one action. */
export interface AskHandoffDeps {
  /** Session the ask lives in (the reveal seam is session-scoped). */
  readonly sessionId: string
  /** Composition-root seam that reveals the native card; absent on older builds. */
  readonly revealHarnessAsk?: RevealHarnessAsk | undefined
  /** The page handoff, used when no native card can be revealed. */
  readonly openInbox: (itemId?: string) => void
}

/** Fixed pointer copy per ask kind (one gloss each; never reworded per surface). */
export const ASK_POINTER_COPY: Record<HarnessAskKind, OpenItemsCardKey> = {
  approval: 'card.ask.approval',
  question: 'card.ask.question',
  'plan-review': 'card.ask.plan-review',
}

/** The ownership facts the classification reads. */
type AskSlice = Pick<EffectiveItem, 'kind' | 'authored'>

/**
 * The harness-owned ask this item is, when it is one.
 * @param item - the render-ready item.
 * @returns the ask kind, or undefined when the item is answerable here.
 */
export function harnessAskOf(item: AskSlice): HarnessAskKind | undefined {
  if (item.authored === true) return undefined
  if (item.kind === 'approval') return 'approval'
  if (item.kind === 'plan-review') return 'plan-review'
  if (item.kind === 'question' && item.authored === false) return 'question'
  return undefined
}

/**
 * An authored approval: a sign-off the tool asked for with no shipped request.
 * It is answered in Open items (the page owns the approve/deny matrix); the card
 * explains that instead of rendering a dead or duplicate control.
 * @param item - the render-ready item.
 * @returns true when the record is an authored approval.
 */
export function isAuthoredApprovalPointer(item: AskSlice): boolean {
  return item.kind === 'approval' && item.authored === true
}

/**
 * The pointer's one action for a harness-owned ask.
 *
 * With the reveal seam, the action says "Show in chat" and reveals the shipped
 * card; a `false`/throwing seam falls back to the record in Open items, which is
 * the page's expired-request path. Without the seam the pointer is already the
 * page handoff (`HarnessAskPointer` renders "Open in Open items").
 * @param item - the render-ready item.
 * @param deps - session, reveal seam and page handoff.
 * @returns the action, or undefined when this build cannot reveal the card.
 */
export function askHandoffOf(item: EffectiveItem, deps: AskHandoffDeps): AskHandoff | undefined {
  const reveal = deps.revealHarnessAsk
  if (reveal === undefined) return undefined
  const ask = harnessAskOf(item)
  if (ask === undefined) return undefined
  return {
    label: 'card.ask.show',
    run: () => {
      let revealed = false
      try {
        revealed = reveal(deps.sessionId, {
          kind: ask,
          itemId: item.id,
          ...(item.callId === undefined ? {} : { callId: item.callId }),
          ...(item.approvalId === undefined ? {} : { approvalId: item.approvalId }),
        })
      } catch {
        // Best effort: an unavailable native card is a value, never an error.
        revealed = false
      }
      if (!revealed) deps.openInbox(item.id)
    },
  }
}
