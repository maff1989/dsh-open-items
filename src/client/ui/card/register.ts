/**
 * Registration of the in-session surfaces: the completed-Turn raise card, the
 * keyed `tool.call.toolview` entry for the `open_items` wire tool, one stylesheet
 * and one locale namespace.
 *
 * Shape follows the installed out-of-tree precedent
 * (`highlight-plugin/dsh-highlights/src/client/ui/tools/register.ts`) and the
 * plugin's own composition-root conventions: one entry point called by
 * `src/client/index.ts`, every contribution owned by `ctx.effect`, the
 * registrant's business face passed through `inject` (slot components may not
 * reach for `ctx`). The inject factory receives the surrounding Session id —
 * that is how each surface scopes its hydration read without importing any
 * standard-prop package.
 *
 * Two seats, one live control:
 * - `conversation.chat.turnTail` (list, additive) is the raise card, registered
 *   under its own stable entry id so it can never shadow a shipped attention
 *   card;
 * - `tool.call.toolview` (keyed by wire tool name) stays as the durable
 *   replay/pointer row and as the fallback when the host does not declare the
 *   turn-tail seat. The card probes `raiseSeatAvailable` at render, so the two
 *   seats cannot both own a live answer control for the same record.
 *
 * The tool-row registration is deliberately kept: it carries replay for every
 * transcript written before the raise seat existed, and it is the capability
 * fallback the phase's S1 records.
 *
 * @module dsh-open-items/client/ui/card/register
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'

import type { AnswerSignalStore } from '../../data/answer-signal'
import { CARD_STYLES } from './card-styles'
import { CARD_LOCALE_NAMESPACE, cardEn, cardZh } from './card-locales'
import { OpenItemsCardSlot } from './OpenItemsCard'
import { RaiseCardSlot } from './RaiseCard'
import {
  OPEN_ITEMS_TOOL_NAME,
  RAISE_CARD_ENTRY_ID,
  RAISE_CARD_ORDER,
  RAISE_SEAT,
  type CardTransport,
  type OpenItemsCardInjected,
  type RevealHarnessAsk,
} from './slot-contracts'

/** Dependencies the composition root supplies. */
export interface OpenItemsCardDeps {
  /** Typed route client shared with the inbox page. */
  readonly transport: CardTransport
  /** Show the inbox with one item selected; never changes the selected Session. */
  readonly openInbox: (itemId?: string) => void
  /** Injected clock for receipts (defaults to `Date.now`). */
  readonly now?: () => number
  /**
   * App-scoped answer signal (H10). The composition root owns the one store;
   * absent in a composition or register test that predates it.
   */
  readonly answerSignal?: AnswerSignalStore
  /** Whether one Session is a subagent session (no answer controls). */
  readonly sessionIsSubagent?: (sessionId: string) => boolean
  /** Whether this client is a read-only/non-owner peer (controls disabled). */
  readonly peerReadOnly?: () => boolean
  /**
   * Reveal a harness-owned ask's native card. Optional: without it the ask
   * pointer's one action is the page handoff (the expired-request path).
   */
  readonly revealHarnessAsk?: RevealHarnessAsk
  /**
   * Capability probe for the turn-tail seat. Defaults to reading the live slot
   * declaration, so an older host demotes the tool row to a pointer only when
   * the raise card can actually mount.
   */
  readonly raiseSeatAvailable?: () => boolean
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
 * Register the in-session surfaces.
 * @param ctx - client root context owning every contribution.
 * @param deps - route face, navigation seam and the optional peer/session probes.
 */
export function registerOpenItemsCard(ctx: Context, deps: OpenItemsCardDeps): void {
  const now = deps.now ?? (() => Date.now())
  // Probed per render: an apply-time probe could run before the host declares
  // its slot and would then demote the tool row for the whole session.
  const raiseSeatAvailable = deps.raiseSeatAvailable ?? ((): boolean => {
    try {
      return ctx.slots.spec(RAISE_SEAT) !== undefined
    } catch {
      return false
    }
  })
  const face = (sessionId: string): OpenItemsCardInjected => ({
    sessionId: String(sessionId),
    transport: deps.transport,
    openInbox: deps.openInbox,
    now,
    ...(deps.answerSignal === undefined ? {} : { answerSignal: deps.answerSignal }),
    raiseSeatAvailable,
    ...(deps.revealHarnessAsk === undefined ? {} : { revealHarnessAsk: deps.revealHarnessAsk }),
    isSubagent: () => deps.sessionIsSubagent?.(String(sessionId)) === true,
    peerReadOnly: () => deps.peerReadOnly?.() === true,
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
    id: RAISE_CARD_ENTRY_ID,
    order: RAISE_CARD_ORDER,
    locale: CARD_LOCALE_NAMESPACE,
    inject: (sessionId: string) => face(sessionId),
  }, RaiseCardSlot)), 'open-items: raise card')

  // Replay/pointer row (and the no-seat fallback); kept for every transcript
  // written before the raise seat existed.
  ctx.effect(() => ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
    name: 'tool.call.toolview',
    key: OPEN_ITEMS_TOOL_NAME,
    locale: CARD_LOCALE_NAMESPACE,
    inject: (sessionId: string) => face(sessionId),
  }, OpenItemsCardSlot)), 'open-items: in-session card')
}
