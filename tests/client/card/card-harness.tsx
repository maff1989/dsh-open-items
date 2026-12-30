// @vitest-environment jsdom
/**
 * Shared component-test harness for the two in-session card seats.
 *
 * Both seats render from the same durable material (`tool/result.meta` plus the
 * hydrated record) and write through the same route face, so the fixtures live
 * here once: one wire card item, one durable record, one reply value, one fake
 * transport, and the two render helpers (tool row and turn-tail raise card).
 *
 * The raise card's Chat target is a two-node fake: the card only reads the Turn
 * Location index and root Tool rows, which is exactly the slice the production
 * component declares. A test can therefore describe "this Turn settled these
 * `open_items` results" without building a live snapshot.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { vi } from 'vitest'

import type { ReplyRequest, ReplyValue } from '../../../src/shared/protocol'
import type { CardItem, CardMeta, CardMetaV1, CardMetaV2, OpenItemRecord } from '../../../src/shared/schema'
import { createAnswerSignalStore, type AnswerSignalStore } from '../../../src/client/data/answer-signal'
import { cardEn, type OpenItemsCardKey } from '../../../src/client/ui/card/card-locales'
import { OpenItemsCard } from '../../../src/client/ui/card/OpenItemsCard'
import { RaiseCard } from '../../../src/client/ui/card/RaiseCard'
import type { RaiseChatSnapshotLike, RaiseChatNodeLike } from '../../../src/client/ui/card/raises'
import type {
  CardTransport,
  OpenItemsCardProps,
  OpenItemsToolBlock,
  RaiseCardProps,
  RevealHarnessAsk,
} from '../../../src/client/ui/card/slot-contracts'
import { makeItem, makeSnapshot } from '../fixtures'

export { makeItem, makeSnapshot } from '../fixtures'

export { cleanup, fireEvent, render, screen, waitFor, within }

/** Substitute `{name}` placeholders the way the locale runtime does. */
export function fill(template: string, params?: Record<string, string | number>): string {
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/gu, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

/** Card namespace translator over the real dictionary. */
export function cardT(): (key: OpenItemsCardKey, params?: Record<string, string | number>) => string {
  return (key, params) => fill(cardEn[key] ?? String(key), params)
}

/** One wire card item (host `toCardItems` shape) with the row's callId. */
export function cardItem(overrides: Partial<CardItem> = {}): CardItem {
  return {
    id: 'item-1',
    kind: 'decision',
    state: 'open',
    title: 'Which registry should the build use?',
    detailPreview: 'The agent needs a choice before the migration can continue.',
    options: ['Corporate', 'Public npm'],
    blocking: true,
    version: 1,
    sessionId: 'session-1',
    callId: 'call-1',
    reply: { controls: ['option'], options: ['Corporate', 'Public npm'], freeText: false, requiresConfirm: false },
    ...overrides,
  }
}

/** One v2 card payload; a raise unless the override names another action. */
export function metaOf(items: readonly CardItem[], overrides: Partial<CardMetaV2> = {}): CardMeta {
  return { v: 2, action: 'raise', items, total: items.length, truncated: false, ...overrides }
}

/** One legacy v1 card payload, as an older Host wrote it. */
export function legacyMetaOf(items: readonly CardItem[], overrides: Partial<CardMetaV1> = {}): CardMetaV1 {
  return { v: 1, items, total: items.length, truncated: false, ...overrides }
}

/** One durable record matching the card's defaults. */
export function makeRecord(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    id: 'item-1',
    version: 2,
    source: { sessionId: 'session-1', callId: 'call-1' },
    options: ['Corporate', 'Public npm'],
    reply: { controls: ['option'], options: ['Corporate', 'Public npm'], freeText: false, requiresConfirm: false },
    ...overrides,
  })
}

/** One successful reply value. */
export function replyValue(item: OpenItemRecord, outcome: ReplyValue['outcome'], note?: string): ReplyValue {
  return {
    item,
    delivery: {
      deliveryId: 'd-1',
      at: 1,
      track: 'session-message',
      payload: { type: 'dismiss' },
      state: outcome === 'recorded' ? 'queued' : 'settled',
    },
    outcome,
    ...(note === undefined ? {} : { note }),
  }
}

/** Fake route face with spies so request shapes are assertable. */
export interface FakeTransport extends CardTransport {
  list: ReturnType<typeof vi.fn>
  reply: ReturnType<typeof vi.fn>
  delivery: ReturnType<typeof vi.fn>
  dismiss: ReturnType<typeof vi.fn>
  reopen: ReturnType<typeof vi.fn>
}

/** Build the fake transport; tests replace the members they exercise. */
export function makeTransport(overrides: Partial<CardTransport> = {}): FakeTransport {
  return {
    list: vi.fn(async () => ({ snapshot: makeSnapshot([]) })),
    reply: vi.fn(async () => replyValue(makeRecord({ state: 'awaiting' }), 'applied')),
    delivery: vi.fn(async () => ({})),
    dismiss: vi.fn(async () => ({ item: makeRecord({ state: 'resolved', version: 2 }) })),
    reopen: vi.fn(async () => ({ item: makeRecord({ state: 'open', version: 3 }) })),
    ...overrides,
  } as unknown as FakeTransport
}

/** Render options for the tool row. */
export interface CardRenderOptions {
  readonly items?: readonly CardItem[]
  readonly meta?: unknown
  readonly transport?: FakeTransport
  readonly callId?: string
  readonly isSubagent?: boolean
  readonly peerReadOnly?: boolean
  readonly now?: number
  readonly answerSignal?: AnswerSignalStore
  /** Whether the host can mount the turn-tail raise seat (default: yes). */
  readonly raiseSeat?: boolean
  readonly revealHarnessAsk?: RevealHarnessAsk
}

