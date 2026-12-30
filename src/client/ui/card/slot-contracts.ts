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
 * same reason: the raise banner needs the Turn's Location index and its Tool
 * rows, not the whole chat package's type surface, and a component test can
 * supply a two-node fake without building a live snapshot.
 *
 * Workaround W15, ledger entry `docs/workaround-ledger.md` (upstream ask #12):
 * a publishable client slot-contract package would delete this file.
 *
 * @module dsh-open-items/client/ui/card/slot-contracts
 */
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

import type { OpenItemsPanelOpener } from '../header/opener'
import type { OpenItemsCardNamespace } from './card-locales'
import type { RaiseChatSnapshotLike, RaiseTurnLike } from './raises'

/** The wire tool name this registration owns (mirrors `host/tools.ts`). */
export const OPEN_ITEMS_TOOL_NAME = 'open_items'

/** The host's completed-Turn tail list seat (outside the collapsible Tool group). */
export const RAISE_SEAT = 'conversation.chat.turnTail' as const

/** Stable list-entry id of the raise banner (additive; never shadows another entry). */
export const RAISE_BANNER_ENTRY_ID = 'dsh-open-items/raise'

/**
 * Where the raise banner sits in the host's turn-tail list. The shipped attention
 * cards register at the default order, so a slightly later value puts this
 * banner after them and before any footer contribution a later plugin appends.
 */
export const RAISE_BANNER_ORDER = 20

/** One content block as the recorded result carries it (only text is read). */
export interface RecordedContentBlock {
  readonly type?: string
  readonly text?: string
}

/** The recorded `tool/result` material this row reads. */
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
export interface RaiseTurnOwnerProps {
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
      owner: RaiseTurnOwnerProps
    }
  }
}

/**
 * The Chat snapshot selector hook the session standard props carry.
 *
 * The real seat is `SessionStandardProps.useChat` from
 * `@deepseek-ai/dsh-client-ui-chat`; this structural restatement keeps the seats
 * compilable without importing a package whose own SlotMap declaration would
 * collide with the one above, and lets a test pass a plain function.
 */
export type ChatSelectorHook = <Selected>(
  selector: (snapshot: RaiseChatSnapshotLike) => Selected,
  equal?: (left: Selected, right: Selected) => boolean,
) => Selected

/** Business face injected into both inline pointer seats. */
export interface OpenItemsCardInjected {
  /** Session the rendered row belongs to (the inject factory's session id). */
  readonly sessionId: string
  /** Open the current chat's panel at an item, or its session-scoped page. */
  readonly openPanel: OpenItemsPanelOpener
}

/** Props the renderer assembles for this registration. */
export type OpenItemsCardProps =
  PropsRuntime<'tool.call.toolview'>
  & PropsLocale<OpenItemsCardNamespace>
  & InjectFace<OpenItemsCardInjected>

/** Standard hook the raise banner reads the live conversation through. */
export interface RaiseBannerStandardHooks {
  /** Selector hook over the current Conversation binding's Chat target. */
  readonly useChat?: ChatSelectorHook
}

/** Props the renderer assembles for the turn-tail raise banner registration. */
export type RaiseBannerProps =
  PropsRuntime<'conversation.chat.turnTail'>
  & PropsLocale<OpenItemsCardNamespace>
  & InjectFace<OpenItemsCardInjected>
  & RaiseBannerStandardHooks
