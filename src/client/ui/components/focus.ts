/**
 * Focus utilities for the shared queue surfaces: after a row leaves, after a
 * disclosure/menu closes, and when a surface re-renders on mount or replay.
 *
 * Everything here is pure DOM plumbing with no singleton and no React state.
 * The caller owns *when* focus should move; these helpers only make the move
 * safe: an unknown id, a removed trigger or a detached element returns false
 * instead of throwing, so a late write can never steal focus from a row the
 * reader already moved to.
 *
 * `nextRowId` follows the page's shipped rule (H9): the neighbour that takes the
 * removed row's position wins; at the end of the list the previous neighbour
 * does.
 *
 * @module dsh-open-items/client/ui/components/focus
 */

/** The minimum shape of a row for neighbour computation. */
export interface FocusRow {
  readonly id: string
}

/**
 * The id of the row that should receive focus after `removedId` leaves.
 *
 * The row that takes the removed row's place is preferred; a removal at the end
 * falls back to the previous neighbour. A list that is empty, or a removal that
 * is not in the list (a stale write), yields `null` so the caller can leave focus
 * where the reader put it.
 * @param items - rows in render order.
 * @param removedId - id of the row leaving the list.
 * @returns the neighbour id, or null when there is no honest target.
 */
export function nextRowId(items: readonly FocusRow[], removedId: string): string | null {
  const index = items.findIndex(item => item.id === removedId)
  if (index === -1) return null
  const remaining = items.filter(item => item.id !== removedId)
  if (remaining.length === 0) return null
  return remaining[Math.min(index, remaining.length - 1)]?.id ?? null
}

/**
 * Anything that can name a focusable element: an id, the element itself, or a
 * React-style ref object.
 */
export type FocusTarget =
  | string
  | HTMLElement
  | { readonly current: HTMLElement | null }
  | null
  | undefined

/** Resolve a target to one element without assuming a live document. */
function elementOf(target: FocusTarget): HTMLElement | null {
  if (target === null || target === undefined || typeof document === 'undefined') return null
  if (typeof target === 'string') {
    return target === '' ? null : document.getElementById(target)
  }
  if ('current' in target) return target.current
  return target
}

/**
 * Focus one element by id, element or ref, and report whether focus moved.
 *
 * An element that is not connected (a just-closed menu's trigger, a row removed
 * in the same commit) is never focused: the caller restores to a fallback
 * instead. A DOM error never escapes to the render path.
 * @param target - id, element or ref to focus.
 * @param options - native focus options; `preventScroll` is on by default so a
 *   neighbour focus does not yank the list.
 * @returns true when the target is the active element afterwards.
 */
export function focusElement(
  target: FocusTarget,
  options: FocusOptions = { preventScroll: true },
): boolean {
  if (typeof document === 'undefined') return false
  const element = elementOf(target)
  if (element === null || !element.isConnected) return false
  try {
    element.focus(options)
  } catch {
    return false
  }
  return document.activeElement === element
}

/**
 * Restore focus to a disclosure/menu trigger when its surface closes.
 *
 * When the trigger no longer exists (the row that owned it left), focus goes to
 * the optional fallback — normally the list or the detail heading — so focus is
 * never left on `<body>`. An already-focused trigger is a no-op success.
 * @param trigger - the control that opened the surface.
 * @param fallback - where to go when the trigger is gone.
 * @returns true when either target now holds focus.
 */
export function restoreFocus(trigger: FocusTarget, fallback?: FocusTarget): boolean {
  if (focusElement(trigger)) return true
  return focusElement(fallback)
}

/**
 * Move focus only when the caller has an explicit, one-shot request.
 *
 * This is the guard against focus theft on mount and replay: a selection prop
 * or a re-rendered replay passes `undefined`/`false`, so the reader's focus
 * stays wherever it was. An event handler that genuinely wants to move focus
 * passes `true` for that event only.
 * @param requested - the transient focus request (never a persisted selection).
 * @param target - where focus should go when the request is true.
 * @param options - native focus options.
 * @returns true when focus moved as a result of the request.
 */
export function focusIfRequested(
  requested: boolean | undefined,
  target: FocusTarget,
  options?: FocusOptions,
): boolean {
  if (requested !== true) return false
  return options === undefined ? focusElement(target) : focusElement(target, options)
}