/** One rendered tool row plus the seams it was given. */
export interface RenderedCard {
  readonly transport: FakeTransport
  readonly openInbox: ReturnType<typeof vi.fn>
  readonly answerSignal: AnswerSignalStore
}

/** Render the tool row with composed props. */
export function renderCard(options: CardRenderOptions = {}): RenderedCard {
  const transport = options.transport ?? makeTransport()
  const openInbox = vi.fn()
  const answerSignal = options.answerSignal ?? createAnswerSignalStore(() => 1_700_000_000_000)
  const meta = 'meta' in options ? options.meta : metaOf(options.items ?? [cardItem()])
  const block: OpenItemsToolBlock = {
    kind: 'tool-result',
    callId: options.callId ?? 'call-1',
    isError: false,
    meta,
  }
  const props = {
    callId: options.callId ?? 'call-1',
    toolName: 'open_items',
    phase: 'result',
    block,
    t: cardT(),
    sessionId: 'session-1',
    transport,
    openInbox,
    now: () => options.now ?? 1_700_000_000_000,
    answerSignal,
    raiseSeatAvailable: () => options.raiseSeat !== false,
    ...(options.revealHarnessAsk === undefined ? {} : { revealHarnessAsk: options.revealHarnessAsk }),
    isSubagent: () => options.isSubagent === true,
    peerReadOnly: () => options.peerReadOnly === true,
  } as unknown as OpenItemsCardProps
  render(<OpenItemsCard {...props} />)
  return { transport, openInbox, answerSignal }
}

/** One fake Chat node. */
export type FakeChatNode = RaiseChatNodeLike

/** A settled `open_items` root Tool row. */
export function toolResultNode(callId: string, seq: number, meta: unknown, name = 'open_items'): FakeChatNode {
  return {
    kind: 'tool-call',
    data: {
      root: {
        kind: 'tool-result',
        seq,
        callId,
        name,
        meta,
        isError: false,
        content: [],
        subCalls: [],
      },
    },
  }
}

/** A fake Chat target: Turn number → ordered nodes, keyed by that order. */
export function chatOf(turns: Readonly<Record<number, readonly FakeChatNode[]>>): RaiseChatSnapshotLike {
  const keyOf = (turn: number, index: number): string => `node-${turn}-${index}`
  return {
    locations: {
      getTurn: (turn: number) => (turns[turn] ?? []).map((_, index) => keyOf(turn, index)),
    },
    nodes: {
      get: (key: string) => {
        const match = /^node-(\d+)-(\d+)$/u.exec(key)
        if (match === null) return undefined
        const turn = Number(match[1])
        const index = Number(match[2])
        return (turns[turn] ?? [])[index]
      },
    },
  }
}

/** Render options for the raise card. */
export interface RaiseRenderOptions {
  /** Turn number the seat renders (default 4). */
  readonly turn?: number
  /** Closing sequence the seat passes (default 40). */
  readonly seq?: number
  /** The fake Chat target; defaults to one settle of `items` in the Turn. */
  readonly chat?: RaiseChatSnapshotLike
  /** One call's wire rows, when `chat` is not supplied. */
  readonly items?: readonly CardItem[]
  readonly meta?: unknown
  readonly transport?: FakeTransport
  readonly isSubagent?: boolean
  readonly peerReadOnly?: boolean
  readonly answerSignal?: AnswerSignalStore
  readonly revealHarnessAsk?: RevealHarnessAsk
}

/** One rendered raise card plus the seams it was given. */
export interface RenderedRaise {
  readonly transport: FakeTransport
  readonly openInbox: ReturnType<typeof vi.fn>
  readonly answerSignal: AnswerSignalStore
  readonly revealHarnessAsk: ReturnType<typeof vi.fn>
  readonly chat: RaiseChatSnapshotLike
}

/** Render the raise card with composed props. */
export function renderRaiseCard(options: RaiseRenderOptions = {}): RenderedRaise {
  const turn = options.turn ?? 4
  const seq = options.seq ?? 40
  const transport = options.transport ?? makeTransport()
  const openInbox = vi.fn()
  const answerSignal = options.answerSignal ?? createAnswerSignalStore(() => 1_700_000_000_000)
  const meta = options.meta ?? metaOf(options.items ?? [cardItem()])
  const chat = options.chat ?? chatOf({ [turn]: [toolResultNode('call-1', 12, meta)] })
  const revealHarnessAsk = vi.fn(options.revealHarnessAsk ?? (() => true))
  const props = {
    turn: { turn, status: 'closed', end: { seq } },
    seq,
    openFile: vi.fn(),
    t: cardT(),
    sessionId: 'session-1',
    transport,
    openInbox,
    now: () => 1_700_000_000_000,
    answerSignal,
    revealHarnessAsk,
    isSubagent: () => options.isSubagent === true,
    peerReadOnly: () => options.peerReadOnly === true,
    useChat: (selector: (snapshot: RaiseChatSnapshotLike) => unknown) => selector(chat),
  } as unknown as RaiseCardProps
  render(<RaiseCard {...props} />)
  return { transport, openInbox, answerSignal, revealHarnessAsk, chat }
}

/** A reply request's item id, for assertion messages. */
export function itemIdOf(call: unknown): string | undefined {
  return (call as ReplyRequest | undefined)?.itemId
}
