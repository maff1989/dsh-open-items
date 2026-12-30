/**
 * The `open_items` tool row: a durable replay record and a pointer.
 *
 * The row is the only per-call, additive conversation seat, which is why the
 * raise card used to live here. Since the host ships the completed-Turn tail
 * (`conversation.chat.turnTail`, rendered beneath the closing prose, outside the
 * collapsible Tool group), the live answer UI moved there (`./RaiseCard`), and
 * this row keeps the two jobs that are genuinely per-call:
 *
 * - **pointer** while the item is still open — the item's kind and title plus
 *   "Open in Open items", never a second live answer control;
 * - **receipt** once it settled — the exact resolution copy, read from the
 *   durable record, so replaying a transcript tells the truth about what
 *   happened (`recorded` is never rendered as `applied`).
 *
 * A result whose recorded action is `list`, `resolve` or `dismiss` is not a
 * raise: it renders one quiet summary line and never item rows or answer
 * controls. A legacy result with no row belonging to this Session and call is
 * dropped the same way.
 *
 * `raiseSeatAvailable()` is the capability probe: on a host that does not
 * declare the turn-tail seat (or a composition that cannot register into it) it
 * returns `false`, and this row keeps the live controls as the documented
 * fallback — a raise that can be answered somewhere, rather than a vanished
 * card. Exactly one of the two seats is ever live.
 *
 * Everything else is unchanged on purpose: the defensive `meta` reader, the
 * legacy/unreadable fallbacks, the render-error containment, the hydrated record
 * merging (a settled record always wins over the raise snapshot), the app-scoped
 * answer signal, the inline wake confirmation, no autofocus on replay, the
 * dismissal route, and the words-not-dead-controls states for subagent sessions,
 * read-only peers and harness-owned asks.
 *
 * @module dsh-open-items/client/ui/card/OpenItemsCard
 */
