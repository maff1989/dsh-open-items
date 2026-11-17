/**
 * The queue keyboard map of Phase 0 Appendix E as a render-agnostic helper.
 *
 * The surface owns the DOM listener; this module owns the mapping and every
 * guard the contract requires, so the loop can be unit-tested without a browser
 * and two surfaces cannot drift:
 *
 * - J / K move to the next / previous row;
 * - Enter opens the focused row, Esc closes/clears;
 * - primary+Enter submits from the detail editor;
 * - S opens the snooze horizons for the selected item (never a silent 1 h);
 * - D dismisses the selected item (the caller offers Undo);
 * - `?` opens the shortcut sheet.
 *
 * Nothing fires while the user is typing, composing (IME), repeating a held
 * key, after another handler consumed the key, while a menu/dialog is open, or
 * while the surface reports itself disabled. Approvals deliberately have no
 * shortcut: they keep explicit confirmation.
 *
 * Keycap labels come from the one copy module (`KEYBOARD_KEYCAPS` /
 * `keycapsOf`), so the hint row and the shortcut sheet never disagree with the
 * registered map.
 *
 * @module dsh-open-items/client/ui/components/keyboard
 */
import {
  KEYBOARD_KEYCAPS,
  keycapsOf,
  type KeyboardAction,
} from '../../data/copy-contract'

/** A key event, structurally satisfied by a DOM `KeyboardEvent`. */
export interface KeyGesture {
  readonly key: string
  /** Physical code (`KeyJ`, `Slash`, …); preferred for letter shortcuts. */
  readonly code?: string
  /** Deprecated but still the reliable IME signal in some browsers (229). */
  readonly keyCode?: number
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
  readonly altKey?: boolean
  readonly shiftKey?: boolean
  readonly repeat?: boolean
  readonly isComposing?: boolean
  readonly defaultPrevented?: boolean
}

/**
 * The environment probes the caller provides. Each defaults to the permissive,
 * non-browser answer so a pure unit test can omit them.
 */
export interface QueueKeyboardProbes {
  /** Whether the surface is visible and accepting keys; defaults to true. */
  readonly enabled?: () => boolean
  /** Whether focus is in a text field, contenteditable or IME composer. */
  readonly isEditable?: () => boolean
  /** Whether a menu, dialog or sheet owns the keyboard right now. */
  readonly isModalOpen?: () => boolean
  /**
   * The platform primary modifier. Unset accepts either Ctrl or Meta; set it
   * when the surface knows the platform (the shortcuts seam does).
   */
  readonly primary?: 'meta' | 'control'
}

/** What the surface does for one action; a missing handler means "not wired". */
export type QueueKeyboardActions = Partial<Readonly<Record<KeyboardAction, () => void>>>

/** Options of {@link createQueueKeyboard}. */
export interface QueueKeyboardOptions extends QueueKeyboardProbes {
  readonly actions: QueueKeyboardActions
}

/** The page-facing keyboard helper. */
export interface QueueKeyboard {
  /**
   * Classify, dispatch and report one key. Returns null when a guard blocked it
   * or no handler is wired for the matched action.
   */
  handleKey(gesture: KeyGesture): KeyboardAction | null
  /** Keycap labels for the platform primary modifier label (⌘ / Ctrl). */
  keycaps(primary: string): Readonly<Record<KeyboardAction, readonly string[]>>
}

/** Whether a gesture carries no modifier at all. */
function modifierFree(gesture: KeyGesture): boolean {
  return gesture.ctrlKey !== true
    && gesture.metaKey !== true
    && gesture.altKey !== true
    && gesture.shiftKey !== true
}

/** Whether the gesture's primary modifier is exactly what the platform expects. */
function primaryPressed(gesture: KeyGesture, primary: QueueKeyboardProbes['primary']): boolean {
  if (primary === 'meta') return gesture.metaKey === true && gesture.ctrlKey !== true
  if (primary === 'control') return gesture.ctrlKey === true && gesture.metaKey !== true
  return gesture.metaKey === true || gesture.ctrlKey === true
}

