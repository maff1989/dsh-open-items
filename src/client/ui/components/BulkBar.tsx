/**
 * The sticky verbs bar of a bulk selection (page: Needs you and Review).
 *
 * The selection count and the select-all entry point live in the always-mounted
 * `SelectionToolbar` above the list; this bar carries only the batch verbs the
 * current section allows, the one Undo a reversible batch can offer, and Clear.
 * Pending disables every command instead of hiding it, so the available actions
 * never change silently mid-write.
 *
 * Scope: the bar owns presentation and callbacks only. The caller owns which
 * records are selected, the section's verbs, and the one Undo the batch route
 * can reverse.
 *
 * @module dsh-open-items/client/ui/components/BulkBar
 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'

/** Props of one bulk verbs bar. */
export interface BulkBarProps {
  /** Namespace-bound translator (the clear label). */
  readonly t: PageTranslate
  /** Accessible name of the bar as a group. */
  readonly label: string
  /** The section's batch commands, already localized by the caller. */
  readonly verbs?: ReactNode
  /** A batch command is in flight: every control stays visible but disabled. */
  readonly pending?: boolean
  /** Reverse the batch that just landed; rendered only when provided. */
  readonly onUndo?: () => void
  /** Drop the selection. */
  readonly onClear: () => void
}

/**
 * Render the sticky verbs bar.
 * @param props - translator, the section verbs, Undo and Clear.
 * @returns the sticky group.
 */
export function BulkBar(props: BulkBarProps): ReactNode {
  const { t, label, verbs, pending = false, onUndo, onClear } = props
  return (
    <div
      className="dsh-oi-ux-bulk"
      role="group"
      aria-label={label}
      aria-busy={pending ? true : undefined}
      data-pending={pending ? 'true' : undefined}
    >
      <div className="dsh-oi-ux-bulkActions">
        {verbs}
        {onUndo !== undefined && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={onUndo}>{t('inbox.undo')}</Button>
        )}
        <Button size="sm" variant="ghost" disabled={pending} onClick={onClear}>{t('bulk.clear')}</Button>
      </div>
    </div>
  )
}
