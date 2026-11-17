/**
 * Local diagnostics counters: named counters, answer outcomes, a bounded ring
 * and no egress surface at all.
 */
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

import {
  DIAGNOSTICS_RING_LIMIT,
  DIAGNOSTIC_COUNTERS,
  createDiagnostics,
  diagnosticCountOf,
  diagnosticTotal,
} from '../../src/client/data/diagnostics'

describe('diagnostics counters', () => {
  it('starts at zero for every counter and records no identity', () => {
    const diagnostics = createDiagnostics({ now: () => 0 })
    const snapshot = diagnostics.getSnapshot()
    expect(snapshot.startedAt).toBe(0)
    expect(snapshot.recent).toEqual([])
    expect(snapshot.dropped).toBe(0)
    expect(Object.keys(snapshot.counts).sort()).toEqual([...DIAGNOSTIC_COUNTERS].sort())
    for (const name of DIAGNOSTIC_COUNTERS) expect(snapshot.counts[name], name).toBe(0)
  })

  it('counts raises, views, acknowledgements, reviews, snoozes and wake confirms', () => {
    const diagnostics = createDiagnostics({ now: () => 50 })
    diagnostics.record('raise')
    diagnostics.record('view')
    diagnostics.record('acknowledgement')
    diagnostics.record('review.promoted')
    diagnostics.record('review.suppressed')
    diagnostics.record('snooze.set')
    diagnostics.record('snooze.returned')
    diagnostics.record('snooze.woken')
    diagnostics.record('wake.confirmed')

    const snapshot = diagnostics.getSnapshot()
    expect(diagnosticCountOf(snapshot, 'raise')).toBe(1)
    expect(diagnosticCountOf(snapshot, 'view')).toBe(1)
    expect(diagnosticCountOf(snapshot, 'review.promoted')).toBe(1)
    expect(diagnosticCountOf(snapshot, 'snooze.returned')).toBe(1)
    expect(diagnosticTotal(snapshot)).toBe(9)
    expect(snapshot.recent[0]).toEqual({ name: 'wake.confirmed', at: 50 })
  })

  it('records answers by outcome under their own counter', () => {
    const diagnostics = createDiagnostics({ now: () => 1 })
    diagnostics.recordAnswer('applied')
    diagnostics.recordAnswer('sent')
    diagnostics.recordAnswer('recorded')
    diagnostics.recordAnswer('failed')
    diagnostics.recordAnswer('conflict')
    diagnostics.recordAnswer('unknown')
    const snapshot = diagnostics.getSnapshot()
    for (const status of ['applied', 'sent', 'recorded', 'failed', 'conflict', 'unknown'] as const) {
      expect(diagnosticCountOf(snapshot, `answer.${status}`), status).toBe(1)
    }
  })

  it('keeps the event ring bounded and reports what it dropped', () => {
    const diagnostics = createDiagnostics({ now: () => 7, ringLimit: 3 })
    for (let index = 0; index < 5; index += 1) diagnostics.record('view')
    const snapshot = diagnostics.getSnapshot()
    expect(snapshot.recent).toHaveLength(3)
    expect(snapshot.dropped).toBe(2)
    // Counts are lifetime totals even when the ring forgets the oldest events.
    expect(diagnosticCountOf(snapshot, 'view')).toBe(5)
    expect(DIAGNOSTICS_RING_LIMIT).toBeGreaterThan(3)
  })

  it('clamps the ring capacity to a sane bound', () => {
    const huge = createDiagnostics({ ringLimit: 100_000 })
    huge.record('view')
    expect(huge.getSnapshot().recent).toHaveLength(1)
    const none = createDiagnostics({ ringLimit: -1 })
    none.record('view')
    expect(none.getSnapshot().recent).toEqual([])
    expect(none.getSnapshot().dropped).toBe(1)
  })

  it('notifies subscribers per record and resets to zero', () => {
    const diagnostics = createDiagnostics({ now: () => 3 })
    const listener = vi.fn()
    const unsubscribe = diagnostics.subscribe(listener)
    diagnostics.record('raise')
    expect(listener).toHaveBeenCalledTimes(1)
    diagnostics.recordAnswer('sent', 9)
    expect(listener).toHaveBeenCalledTimes(2)
    expect(diagnostics.getSnapshot().recent[0]).toEqual({ name: 'answer.sent', at: 9 })

    diagnostics.reset()
    expect(listener).toHaveBeenCalledTimes(3)
    const snapshot = diagnostics.getSnapshot()
    expect(diagnosticTotal(snapshot)).toBe(0)
    expect(snapshot.recent).toEqual([])
    expect(snapshot.dropped).toBe(0)

    unsubscribe()
    diagnostics.record('view')
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('has no egress surface at all', () => {
    const source = readFileSync(new URL('../../src/client/data/diagnostics.ts', import.meta.url), 'utf8')
    // Negative-first for the "never leaves the machine" promise: no network API
    // and no transport/protocol import may appear in this module.
    expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/u)
    expect(source).not.toMatch(/from '.*(?:transport|protocol)'/u)
  })
})
