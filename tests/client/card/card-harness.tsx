// @vitest-environment jsdom
/**
 * Shared component-test harness for the two inline pointer seats.
 *
 * Both seats render from the same durable material (`tool/result.meta`) and
 * open the same panel/page seam, so the fixtures live here once: one wire card
 * item, the v2/v1 metadata builders, one fake Chat target, and the two render
 * helpers (tool row and turn-tail raise banner). Neither seat has a transport,
 * hydration read or answer path to fake.
 *
 * The raise banner's Chat target is a two-node fake: the seat only reads the
 * Turn Location index and root Tool rows, which is exactly the slice the
 * production component declares. A test can therefore describe "this Turn
 * settled these `open_items` results" without building a live snapshot.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'

import type { CardItem, CardMetaV1, CardMetaV2 } from '../../../src/shared/schema'
import { cardEn, type OpenItemsCardKey } from '../../../src/client/ui/card/card-locales'
import { OpenItemsCard } from '../../../src/client/ui/card/OpenItemsCard'
import { RaiseBanner } from '../../../src/client/ui/card/RaiseBanner'
import type { RaiseChatNodeLike, RaiseChatSnapshotLike } from '../../../src/client/ui/card/raises'
import type {
  OpenItemsCardProps,
  OpenItemsToolBlock,
  RaiseBannerProps,
} from '../../../src/client/ui/card/slot-contracts'
import type { PanelTarget } from '../../../src/client/ui/header/opener'

export { cleanup, fireEvent, render, screen }

/** Substitute `{name}` placeholders the way the locale runtime does. */
function fill(template: string, params?: Record<string, string | number>): string {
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
export function metaOf(items: readonly CardItem[], overrides: Partial<CardMetaV2> = {}): CardMetaV2 {
  return { v: 2, action: 'raise', items, total: items.length, truncated: false, ...overrides }
}

/** One legacy v1 card payload, as an older Host wrote it. */
export function legacyMetaOf(items: readonly CardItem[], overrides: Partial<CardMetaV1> = {}): CardMetaV1 {
  return { v: 1, items, total: items.length, truncated: false, ...overrides }
}

/** Render options for the tool row. */
export interface CardRenderOptions {
  readonly items?: readonly CardItem[]
  readonly meta?: unknown
  readonly callId?: string
  readonly isError?: boolean
  readonly error?: OpenItemsToolBlock['error']
  readonly content?: OpenItemsToolBlock['content']
  readonly openPanel?: (target: PanelTarget) => void
}

/** One rendered tool row plus the opener spy it was given. */
export interface RenderedCard {
  readonly openPanel: ReturnType<typeof vi.fn>
}

/** Render the tool row with composed props. */
export function renderCard(options: CardRenderOptions = {}): RenderedCard {
  const openPanel = vi.fn(options.openPanel ?? (() => undefined))
  const meta = 'meta' in options ? options.meta : metaOf(options.items ?? [cardItem()])
  const block: OpenItemsToolBlock = {
    kind: 'tool-result',
    callId: options.callId ?? 'call-1',
    isError: options.isError === true,
    meta,
    ...(options.error === undefined ? {} : { error: options.error }),
    ...(options.content === undefined ? {} : { content: options.content }),
  }
  const props = {
    callId: options.callId ?? 'call-1',
    toolName: 'open_items',
    phase: 'result',
    block,
    t: cardT(),
    sessionId: 'session-1',
    openPanel,
  } as unknown as OpenItemsCardProps
  render(<OpenItemsCard {...props} />)
  return { openPanel }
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

/** Render options for the raise banner. */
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
  readonly openPanel?: (target: PanelTarget) => void
}

/** One rendered raise banner plus the opener spy it was given. */
export interface RenderedRaise {
  readonly openPanel: ReturnType<typeof vi.fn>
  readonly chat: RaiseChatSnapshotLike
}

/** Render the raise banner with composed props. */
export function renderRaiseBanner(options: RaiseRenderOptions = {}): RenderedRaise {
  const turn = options.turn ?? 4
  const seq = options.seq ?? 40
  const openPanel = vi.fn(options.openPanel ?? (() => undefined))
  const meta = options.meta ?? metaOf(options.items ?? [cardItem()])
  const chat = options.chat ?? chatOf({ [turn]: [toolResultNode('call-1', 12, meta)] })
  const props = {
    turn: { turn, status: 'closed', end: { seq } },
    seq,
    openFile: vi.fn(),
    t: cardT(),
    sessionId: 'session-1',
    openPanel,
    useChat: (selector: (snapshot: RaiseChatSnapshotLike) => unknown) => selector(chat),
  } as unknown as RaiseBannerProps
  render(<RaiseBanner {...props} />)
  return { openPanel, chat }
}