import { Component, useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import { LIMITS } from '../../../shared/protocol'
import { useAnswering } from './answering'
import { askHandoffOf } from './ask'
import { CardItem, FallbackRow, PointerItem, raisedLabel, type RowContext } from './CardItem'
import { effectiveItem, type EffectiveItem } from './items'
import { parseCardMeta, raiseRowsOf, recordedErrorText, recordedSummary } from './meta'
import { useSessionScope } from './session'
import type { OpenItemsCardProps, OpenItemsToolBlock } from './slot-contracts'

/**
 * Render the open-items row for one tool result.
 * @param props - slot props plus the injected route face and clock.
 * @returns the row, a fallback row, or null before the result commits.
 */
export function OpenItemsCard(props: OpenItemsCardProps): ReactNode {
  const { t, transport, sessionId, openInbox, now } = props
  const phase = props.phase
  const block: OpenItemsToolBlock | undefined = phase === 'result' ? props.block : undefined
  const callId = props.callId
  const parsed = useMemo(() => (block === undefined ? undefined : parseCardMeta(block.meta)), [block])
  const rows = useMemo(
    () => (parsed === undefined ? undefined : raiseRowsOf(parsed, { sessionId, callId })),
    [parsed, sessionId, callId],
  )
  const hasRaiseRows = rows !== undefined && rows.items.length > 0

  const answering = useAnswering({
    transport,
    sessionId,
    answerSignal: props.answerSignal,
    now,
    t,
  })
  const { hydrate } = answering
  useEffect(() => {
    if (phase !== 'result' || !hasRaiseRows) return
    hydrate()
  }, [phase, hasRaiseRows, hydrate])

  const scope = useSessionScope({
    sessionId,
    isSubagent: props.isSubagent,
    peerReadOnly: props.peerReadOnly,
    refused: answering.refused,
    ...(props.useAccess === undefined ? {} : { useAccess: props.useAccess }),
    ...(props.useSessions === undefined ? {} : { useSessions: props.useSessions }),
  })

  const askHandoff = useCallback(
    (item: EffectiveItem) => askHandoffOf(item, {
      sessionId,
      ...(props.revealHarnessAsk === undefined ? {} : { revealHarnessAsk: props.revealHarnessAsk }),
      openInbox,
    }),
    [openInbox, props.revealHarnessAsk, sessionId],
  )

  if (phase !== 'result' || block === undefined) return null

  if (block.isError === true) {
    const summary = recordedErrorText(block)
    return (
      <FallbackRow
        t={t}
        title={t('card.toolTitle')}
        {...(summary === undefined ? {} : { summary })}
        note={t('card.errorDetail')}
        tone="failed"
        openInbox={openInbox}
      />
    )
  }

  if (parsed === undefined || parsed.kind === 'legacy') {
    const summary = recordedSummary(block)
    return (
      <FallbackRow
        t={t}
        title={t('card.toolTitle')}
        {...(summary === undefined ? {} : { summary })}
        note={t('card.legacy')}
        tone="warn"
        openInbox={openInbox}
      />
    )
  }

  if (rows === undefined || rows.items.length === 0) {
    const summary = recordedSummary(block)
    return <QuietSummary t={t} {...(summary === undefined ? {} : { summary })} />
  }

  // The turn-tail seat is the live surface. Probing at render (not at apply)
  // avoids an activation-order false negative: the transcript cannot render
  // before the Chat plugin declared its Slot.
  const raiseSeat = props.raiseSeatAvailable === undefined || props.raiseSeatAvailable()
  const { answeredElsewhere } = answering
  const readOnly = scope.readOnly
  const context: RowContext = {
    t,
    callId,
    readOnly,
    subagent: scope.subagent,
    canDismiss: transport.dismiss !== undefined,
    openInbox,
    answeredElsewhere,
    askHandoff,
    onAnswer: (item, payload, options) => {
      if (readOnly) return
      answering.answer(item, payload, options)
    },
    onDismiss: (item) => {
      if (readOnly) return
      answering.dismiss(item)
    },
    onRetry: (item) => {
      if (readOnly) return
      answering.retry(item)
    },
    onToggleConflict: answering.toggleConflict,
  }
  const items = rows.items.map(view => effectiveItem(view, answering.records.get(view.id)))

  return (
    <section
      className="dsh-oi-card"
      aria-label={t('card.aria')}
      data-call-id={callId}
      data-tool={props.toolName}
      data-card-mode={raiseSeat ? 'pointer' : 'live'}
    >
      <header className="dsh-oi-cardHead">
        <span className="dsh-oi-cardTool">{t('card.toolTitle')}</span>
        <span className="dsh-oi-cardCount">{raisedLabel(t, rows.total)}</span>
      </header>
      <ul className="dsh-oi-cardItems">
        {items.slice(0, LIMITS.cardMaxItems).map(item => (
          raiseSeat
            ? <PointerItem key={item.id} item={item} context={context} />
            : (
              <CardItem
                key={item.id}
                item={item}
                ui={answering.uiOf(item.id) ?? {}}
                context={context}
              />
            )
        ))}
      </ul>
      {rows.hidden > 0 && (
        <div className="dsh-oi-cardFooter">
          <span className="dsh-oi-cardFooterText">{t('card.andMore', { count: rows.hidden })}</span>
          <div className="dsh-oi-cardFooterActions">
            <Button size="sm" variant="outline" onClick={() => { openInbox() }}>
              {t('card.reviewAll', { count: rows.total })}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

/**
 * One quiet line for a result that records no raise this surface may render.
 * It keeps the tool call visible without item rows, counts or answer controls.
 */
function QuietSummary(props: {
  readonly t: OpenItemsCardProps['t']
  readonly summary?: string
}): ReactNode {
  return (
    <section className="dsh-oi-card" aria-label={props.t('card.toolTitle')} data-tool="open_items">
      <header className="dsh-oi-cardHead">
        <span className="dsh-oi-cardTool">{props.t('card.toolTitle')}</span>
      </header>
      {props.summary !== undefined && <p className="dsh-oi-cardSummary">{props.summary}</p>}
    </section>
  )
}

/**
 * Contain a card render failure so the tool call cannot appear to vanish.
 *
 * The slot renderer has its own per-entry boundary, but a keyed cell with no
 * survivor renders nothing at all; this inner boundary keeps a readable row
 * (the recorded summary plus a note) in the transcript.
 */
export class OpenItemsCardBoundary extends Component<OpenItemsCardProps, { readonly failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: unknown): void {
    console.error('open-items card failed to render:', error)
  }

  override render(): ReactNode {
    if (!this.state.failed) return <OpenItemsCard {...this.props} />
    return (
      <FallbackRow
        t={this.props.t}
        title={this.props.t('card.toolTitle')}
        note={this.props.t('card.legacy')}
        tone="warn"
        openInbox={this.props.openInbox}
      />
    )
  }
}

/**
 * Slot component registered for `tool.call.toolview`: the boundary around the
 * row. The slot registry takes a function component, so this is the one address
 * the registration names.
 * @param props - composed slot props.
 * @returns the row, contained by the error boundary.
 */
export function OpenItemsCardSlot(props: OpenItemsCardProps): ReactNode {
  return <OpenItemsCardBoundary {...props} />
}
