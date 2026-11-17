/**
 * The keyboard-help overlay, triggered by `?`.
 *
 * It lists the Phase 0 keyboard map, and nothing else: every row's label comes
 * from the copy contract's `keyboardText` and every keycap from `keycapsOf`, so
 * the sheet, the fixed shortcut registrations and the hint row cannot disagree
 * about a binding. The platform primary modifier is injected (`⌘` on macOS,
 * `Ctrl` elsewhere) rather than guessed here.
 *
 * The shipped `Modal` owns the dialog: it traps Tab, closes on Escape, gives the
 * surface dialog semantics with the sheet title as its label and returns focus to
 * the trigger on close. The body additionally marks itself
 * `data-modal-autofocus` so the primitive lands initial focus inside the sheet,
 * and handles a bubbled Escape defensively (stopping the event prevents a second
 * close path). Being a help overlay, it has no primary action and no footer:
 * Escape or the close control is the only exit.
 *
 * @module dsh-open-items/client/ui/components/ShortcutSheet
 */
import type { KeyboardEvent, ReactNode } from 'react'
import { Modal, ShortcutKeys } from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'
import {
  keyboardText,
  keycapsOf,
  type KeyboardAction,
} from '../../data/copy-contract'

/** The Phase 0 keyboard map, in its documented order. */
export const SHORTCUT_SHEET_ACTIONS: readonly KeyboardAction[] = [
  'next',
  'previous',
  'select',
  'clear',
  'send',
  'snooze',
  'dismiss',
  'sheet',
]

/** Props of the shortcut sheet. */
export interface ShortcutSheetProps {
  /** Namespace-bound translator. */
  readonly t: PageTranslate
  /** Whether the overlay is showing; the page owns the `?` trigger. */
  readonly open: boolean
  /** Platform primary modifier label (`⌘` on macOS, `Ctrl` elsewhere). */
  readonly primary: string
  /** Close request (Escape, the close control or the mask). */
  readonly onClose: () => void
}

/**
 * Render the keyboard-help sheet.
 * @param props - copy, open state, the platform modifier and the close callback.
 * @returns the modal overlay.
 */
export function ShortcutSheet(props: ShortcutSheetProps): ReactNode {
  const { t, open, primary, onClose } = props

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    // The shipped Modal also owns Escape at the document; stopping the bubbled
    // event keeps one close for one press, and the primitive still closes when
    // focus sits on its own chrome outside this body.
    event.stopPropagation()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('contract.keyboard.sheet')}
      closeLabel={t('detail.close')}
    >
      <div
        className="dsh-oi-ux-sheet"
        data-modal-autofocus
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <dl className="dsh-oi-ux-sheetList">
          {SHORTCUT_SHEET_ACTIONS.map(action => (
            <div className="dsh-oi-ux-sheetRow" key={action}>
              <dt className="dsh-oi-ux-sheetAction">{keyboardText(t, action)}</dt>
              <dd className="dsh-oi-ux-sheetKeys">
                <ShortcutKeys keys={keycapsOf(action, primary)} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  )
}
