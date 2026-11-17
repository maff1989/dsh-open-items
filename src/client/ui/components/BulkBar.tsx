/**
 * The sticky bulk-selection bar (page: Needs you and Review).
 *
 * A bulk action is one action with one count: the bar states how many records
 * are selected, in a single atomic live region, and only then offers the batch
 * commands. The count is announced as one sentence — never split into a number
 * node and a noun node that a screen reader may read out of order — and the
 * batch buttons carry the contract's own labels (`Dismiss selected`,
 * `Snooze selected`), so the bar cannot describe the same write differently
 * from the row.
 *
 * Scope: the bar owns presentation and callbacks only. The caller owns which
 * records are selected, whether "select visible" or "select all" is offered,
 * and the one Undo the batch route can reverse. Pending disables every command
 * instead of hiding them, so the count never changes without the actions that
 * belong to it.
 *
 * Copy note: the locale dictionary has no generic selection sentence yet (only
 * the Review-specific `candidate.bulk.*` keys exist), so the caller supplies the
 * already-localized `copy` slots. They are strings resolved through the
 * injected translator, not literals; see the Phase 3 report for the missing
 * keys (`bulk.aria`, `bulk.selected.one/other`, `bulk.selectVisible`,
 * `bulk.selectAll`). `Clear selection` reuses the existing generic label.
 *
 * @module dsh-open-items/client/ui/components/BulkBar
 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'
import { actionText } from '../../data/copy-contract'

/**
 * Copy the bar renders but the dictionary does not own yet.
 *
 * Every field is a translated string supplied by the caller; the component
 * itself renders no literal copy.
 */
export interface BulkBarCopy {
  /** Accessible name of the bar as a group. */
  readonly label: string
  /** The atomic selection sentence, already composed for this count. */
  readonly count: string
  /** Label of "select the visible records"; omit to hide the command. */
  readonly selectVisible?: string
  /** Label of "select every record in the section"; omit to hide it. */
  readonly selectAll?: string
}

/** Props of one bulk bar. */
export interface BulkBarProps {
  /** Namespace-bound translator (action and clear labels). */
  readonly t: PageTranslate
  /** Caller-localized strings the dictionary does not yet bind. */
  readonly copy: BulkBarCopy
  /** A batch command is in flight: every control stays visible but disabled. */
  readonly pending?: boolean
  /** Select every record currently visible in the list. */
  readonly onSelectVisible?: () => void
  /** Select every record in the section, not only the loaded page. */
  readonly onSelectAll?: () => void
  /** Drop the selection. */
  readonly onClear: () => void
  /** Batch dismissal (one Undo after it lands). */
  readonly onDismiss?: () => void
  /** Batch deferral. */
  readonly onSnooze?: () => void
  /** Reverse the batch that just landed; rendered only when provided. */
  readonly onUndo?: () => void
}

/**
 * Render the sticky selection bar.
 * @param props - translator, count copy, batch callbacks and the pending state.
 * @returns the sticky group.
 */
export function BulkBar(props: BulkBarProps): ReactNode {
  const { t, copy, pending, onSelectVisible, onSelectAll, onClear, onDismiss, onSnooze, onUndo } = props
  const busy = pending === true
  return (
    <div
      className="dsh-oi-ux-bulk"
      role="group"
      aria-label={copy.label}
      aria-busy={busy ? true : undefined}
      data-pending={busy ? 'true' : undefined}
    >
      <span
        className="dsh-oi-ux-bulkCount"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {copy.count}
      </span>
      <div className="dsh-oi-ux-bulkSelect">
        {onSelectVisible !== undefined && copy.selectVisible !== undefined && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onSelectVisible}>{copy.selectVisible}</Button>
        )}
        {onSelectAll !== undefined && copy.selectAll !== undefined && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onSelectAll}>{copy.selectAll}</Button>
        )}
      </div>
      <div className="dsh-oi-ux-bulkActions">
        {onDismiss !== undefined && (
          <Button size="sm" variant="outline" disabled={busy} onClick={onDismiss}>{actionText(t, 'batchDismiss')}</Button>
        )}
        {onSnooze !== undefined && (
          <Button size="sm" variant="outline" disabled={busy} onClick={onSnooze}>{actionText(t, 'batchSnooze')}</Button>
        )}
        {onUndo !== undefined && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onUndo}>{actionText(t, 'undo')}</Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onClear}>{t('candidate.bulk.clear')}</Button>
      </div>
    </div>
  )
}
