/**
 * Registration of the session-header action.
 *
 * One public slot seat, `conversation.session.header.actions` (session scope,
 * list kind), with a stable entry id and a compact order after the shipped
 * actions. The slot is requested through `ctx.slots.inject`, so a composition
 * without the Conversation header simply never mounts this entry and fails no
 * other contribution. The action is icon-only, reads no transport data and
 * opens the panel only on the reader's click.
 *
 * @module dsh-open-items/client/ui/header/register
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'

import { LOCALE_NAMESPACE } from '../../locales'
import type { OpenItemsPanelOpener } from './opener'
import { HEADER_STYLES } from './header-styles'
import { SessionHeaderAction } from './SessionHeaderAction'

/** The Conversation slot that renders title-adjacent session actions. */
export const HEADER_ACTIONS_SEAT = 'conversation.session.header.actions' as const

/** Stable list-entry id of the Open items header action. */
export const HEADER_ACTION_ID = 'open-items'

/** Where the action sits in the header actions band: after the shipped entries. */
export const HEADER_ACTION_ORDER = 30

/** Dependencies the composition root supplies. */
export interface OpenItemsHeaderDeps {
  /** Open the current chat's panel, or its session-scoped page. */
  readonly openPanel: OpenItemsPanelOpener
}

/**
 * Append one plugin-owned stylesheet to the document.
 * @param css - stylesheet text.
 * @returns the disposer that removes the element.
 */
function injectStylesheet(css: string): () => void {
  const element = document.createElement('style')
  element.dataset.pluginCss = 'dsh-open-items'
  element.dataset.pluginCssPart = 'header'
  element.textContent = css
  document.head.appendChild(element)
  return () => {
    element.remove()
  }
}

/**
 * Register the session-header entry.
 * @param ctx - client root context owning the slot registry.
 * @param deps - the shared panel opener.
 */
export function registerOpenItemsHeader(ctx: Context, deps: OpenItemsHeaderDeps): void {
  ctx.effect(() => injectStylesheet(HEADER_STYLES), 'open-items: header action styles')
  ctx.effect(() => ctx.slots.inject(HEADER_ACTIONS_SEAT, () => ctx.slots.register({
    name: HEADER_ACTIONS_SEAT,
    id: HEADER_ACTION_ID,
    order: HEADER_ACTION_ORDER,
    locale: LOCALE_NAMESPACE,
    inject: (sessionId: string) => ({
      openPanel: () => { deps.openPanel({ sessionId: String(sessionId) }) },
    }),
  }, SessionHeaderAction)), 'open-items: header action')
}
