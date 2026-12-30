/**
 * The one navigation seam shared by the inline pointer seats and the session
 * header action.
 *
 * Each pointer opens the current chat's right panel at its item when the
 * composition has a right sidebar; otherwise it opens the session-scoped page,
 * landing on the section that can contain the item. The right-sidebar service
 * is resolved per click, never at apply, so a profile without that service
 * still activates and its pointers degrade to the page.
 *
 * @module dsh-open-items/client/ui/header/opener
 */
import type { ISidebarRight } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

import type { OpenInboxOptions } from '../handoff'
import { PANEL_TAB_KIND } from '../panel/register'

/** Structural slice of the right-sidebar navigation face this seam calls. */
export type SidebarRightOpener = Pick<ISidebarRight, 'openTab'>

/** What one pointer asks to open. */
export interface PanelTarget {
  /** Session whose panel or page the reader is in. */
  readonly sessionId: string
  /** Item to focus; absent for the session header entry. */
  readonly itemId?: string
}

/** Open the current chat's panel at an item, or its session-scoped page. */
export type OpenItemsPanelOpener = (target: PanelTarget) => void

/** Dependencies the composition root supplies. */
export interface PanelOpenerDeps {
  /** Resolve the right-sidebar navigation face, or undefined when absent. */
  readonly sidebarRight: () => SidebarRightOpener | undefined
  /** The inbox page handoff used when the right sidebar cannot open. */
  readonly openInbox: (options?: OpenInboxOptions) => void
  /** Section that can contain one item, when the app knows it. */
  readonly tabOf?: (itemId: string) => OpenInboxOptions['tab']
}

/**
 * Build the pointer opener.
 * @param deps - lazy sidebar lookup, the page fallback and optional section lookup.
 * @returns the opener used by the inline seats and the header action.
 */
export function createPanelOpener(deps: PanelOpenerDeps): OpenItemsPanelOpener {
  return (target) => {
    try {
      const sidebar = deps.sidebarRight()
      if (sidebar !== undefined) {
        if (target.itemId === undefined) sidebar.openTab(PANEL_TAB_KIND)
        else sidebar.openTab(PANEL_TAB_KIND, { params: { itemId: target.itemId } })
        return
      }
    } catch {
      // No usable right sidebar in this composition; the page is the pointer.
    }
    const tab = target.itemId === undefined ? undefined : deps.tabOf?.(target.itemId)
    deps.openInbox({
      sessionId: target.sessionId,
      ...(target.itemId === undefined ? {} : { itemId: target.itemId }),
      ...(tab === undefined ? {} : { tab }),
    })
  }
}
