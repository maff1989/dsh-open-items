/**
 * The typed handoff contract: one shape for page, card, panel and History.
 *
 * Invariants: a handoff always names a section that can contain its item, the
 * item's session travels with it, and a register handoff keeps the scope it was
 * opened from instead of silently widening to every session.
 */
import { describe, expect, it } from 'vitest'

import {
  HANDOFF_SECTIONS,
  filtersForHandoff,
  handoffForRecord,
  handoffFromRegister,
  handoffPagePatch,
  handoffToRegister,
  registerFiltersForHandoff,
  sectionForRecord,
} from '../../src/client/data/handoff'
import { INITIAL_REGISTER_FILTERS, type RegisterFilters } from '../../src/client/derive/register-view'
import { makeItem } from './fixtures'

describe('handoff section mapping', () => {
  it('maps every lifecycle state/tier to a section that can contain it', () => {
    expect(sectionForRecord({ state: 'open', tier: 'structural' })).toBe('needs-you')
    expect(sectionForRecord({ state: 'stale', tier: 'structural' })).toBe('needs-you')
    expect(sectionForRecord({ state: 'open', tier: 'candidate' })).toBe('candidates')
    expect(sectionForRecord({ state: 'snoozed', tier: 'structural' })).toBe('snoozed')
    expect(sectionForRecord({ state: 'awaiting', tier: 'structural' })).toBe('resolved')
    expect(sectionForRecord({ state: 'resolved', tier: 'structural' })).toBe('resolved')
    expect(sectionForRecord({ state: 'archived', tier: 'structural' })).toBe('resolved')
    expect(HANDOFF_SECTIONS).toEqual(['needs-you', 'candidates', 'snoozed', 'resolved'])
  })

  it('carries section, session and item from one record', () => {
    const item = makeItem({
      id: 'item-9',
      state: 'snoozed',
      source: { sessionId: 'session-9', sessionTitle: 'Design pass' },
    })
    expect(handoffForRecord(item)).toEqual({
      section: 'snoozed',
      sessionId: 'session-9',
      itemId: 'item-9',
    })
  })

  it('lets an explicit override win without losing the other fields', () => {
    const item = makeItem({ id: 'item-1', source: { sessionId: 's-1' } })
    const handoff = handoffForRecord(item, { section: 'candidates', period: '30d', sort: 'newest', newSince: 500 })
    expect(handoff).toEqual({
      section: 'candidates',
      sessionId: 's-1',
      itemId: 'item-1',
      period: '30d',
      sort: 'newest',
      newSince: 500,
    })
  })
})

describe('page application', () => {
  it('turns a handoff into the page filters and selection', () => {
    const handoff = handoffForRecord(
      makeItem({ id: 'item-3', source: { sessionId: 's-3' } }),
      { sort: 'oldest', newSince: 1_000 },
    )
    expect(handoffPagePatch(handoff)).toEqual({
      filters: { tab: 'needs-you', sessionId: 's-3', sort: 'oldest', newSince: 1_000 },
      itemId: 'item-3',
    })
    // Item identity is not a filter: it is the thing to select after applying.
    expect(filtersForHandoff(handoff)).not.toHaveProperty('itemId')
  })

  it('does not carry a scope the handoff did not name', () => {
    expect(filtersForHandoff({ section: 'resolved' })).toEqual({ tab: 'resolved' })
    expect(handoffPagePatch({ section: 'resolved' })).toEqual({ filters: { tab: 'resolved' } })
  })
})

describe('register alignment', () => {
  const current: RegisterFilters = {
    ...INITIAL_REGISTER_FILTERS,
    period: '7d',
    source: 'user',
    search: 'migration',
    sessionId: 'session-old',
  }

  it('keeps the History period the caller was on when the handoff does not name one', () => {
    const aligned = registerFiltersForHandoff(handoffToRegister(), current)
    expect(aligned.period).toBe('7d')
    expect(aligned.source).toBe('user')
    expect(aligned.search).toBe('migration')
    // A handoff with no session is the complete intent: it clears stale scope.
    expect(aligned.sessionId).toBeUndefined()
  })

  it('applies the handoff period and session when they are named', () => {
    const handoff = handoffToRegister({ sessionId: 'session-9', itemId: 'item-9', period: 'today' })
    expect(handoff).toEqual({
      section: 'resolved',
      sessionId: 'session-9',
      itemId: 'item-9',
      period: 'today',
    })
    const aligned = registerFiltersForHandoff(handoff, current)
    expect(aligned).toMatchObject({ period: 'today', sessionId: 'session-9', source: 'user' })
  })

  it('preserves the register scope on the way back to the page', () => {
    const handoff = handoffFromRegister(current, 'item-7')
    expect(handoff).toEqual({
      section: 'resolved',
      period: '7d',
      sessionId: 'session-old',
      itemId: 'item-7',
    })
    // Round trip: History scope → handoff → page filters still names the session.
    expect(filtersForHandoff(handoff)).toEqual({ tab: 'resolved', sessionId: 'session-old' })
    // Without a row, the handoff is still a valid section+period scope.
    expect(handoffFromRegister(current)).toEqual({
      section: 'resolved',
      period: '7d',
      sessionId: 'session-old',
    })
  })
})
