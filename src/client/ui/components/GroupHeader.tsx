/**
 * One group heading: a section, a Session or a workspace.
 *
 * The heading is a disclosure header in the shipped `DisclosureRow` pattern —
 * one title button that owns `aria-expanded`, its counts and the new-activity
 * time beside it, and the "Open session" affordance where a Session can be
 * opened. It renders the header only: the owner keeps the rows (and the list
 * roles) so the disclosure state and the list content stay one decision, and
 * the owner names the wrapping section with the same label and count (the
 * disclosure button itself is named by the label, as in the shipped page).
 *
 * All copy is injected: counts from the shared counted keys, the activity time
 * from the relative-time helper, the open-session label from `group.*`.
 *
 * @module dsh-open-items/client/ui/components/GroupHeader
 */
import type { ReactNode } from 'react'
import {
  Button,
  DisclosureRow,
  IconFlatListOutlineRegular,
  IconFolderCloseRegular,
  IconRightUpOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'

import {
  COUNT_KEYS,
  relativeLabel,
  tCount,
  type PageTranslate,
} from '../../format'

/** Which axis a heading names. */
export type GroupHeaderKind = 'section' | 'session' | 'workspace'

/** Which counted key a group states. */
export type GroupCountUnit = 'items' | 'sessions'

/** Props of one group heading. */
export interface GroupHeaderProps {
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** Which axis this heading names. */
  readonly kind: GroupHeaderKind
  /**
   * The heading text: a Session/workspace title is host data; a section heading
   * passes its localized section name.
   */
  readonly label: string
  /** Rows inside the group (or Sessions, with `countUnit`). */
  readonly count: number
  /** Which unit `count` states (default `items`). */
  readonly countUnit?: GroupCountUnit
  /** A workspace's Session count, when the heading states both counts. */
  readonly sessionCount?: number
  /** Expanded state of the disclosure. */
  readonly open: boolean
  /** Toggle the disclosure. */
  readonly onToggle: () => void
  /** Newest activity inside the group (epoch ms), for the "updated …" label. */
  readonly updatedAt?: number
  /** Current epoch ms, injected for the relative activity label. */
  readonly now: number
  /** The Session this heading names, when it can be opened. */
  readonly sessionId?: string
  /** Open the named Session; absent when the surface has no session seat. */
  readonly onOpenSession?: (sessionId: string) => void
}

/** Leading glyph per heading kind (decorative; the title carries the word). */
const KIND_ICON: Record<GroupHeaderKind, ReactNode> = {
  section: <IconFlatListOutlineRegular size={12} />,
  session: <IconFlatListOutlineRegular size={12} />,
  workspace: <IconFolderCloseRegular size={12} />,
}

/**
 * Render one group heading.
 * @param props - axis, label, counts, disclosure state and the session hook.
 * @returns the heading element.
 */
export function GroupHeader(props: GroupHeaderProps): ReactNode {
  const {
    t,
    kind,
    label,
    count,
    countUnit = 'items',
    sessionCount,
    open,
    onToggle,
    updatedAt,
    now,
    sessionId,
    onOpenSession,
  } = props
  const countText = tCount(
    t,
    countUnit === 'sessions' ? COUNT_KEYS.sessions : COUNT_KEYS.items,
    count,
  )
  const activity = updatedAt === undefined
    ? undefined
    : t('group.updated', { time: relativeLabel(t, updatedAt, now) })
  const openSession = onOpenSession !== undefined && sessionId !== undefined
  const accessory = (
    <span className="dsh-oi-qgroupAccessory">
      <span className="dsh-oi-qgroupCount">{countText}</span>
      {sessionCount !== undefined && (
        <span className="dsh-oi-qgroupCount">{tCount(t, COUNT_KEYS.sessions, sessionCount)}</span>
      )}
      {activity !== undefined && (
        <span className="dsh-oi-qgroupActivity">{activity}</span>
      )}
      {openSession && (
        <Tooltip label={t('group.openSession')} side="bottom">
          <Button
            size="sm"
            variant="ghost"
            className="dsh-oi-qgroupOpen"
            aria-label={t('group.openSession.aria', { title: label })}
            icon={<IconRightUpOutlineRegular size={14} />}
            onClick={() => {
              if (sessionId !== undefined) onOpenSession(sessionId)
            }}
          >
            <span className="dsh-oi-qgroupOpenLabel">{t('group.openSession')}</span>
          </Button>
        </Tooltip>
      )}
    </span>
  )
  return (
    <div className="dsh-oi-qgroup" data-kind={kind} data-open={open ? 'true' : 'false'}>
      <DisclosureRow
        icon={KIND_ICON[kind]}
        title={label}
        open={open}
        expandable
        expandOnRowClick
        onToggle={onToggle}
        headerAccessory={accessory}
      />
    </div>
  )
}
