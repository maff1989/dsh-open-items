/**
 * The one item detail, for every layout the page uses (wide column, medium
 * in-row expansion, narrow pushed page) and for the read-only History seat.
 *
 * The layout decides geometry through CSS (300 px-first, container-queried), not
 * through a fork: the wide column, the inline expansion and the pushed page
 * render the same anatomy — marks and kind, title, the session/turn/age line,
 * the evidence disclosure, prose, the caller's answer form slot and the pinned
 * action footer. Only the escape control differs by caller: a medium inline
 * layout passes `onClose` ("Close"), a pushed page passes `onBack` ("Back to
 * list").
 *
 * "Why you're seeing this" is a disclosure: the reasons come from the Phase 2
 * derivation (`QueueReason[]`) and are phrased only through the copy contract's
 * `reasonText`, so a row and its detail cannot explain the same ranking
 * differently. The disclosure is collapsed by default and never carries a second
 * claim about the record.
 *
 * The component owns no answer state: the answer form is a slot (normally an
 * `AnswerForm`), and the snooze control is a slot (normally a `SnoozeMenu`), so
 * the caller keeps one pending/disabled model for the whole seat. A candidate's
 * review controls arrive through the same slot pattern (`decisionForm`): the
 * component still decides nothing, and only the caller decides whether the pane
 * carries the confirm/refuse pair or the row keeps it. It reads no context,
 * store or transport.
 *
 * @module dsh-open-items/client/ui/components/ItemDetail
 */
import { useState, type ReactNode } from 'react'
import {
  Button,
  DisclosureRow,
  IconQuestionOutlineRegular,
  StateDot,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemRecord } from '../../../shared/schema'
import type { QueueReason } from '../../derive/queue'
import { actionText, reasonText } from '../../data/copy-contract'
import {
  absoluteLabel,
  elapsedLabel,
  relativeLabel,
  sessionLabelOf,
  type PageTranslate,
} from '../../format'
import { KIND_META, KindChip } from '../kind'
import { renderProseOf, toPlainText } from '../prose-text'
import type { OpenItemsKey } from '../../locales'

/**
 * Disclosure title.
 *
 * Phase 0 Appendix A ratifies the user wording "Why you're seeing this"; the
 * dictionary has no key for it yet (reported as a Phase 3 copy gap), so the
 * disclosure reuses the existing Evidence label rather than inventing a literal.
 * The key is exported so tests and the Lead's integration follow a single
 * source when the contract key lands.
 */
export const DETAIL_WHY_KEY: OpenItemsKey = 'register.detail.evidence'

/** Props of one item detail. */
export interface ItemDetailProps {
  /** Namespace-bound translator. */
  readonly t: PageTranslate
  /** The durable record this pane renders. */
  readonly item: OpenItemRecord
  /** Injected clock, used for the age/status labels. */
  readonly now: number
  /** Resolved Session label from the caller; falls back to the record snapshot. */
  readonly sessionTitle?: string
  /** Why this record is surfaced (Phase 2 derivation), shown in the disclosure. */
  readonly reasons?: readonly QueueReason[]
  /** Answer form slot (normally an `AnswerForm`); absent in the read-only seat. */
  readonly answerForm?: ReactNode
  /** Snooze control slot (normally a `SnoozeMenu`); the caller owns its state. */
  readonly snoozeMenu?: ReactNode
  /**
   * Review slot for the candidate tier (normally a `CandidateDecision`). It
   * renders below the evidence; only the caller decides whether the pane carries
   * the confirm/refuse pair (pushed narrow) or the row keeps it.
   */
  readonly decisionForm?: ReactNode
  /** Dismiss this record. */
  readonly onDismiss?: () => void
  /** Open the Session this record belongs to. */
  readonly onOpenSession?: () => void
  /** Collapse the medium inline layout. */
  readonly onClose?: () => void
  /** Return to the list from the pushed/narrow layout. */
  readonly onBack?: () => void
  /**
   * Read-only/History variant: the settled record's receipt. It keeps the header,
   * prose and escape control but renders no answer slot and no live actions.
   */
  readonly readOnly?: boolean
}

/**
 * Render the detail of one record.
 * @param props - record, copy, clock, slots and the footer callbacks.
 * @returns the detail region.
 */
