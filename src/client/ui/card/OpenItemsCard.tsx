/**
 * The `open_items` tool row: one pointer line for a raise, one quiet line for
 * every other result.
 *
 * The row is the durable per-call transcript seat. It never prints item rows,
 * counts of a `list` result, or answer controls: a raise result becomes the
 * same counted pointer the Turn tail shows (using the shared `raiseRowsOf`
 * filter), and a non-raise result becomes a quiet summary of the recorded
 * tool text. The panel and the page own the record, the answer path and the
 * receipts, so replaying this row cannot invent a stale resolution claim.
 *
 * @module dsh-open-items/client/ui/card/OpenItemsCard
 */
import { Component, type ReactNode } from 'react'

import { parseCardMeta, raiseRowsOf, recordedErrorText, recordedSummary } from './meta'
import { PointerLine } from './PointerLine'
import type { OpenItemsCardProps, OpenItemsToolBlock } from './slot-contracts'

/** One quiet line for a result that records no raise this surface may render. */
function QuietLine(props: {
  readonly title: string
  readonly summary?: string
  readonly note?: string
}): ReactNode {
  return (
    <section className="dsh-oi-quiet" aria-label={props.title} data-tool="open_items">
      <span className="dsh-oi-quietTitle" dir="auto">{props.title}</span>
      {props.summary !== undefined && <span className="dsh-oi-quietText" dir="auto">{props.summary}</span>}
      {props.note !== undefined && <span className="dsh-oi-quietNote" dir="auto">{props.note}</span>}
    </section>
  )
}

/**
 * Render the open-items row for one tool result.
 * @param props - slot props plus the injected session and panel opener.
 * @returns the pointer line, a quiet summary, or null before the result commits.
 */
export function OpenItemsCard(props: OpenItemsCardProps): ReactNode {
  const { t, sessionId, openPanel } = props
  if (props.phase !== 'result') return null
  const block: OpenItemsToolBlock = props.block

  if (block.isError === true) {
    const summary = recordedErrorText(block)
    return (
      <QuietLine
        title={t('card.toolTitle')}
        {...(summary === undefined ? {} : { summary })}
        note={t('card.errorDetail')}
      />
    )
  }

  const parsed = parseCardMeta(block.meta)
  if (parsed.kind === 'legacy') {
    const summary = recordedSummary(block)
    return (
      <QuietLine
        title={t('card.toolTitle')}
        {...(summary === undefined ? {} : { summary })}
        note={t('card.legacy')}
      />
    )
  }

  const rows = raiseRowsOf(parsed, { sessionId, callId: props.callId })
  const first = rows.items[0]
  if (first === undefined) {
    const summary = recordedSummary(block)
    return (
      <QuietLine
        title={t('card.toolTitle')}
        {...(summary === undefined ? {} : { summary })}
      />
    )
  }

  return (
    <section
      className="dsh-oi-pointer"
      aria-label={t('card.toolTitle')}
      data-call-id={props.callId}
      data-tool={props.toolName}
    >
      <PointerLine
        t={t}
        title={t('card.toolTitle')}
        count={rows.total}
        onReview={() => { openPanel({ sessionId, itemId: first.id }) }}
      />
    </section>
  )
}

/**
 * Contain a row render failure so the tool call cannot appear to vanish.
 *
 * The slot renderer has its own per-entry boundary, but a keyed cell with no
 * survivor renders nothing at all; this inner boundary keeps a readable line
 * in the transcript.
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
    return <QuietLine title={this.props.t('card.toolTitle')} note={this.props.t('card.legacy')} />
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
