/**
 * Pure helpers of the Phase 4 page (`page-v2`): section frames, the page's own
 * ordering, the grouping projection flattened back to rows, and the DOM plumbing
 * for focus/scroll after a triage action.
 *
 * Nothing here renders and nothing here holds state. The page owns the store and
 * the components own their projections; this module only keeps the rules that
 * two parts of the page would otherwise duplicate — in particular the difference
 * between the flat section order and the grouped render order, which is what
 * "select the next row" must follow.
 *
 * @module dsh-open-items/client/ui/page-v2/model
 */
import type { InboxSort, OpenItemRecord } from '../../../shared/schema'
import { sessionGroupKey, workspaceGroupKey, type InboxTab } from '../../data/page-store'
import { compareInboxSort, sortInboxItems } from '../../derive/inbox-view'
import {
  compareUrgencyFirst,
  orderByUrgency,
  type QueueGrouping,
} from '../../derive/queue'
import type { PageTranslate } from '../../format'
import { focusElement } from '../components/focus'

/** The three primary modes of the page (D2); Snoozed is a filter, not a mode. */
export type SectionFrame = 'needs-you' | 'review' | 'history'

/**
 * The frame one page-store tab belongs to.
 *
 * The store still carries the shipped four-tab vocabulary — Phase 2 is frozen —
 * so the page maps it onto the contract's three sections. The `snoozed` tab is
 * the Snoozed filter chip inside Needs you: it reads a different population but
 * keeps the same section frame.
 * @param tab - page-store section.
 * @returns the contract frame.
 */
export function frameOf(tab: InboxTab): SectionFrame {
  switch (tab) {
    case 'candidates':
      return 'review'
    case 'resolved':
      return 'history'
    case 'needs-you':
    case 'snoozed':
      return 'needs-you'
  }
}

/**
 * The page-store tab that renders one frame.
 * @param frame - contract frame.
 * @returns the section the store should read.
 */
export function tabOf(frame: SectionFrame): InboxTab {
  switch (frame) {
    case 'needs-you':
      return 'needs-you'
    case 'review':
      return 'candidates'
    case 'history':
      return 'resolved'
  }
}

/**
 * Order one section for the page (D1).
 *
 * `urgency` is the contract's default: blocking first, then severity, then the
 * longest-waiting record. That is deliberately not the wire's own `urgency`
 * order (`compareInboxSort`), which cannot see `blocking`; the page is the one
 * surface allowed to rank the loaded section because it is not paging by rank.
 * The two explicit sorts keep the wire's total order so they never disagree with
 * the Host's paging.
 * @param items - section items after narrowing.
 * @param sort - explicit sort, or `urgency`.
 * @returns a new, totally ordered array.
 */
export function orderedRows(
  items: readonly OpenItemRecord[],
  sort: InboxSort,
): readonly OpenItemRecord[] {
  return sort === 'urgency' ? orderByUrgency(items) : sortInboxItems(items, sort)
}

/**
 * The comparator matching {@link orderedRows}, for the grouping projection.
 * @param sort - explicit sort, or `urgency`.
 * @returns the comparator of one section order.
 */
export function comparatorOf(sort: InboxSort): (left: OpenItemRecord, right: OpenItemRecord) => number {
  return sort === 'urgency'
    ? compareUrgencyFirst
    : (left, right) => compareInboxSort(left, right, sort)
}

/** One rendered row and the disclosure keys that gate its visibility. */
export interface GroupedRow {
  readonly item: OpenItemRecord
  /** Collapse keys gating this row, outermost first (workspace, then session). */
  readonly groupKeys: readonly string[]
}

/**
 * Project a flat section order back to rows.
 *
 * The D1 default (`groupBy: 'none'`) is not a grouping projection: the Needs-you
 * queue renders the page's own urgency-first order, one row after another. The
 * rows still carry the `GroupedRow` shape so keyboard movement, bulk selection
 * and auto-advance take the same path in both modes; they simply have no
 * disclosure keys, so no collapsed group can hide them.
 * @param items - items in the page's order (already narrowed and sorted).
 * @returns rows in render order.
 */
export function flatQueueRows(items: readonly OpenItemRecord[]): readonly GroupedRow[] {
  return items.map(item => ({ item, groupKeys: [] }))
}

