/**
 * One queue row: the single scan projection every surface renders.
 *
 * This is the Phase 3 replacement for the page row, the panel row and the
 * Review row drifting apart: one two-line title, one quiet meta line (why, the
 * Session, one age/status chip), a decorative urgency mark and one quiet
 * action slot. It is a scan line, not a form — answering lives in the detail,
 * and the only controls a row may carry are genuinely one click (an approval,
 * a review decision, a session hand-off), supplied by the owner through
 * `actions`.
 *
 * Variants are a prop, never a fork: `variant: 'review'` renders the same scan
 * line as the interior header of a review card (no urgency claim, no card
 * chrome), and `root: 'div'` lets that card own the list item. `root: 'li'` is
 * the list case.
 *
 * Copy comes only from the injected translator and the copy contract: the why
 * phrases from `reasonText`, the failed-delivery claim from `claimText`, the
 * scope of the chip from the row keys. Age and newness are the chip's job, so
 * the why line never repeats them.
 *
 * @module dsh-open-items/client/ui/components/QueueRow
 */
import type { ReactNode } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemRecord } from '../../../shared/schema'
import { queueReasonsOf, type QueueReason } from '../../derive/queue'
import { claimText, reasonText } from '../../data/copy-contract'
import {
  absoluteLabel,
  elapsedLabel,
  remainingLabel,
  sessionLabelOf,
  type PageTranslate,
  type SessionTitleResolver,
} from '../../format'
import { toPlainText } from '../prose-text'

/** The two row projections the shared scan line supports. */
export type QueueRowVariant = 'default' | 'review'

/** Tone of the row's trailing age/status chip (a word, never colour alone). */
type ChipTone = 'age' | 'new' | 'snoozed' | 'awaiting' | 'failed'

/** The one age/status chip a scan row carries. */
interface RowStatus {
  /** Localized chip text. */
  readonly text: string
  /** Localized accessible name, when the visible text is an abbreviation. */
  readonly aria: string
  /** Which copy family the chip is stating. */
  readonly tone: ChipTone
  /** The dated moment behind the chip, for the absolute-time tooltip. */
  readonly at: number
}

/** Props of one queue row. */
export interface QueueRowProps {
  /** The durable record this row projects. */
  readonly item: OpenItemRecord
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** Current epoch ms, injected so two labels never disagree. */
  readonly now: number
  /** Review rows reuse the scan line inside the review card. */
  readonly variant?: QueueRowVariant
  /** This row is the selected item (and its detail region, when expandable). */
  readonly selected?: boolean
  /** Id of the detail region this row expands; renders `aria-expanded`/`aria-controls`. */
  readonly expandableId?: string
  /** Selection hook: the title button activates it. */
  readonly onSelect: (itemId: string) => void
  /** True when the record is inside the last-visit window. */
  readonly isNew?: boolean
  /** One-click decisions, rendered in the row's quiet action slot. */
  readonly actions?: ReactNode
  /** Optional Session-title resolver from the client catalogue. */
  readonly sessionTitle?: SessionTitleResolver
  /** Root element: `li` inside a list (default), `div` when a card owns the item. */
  readonly root?: 'li' | 'div'
}

/** Failure-code copy key of one failed delivery (the `failure.*` family). */
function failureKey(code: NonNullable<OpenItemRecord['deliveries'][number]['failure']>['code']) {
  return `failure.${code}` as const
}

/**
 * The chip text of one row: the deferred return time, the failed claim, the
 * waiting claim, the newness mark, or the age — in that order of specificity.
 * @param item - the durable record.
 * @param t - translator.
 * @param now - current epoch ms.
 * @param isNew - whether the record is inside the last-visit window.
 * @returns the chip to render.
 */
