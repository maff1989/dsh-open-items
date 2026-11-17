/**
 * The tab -> list-read mapping, and the capability-aware Phase 2 query: every
 * section asks the Host for the population its tab renders, and the new
 * whole-population search/sort fields are sent only when the Host advertises
 * them. Without the capability the client must not send a search it would then
 * have to pretend covered the whole population.
 */
import { describe, expect, it } from 'vitest'

import { inboxQueryFor, inboxQueryForTab } from '../../src/client/data/tab-query'
import { ALL_WORKSPACES, type PageFilters } from '../../src/client/data/page-store'

const FILTERS: PageFilters = {
  tab: 'needs-you',
  groupBy: 'session',
  workspace: ALL_WORKSPACES,
  search: '',
}

describe('inbox section reads', () => {
  it('reads the needs-you states for the default section', () => {
    expect(inboxQueryForTab('needs-you')).toEqual({ status: 'all', states: ['open', 'stale'] })
  })

  it('reads snoozed rows for Snoozed (never the default needs-you window)', () => {
    expect(inboxQueryForTab('snoozed')).toEqual({ status: 'all', states: ['snoozed'] })
  })

  it('reads only candidates for Candidates', () => {
    expect(inboxQueryForTab('candidates')).toEqual({ status: 'all', states: ['open', 'stale'], tiers: ['candidate'] })
  })

  it('keeps the inbox read on the needs-you window while Resolved uses the register', () => {
    expect(inboxQueryForTab('resolved')).toEqual({ status: 'all', states: ['open', 'stale'] })
  })
})

describe('capability-aware list query (W1)', () => {
  it('omits both search fields when the Host cannot search the whole population', () => {
    const query = inboxQueryFor({ ...FILTERS, search: 'migration' }, { canSearch: false, canSort: false })
    // Negative-first: no `text`, and no legacy `search` either — a query that
    // says "search" while the client narrows only loaded rows is a false claim.
    expect(query).not.toHaveProperty('text')
    expect(query).not.toHaveProperty('search')
    expect(query).not.toHaveProperty('sort')
  })

  it('sends the whole-population text search and explicit sort when advertised', () => {
    expect(inboxQueryFor({ ...FILTERS, search: '  migration  ', sort: 'newest' }, { canSearch: true, canSort: true }))
      .toMatchObject({ text: 'migration', sort: 'newest' })
    // The default sort is still explicit when the Host can honour it.
    expect(inboxQueryFor(FILTERS, { canSort: true })).toMatchObject({ sort: 'urgency' })
  })

  it('never sends an empty text search', () => {
    expect(inboxQueryFor(FILTERS, { canSearch: true })).not.toHaveProperty('text')
    expect(inboxQueryFor({ ...FILTERS, search: '   ' }, { canSearch: true })).not.toHaveProperty('text')
  })

  it('carries the section predicates, session scope and watermark', () => {
    const query = inboxQueryFor(
      { ...FILTERS, tab: 'candidates', sessionId: 's-1' },
      { since: 1_700_000_000_000, limit: 50, cursor: 'next-1' },
    )
    expect(query).toEqual({
      status: 'all',
      states: ['open', 'stale'],
      tiers: ['candidate'],
      scope: { sessionId: 's-1' },
      since: 1_700_000_000_000,
      limit: 50,
      cursor: 'next-1',
    })
    // A zero watermark means "no last visit", not "since the epoch".
    expect(inboxQueryFor(FILTERS, { since: 0 })).not.toHaveProperty('since')
  })

  it('keeps the workspace and new-since views client-side, not on the wire', () => {
    const query = inboxQueryFor(
      { ...FILTERS, workspace: 'w-1', newSince: 1_000 },
      { canSearch: true, canSort: true },
    )
    expect(query).not.toHaveProperty('workspaceId')
    expect(query).not.toHaveProperty('newSince')
    expect(query.scope).toBeUndefined()
  })
})
