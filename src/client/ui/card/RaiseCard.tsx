/**
 * The raise card: the live answer surface at the completed Turn's tail.
 *
 * The host renders `conversation.chat.turnTail` entries beneath the Turn's
 * closing prose, outside the collapsible Tool group, so a decision the agent
 * raised *is* where the reader is looking when it is raised. This card owns the
 * live answer control for that Turn; the `open_items` tool row is demoted to a
 * pointer (`./OpenItemsCard`), so one record never has two live controls.
 *
 * Shape, and why:
 * - one item at a time, with a pager ("1 of 3") — a raise of five decisions must
 *   not paint five forms ("never a wall of forms");
 * - answering advances to the next unsettled item, or collapses to the raise's
 *   receipts when none is left; the pager can still step back over receipts;
 * - a settled record always wins over the raise snapshot (the durable record is
 *   merged in `./items`, and a receipt replaces every control);
 * - a harness-owned ask is a pointer, never a second Allow/Deny/question form;
 * - the ambient signal IS this card: it appears in the visible Turn, takes no
 *   focus, and adds no toast that could duplicate its claim (S7's minimal cue),
 *   so there is nothing to dismiss and nothing to animate;
 * - no autofocus, ever: the text editor mounts only after the reader asks for it,
 *   and advancing does not move focus.
 *
 * Turn association is the engine's, not a seq guess: `./raises` reads the Turn's
 * Chat Nodes from the Conversation Location index and bounds them by the Turn's
 * closing sequence.
 *
 * @module dsh-open-items/client/ui/card/RaiseCard
 */
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import { LIMITS } from '../../../shared/protocol'
import { useAnswering } from './answering'
import { askHandoffOf } from './ask'
import { CardItem, raisedLabel, type RowContext } from './CardItem'
import { effectiveItem, isAnswerableState, type EffectiveItem } from './items'
import {
  NO_RAISES,
  raiseBoundOf,
  raiseTurnOf,
  raisedItemsOf,
  raisesOfTurn,
  sameRaises,
  type RaiseChatSnapshotLike,
} from './raises'
import { useSessionScope } from './session'
import type { RaiseCardProps } from './slot-contracts'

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
 * Render one Turn's raise card.
 * @param props - Turn-tail owner currency, the route face, copy and the chat hook.
 * @returns the card, or null when this Turn raised nothing readable.
 */
