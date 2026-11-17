/**
 * One page header: the title, exactly the actionable counts, the new-since
 * chip, refresh, and a slot for the secondary sections (History, Settings).
 *
 * Counts discipline (Phase 0 contract): the header states only the counts that
 * are actionable — Needs you and Review — and a zero count is hidden rather
 * than printed, so a quiet day looks quiet. Snoozed, Resolved and archived
 * sizes are lifecycle facts, not destinations, and belong to their own
 * sections.
 *
 * The "New since last visit" chip is the D11 ambient-newness control: it is
 * hidden when nothing is new and otherwise toggles the new-since view through
 * `onToggleNewSince`, carrying its pressed state on the shipped `Pill`.
 *
 * @module dsh-open-items/client/ui/components/QueueHeader
 */
import type { ReactNode } from 'react'
import {
  Button,
  IconRefreshOutlineRegular,
  Pill,
  StateDot,
  Tag,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'

import { newSinceChipText } from '../../data/copy-contract'
import { COUNT_KEYS, tCount, type PageTranslate } from '../../format'

/** The two actionable counts the header states. */
export interface QueueHeaderCounts {
  /** Records in the Needs-you predicate. */
  readonly needsYou: number
  /** Records awaiting review (the contract's "Review" section). */
  readonly review: number
}

/** Props of one page header. */
export interface QueueHeaderProps {
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** Heading copy; defaults to the page title. */
  readonly title?: string
  /** Actionable counts; a zero count renders nothing. */
  readonly counts: QueueHeaderCounts
  /** Records first observed since the last visit; the chip is hidden at zero. */
  readonly newSinceCount?: number
  /** The new-since view is currently on. */
  readonly newSinceActive?: boolean
  /** Toggle the new-since view. */
  readonly onToggleNewSince?: () => void
  /** A read is in flight: refresh is disabled and marked busy. */
  readonly refreshing?: boolean
  /** Re-read the list. */
  readonly onRefresh: () => void
  /** History/Settings affordances for this surface. */
  readonly secondary?: ReactNode
}

/**
 * Render one page header.
 * @param props - copy, counts, new-since state and the secondary slot.
 * @returns the header element.
 */
export function QueueHeader(props: QueueHeaderProps): ReactNode {
  const {
    t,
    title,
    counts,
    newSinceCount,
    newSinceActive = false,
    onToggleNewSince,
    refreshing = false,
    onRefresh,
    secondary,
  } = props
  return (
    <header className="dsh-oi-qheader">
      <div className="dsh-oi-qheaderHeading">
        <h1 className="dsh-oi-qheaderTitle">{title ?? t('page.title')}</h1>
        <div className="dsh-oi-qheaderCounts">
          {counts.needsYou > 0 && (
            <Tag tone="warning">{tCount(t, COUNT_KEYS.needsYou, counts.needsYou)}</Tag>
          )}
          {counts.review > 0 && (
            <Tag tone="neutral">{tCount(t, COUNT_KEYS.candidates, counts.review)}</Tag>
          )}
        </div>
        {newSinceCount !== undefined && newSinceCount > 0 && (
          <Pill
            className="dsh-oi-qheaderChip"
            active={newSinceActive}
            {...(onToggleNewSince === undefined ? {} : { onClick: onToggleNewSince })}
          >
            {newSinceChipText(t)}
          </Pill>
        )}
      </div>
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
        {secondary !== undefined && (
          <div className="dsh-oi-qheaderSecondary">{secondary}</div>
        )}
      </div>
    </header>
  )
}
