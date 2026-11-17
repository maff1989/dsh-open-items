/**
 * The one snooze horizon menu, shared by the detail footer and the `S` key.
 *
 * Phase 0 D7 makes snooze reversible: a snoozed record names its wake moment and
 * offers change and wake-now, because a deferral the user cannot revise is a
 * dead end. The three horizons are the contract's (one hour / tomorrow / next
 * week); selecting one is both "snooze" and "change", so no fourth command is
 * invented. "Wake now" appears only when the caller provides the capability.
 *
 * The component is render-only: it receives the controlled `open` state, the
 * injected clock (`now`) and the two callbacks, and never reads a store or
 * computes a time from the wall clock. The shipped `Menu` owns the popup's
 * keyboard walk, Escape handling and trigger focus return; the trigger carries
 * `aria-haspopup`/`aria-expanded` and names the current wake moment when there
 * is one, instead of silently guessing a horizon.
 *
 * @module dsh-open-items/client/ui/components/SnoozeMenu
 */
import type { ReactNode } from 'react'
import { Button, Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'
import { remainingLabel } from '../../format'
import { actionText } from '../../data/copy-contract'
import type { OpenItemsKey } from '../../locales'

/** One fixed snooze horizon of the Phase 0 contract. */
export interface SnoozeHorizon {
  /** Row id within the menu (also the test handle). */
  readonly id: '1h' | 'tomorrow' | 'week'
  /** Locale key of the horizon label. */
  readonly label: OpenItemsKey
  /** Offset from `now`, in milliseconds. */
  readonly offsetMs: number
}

/** The three horizons, in the contract's order. */
export const SNOOZE_HORIZONS: readonly SnoozeHorizon[] = [
  { id: '1h', label: 'detail.snooze.1h', offsetMs: 3_600_000 },
  { id: 'tomorrow', label: 'detail.snooze.tomorrow', offsetMs: 86_400_000 },
  { id: 'week', label: 'detail.snooze.week', offsetMs: 604_800_000 },
]

/** Props of the snooze menu. */
export interface SnoozeMenuProps {
  /** Namespace-bound translator. */
  readonly t: PageTranslate
  /** Whether the menu list is showing (the caller owns the trigger state). */
  readonly open: boolean
  /** Open/close request from the trigger or a dismissal. */
  readonly onOpenChange: (open: boolean) => void
  /** Injected clock; every horizon is relative to this, never `Date.now()`. */
  readonly now: number
  /** Current wake instant when the record is already snoozed (change mode). */
  readonly snoozedUntil?: number
  /** Defer to one absolute instant. */
  readonly onSnooze: (until: number) => void
  /** Wake a snoozed record now; omitted when the build cannot offer it. */
  readonly onWakeNow?: () => void
  /** Disable the trigger (offline, pending, read-only). */
  readonly disabled?: boolean
  /** Why the trigger is disabled; shown as the trigger's tooltip. */
  readonly disabledReason?: string
}

/**
 * Render the snooze trigger and its horizon menu.
 * @param props - copy, controlled open state, clock and the snooze callbacks.
 * @returns the anchored menu.
 */
export function SnoozeMenu(props: SnoozeMenuProps): ReactNode {
  const { t, open, onOpenChange, now, snoozedUntil, onSnooze, onWakeNow, disabled, disabledReason } = props
  const wakePromise = snoozedUntil === undefined
    ? undefined
    : t('detail.snooze.wakes', { time: remainingLabel(t, snoozedUntil, now) })
  const items: MenuEntry[] = SNOOZE_HORIZONS.map(horizon => ({ id: horizon.id, label: t(horizon.label) }))
  if (wakePromise !== undefined) {
    items.unshift({ type: 'label', id: 'current', text: wakePromise })
  }
  if (onWakeNow !== undefined) {
    items.push({ type: 'separator', id: 'wake-now-separator' })
    items.push({ id: 'wake-now', label: t('detail.snooze.wakeNow') })
  }

  return (
    <Menu
      open={open}
      onClose={() => { onOpenChange(false) }}
      items={items}
      className="dsh-oi-ux-snooze"
      onSelect={(id) => {
        onOpenChange(false)
        const horizon = SNOOZE_HORIZONS.find(candidate => candidate.id === id)
        if (horizon !== undefined) {
          onSnooze(now + horizon.offsetMs)
          return
        }
        if (id === 'wake-now') onWakeNow?.()
      }}
      anchor={(
        <Button
          size="sm"
          variant="ghost"
          className="dsh-oi-ux-snoozeTrigger"
          disabled={disabled === true}
          title={disabled === true ? disabledReason : undefined}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => { onOpenChange(!open) }}
        >
          {wakePromise ?? actionText(t, 'snooze')}
        </Button>
      )}
    />
  )
}
