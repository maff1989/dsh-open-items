/**
 * Local restatement of the two conversation seat contracts the plugin owns.
 *
 * The runtime declares both slots, but their contract types live in packages
 * whose slot tables this plugin deliberately does not import: `tool.call.toolview`
 * is owned by `@deepseek-ai/dsh-client-ui-tool`, and `conversation.chat.turnTail`
 * by `@deepseek-ai/dsh-client-ui-chat` (whose declaration of the same table key
 * would collide with this one). Exactly like the installed precedent's
 * `ui/tools/slot-contracts.ts`, the contracts are restated here: one
 * session-scoped keyed slot whose owner props are the call identity plus the
 * stage-specific block, and one session-scoped list slot whose owner props are
 * the completed Turn, its closing sequence and the transcript's file opener.
 * Only the fields these components read are declared, so an upstream addition is
 * invisible here rather than wrongly typed, and drift is caught by the live
 * surfaces.
 *
 * The Chat target itself is read structurally too (`RaiseChatSnapshot`), for the
 * same reason: the raise card needs the Turn's Location index and its Tool rows,
 * not the whole chat package's type surface, and a component test can supply a
 * two-node fake without building a live snapshot.
 *
 * Workaround W15, ledger entry `docs/workaround-ledger.md` (upstream ask #12):
 * a publishable client slot-contract package would delete this file.
 *
 * @module dsh-open-items/client/ui/card/slot-contracts
 */
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

import type { ListRequest, ListValue, ReplyRequest, ReplyValue } from '../../../shared/protocol'
import type { AnswerSignalStore } from '../../data/answer-signal'
import type { InboxTransport } from '../../data/transport'
import type { DeliveryRequest, DeliveryValue } from '../../../shared/protocol'
import type { OpenItemKind } from '../../../shared/schema'
import type { OpenItemsCardNamespace } from './card-locales'
import type { RaiseChatSnapshotLike, RaiseTurnLike } from './raises'

/** The wire tool name this registration owns (mirrors `host/tools.ts`). */
export const OPEN_ITEMS_TOOL_NAME = 'open_items'

/** The host's completed-Turn tail list seat (outside the collapsible Tool group). */
export const RAISE_SEAT = 'conversation.chat.turnTail' as const

/** Stable list-entry id of the raise card (additive; never shadows another entry). */
export const RAISE_CARD_ENTRY_ID = 'dsh-open-items/raise'

/**
 * Where the raise card sits in the host's turn-tail list. The shipped attention
 * cards register at the default order, so a slightly later value puts this raise
 * after them and before any footer contribution a later plugin appends.
 */
export const RAISE_CARD_ORDER = 20

/** One content block as the recorded result carries it (only text is read). */
export interface RecordedContentBlock {
  readonly type?: string
  readonly text?: string
}

/** The recorded `tool/result` material this card reads. */
export interface OpenItemsToolBlock {
  /** `tool-result` on the settled stage. */
  readonly kind?: string
  readonly callId?: string
  /** The `output.presentationMeta` payload persisted on `tool/result.meta`. */
  readonly meta?: unknown
  readonly isError?: boolean
  readonly error?: {
    readonly name?: string
    readonly code?: string
    readonly reason?: string
  }
  readonly content?: readonly RecordedContentBlock[]
}

/** Owner currency of one atomic tool call, per stage (the fields we consume). */
export type OpenItemsToolOwnerProps =
  | { readonly callId: string; readonly toolName: string; readonly phase: 'preparing'; readonly block: unknown }
  | { readonly callId: string; readonly toolName: string; readonly phase: 'start'; readonly block: unknown }
  | { readonly callId: string; readonly toolName: string; readonly phase: 'result'; readonly block: OpenItemsToolBlock }

/** Owner props of one turn-tail entry (a completed Turn's closing currency). */
export interface RaiseCardOwnerProps {
  /** Owning Turn (the host's `TurnLocation`; only these fields are read). */
  readonly turn: RaiseTurnLike
  /** The Turn's closing sequence. */
  readonly seq: number
  /** Open one file from the transcript (unused here, declared for the contract). */
  readonly openFile: (path: string) => void
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** One atomic tool call's row, dispatched by wire tool name. */
    'tool.call.toolview': {
      kind: 'keyed'
      scope: 'session'
      owner: OpenItemsToolOwnerProps
    }
    /** One additive entry in the completed Turn's tail, beneath its closing prose. */
    'conversation.chat.turnTail': {
      kind: 'list'
      scope: 'session'
      owner: RaiseCardOwnerProps
    }
  }
}

/**
 * The Chat snapshot selector hook the session standard props carry.
 *
 * The real seat is `SessionStandardProps.useChat` from
 * `@deepseek-ai/dsh-client-ui-chat`; this structural restatement keeps the card
 * compilable without importing a package whose own SlotMap declaration would
 * collide with the one above, and lets a test pass a plain function.
 */
export type ChatSelectorHook = <Selected>(
  selector: (snapshot: RaiseChatSnapshotLike) => Selected,
  equal?: (left: Selected, right: Selected) => boolean,
) => Selected