function statusOf(item: OpenItemRecord, t: PageTranslate, now: number, isNew: boolean): RowStatus {
  const snoozedUntil = item.state === 'snoozed' ? item.snoozedUntil : undefined
  if (snoozedUntil !== undefined) {
    const wake = remainingLabel(t, snoozedUntil, now)
    return {
      text: t('row.snoozed', { time: wake }),
      aria: t('row.snoozedAria', { time: wake }),
      tone: 'snoozed',
      at: snoozedUntil,
    }
  }
  const lastDelivery = item.deliveries.at(-1)
  if (lastDelivery?.state === 'failed') {
    // The contract's own wording: a failed write claims only "not sent", and
    // the reason is the host's failure code in plain words.
    const text = claimText(t, 'failed', {
      reason: t(failureKey(lastDelivery.failure?.code ?? 'unknown-outcome')),
    })
    return { text, aria: text, tone: 'failed', at: lastDelivery.at }
  }
  if (item.state === 'awaiting') {
    // The chip states the vocabulary word; its accessible name carries the
    // contract's complete awaiting claim.
    return {
      text: t('delivery.waitingOnAgent'),
      aria: claimText(t, 'awaiting'),
      tone: 'awaiting',
      at: item.updatedAt,
    }
  }
  if (isNew) {
    return {
      text: t('contract.reason.new'),
      aria: t('row.newAria'),
      tone: 'new',
      at: item.firstSeenAt,
    }
  }
  const waiting = elapsedLabel(t, item.firstSeenAt, now)
  return {
    text: t('row.waiting', { time: waiting }),
    aria: t('row.waitingAria', { time: waiting }),
    tone: 'age',
    at: item.firstSeenAt,
  }
}

/**
 * The row's why phrase: the ranking reasons a scan reader can act on, in the
 * contract's words ("Blocking", "Urgent").
 * @param t - translator.
 * @param reasons - derived reasons of this row.
 * @param now - current epoch ms (the `age` reason's reference).
 * @returns the phrase, or an empty string when the row needs no explanation.
 */
function whyTextOf(t: PageTranslate, reasons: readonly QueueReason[], now: number): string {
  return reasons
    .filter(reason => reason.kind === 'blocking' || reason.kind === 'severity')
    .map(reason => reasonText(t, reason, { now, elapsed: (at, atNow) => elapsedLabel(t, at, atNow) }))
    .join(' · ')
}

/**
 * Render one queue row.
 * @param props - record, copy, clock, projection variant and the selection seam.
 * @returns the row element.
 */
export function QueueRow(props: QueueRowProps): ReactNode {
  const {
    item,
    t,
    now,
    variant = 'default',
    selected = false,
    expandableId,
    isNew = false,
    actions,
    sessionTitle,
  } = props
  const displayTitle = toPlainText(item.title)
  const session = sessionLabelOf(t, item, sessionTitle)
  const status = statusOf(item, t, now, isNew)
  // The blocking/urgent words come from the row's own derivation, so an urgent
  // dot is never colour alone even when the owner passes no reasons. A review
  // row makes no urgency claim: it is waiting to be reviewed, and the review
  // card states why it was suggested below the scan line.
  const why = variant === 'review' ? '' : whyTextOf(t, queueReasonsOf(item), now)
  // Status is carried by words; the dot is a decorative grade, never the signal.
  const markState = item.blocking
    ? 'error'
    : item.severity === 1 && variant === 'default'
      ? 'warning'
      : 'idle'
  const expandable = expandableId !== undefined
  const content = (
    <>
      <span className="dsh-oi-qrowMark" aria-hidden="true">
        <StateDot state={markState} size={8} />
      </span>
      <div className="dsh-oi-qrowBody">
        <button
          type="button"
          className="dsh-oi-qrowSelect"
          aria-label={t('a11y.selectItem', { title: displayTitle })}
          aria-current={selected ? 'true' : undefined}
          {...(expandable ? { 'aria-expanded': selected } : {})}
          {...(expandable && selected && expandableId !== undefined
            ? { 'aria-controls': expandableId }
            : {})}
          onClick={() => {
            props.onSelect(item.id)
          }}
        >
          <span className="dsh-oi-qrowTitle" dir="auto">{displayTitle}</span>
        </button>
        <div className="dsh-oi-qrowMeta">
          {why !== '' && <span className="dsh-oi-qrowWhy">{why}</span>}
          <span className="dsh-oi-qrowSession" dir="auto">{session}</span>
          <span
            className="dsh-oi-qrowChip"
            data-tone={status.tone}
            title={absoluteLabel(status.at)}
            aria-label={status.aria}
          >
            {status.text}
          </span>
        </div>
      </div>
      {actions !== undefined && (
        <div
          className="dsh-oi-qrowActions"
          role="group"
          aria-label={t('row.actions.aria', { title: displayTitle })}
        >
          {actions}
        </div>
      )}
    </>
  )
  const shared = {
    className: 'dsh-oi-qrow',
    'data-item-id': item.id,
    'data-variant': variant,
    'data-selected': selected ? 'true' : 'false',
  } as const
  if (props.root === 'div') return <div {...shared}>{content}</div>
  return <li {...shared} role="listitem">{content}</li>
}
