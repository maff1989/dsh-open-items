/**
 * The Review decision pane: what the suggestion is, where it came from, what the
 * reader can correct, and what each answer does.
 *
 * It renders inside `ItemDetail`'s `decisionForm` slot, so the pane keeps the
 * shared header (kind, title, session · turn · raised), the shared escape
 * control and the shared footer; only the candidate-specific sections live here.
 * The component owns no state: the page holds the corrected kind and title plus
 * the pending/failure state, so the row and the pane cannot describe the same
 * write differently.
 *
 * The confirm/refuse pair renders only when the caller says the pane is the
 * visible decision surface — the pushed narrow layout, where the row that
 * normally carries the pair is not on screen. At wide and medium the row keeps
 * the pair and this pane carries the evidence, the corrections and the
 * consequences.
 *
 * @module dsh-open-items/client/ui/components/CandidateDecision
 */
import { useState, type ReactNode } from 'react'
import { Button, InlineEditor } from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemKind, OpenItemRecord } from '../../../shared/schema'
import type { CandidateFailure } from '../../data/candidate-actions'
import { actionText } from '../../data/copy-contract'
import type { PageTranslate } from '../../format'
import {
  candidateContextText,
  candidateOptionsOf,
  candidateProvenanceLines,
  distinctQuoteOf,
} from '../candidate'
import { KindPicker } from '../kind'
import { renderProseOf, toPlainText } from '../prose-text'

/** Props of one Review decision pane. */
export interface CandidateDecisionProps {
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** The candidate record the pane reviews. */
  readonly item: OpenItemRecord
  /** The kind the confirm would use (already corrected, if it was). */
  readonly kind: OpenItemKind
  /** The title the confirm would use (already corrected, if it was). */
  readonly title: string
  /** The pane is the visible decision surface (pushed narrow layout). */
  readonly decisions?: boolean
  /** The candidate write seam is absent: state it instead of offering a dead control. */
  readonly unavailable?: boolean
  /** A promote/suppress write is in flight. */
  readonly pending?: boolean
  /** The last refused write, kept beside the pane with its retry. */
  readonly failure?: CandidateFailure
  /** Correct the kind before confirming. */
  readonly onKindChange: (kind: OpenItemKind) => void
  /** Correct the title before confirming. */
  readonly onTitleChange: (title: string) => void
  /** Drop a pending title correction. */
  readonly onTitleCancel: () => void
  /** Confirm the suggestion as a structural item. */
  readonly onPromote: () => void
  /** Dismiss the suggestion and remember it is not an item. */
  readonly onSuppress: () => void
  /** Re-run the write the failure names. */
  readonly onRetry?: (retry: 'promote' | 'suppress') => void
  /** Open the Session/message the quote came from. */
  readonly onOpenSession?: () => void
}

/**
 * Render one Review decision pane.
 * @param props - record, corrected values, write state and the decision seams.
 * @returns the decision sections of a candidate detail.
 */
