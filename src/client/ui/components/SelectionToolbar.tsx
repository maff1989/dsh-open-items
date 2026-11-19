/**
 * The always-visible selection entry point above a bulk-capable list.
 *
 * It exists at rest, so "select all" is the first action a reader can take
 * rather than a control revealed only after something is already ticked. It
 * carries the selected count in its own live region (mounted from the first
 * render), so the first tick is announced too. It owns no state: the page store
 * holds the selection and the numbers are the loaded/visible/selected counts.
 *
 * A button, not a header checkbox: the shipped `Checkbox` has no indeterminate
 * state, so a header box could only misstate the partial selection the page is
 * in most of the time.
 *
 * @module dsh-open-items/client/ui/components/SelectionToolbar
 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'

/** Props of the selection toolbar. */
export interface SelectionToolbarProps {
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** Rows currently ticked. */
  readonly selected: number
  /** Rows the section has loaded (the maximum "select all" can cover). */
  readonly loaded: number
  /** Rows currently visible in the list (collapsed rows excluded). */
  readonly visible: number
  /** Tick every loaded row. */
  readonly onSelectAll: () => void
  /** Tick every visible row. */
  readonly onSelectVisible: () => void
  /** Drop the selection. */
  readonly onClear: () => void
  /** A batch write is in flight. */
  readonly pending?: boolean
}

/**
 * Render the selection toolbar.
 * @param props - translate, counts, the select seams and the pending state.
 * @returns the toolbar row.
 */
export function SelectionToolbar(props: SelectionToolbarProps): ReactNode {
  const { t, selected, loaded, visible, onSelectAll, onSelectVisible, onClear, pending = false } = props
  return (
    <div className="dsh-oi-ux-selection" role="group" aria-label={t('bulk.selection.aria')}>
      <span className="dsh-oi-ux-selectionCount" role="status">
        {selected > 0
          ? t('bulk.selectedOf', { selected, loaded })
          : t('bulk.selectedOf.none', { loaded })}
      </span>
      <div className="dsh-oi-ux-selectionActions">
        <Button size="sm" variant="outline" disabled={pending || selected === loaded} onClick={onSelectAll}>
          {t('bulk.selectAll', { count: loaded })}
        </Button>
        {visible !== loaded && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={onSelectVisible}>
            {t('bulk.selectVisible', { count: visible })}
          </Button>
        )}
        {selected > 0 && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={onClear}>
            {t('bulk.clear')}
          </Button>
        )}
      </div>
    </div>
  )
}