export function ItemDetail(props: ItemDetailProps): ReactNode {
  const {
    t, item, now, sessionTitle, reasons, answerForm, snoozeMenu, decisionForm,
    onDismiss, onOpenSession, onClose, onBack, readOnly,
  } = props
  const [whyOpen, setWhyOpen] = useState(false)
  const readOnlySeat = readOnly === true
  const session = sessionTitle ?? sessionLabelOf(t, item)
  const workspace = item.source.workspace?.title ?? item.source.workspace?.path
  const title = toPlainText(item.title)
  const quote = item.quote === undefined ? '' : toPlainText(item.quote)
  const showQuote = quote !== '' && quote !== title
  const age = relativeLabel(t, item.firstSeenAt, now)
  const reasonContext = {
    now,
    elapsed: (at: number, reference: number): string => elapsedLabel(t, at, reference),
  }
  const settledAt = readOnlySeat && item.resolvedAt !== undefined ? item.resolvedAt : undefined
  const hasFooter = onOpenSession !== undefined
    || (!readOnlySeat && (onDismiss !== undefined || snoozeMenu !== undefined))
  const showStale = !readOnlySeat && item.state === 'stale'

  return (
    <section
      className="dsh-oi-ux-detail"
      aria-label={t('detail.aria')}
      data-item-id={item.id}
      data-state={item.state}
      data-variant={readOnlySeat ? 'readonly' : 'live'}
    >
      {(onBack !== undefined || onClose !== undefined) && (
        <div className="dsh-oi-ux-detailControls">
          {onBack !== undefined && (
            <Button size="sm" variant="ghost" className="dsh-oi-ux-detailControl" onClick={onBack}>
              {t('detail.back')}
            </Button>
          )}
          {onClose !== undefined && (
            <Button size="sm" variant="ghost" className="dsh-oi-ux-detailControl" onClick={onClose}>
              {t('detail.close')}
            </Button>
          )}
        </div>
      )}

      <header className="dsh-oi-ux-detailHeader">
        <div className="dsh-oi-ux-detailMarks">
          <StateDot
            state={item.severity === 1 ? 'warning' : 'idle'}
            size={6}
            className="dsh-oi-ux-detailDot"
          />
          <span className="dsh-oi-visually-hidden">{t('detail.severity', { severity: item.severity })}</span>
          <KindChip
            kind={item.kind}
            label={t(KIND_META[item.kind].label)}
            iconSize={12}
            {...(item.tier === 'candidate'
              ? { inferred: true, inferredLabel: t('candidate.kind.inferred') }
              : {})}
          />
          {item.tier === 'candidate' && <Tag tone="info">{t('detail.candidate')}</Tag>}
          {item.severity === 1 && <Tag tone="warning">{t('detail.urgent')}</Tag>}
          {item.blocking && <Tag tone="neutral">{t('contract.reason.blocking')}</Tag>}
        </div>
        <h2 className="dsh-oi-ux-detailTitle" dir="auto">{title}</h2>
        <div className="dsh-oi-ux-detailMeta">
          <span className="dsh-oi-ux-detailMetaItem">{session}</span>
          {workspace !== undefined && workspace !== '' && (
            <span className="dsh-oi-ux-detailMetaItem">{workspace}</span>
          )}
          {item.source.turn !== undefined && (
            <span className="dsh-oi-ux-detailMetaItem">{t('detail.turn', { turn: item.source.turn })}</span>
          )}
          <span className="dsh-oi-ux-detailMetaItem" title={absoluteLabel(item.firstSeenAt)}>
            {t('detail.source', { time: age })}
          </span>
        </div>
      </header>

      {settledAt !== undefined && (
        <p className="dsh-oi-ux-detailStatus" role="status">
          {item.state === 'archived'
            ? t('detail.archived', { time: relativeLabel(t, settledAt, now) })
            : t('detail.resolved', { time: relativeLabel(t, settledAt, now) })}
        </p>
      )}

      {showStale && (
        <div className="dsh-oi-ux-detailStale" role="status">
          <p className="dsh-oi-ux-detailBody">{t('detail.stale')}</p>
        </div>
      )}

      {item.body !== '' && (
        <div className="dsh-oi-ux-detailBody">{renderProseOf(item.body)}</div>
      )}

      {showQuote && (
        <blockquote className="dsh-oi-ux-detailQuote">{renderProseOf(quote)}</blockquote>
      )}

      {decisionForm !== undefined && (
        <div className="dsh-oi-ux-detailDecision">{decisionForm}</div>
      )}

      {(reasons ?? []).length > 0 && (
        <div className="dsh-oi-ux-detailWhy">
          <DisclosureRow
            icon={<IconQuestionOutlineRegular size={14} />}
            title={t(DETAIL_WHY_KEY)}
            open={whyOpen}
            expandable
            onToggle={() => { setWhyOpen(previous => !previous) }}
          >
            <ul className="dsh-oi-ux-whyList">
              {(reasons ?? []).map((reason, index) => (
                <li key={`${reason.kind}-${String(index)}`}>{reasonText(t, reason, reasonContext)}</li>
              ))}
            </ul>
          </DisclosureRow>
        </div>
      )}

      {!readOnlySeat && answerForm !== undefined && (
        <div className="dsh-oi-ux-detailAnswer">{answerForm}</div>
      )}

      {hasFooter && (
        <footer className="dsh-oi-ux-detailFooter">
          <div className="dsh-oi-ux-detailQuiet">
            {!readOnlySeat && snoozeMenu}
            {!readOnlySeat && onDismiss !== undefined && (
              <Button size="sm" variant="ghost" onClick={onDismiss}>{actionText(t, 'dismiss')}</Button>
            )}
          </div>
          <div className="dsh-oi-ux-detailActions">
            {onOpenSession !== undefined && (
              <Button size="sm" variant="outline" onClick={onOpenSession}>
                {actionText(t, 'openSession')}
              </Button>
            )}
          </div>
        </footer>
      )}
    </section>
  )
}