export function CandidateDecision(props: CandidateDecisionProps): ReactNode {
  const {
    t,
    item,
    kind,
    title,
    decisions = false,
    unavailable = false,
    pending = false,
    failure,
    onKindChange,
    onTitleChange,
    onTitleCancel,
    onPromote,
    onSuppress,
    onRetry,
    onOpenSession,
  } = props
  const displayTitle = toPlainText(title)
  // The host editor autofocuses, so it opens only on an explicit edit: merely
  // selecting a suggestion must not move the keyboard into a text field.
  const [editingTitle, setEditingTitle] = useState(false)
  const quote = distinctQuoteOf(item)
  const options = candidateOptionsOf(item)
  const provenance = candidateProvenanceLines(t, item)
  const busy = pending || unavailable
  return (
    <div className="dsh-oi-ux-decision">
      <p className="dsh-oi-ux-decisionContext" dir="auto">{candidateContextText(t, kind)}</p>

      <section className="dsh-oi-ux-decisionSection" aria-labelledby="dsh-oi-ux-decision-source">
        <h3 className="dsh-oi-ux-decisionLabel" id="dsh-oi-ux-decision-source">
          {t('candidate.source.title')}
        </h3>
        {quote !== undefined
          ? <blockquote className="dsh-oi-ux-detailQuote">{renderProseOf(quote)}</blockquote>
          : <p className="dsh-oi-ux-decisionNote">{t('candidate.source.matched')}</p>}
        {provenance.map(line => (
          <p className="dsh-oi-ux-decisionNote" key={line}>{line}</p>
        ))}
        {onOpenSession !== undefined && (
          <div>
            <Button size="sm" variant="ghost" onClick={onOpenSession}>
              {t('candidate.source.open')}
            </Button>
          </div>
        )}
      </section>

      {options.length > 0 && (
        <section className="dsh-oi-ux-decisionSection" aria-labelledby="dsh-oi-ux-decision-options">
          <h3 className="dsh-oi-ux-decisionLabel" id="dsh-oi-ux-decision-options">
            {t('candidate.options.title')}
          </h3>
          <ul className="dsh-oi-ux-decisionChoices">
            {options.map(option => (
              <li className="dsh-oi-ux-decisionChoice" key={option} dir="auto">
                {renderProseOf(option)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="dsh-oi-ux-decisionSection" aria-labelledby="dsh-oi-ux-decision-corrections">
        <h3 className="dsh-oi-ux-decisionLabel" id="dsh-oi-ux-decision-corrections">
          {t('candidate.decide.corrections')}
        </h3>
        <div className="dsh-oi-ux-decisionRow">
          <KindPicker
            kind={kind}
            t={t}
            ariaLabel={t('candidate.kind.choose', { title: displayTitle })}
            disabled={pending}
            onSelect={onKindChange}
          />
          <span className="dsh-oi-ux-decisionNote">{t('candidate.kind.hint')}</span>
        </div>
        <div className="dsh-oi-ux-decisionRow">
          <span className="dsh-oi-ux-decisionNote">{t('candidate.title.label')}</span>
          <span className="dsh-oi-ux-decisionTitle" dir="auto">{displayTitle}</span>
          <Button size="sm" variant="ghost" onClick={() => { setEditingTitle(true) }}>
            {t('candidate.title.edit')}
          </Button>
        </div>
        {editingTitle && (
          <InlineEditor
            value={title}
            label={t('candidate.title.label')}
            onChange={onTitleChange}
            onSave={() => { setEditingTitle(false) }}
            onCancel={() => {
              onTitleCancel()
              setEditingTitle(false)
            }}
            className="dsh-oi-ux-decisionEditor"
          />
        )}
        <p className="dsh-oi-ux-decisionNote">{t('candidate.title.hint')}</p>
      </section>

      <section className="dsh-oi-ux-decisionSection" aria-labelledby="dsh-oi-ux-decision-consequences">
        <h3 className="dsh-oi-ux-decisionLabel" id="dsh-oi-ux-decision-consequences">
          {t('candidate.decide.consequences')}
        </h3>
        <ul className="dsh-oi-ux-decisionList">
          <li>
            <strong>{actionText(t, 'promote')}</strong>
            {' — '}
            {t('candidate.decide.confirm')}
          </li>
          <li>
            <strong>{actionText(t, 'suppress')}</strong>
            {' — '}
            {t('candidate.suppress.body')}
          </li>
        </ul>
        {unavailable && <p className="dsh-oi-ux-decisionNote">{t('candidate.unavailable')}</p>}
      </section>

      {decisions && (
        <div
          className="dsh-oi-ux-decisionActions"
          role="group"
          aria-label={t('row.actions.aria', { title: displayTitle })}
        >
          <Button size="sm" variant="primary" disabled={busy} aria-busy={pending} onClick={onPromote}>
            {actionText(t, 'promote')}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={onSuppress}>
            {actionText(t, 'suppress')}
          </Button>
        </div>
      )}

      {pending && <p className="dsh-oi-ux-decisionNote" role="status">{t('candidate.action.pending')}</p>}
      {failure !== undefined && (
        <p className="dsh-oi-ux-decisionFailure" role="alert">
          <span>{t('candidate.notice.failed', { title: displayTitle, message: failure.message })}</span>
          {onRetry !== undefined && (
            <Button size="sm" variant="outline" onClick={() => { onRetry(failure.retry) }}>
              {t('answer.retry')}
            </Button>
          )}
        </p>
      )}
    </div>
  )
}
