/**
 * The raise card's Turn association and row merge, without a DOM.
 *
 * The association rule is the part a reviewer must be able to check: the card
 * reads the Turn's own Chat Nodes from the Conversation Location index (never a
 * sequence-range guess across Turns) and only then bounds them by the Turn's
 * closing sequence.
 */
import { describe, expect, it } from 'vitest'

import type { CardItem, CardMeta } from '../../../src/shared/schema'
import {
  NO_RAISES,
  raiseBoundOf,
  raiseTurnOf,
  raisedItemsOf,
  raisesOfTurn,
  sameRaises,
  type RaiseChatNodeLike,
  type RaiseChatSnapshotLike,
} from '../../../src/client/ui/card/raises'

/** One v1 card payload. */
function metaOf(items: readonly CardItem[], overrides: Partial<CardMeta> = {}): CardMeta {
  return { v: 1, items, total: items.length, truncated: false, ...overrides }
}

/** One settled wire row. */
function row(callId: string, seq: number, meta: unknown, name = 'open_items'): Record<string, unknown> {
  return { kind: 'tool-result', seq, callId, name, meta, isError: false, content: [], subCalls: [] }
}

/** One root Tool Chat node. */
function toolNode(root: unknown): RaiseChatNodeLike {
  return { kind: 'tool-call', data: { root } }
}

/** A fake Chat target: the Turn index plus its nodes. */
function chatOf(turns: Readonly<Record<number, readonly RaiseChatNodeLike[]>>): RaiseChatSnapshotLike {
  const keys = new Map<string, RaiseChatNodeLike>()
  for (const [turn, nodes] of Object.entries(turns)) {
    nodes.forEach((node, index) => keys.set(`${turn}:${index}`, node))
  }
  return {
    locations: {
      getTurn: (turn: number) => (turns[turn] ?? []).map((_, index) => `${turn}:${index}`),
    },
    nodes: { get: (key: string) => keys.get(key) },
  }
}

/** One wire item. */
function item(id: string, overrides: Partial<CardItem> = {}): CardItem {
  return {
    id,
    kind: 'decision',
    state: 'open',
    title: `Title ${id}`,
    options: ['A'],
    blocking: true,
    version: 1,
    sessionId: 'session-1',
    callId: 'call-1',
    reply: { controls: ['option'], options: ['A'], freeText: false, requiresConfirm: false },
    ...overrides,
  }
}

describe('raiseBoundOf / raiseTurnOf', () => {
  it('prefers the Turn end, then the closing sequence, then no bound', () => {
    expect(raiseBoundOf({ turn: 4, end: { seq: 90 } }, 40)).toBe(90)
    expect(raiseBoundOf({ turn: 4 }, 40)).toBe(40)
    expect(raiseBoundOf({ turn: 4 }, Number.NaN)).toBe(Number.POSITIVE_INFINITY)
    expect(raiseBoundOf(undefined, 12)).toBe(12)
  })

  it('reads the owning Turn number only when the seat supplied one', () => {
    expect(raiseTurnOf({ turn: 4 })).toBe(4)
    expect(raiseTurnOf(undefined)).toBeUndefined()
    expect(raiseTurnOf({ turn: Number.NaN })).toBeUndefined()
  })
})

describe('raisesOfTurn', () => {
  it('reads only the owning Turn and ignores a neighbouring Turn', () => {
    const chat = chatOf({
      4: [toolNode(row('call-4', 10, metaOf([item('a')])))],
      5: [toolNode(row('call-5', 20, metaOf([item('b')])))],
    })
    const calls = raisesOfTurn(chat, 4, 40)
    expect(calls.map(call => call.callId)).toEqual(['call-4'])
  })

  it('ignores other tools and unreadable nodes', () => {
    const chat = chatOf({
      4: [
        toolNode(row('call-1', 10, metaOf([item('a')]), 'read_file')),
        { kind: 'assistant', data: {} },
        { kind: 'tool-call' },
        toolNode(row('call-2', 11, metaOf([item('b')]))),
      ],
    })
    expect(raisesOfTurn(chat, 4, 40).map(call => call.callId)).toEqual(['call-2'])
  })

  it('bounds by the Turn closing sequence and keeps settlement order', () => {
    const chat = chatOf({
      4: [
        toolNode(row('call-late', 50, metaOf([item('c')]))),
        toolNode(row('call-second', 20, metaOf([item('b')]))),
        toolNode(row('call-first', 10, metaOf([item('a')]))),
      ],
    })
    expect(raisesOfTurn(chat, 4, 30).map(call => call.seq)).toEqual([10, 20])
  })

  it('walks nested sub-calls once each', () => {
    const inner = row('call-inner', 12, metaOf([item('inner')]))
    const root = { ...row('call-root', 10, metaOf([item('root')])), subCalls: [inner] }
    const chat = chatOf({ 4: [toolNode(root)] })
    expect(raisesOfTurn(chat, 4, 40).map(call => call.callId)).toEqual(['call-root', 'call-inner'])
  })

  it('is empty before the Chat target is bound', () => {
    expect(raisesOfTurn(undefined, 4, 40)).toBe(NO_RAISES)
    expect(raisesOfTurn({}, 4, 40)).toBe(NO_RAISES)
  })
})

describe('sameRaises', () => {
  it('compares the raised calls, not the array identity', () => {
    const first = raisesOfTurn(chatOf({ 4: [toolNode(row('call-1', 10, metaOf([item('a')])))] }), 4, 40)
    const second = raisesOfTurn(chatOf({ 4: [toolNode(row('call-1', 10, first[0]?.meta))] }), 4, 40)
    expect(sameRaises(first, second)).toBe(true)
    expect(sameRaises(first, NO_RAISES)).toBe(false)
    expect(sameRaises(NO_RAISES, NO_RAISES)).toBe(true)
  })
})

describe('raisedItemsOf', () => {
  it('merges calls, keeps first-seen order and the newest snapshot per item', () => {
    const calls = [
      { callId: 'call-1', seq: 10, meta: metaOf([item('a', { version: 1 }), item('b')]) },
      { callId: 'call-2', seq: 20, meta: metaOf([item('a', { version: 3, title: 'Re-raised' })]) },
    ]
    const raised = raisedItemsOf(calls)
    expect(raised.items.map(row => row.id)).toEqual(['a', 'b'])
    expect(raised.items[0]?.version).toBe(3)
    expect(raised.items[0]?.title).toBe('Re-raised')
  })

  it('reports the rows a truncated tool payload could not print', () => {
    const raised = raisedItemsOf([
      { callId: 'call-1', seq: 10, meta: metaOf([item('a'), item('b')], { total: 5, truncated: true }) },
    ])
    expect(raised.items).toHaveLength(2)
    expect(raised.hidden).toBe(3)
    expect(raised.total).toBe(5)
  })

  it('skips unreadable payloads instead of throwing', () => {
    const raised = raisedItemsOf([
      { callId: 'call-1', seq: 10, meta: undefined },
      { callId: 'call-2', seq: 11, meta: { v: 2, items: [] } },
      { callId: 'call-3', seq: 12, meta: metaOf([item('a')]) },
    ])
    expect(raised.items.map(row => row.id)).toEqual(['a'])
  })
})
