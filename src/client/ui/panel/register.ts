/**
 * Registration of the Open Items right-panel tab type and its body.
 *
 * Two stages through the Sidebar's public path only:
 *
 * 1. `ctx.sidebarRightTabs.register` declares *what* the tab is — its identity,
 *    its kind, its chip title — with no runtime hook and no per-session state.
 *    `priority: 'extension'` keeps us after the shipped Files/Terminal/Browser
 *    tabs; `keepMounted: false` means a hidden panel costs nothing.
 * 2. `ctx.slots.inject('sidebar.right.pane.tab', …)` supplies the body under the
 *    definition's `id`. The seat is session-scoped, so the sidebar injects this
 *    session's id — the body never reads a "selected session" and can never
 *    list another session's items.
 *
 * No tab badge or count exists in the product: the only per-tab surfaces are the
 * body and a 28px title chip, and this registration deliberately does not use the
 * title seat. The body states its own current-chat counts. Nothing here opens the
 * panel: the session-header action is the entry, and opening is the user's action
 * through that action's opener (`ctx.sidebarRight.openTab` when the right sidebar
 * exists), because opening reflows the conversation.
 *
 * @module dsh-open-items/client/ui/panel/register
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

import type { OpenItemRecord } from '../../../shared/schema'
import { LOCALE_NAMESPACE } from '../../locales'
import type { AnswerSignalStore } from '../../data/answer-signal'
import type { SettleController } from '../../data/settle'
import type { InboxTransport } from '../../data/transport'
import type { SessionTitleResolver } from '../../format'
import type { ItemWriteResult, SnoozeOptions } from '../page-contract'
import { OpenItemsPanel } from './OpenItemsPanel'
import type { OpenInboxOptions } from '../handoff'
import type { NewChatOpener } from './new-chat'
import { PANEL_STYLES } from './panelStyles'
import {
  canRevealShippedAsk,
  handoffShippedAsk,
  type HandoffResult,
} from './reveal'

/** Right-Sidebar tab type id (the definition id, also the body slot key). */
export const PANEL_TAB_ID = 'dsh-open-items/tab'

/** Right-Sidebar tab kind opened by `ctx.sidebarRight.openTab('open-items')`. */
export const PANEL_TAB_KIND = 'open-items'

/** Navigation parameters of the `open-items` page kind. */
declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    /**
     * `itemId` asks the body to clear its filter and focus (scroll + flash) that
     * row once; `revision` on the tab's navigation makes a repeat act again.
     */
    'open-items': { readonly itemId?: string }
  }
}

/** What the panel registration needs from the plugin body. */
export interface OpenItemsPanelDeps {
  /** The plugin's route transport (shared with the page and the nav pill). */
  readonly transport: InboxTransport
  /** Shared answer controller used by every card. */
  readonly settle?: SettleController
  /** Session-title resolver from the client catalogue. */
  readonly sessionTitle?: SessionTitleResolver
  /**
   * Navigate to the inbox page, optionally focused on one item and landing on
   * the section that can contain it.
   * @param options - item/session to focus and the section to land on.
   */
  readonly openInbox: (options?: OpenInboxOptions) => void
  /**
   * App-scoped answer signal. The composition root owns the one store;
   * absent in a composition or register test that predates it.
   */
  readonly answerSignal?: AnswerSignalStore
  /** Dismiss seam of the composition root; absent hides the action. */
  readonly dismiss?: (item: OpenItemRecord) => Promise<ItemWriteResult>
  /** Snooze seam of the composition root; absent hides the action. */
  readonly snooze?: (item: OpenItemRecord, until: number, options?: SnoozeOptions) => Promise<ItemWriteResult>
  /** Workspace new-chat seam; absent or unavailable hides the action. */
  readonly openNewChat?: NewChatOpener
  /** Opt-in visible-surface poll interval in ms; omitted or 0 disables polling. */
  readonly pollMs?: number
}

/** Append one plugin-owned stylesheet to the document. */
function injectPanelStylesheet(css: string): () => void {
  const element = document.createElement('style')
  element.dataset.pluginCss = 'dsh-open-items-panel'
  element.textContent = css
  document.head.appendChild(element)
  return () => {
    element.remove()
  }
}

/**
 * Register the `open-items` tab type and its session-scoped body.
 *
 * Gated on the `sidebarRightTabs` service through `ctx.inject`, so a
 * composition without the right sidebar (a bare page host) simply has no
 * panel instead of failing activation.
 * @param ctx - client root context owning the tab registry and the slot registry.
 * @param deps - the transport and the action seams.
 */
export function registerOpenItemsPanel(ctx: Context, deps: OpenItemsPanelDeps): void {
  const t = ctx.locale.bind(LOCALE_NAMESPACE)

  ctx.effect(() => injectPanelStylesheet(PANEL_STYLES), 'open-items: panel stylesheet')

  ctx.inject(['sidebarRightTabs'], (scope) => {
    scope.effect(() => scope.sidebarRightTabs.register({
      id: PANEL_TAB_ID,
      kind: PANEL_TAB_KIND,
      priority: 'extension',
      keepMounted: false,
      title: () => t('panel.title'),
    }), 'open-items: panel tab type')

    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
      name: 'sidebar.right.pane.tab',
      key: PANEL_TAB_ID,
      locale: LOCALE_NAMESPACE,
      inject: () => ({
        transport: deps.transport,
        pollMs: deps.pollMs ?? 0,
        ...(deps.settle === undefined ? {} : { settle: deps.settle }),
        ...(deps.sessionTitle === undefined ? {} : { sessionTitle: deps.sessionTitle }),
        openInbox: deps.openInbox,
        ...(deps.answerSignal === undefined ? {} : { answerSignal: deps.answerSignal }),
        ...(deps.dismiss === undefined ? {} : { dismiss: deps.dismiss }),
        ...(deps.snooze === undefined ? {} : { snooze: deps.snooze }),
        ...(deps.openNewChat === undefined ? {} : { openNewChat: deps.openNewChat }),
        onConnectionReset: (listener: () => void) => scope.on('connection/reset', listener),
        handoff: (item: OpenItemRecord): HandoffResult => handoffShippedAsk(scope, item),
        canRevealAsk: canRevealShippedAsk(scope),
      }),
    }, OpenItemsPanel)), 'open-items: panel tab body')
  })
}
