// @vitest-environment jsdom
/**
 * Hand-off seam of the panel: its only route back into the shipped ask
 * surfaces. Everything is best effort and reports a value instead of throwing.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  canRevealShippedAsk,
  handoffShippedAsk,
  optionalService,
} from '../../../src/client/ui/panel/reveal'
import { SESSION, liveAsk } from './helpers'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('shipped-ask hand-off', () => {
  it('reveals a question card through the shipped seam', () => {
    const reveal = vi.fn(() => true)
    const ctx = { get: (name: string) => (name === 'userQuestionPanels' ? { reveal } : undefined) }
    expect(canRevealShippedAsk(ctx)).toBe(true)
    expect(handoffShippedAsk(ctx, liveAsk())).toEqual('revealed')
    expect(reveal).toHaveBeenCalledWith(SESSION, 'ask-1')
  })

  it('reports unavailable when the shipped card refuses or the seam is absent', () => {
    const refusing = { get: () => ({ reveal: () => false }) }
    expect(handoffShippedAsk(refusing, liveAsk())).toEqual('unavailable')
    expect(handoffShippedAsk({ get: () => undefined }, liveAsk())).toEqual('unavailable')
    expect(handoffShippedAsk({}, liveAsk())).toEqual('unavailable')
  })

  it('has no seam for an approval (no call id in this build)', () => {
    expect(handoffShippedAsk({ get: () => ({ reveal: () => true }) }, liveAsk({
      kind: 'approval',
      source: { sessionId: SESSION, approvalId: 'approval-1' },
    }))).toEqual('unavailable')
  })

  it('survives a throwing service lookup', () => {
    const ctx = { get: () => { throw new Error('no such service') } }
    expect(optionalService(ctx, 'userQuestionPanels')).toBeUndefined()
    expect(handoffShippedAsk(ctx, liveAsk())).toEqual('unavailable')
  })
})