/** The letter of a gesture, from the physical code first and the key second. */
function letterOf(gesture: KeyGesture): string | undefined {
  const code = gesture.code
  if (code !== undefined && /^Key[A-Z]$/u.test(code)) return code.slice(3).toLowerCase()
  const key = gesture.key
  return key.length === 1 && /[a-z]/iu.test(key) ? key.toLowerCase() : undefined
}

/** Whether the gesture is an Enter key. */
function isEnter(gesture: KeyGesture): boolean {
  return gesture.key === 'Enter'
}

/** Whether the gesture is an Escape key. */
function isEscape(gesture: KeyGesture): boolean {
  return gesture.key === 'Escape' || gesture.key === 'Esc'
}

/**
 * The one Phase 0 mapping, with every guard, without dispatching anything.
 *
 * Exposed separately so a surface can decide whether to `preventDefault` before
 * it runs the action, and so the guards are testable with plain objects.
 * @param gesture - key event (a DOM `KeyboardEvent` is accepted structurally).
 * @param probes - enabled/editable/modal probe and optional platform primary.
 * @returns the action the key maps to, or null when it must not fire.
 */
export function queueKeyActionOf(
  gesture: KeyGesture,
  probes: QueueKeyboardProbes = {},
): KeyboardAction | null {
  if (gesture.defaultPrevented === true) return null
  if (gesture.isComposing === true || gesture.key === 'Process' || gesture.keyCode === 229) return null
  if (gesture.repeat === true) return null
  if ((probes.enabled?.() ?? true) === false) return null
  if (probes.isEditable?.() === true) return null
  if (probes.isModalOpen?.() === true) return null

  const plain = modifierFree(gesture)

  if (gesture.key === '?') {
    return gesture.ctrlKey !== true && gesture.metaKey !== true && gesture.altKey !== true
      ? 'sheet'
      : null
  }
  if (isEnter(gesture)) {
    if (plain) return 'select'
    if (!gesture.altKey && !gesture.shiftKey && primaryPressed(gesture, probes.primary)) return 'send'
    return null
  }
  if (isEscape(gesture)) return plain ? 'clear' : null
  if (!plain) return null

  switch (letterOf(gesture)) {
    case 'j':
      return 'next'
    case 'k':
      return 'previous'
    case 's':
      return 'snooze'
    case 'd':
      return 'dismiss'
    default:
      return null
  }
}

/** The contract's action set, in shortcut-sheet order. */
const KEYBOARD_ACTIONS = Object.keys(KEYBOARD_KEYCAPS) as readonly KeyboardAction[]

/**
 * Every keycap for one platform, resolved through the copy module.
 * @param primary - `⌘` on macOS, `Ctrl` elsewhere.
 * @returns the keycaps per action, in a stable order.
 */
export function queueKeycaps(primary: string): Readonly<Record<KeyboardAction, readonly string[]>> {
  const caps = {} as Record<KeyboardAction, readonly string[]>
  for (const action of KEYBOARD_ACTIONS) caps[action] = keycapsOf(action, primary)
  return caps
}

/**
 * Create the queue keyboard helper for one surface.
 *
 * The caller attaches its own listener (for example to `keydown`) and passes the
 * event here; `preventDefault` stays with the surface because it knows whether
 * the action will actually run. The probes are read on every key, so they can
 * reflect the current focus and open menu without re-creating the helper.
 * @param options - actions plus the enabled/editable/modal probes.
 * @returns the helper.
 */
export function createQueueKeyboard(options: QueueKeyboardOptions): QueueKeyboard {
  return {
    handleKey(gesture) {
      const action = queueKeyActionOf(gesture, options)
      if (action === null) return null
      const run = options.actions[action]
      if (run === undefined) return null
      run()
      return action
    },
    keycaps(primary) {
      return queueKeycaps(primary)
    },
  }
}
