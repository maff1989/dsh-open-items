/**
 * One review row: the evidence a suggestion was inferred from, the kind it was
 * inferred as, and the two decisions that settle it — **It's an item** or
 * **Not an item**.
 *
 * This is the review projection of the shared scan row, not a second row
 * implementation: the interior header *is* `QueueRow` with `variant="review"`,
 * and the review-only parts sit below it (the quote, the why-suggested lines,
 * the kind picker and the confirm actions). A review row never carries an
 * answer form: the only writes are promote and suppress, each one click, and a
 * refused write stays readable on the row with its retry.
 *
 * Pending is a state, not a success: while a write is in flight both actions
 * are disabled and the row states that it is saving; the failure line is the
 * only place a refusal appears.
 *
 * @module dsh-open-items/client/ui/components/ReviewRow
 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemKind, OpenItemRecord } from '../../../shared/schema'
import type { CandidateFailure } from '../../data/candidate-actions'
import { actionText } from '../../data/copy-contract'
import type { PageTranslate, SessionTitleResolver } from '../../format'
import { distinctQuoteOf } from '../candidate'
import { KIND_META, KindChip, KindPicker } from '../kind'
import { toPlainText } from '../prose-text'
import { QueueRow } from './QueueRow'

/** Props of one review row. */
export interface ReviewRowProps {
  /** The candidate record the row reviews. */
  readonly item: OpenItemRecord
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** Current epoch ms, injected for the age/status chip. */
  readonly now: number
  /** This row is the selected item. */
  readonly selected?: boolean
  /** Selection hook, forwarded to the scan line. */
  readonly onSelect: (itemId: string) => void
  /** The kind the promote write would use (already corrected, if it was). */
  readonly kind: OpenItemKind
  /** The kind is the end-of-turn check's guess (default true). */
  readonly inferred?: boolean
  /** Correct the kind before confirming. */
  readonly onKindChange: (kind: OpenItemKind) => void
  /** Confirm the suggestion as a structural item ("It's an item"). */
  readonly onPromote: () => void
  /** Dismiss the suggestion and remember it is not an item ("Not an item"). */
  readonly onSuppress: () => void
  /** A promote/suppress write is in flight: both actions are disabled. */
  readonly pending?: boolean
  /** The last refused write, kept beside the row with its retry. */
  readonly failure?: CandidateFailure
  /** Re-run the write the failure names. */
  readonly onRetry?: (retry: 'promote' | 'suppress') => void
  /** Id of the detail region this row expands, when the surface has one. */
  readonly expandableId?: string
  /** The record is inside the last-visit window. */
  readonly isNew?: boolean
  /**
   * Suppress the two generic provenance lines. A sibling-group header states
   * the gate and the check once, so repeating them on every member adds height
   * without adding evidence; the per-item quote stays either way.
   */
  readonly hideProvenance?: boolean
  /** Optional Session-title resolver from the client catalogue. */
  readonly sessionTitle?: SessionTitleResolver
}

/**
 * Render one review row.
 * @param props - record, copy, clock, the corrected kind and the write seams.
 * @returns the review card element.
 */
export function ReviewRow(props: ReviewRowProps): ReactNode {
  const {
    item,
    t,
    now,
    selected = false,
    kind,
    inferred = true,
    onKindChange,
    onPromote,
    onSuppress,
    pending = false,
    failure,
    onRetry,
    expandableId,
    isNew,
    sessionTitle,
  } = props
  const displayTitle = toPlainText(item.title)
  const quote = distinctQuoteOf(item)
  const turn = item.source.turn
  const gate = turn === undefined
    ? t('candidate.evidence.gate')
    : t('candidate.evidence.gateTurn', { turn })
  return (
    <li
      className="dsh-oi-qreview"
      role="listitem"
      data-item-id={item.id}
      data-selected={selected ? 'true' : 'false'}
    >
      <QueueRow
        root="div"
        variant="review"
        item={item}
        t={t}
        now={now}
        selected={selected}
        onSelect={props.onSelect}
        {...(expandableId === undefined ? {} : { expandableId })}
        {...(isNew === undefined ? {} : { isNew })}
        {...(sessionTitle === undefined ? {} : { sessionTitle })}
      />
      {quote !== undefined && (
        <blockquote className="dsh-oi-qreviewQuote" dir="auto">{quote}</blockquote>
      )}
      {props.hideProvenance !== true && (
        <>
          <p className="dsh-oi-qreviewWhy">{gate}</p>
          <p className="dsh-oi-qreviewWhy">{t('candidate.evidence.detail')}</p>
        </>
      )}
      <div className="dsh-oi-qreviewKind">
        <KindChip
          kind={kind}
          label={t(KIND_META[kind].label)}
          inferred={inferred}
          {...(inferred ? { inferredLabel: t('candidate.kind.inferred') } : {})}
        />
        <KindPicker
          kind={kind}
          t={t}
          ariaLabel={t('candidate.kind.choose', { title: displayTitle })}
          disabled={pending}
          onSelect={onKindChange}
        />
      </div>
      <div
        className="dsh-oi-qreviewActions"
        role="group"
        aria-label={t('row.actions.aria', { title: displayTitle })}
      >
        <Button
          size="sm"
          variant="primary"
          disabled={pending}
          aria-busy={pending}
          onClick={onPromote}
        >
          {actionText(t, 'promote')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={onSuppress}
        >
          {actionText(t, 'suppress')}
        </Button>
      </div>
      {pending && (
        <p className="dsh-oi-qreviewPending" role="status">{t('candidate.action.pending')}</p>
      )}
      {failure !== undefined && (
        <p className="dsh-oi-qreviewFailure" role="alert">
          <span>
            {t('candidate.notice.failed', { title: displayTitle, message: failure.message })}
          </span>
          {onRetry !== undefined && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                onRetry(failure.retry)
              }}
            >
              {t('answer.retry')}
            </Button>
          )}
        </p>
      )}
    </li>
  )
}