export function RaiseCard(props: RaiseCardProps): ReactNode {
  const { t, transport, sessionId, openInbox, now } = props
  const turnNumber = raiseTurnOf(props.turn)
  const bound = raiseBoundOf(props.turn, props.seq)
  // A stable hook identity matters: the composition always supplies `useChat`,
  // and a component test substitutes a plain function.
  const useChat = props.useChat ?? useEmptyChat
  const calls = useChat(
    snapshot => (turnNumber === undefined ? NO_RAISES : raisesOfTurn(snapshot, turnNumber, bound)),
    sameRaises,
  )
  const parsed = useMemo(() => raisedItemsOf(calls, sessionId), [calls, sessionId])

  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set())
  const [cursor, setCursor] = useState(0)
  const answering = useAnswering({
    transport,
    sessionId,
    answerSignal: props.answerSignal,
    now,
    t,
    onSettled: (itemId) => {
      setAnswered((previous) => {
        if (previous.has(itemId)) return previous
        const next = new Set(previous)
        next.add(itemId)
        return next
      })
    },
  })

  const hasRaises = parsed.items.length > 0
  const { hydrate } = answering
  useEffect(() => {
    // A Turn that raised nothing must not cost a read: every completed Turn in
    // the loaded window renders this entry.
    if (!hasRaises) return
    hydrate()
  }, [hasRaises, hydrate])

  const scope = useSessionScope({
    sessionId,
    isSubagent: props.isSubagent,
    peerReadOnly: props.peerReadOnly,
    refused: answering.refused,
    ...(props.useAccess === undefined ? {} : { useAccess: props.useAccess }),
    ...(props.useSessions === undefined ? {} : { useSessions: props.useSessions }),
  })

  const items = useMemo(
    () => parsed.items.map(view => effectiveItem(view, answering.records.get(view.id))),
    [parsed, answering.records],
  )
  const { answeredElsewhere } = answering
  const isSettled = useCallback(
    (item: EffectiveItem): boolean =>
      !isAnswerableState(item.state) || answered.has(item.id) || answeredElsewhere(item.id, item.version),
    [answered, answeredElsewhere],
  )
  const total = items.length
  const index = total === 0 ? 0 : Math.min(cursor, total - 1)
  const current = items[index]
  const done = total > 0 && items.every(isSettled)

  // Start on the first item that still needs the reader: a raise whose earlier
  // rows were answered in the inbox or another window opens on what is left.
  // Wait for the first hydration read: the raise snapshot cannot tell an item
  // that is still open from one another surface already settled.
  const positioned = useRef(false)
  useEffect(() => {
    if (positioned.current || !answering.hydrated || total === 0) return
    positioned.current = true
    // Never clobber a cursor the reader already moved.
    if (cursor !== 0) return
    const first = items.findIndex(item => !isSettled(item))
    if (first > 0) setCursor(first)
  }, [answering.hydrated, cursor, items, isSettled, total])

  // Answering one item advances to the next unsettled step; the last answer
  // leaves every row settled, which renders the collapsed receipt.
  const previousAnswered = useRef<ReadonlySet<string>>(answered)
  useEffect(() => {
    const previous = previousAnswered.current
    previousAnswered.current = answered
    const added = [...answered].filter(id => !previous.has(id))
    if (added.length !== 1 || current === undefined || added[0] !== current.id) return
    const next = items.findIndex((item, position) => position > index && !isSettled(item))
    const first = items.findIndex(item => !isSettled(item))
    const target = next >= 0 ? next : first
    if (target >= 0 && target !== index) setCursor(target)
  }, [answered, current, index, isSettled, items])

  const askHandoff = useCallback(
    (item: EffectiveItem) => askHandoffOf(item, {
      sessionId,
      ...(props.revealHarnessAsk === undefined ? {} : { revealHarnessAsk: props.revealHarnessAsk }),
      openInbox,
    }),
    [openInbox, props.revealHarnessAsk, sessionId],
  )

  if (items.length === 0 || turnNumber === undefined) return null

  const context: RowContext = {
    t,
    callId: current?.callId ?? '',
    readOnly: scope.readOnly,
    subagent: scope.subagent,
    canDismiss: transport.dismiss !== undefined,
    openInbox,
    answeredElsewhere,
    askHandoff,
    onAnswer: (item, payload, options) => {
      if (scope.readOnly) return
      answering.answer(item, payload, options)
    },
    onDismiss: (item) => {
      if (scope.readOnly) return
      answering.dismiss(item)
    },
    onRetry: (item) => {
      if (scope.readOnly) return
      answering.retry(item)
    },
    onToggleConflict: answering.toggleConflict,
  }

  return (
    <section
      className="dsh-oi-card dsh-oi-raise"
      aria-label={t('card.raise.aria')}
      data-raise-turn={turnNumber}
      data-raise-state={done ? 'receipt' : 'asking'}
    >
      <header className="dsh-oi-cardHead">
        <span className="dsh-oi-cardTool">{t('card.toolTitle')}</span>
        <span className="dsh-oi-cardCount">{raisedLabel(t, parsed.total)}</span>
      </header>
      {done ? (
        <p className="dsh-oi-cardNote" role="status">{t('card.raise.done')}</p>
      ) : (
        <div className="dsh-oi-raisePager" role="group" aria-label={t('card.pager.aria')}>
          <Button
            size="sm"
            variant="ghost"
            disabled={index === 0}
            onClick={() => { setCursor(Math.max(0, index - 1)) }}
          >
            {t('card.pager.prev')}
          </Button>
          <span className="dsh-oi-raisePosition" role="status" aria-live="polite">
            {t('card.pager', { index: index + 1, total })}
          </span>
          <Button
            size="sm"
            variant="ghost"
            disabled={index >= total - 1}
            onClick={() => { setCursor(Math.min(total - 1, index + 1)) }}
          >
            {t('card.pager.next')}
          </Button>
        </div>
      )}
      <ul className="dsh-oi-cardItems">
        {done
          ? items.slice(0, LIMITS.cardMaxItems).map(item => (
            <CardItem
              key={item.id}
              item={item}
              ui={answering.uiOf(item.id) ?? {}}
              context={{ ...context, callId: item.callId ?? '' }}
            />
          ))
          : current !== undefined && (
            <CardItem
              key={current.id}
              item={current}
              ui={answering.uiOf(current.id) ?? {}}
              context={context}
            />
          )}
      </ul>
      {parsed.hidden > 0 && (
        <div className="dsh-oi-cardFooter">
          <span className="dsh-oi-cardFooterText">{t('card.andMore', { count: parsed.hidden })}</span>
          <div className="dsh-oi-cardFooterActions">
            <Button size="sm" variant="outline" onClick={() => { openInbox() }}>
              {t('card.reviewAll', { count: parsed.total })}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

/**
 * Contain a raise-card render failure so one bad raise cannot break the Turn.
 *
 * The transcript's Tool row still carries the durable receipt, so degrading to
 * nothing here loses no record and no claim.
 */
export class RaiseCardBoundary extends Component<RaiseCardProps, { readonly failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: unknown): void {
    console.error('open-items raise card failed to render:', error)
  }

  override render(): ReactNode {
    if (this.state.failed) return null
    return <RaiseCard {...this.props} />
  }
}

/**
 * Slot component registered for `conversation.chat.turnTail`.
 * @param props - composed slot props for one completed Turn.
 * @returns the raise card, contained by the error boundary.
 */
export function RaiseCardSlot(props: RaiseCardProps): ReactNode {
  return <RaiseCardBoundary {...props} />
}