/**
 * The one action a harness-owned ask may offer the composition root: reveal the
 * shipped approval/question/plan card.
 *
 * Returns whether a native card was revealed; `false` (or a throw) makes the
 * pointer fall back to the record in Open items, which is the page's expired
 * request path. The default composition injects nothing and the pointer is
 * already the page handoff.
 */
export type RevealHarnessAsk = (
  sessionId: string,
  ask: {
    readonly kind: OpenItemKind
    readonly itemId: string
    readonly callId?: string
    readonly approvalId?: string
  },
) => boolean

/**
 * The route face the card needs (a subset of {@link InboxTransport}).
 *
 * `dismiss`/`reopen` are optional so a composition (or an older host test)
 * whose transport predates the action can still render the card: when dismiss is
 * absent the card removes the control rather than routing a dismissal through
 * the reply endpoint (which the Host always refuses).
 */
export type CardTransport = Pick<InboxTransport, 'list' | 'reply' | 'delivery'>
  & Partial<Pick<InboxTransport, 'dismiss' | 'reopen'>>

/** Route calls the card makes, restated so tests can assert exact shapes. */
export type CardListRequest = ListRequest
export type CardListValue = ListValue
export type CardReplyRequest = ReplyRequest
export type CardReplyValue = ReplyValue
export type CardDeliveryRequest = DeliveryRequest
export type CardDeliveryValue = DeliveryValue

/** Business face injected by {@link registerOpenItemsCard}. */
export interface OpenItemsCardInjected {
  /** Session the rendered row belongs to (the inject factory's session id). */
  readonly sessionId: string
  /** Typed route client; the composition root owns the instance. */
  readonly transport: CardTransport
  /** Show the inbox with this item selected. Never changes the selected Session. */
  readonly openInbox: (itemId?: string) => void
  /** Injected clock so receipt times are deterministic in tests. */
  readonly now: () => number
  /**
   * App-scoped answer signal (H10). Optional so a composition (or a component
   * test) without the signal still renders; absent means this card has no
   * cross-surface guard.
   */
  readonly answerSignal?: AnswerSignalStore
  /**
   * Whether this composition can render the live raise surface at the Turn tail
   * (`RAISE_SEAT`). Probed at render: `true` demotes this row to a pointer, so
   * the two seats can never both own a live control for one record. `false` is
   * the older-host fallback where this row keeps the live controls.
   */
  readonly raiseSeatAvailable?: () => boolean
  /** Reveal a harness-owned ask's native card; absent keeps the page handoff. */
  readonly revealHarnessAsk?: RevealHarnessAsk
  /**
   * Fallback subagent probe for a composition that injects it. The card now
   * prefers the session catalogue standard hook (see {@link OpenItemsCardStandardHooks}).
   */
  readonly isSubagent: () => boolean
  /**
   * Fallback read-only probe for a composition that injects it. The card now
   * prefers the session access standard hook `useAccess('session/prompt')`.
   */
  readonly peerReadOnly: () => boolean
}

/** One session-catalogue row the card reads for the subagent check. */
export interface SessionSummaryLike {
  /** Coarse durable origin; `'subagent'` means a child conversation. */
  readonly origin?: string
  /** Parent session id: a child conversation always carries one. */
  readonly parentId?: string
}

/** The slice of the session catalogue the card needs. */
export interface SessionCatalogue {
  readonly byId: Readonly<Record<string, SessionSummaryLike>>
}

/**
 * Session-scoped standard hooks the card reads at render time.
 *
 * Declared optional so a partial composition (and the component tests) can
 * render without a live provider; the live Web composition always supplies them
 * from `@deepseek-ai/dsh-client-ui-session/client`'s standard-prop merge. Reading
 * them at render replaces the apply-time `ctx.get('sessions')` lookup and its
 * cold-boot load-order race.
 */
export interface OpenItemsCardStandardHooks {
  /** Whether the current Peer may call `action` on this Session resource. */
  readonly useAccess?: (action: string) => boolean
  /** Session catalogue selector (the session standard `useSessions`). */
  readonly useSessions?: <Selected>(selector: (state: SessionCatalogue) => Selected) => Selected
}

/** Props the renderer assembles for this registration. */
export type OpenItemsCardProps =
  PropsRuntime<'tool.call.toolview'>
  & PropsLocale<OpenItemsCardNamespace>
  & InjectFace<OpenItemsCardInjected>
  & OpenItemsCardStandardHooks

/** Standard hook the raise card reads the live conversation through. */
export interface RaiseCardStandardHooks {
  /** Selector hook over the current Conversation binding's Chat target. */
  readonly useChat?: ChatSelectorHook
}

/** Business face injected into the raise card (the tool-row face plus the ask seam). */
export interface RaiseCardInjected extends OpenItemsCardInjected {
  /** Reveal a harness-owned ask's native card; absent keeps the page handoff. */
  readonly revealHarnessAsk?: RevealHarnessAsk
}

/** Props the renderer assembles for the turn-tail raise registration. */
export type RaiseCardProps =
  PropsRuntime<'conversation.chat.turnTail'>
  & PropsLocale<OpenItemsCardNamespace>
  & InjectFace<RaiseCardInjected>
  & RaiseCardStandardHooks