/**
 * Flatten one grouping projection back to render order.
 *
 * The page needs this twice: keyboard movement and select-visible follow only
 * the rows a reader can see (collapsed groups are skipped), while auto-advance
 * and select-all follow every row (and expand a collapsed target's group so the
 * next item is actually visible).
 * @param grouping - session or workspace grouping.
 * @param isOpen - whether one disclosure key is expanded.
 * @returns rows in render order.
 */
export function flattenGroupRows(
  grouping: QueueGrouping,
  isOpen: (key: string) => boolean,
): readonly GroupedRow[] {
  if (grouping.by === 'session') {
    return grouping.groups.flatMap((group) => {
      const key = sessionGroupKey(group.sessionId)
      if (!isOpen(key)) return []
      return group.items.map(item => ({ item, groupKeys: [key] }))
    })
  }
  const rows: GroupedRow[] = []
  for (const group of grouping.groups) {
    const workspaceKey = workspaceGroupKey(group.key)
    if (!isOpen(workspaceKey)) continue
    for (const session of group.sessions) {
      const sessionKey = sessionGroupKey(session.sessionId)
      if (!isOpen(sessionKey)) continue
      for (const item of session.items) {
        rows.push({ item, groupKeys: [workspaceKey, sessionKey] })
      }
    }
  }
  return rows
}

/**
 * The severity word of the Phase 0 vocabulary: Urgent / Normal / FYI.
 * @param t - namespace-bound translator.
 * @param severity - record severity (1–3).
 * @returns the localized word.
 */
export function severityLabelOf(t: PageTranslate, severity: 1 | 2 | 3): string {
  switch (severity) {
    case 1:
      return t('detail.urgent')
    case 2:
      return t('severity.normal')
    case 3:
      return t('severity.fyi')
  }
}

/** The element of one item inside a page root, if it is rendered. */
export function rowElementOf(root: HTMLElement | null, itemId: string): HTMLElement | null {
  if (root === null) return null
  // A detail region also carries `data-item-id`; only the queue's own row roots
  // are focus/scroll targets (otherwise a pushed detail would "focus" itself).
  const selector = '.dsh-oi-qrow[data-item-id], .dsh-oi-qreview[data-item-id]'
  for (const node of root.querySelectorAll<HTMLElement>(selector)) {
    if (node.getAttribute('data-item-id') === itemId) return node
  }
  return null
}

/**
 * Move focus to one rendered row's selection control.
 *
 * The row components render their title as a plain button, so focus goes there;
 * a review card's first button is its title. Returns false (never throws) when
 * the row is not mounted, which is how a stale auto-advance leaves the reader's
 * focus alone.
 * @param root - the page root.
 * @param itemId - record to focus.
 * @returns true when focus moved.
 */
export function focusRow(root: HTMLElement | null, itemId: string): boolean {
  const row = rowElementOf(root, itemId)
  if (row === null) return false
  const control = row.querySelector<HTMLElement>('.dsh-oi-qrowSelect, button')
  return focusElement(control ?? row)
}

/**
 * Scroll a rendered row to the nearest visible position without animating.
 * @param root - the page root.
 * @param itemId - record to reveal.
 */
export function scrollRowIntoView(root: HTMLElement | null, itemId: string): void {
  const row = rowElementOf(root, itemId)
  if (row === null || typeof row.scrollIntoView !== 'function') return
  row.scrollIntoView({ block: 'nearest' })
}

/**
 * Whether a dialog or popup owns the keyboard right now.
 *
 * Read structurally instead of by a CSS selector literal: the shipped `Modal`
 * and `Menu` primitives (and the test doubles) publish their semantics through
 * the `role` attribute, and the page must not steal J/K/Enter while one is open.
 * @returns true when a dialog, alert dialog, menu or listbox is mounted.
 */
export function hasOpenOverlay(): boolean {
  if (typeof document === 'undefined') return false
  for (const node of document.querySelectorAll('[role]')) {
    const role = node.getAttribute('role')
    if (role === 'dialog' || role === 'alertdialog' || role === 'menu' || role === 'listbox') return true
  }
  return false
}

/**
 * Whether an element owns text entry (the keyboard map never fires there).
 * @param element - element that currently has focus.
 * @returns true for an input, textarea, select or editable host.
 */
export function isEditableElement(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false
  if (element.isContentEditable) return true
  return element.matches('input, textarea, select, [role="textbox"], [contenteditable="true"], [contenteditable=""]')
}
