/**
 * The session-scoped panel read store: what it asks the Host for, what it
 * keeps, and what it never touches.
 *
 * The store is the panel's only read path, so these assertions are the contract:
 * one list narrowed to this panel's session, no register page and no global
 * probe, a failed read never becomes a false empty state, and no write lives in
 * the store.
 */
import { describe, expect, it, vi } from 'vitest'

import { OpenItemsRpcError } from '../../../src/client/data/transport'
import { createPanelStore } from '../../../src/client/ui/panel/panel-store'
import {
  SESSION,
  fakeTransport,
  resolvedItem,
  toolItem,
  waitingItem,
} from './helpers'

describe('panel store reads', () => {
  it('reads only this session with one list call and never the register or hello', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const store = createPanelStore(transport, { sessionId: SESSION })
    await store.refresh()
    expect(transport.calls.list).toHaveLength(1)
    expect(transport.calls.list[0]).toEqual({ query: { scope: { sessionId: SESSION }, status: 'all', limit: 200 } })
    expect(transport.calls.register).toHaveLength(0)
    expect(transport.calls.hello).toHaveLength(0)
    expect(transport.calls.reply).toHaveLength(0)
    expect(transport.calls.all).toEqual(['list'])
    expect(store.getSnapshot().items.map(item => item.id)).toEqual(['item-1'])
    expect(store.getSnapshot().loaded).toBe(true)
  })

  it('drops rows the host returned for another session and keeps the live rows', async () => {
    const other = toolItem({ id: 'other', source: { sessionId: 'session-2', callId: 'call-9' } })
    const resolved = resolvedItem({ id: 'resolved' })
    const waiting = waitingItem({ id: 'waiting' })
    const transport = fakeTransport({ items: [toolItem({ id: 'mine' }), other, resolved, waiting] })
    const store = createPanelStore(transport, { sessionId: SESSION })
    await store.refresh()
    expect(store.getSnapshot().items.map(item => item.id)).toEqual(['mine', 'resolved', 'waiting'])
  })

  it('starts cold and stays unloaded until the first read lands', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const store = createPanelStore(transport, { sessionId: SESSION })
    expect(store.getSnapshot().status).toBe('idle')
    expect(store.getSnapshot().loaded).toBe(false)
    const reading = store.refresh()
    expect(store.getSnapshot().status).toBe('loading')
    await reading
    expect(store.getSnapshot().status).toBe('ready')
    expect(store.getSnapshot().loaded).toBe(true)
    expect(store.getSnapshot().lastReadAt).toBeGreaterThan(0)
  })

  it('keeps the last list when a later read fails (stale, not empty)', async () => {
    const base = fakeTransport({ items: [toolItem()] })
    let reads = 0
    const flaky = Object.assign({}, base, {
      list: async (request?: Parameters<typeof base.list>[0], signal?: AbortSignal) => {
        reads += 1
        if (reads > 1) throw new OpenItemsRpcError('transport', 'offline')
        return base.list(request, signal)
      },
    })
    const store = createPanelStore(flaky, { sessionId: SESSION })
    await store.refresh()
    expect(store.getSnapshot().loaded).toBe(true)
    await store.refresh(true)
    const state = store.getSnapshot()
    expect(state.status).toBe('ready')
    expect(state.offline).toBe(true)
    expect(state.items.map(item => item.id)).toEqual(['item-1'])
  })

  it('reports a carrier fault as offline and a business fault as an error', async () => {
    const offline = createPanelStore(fakeTransport({ listError: new OpenItemsRpcError('transport', 'offline') }), { sessionId: SESSION })
    await offline.refresh()
    expect(offline.getSnapshot().status).toBe('error')
    expect(offline.getSnapshot().offline).toBe(true)

    const refused = createPanelStore(fakeTransport({ listError: new OpenItemsRpcError('forbidden', 'nope') }), { sessionId: SESSION })
    await refused.refresh()
    expect(refused.getSnapshot().offline).toBe(false)
    expect(refused.getSnapshot().error).toBe('nope')
  })

  it('single-flights concurrent reads and honours the freshness window', async () => {
    let clock = 1_000
    const transport = fakeTransport({ items: [toolItem()] })
    const store = createPanelStore(transport, { sessionId: SESSION, now: () => clock })
    const first = store.refresh()
    const second = store.refresh()
    await Promise.all([first, second])
    expect(transport.calls.list).toHaveLength(1)
    await store.refresh()
    expect(transport.calls.list).toHaveLength(1)
    clock += 3_000
    await store.refresh()
    expect(transport.calls.list).toHaveLength(2)
  })

  it('stops publishing after dispose', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const store = createPanelStore(transport, { sessionId: SESSION })
    const listener = vi.fn()
    store.subscribe(listener)
    store.dispose()
    await store.refresh()
    expect(listener).not.toHaveBeenCalled()
  })
})
