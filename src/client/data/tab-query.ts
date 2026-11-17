/**
 * The list read one section tab needs, and the capability-aware query built
 * from the page's filters.
 *
 * The inbox page is four sections over one App-scoped store. The Host's list
 * endpoint defaults to needs-you states, so a read that carries no state filter
 * can never return a snoozed row; before this mapping, the Snoozed tab was
 * always empty while its count was non-zero (the same class of contradiction as
 * the new-item watermark). The mapping is kept pure so the contract is testable
 * without a transport.
 *
 * Counts are unaffected: the Host computes them over every stored record, so
 * switching tabs never changes the nav/page numbers.
 *
 * `inboxQueryFor` is the Phase 2 read shape: it sends the whole-population
 * `text` search and the explicit `sort` only when the Host advertises the
 * capability for them. An old Host gets neither field, and the page keeps its
 * loaded-page search with honest scope copy — the client must never claim a
 * whole-population search it did not perform.
 *
 * @module dsh-open-items/client/data/tab-query
 */
import type { InboxQuery, ListStatusFilter, OpenItemState, OpenItemTier } from '../../shared/schema'
import { sortOf, type InboxTab, type PageFilters } from './page-store'

/** States and tiers one section reads. */
export interface SectionQuery {
  /** `all`, then narrowed by `states`; the Host's absent-status default is needs-you only. */
  readonly status: ListStatusFilter
  readonly states: readonly OpenItemState[]
  readonly tiers?: readonly OpenItemTier[]
}

/**
 * The state/tier filter of one section read.
 * @param tab - active inbox section.
 * @returns the filter sent with the list request.
 */
export function inboxQueryForTab(tab: InboxTab): SectionQuery {
  switch (tab) {
    case 'needs-you':
      return { status: 'all', states: ['open', 'stale'] }
    case 'candidates':
      // Candidates are open/stale items with the candidate tier; the page's own
      // tab predicate still narrows to the tier after the read.
      return { status: 'all', states: ['open', 'stale'], tiers: ['candidate'] }
    case 'snoozed':
      return { status: 'all', states: ['snoozed'] }
    case 'resolved':
      // The register owns the Resolved content; the inbox read only keeps the
      // page title counts fresh, so it keeps the needs-you window.
      return { status: 'all', states: ['open', 'stale'] }
  }
}

/** What the Host can serve and how much to page. */
export interface InboxQueryOptions {
  /**
   * W1 capability: the Host applies `text` over the whole stored population.
   * Absent/false must leave both `text` and the legacy `search` off the request:
   * the client then searches only the loaded items and says so.
   */
  readonly canSearch?: boolean
  /** W1 capability: the Host honours `sort` deterministically. */
  readonly canSort?: boolean
  /**
   * The new-item watermark for `counts.newSinceLastVisit`. Inbox matching
   * ignores it, so it does not narrow the list.
   */
  readonly since?: number
  readonly limit?: number
  readonly cursor?: string
}

/**
 * The `list` query for the current page filters.
 *
 * The workspace lens, the new-since view and the section predicates are
 * client-local: they either narrow an already-loaded window (workspace,
 * new-since) or are expressed by `status`/`states`/`tiers`. Only the W1 fields
 * are capability-gated on the wire.
 * @param filters - current page filters.
 * @param options - host capabilities, watermark and paging.
 * @returns the request query.
 */
export function inboxQueryFor(
  filters: PageFilters,
  options: InboxQueryOptions = {},
): InboxQuery {
  const section = inboxQueryForTab(filters.tab)
  const search = filters.search.trim()
  return {
    status: section.status,
    states: section.states,
    ...(section.tiers === undefined ? {} : { tiers: section.tiers }),
    ...(filters.sessionId === undefined ? {} : { scope: { sessionId: filters.sessionId } }),
    // Capability-gated on purpose: an old Host ignores `text`, so sending it
    // would let the client show an honest-looking page while claiming a search
    // that never happened. Without the capability the page narrows locally and
    // its copy names the loaded scope.
    ...(options.canSearch === true && search !== '' ? { text: search } : {}),
    ...(options.canSort === true ? { sort: sortOf(filters) } : {}),
    ...(options.since === undefined || options.since <= 0 ? {} : { since: options.since }),
    ...(options.limit === undefined ? {} : { limit: options.limit }),
    ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
  }
}
