/**
 * Registration of the inline conversation seats: the completed-Turn raise
 * banner, the keyed `tool.call.toolview` row for the `open_items` wire tool,
 * one stylesheet and one locale namespace.
 *
 * Shape follows the installed out-of-tree precedent
 * (`highlight-plugin/dsh-highlights/src/client/ui/tools/register.ts`) and the
 * plugin's own composition-root conventions: one entry point called by
 * `src/client/index.ts`, every contribution owned by `ctx.effect`, the
 * registrant's business face passed through `inject` (slot components may not
 * reach for `ctx`). The inject factory receives the surrounding Session id and
 * the shared panel opener; the seats own no transport, hydration or write path.
 *
 * Two seats, one pointer:
 * - `conversation.chat.turnTail` (list, additive) is the raise banner, registered
 *   under its own stable entry id so it can never shadow a shipped attention
 *   card;
 * - `tool.call.toolview` (keyed by wire tool name) is the durable replay row:
 *   the same counted pointer for a raise and a quiet summary for every other
 *   result. It never owns an answer control.
 *
 * @module dsh-open-items/client/ui/card/register
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'

import type { OpenItemsPanelOpener } from '../header/opener'
import { CARD_STYLES } from './card-styles'
import { CARD_LOCALE_NAMESPACE, cardEn, cardZh } from './card-locales'
import { OpenItemsCardSlot } from './OpenItemsCard'
import { RaiseBannerSlot } from './RaiseBanner'
import {
  OPEN_ITEMS_TOOL_NAME,
  RAISE_BANNER_ENTRY_ID,
  RAISE_BANNER_ORDER,
  RAISE_SEAT,
  type OpenItemsCardInjected,
} from './slot-contracts'

/** Dependencies the composition root supplies. */
export interface OpenItemsCardDeps {
  /** Open the current chat's panel at an item, or its session-scoped page. */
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
  element.dataset.pluginCssPart = 'card'
  element.textContent = css
  document.head.appendChild(element)
  return () => {
    element.remove()
  }
}

/**
 * Register the inline conversation seats.
 * @param ctx - client root context owning every contribution.
 * @param deps - the shared panel opener.
 */
export function registerOpenItemsCard(ctx: Context, deps: OpenItemsCardDeps): void {
  const face = (sessionId: string): OpenItemsCardInjected => ({
    sessionId: String(sessionId),
    openPanel: deps.openPanel,
  })

  ctx.effect(() => injectStylesheet(CARD_STYLES), 'open-items: card styles')
  ctx.effect(
    () => ctx.locale.register(CARD_LOCALE_NAMESPACE, { en: cardEn, zh: cardZh }),
    'open-items: card dictionaries',
  )

  // The raise seat is additive (list slot): a fresh id adds an entry, and an
  // undeclared slot simply never runs this effect.
  ctx.effect(() => ctx.slots.inject(RAISE_SEAT, () => ctx.slots.register({
    name: RAISE_SEAT,
    id: RAISE_BANNER_ENTRY_ID,
    order: RAISE_BANNER_ORDER,
    locale: CARD_LOCALE_NAMESPACE,
    inject: (sessionId: string) => face(sessionId),
  }, RaiseBannerSlot)), 'open-items: raise banner')

  // Replay row (and the no-turn-tail fallback); kept for every transcript
  // written before the raise seat existed.
  ctx.effect(() => ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
    name: 'tool.call.toolview',
    key: OPEN_ITEMS_TOOL_NAME,
    locale: CARD_LOCALE_NAMESPACE,
    inject: (sessionId: string) => face(sessionId),
  }, OpenItemsCardSlot)), 'open-items: tool row')
}
