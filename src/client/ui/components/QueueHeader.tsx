/**
 * The page bar: the page title and Refresh, and nothing else.
 *
 * Section navigation is the section strip's job and the actionable counts sit
 * on the sections they describe; the new-since control belongs to the one
 * filter band, because it narrows the list. Keeping the bar to the page's name
 * and the one action that spans both list models means the reader reaches the
 * content before any view control, and the title never competes with a toolbar
 * for the same line.
 *
 * @module dsh-open-items/client/ui/components/QueueHeader
 */
import type { ReactNode } from 'react'
import {
  Button,
  IconRefreshOutlineRegular,
  StateDot,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'

/** Props of one page bar. */
export interface QueueHeaderProps {
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** Heading copy; defaults to the page title. */
  readonly title?: string
  /** A read is in flight: refresh is disabled and marked busy. */
  readonly refreshing?: boolean
  /** Re-read the list. */
  readonly onRefresh: () => void
}

/**
 * Render the page bar.
 * @param props - copy, the in-flight state and the refresh seam.
 * @returns the page bar element.
 */
export function QueueHeader(props: QueueHeaderProps): ReactNode {
  const { t, title, refreshing = false, onRefresh } = props
  return (
    <header className="dsh-oi-qheader">
      <h1 className="dsh-oi-qheaderTitle">{title ?? t('page.title')}</h1>
      <div className="dsh-oi-qheaderTools">
        <Tooltip label={t('controls.refresh')} side="bottom">
          <Button
            size="sm"
            variant="outline"
            onClick={onRefresh}
            aria-label={t('controls.refresh.aria')}
            aria-busy={refreshing}
            disabled={refreshing}
            icon={refreshing
              ? <StateDot state="ongoing" size={13} />
              : <IconRefreshOutlineRegular size={13} />}
          />
        </Tooltip>
      </div>
    </header>
  )
}
