/**
 * The raise banner: one line at the completed Turn's tail.
 *
 * The host renders `conversation.chat.turnTail` entries beneath the Turn's
 * closing prose, outside the collapsible Tool group, so a decision the agent
 * raised *is* where the reader is looking when it is raised. The seat is a
 * pointer only: one counted line plus a Review action. It never prints the
 * item's title, options or answer controls, and it owns no live state; the
 * panel and the page hold the record, the answer path and the receipts.
 *
 * Shape, and why:
 * - one line per raising turn, never a wall of forms or a pager;
 * - only a `raise` result contributes a count (the same raise-only filter the
 *   tool row applies), so `list`, `resolve` and `dismiss` results stay silent;
 * - no hydration read: the banner cannot invent a resolution claim from a
 *   stale snapshot, and every completed Turn in the loaded window costs
 *   nothing to render;
 * - the action opens the current chat's panel at the first raised item, with
 *   the session-scoped page as the fallback when the right sidebar is absent;
 * - no autofocus, nothing to dismiss and nothing to animate.
 *
 * Turn association is the engine's, not a seq guess: `./raises` reads the Turn's
 * Chat Nodes from the Conversation Location index and bounds them by the Turn's
 * closing sequence.
 *
 * @module dsh-open-items/client/ui/card/RaiseBanner
 */
import { Component, useMemo, type ReactNode } from 'react'

import { NO_RAISES, raiseBoundOf, raiseTurnOf, raisedItemsOf, raisesOfTurn, sameRaises, type RaiseChatSnapshotLike } from './raises'
import { PointerLine } from './PointerLine'
import type { RaiseBannerProps } from './slot-contracts'

/** Empty Chat target used before the seat binds (or in a component test). */
const EMPTY_CHAT: RaiseChatSnapshotLike = {
  locations: { getTurn: () => [] },
  nodes: { get: () => undefined },
}

/**
 * Fallback selector for a composition without the Chat standard hook.
 * @param selector - the same projection the live hook would run.
 * @returns the projection over an empty target (no raises).
 */
function useEmptyChat<Selected>(selector: (snapshot: RaiseChatSnapshotLike) => Selected): Selected {
  return selector(EMPTY_CHAT)
}

/**
 * Render one Turn's raise banner.
 * @param props - Turn-tail owner currency, the session/opener face, copy and the chat hook.
 * @returns the banner, or null when this Turn raised nothing readable.
 */
export function RaiseBanner(props: RaiseBannerProps): ReactNode {
  const { t, sessionId, openPanel } = props
  const turnNumber = raiseTurnOf(props.turn)
  const bound = raiseBoundOf(props.turn, props.seq)
  // A stable hook identity matters: the composition always supplies `useChat`,
  // and a component test substitutes a plain function.
  const useChat = props.useChat ?? useEmptyChat
  const calls = useChat(
    snapshot => (turnNumber === undefined ? NO_RAISES : raisesOfTurn(snapshot, turnNumber, bound)),
    sameRaises,
  )
  const raised = useMemo(() => raisedItemsOf(calls, sessionId), [calls, sessionId])
  const first = raised.items[0]

  if (turnNumber === undefined || first === undefined) return null

  return (
    <section
      className="dsh-oi-pointer"
      aria-label={t('card.raise.aria')}
      data-raise-turn={turnNumber}
    >
      <PointerLine
        t={t}
        count={raised.total}
        onReview={() => { openPanel({ sessionId, itemId: first.id }) }}
      />
    </section>
  )
}

/**
 * Contain a raise-banner render failure so one bad raise cannot break the Turn.
 *
 * The transcript's Tool row still carries the durable result, so degrading to
 * nothing here loses no record and makes no claim.
 */
export class RaiseBannerBoundary extends Component<RaiseBannerProps, { readonly failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: unknown): void {
    console.error('open-items raise banner failed to render:', error)
  }

  override render(): ReactNode {
    if (this.state.failed) return null
    return <RaiseBanner {...this.props} />
  }
}

/**
 * Slot component registered for `conversation.chat.turnTail`.
 * @param props - composed slot props for one completed Turn.
 * @returns the raise banner, contained by the error boundary.
 */
export function RaiseBannerSlot(props: RaiseBannerProps): ReactNode {
  return <RaiseBannerBoundary {...props} />
}
