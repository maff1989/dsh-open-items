/**
 * The Review batch-confirm sheet: one confirmation for several suggestions,
 * with each row's guessed kind visible and correctable first.
 *
 * Promotion is not reversible here, so the batch is reviewed rather than
 * written blind: the sheet lists every selected row, states the note, and its
 * confirm button names the count. The caller owns the pending state and the
 * per-item results; the sheet closes only through the caller's seams.
 *
 * @module dsh-open-items/client/ui/components/ReviewBatchSheet
 */
import type { ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemKind, OpenItemRecord } from '../../../shared/schema'
import type { PageTranslate } from '../../format'
import { KindPicker } from '../kind'
import { toPlainText } from '../prose-text'

/** Props of the Review batch-confirm sheet. */
export interface ReviewBatchSheetProps {
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** The sheet is open. */
  readonly open: boolean
  /** The ticked suggestions, in list order. */
  readonly items: readonly OpenItemRecord[]
  /** The kind each row will be promoted with (corrected or inferred). */
  readonly kinds: ReadonlyMap<string, OpenItemKind>
  /** The confirm write is in flight. */
  readonly pending?: boolean
  /** Close without writing. */
  readonly onClose: () => void
  /** Correct one row's kind before the batch is confirmed. */
  readonly onKindChange: (itemId: string, kind: OpenItemKind) => void
  /** Write the batch. */
  readonly onConfirm: () => void
}

/**
 * Render the Review batch-confirm sheet.
 * @param props - copy, the ticked rows, their kinds and the write seams.
 * @returns the sheet, or null while closed.
 */
export function ReviewBatchSheet(props: ReviewBatchSheetProps): ReactNode {
  const { t, open, items, kinds, pending = false, onClose, onKindChange, onConfirm } = props
  const count = items.length
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('candidate.bulk.review.title')}
      description={t('candidate.bulk.review.note')}
      closeLabel={t('candidate.bulk.review.cancel')}
      footer={(
        <>
          <Button size="sm" variant="outline" disabled={pending} onClick={onClose}>
            {t('candidate.bulk.review.cancel')}
          </Button>
          <Button size="sm" variant="primary" disabled={pending || count === 0} onClick={onConfirm}>
            {t(count === 1 ? 'candidate.bulk.confirm.one' : 'candidate.bulk.confirm.other', { count })}
          </Button>
        </>
      )}
    >
      <ul className="dsh-oi-ux-batchList">
        {items.map(item => (
          <li className="dsh-oi-ux-batchRow" key={item.id}>
            <span className="dsh-oi-ux-batchTitle" dir="auto">{toPlainText(item.title)}</span>
            <KindPicker
              kind={kinds.get(item.id) ?? item.kind}
              t={t}
              ariaLabel={t('candidate.kind.choose', { title: toPlainText(item.title) })}
              disabled={pending}
              onSelect={kind => { onKindChange(item.id, kind) }}
            />
          </li>
        ))}
      </ul>
    </Modal>
  )
}
