/**
 * One typed handoff object for every surface that sends the reader to another.
 *
 * The page, the in-session card, the sidebar panel and History all need to say
 * "show this record, in this session, in this section". Before Phase 2 each
 * surface built its own partial shape (a tab here, an item id there), which is
 * how a card could land the page on a section that cannot contain the item.
 * This module defines the complete intent once:
 *
 * - `section` — the section that can contain the record (always present);
 * - `sessionId` — optional scope, so a "View all" can keep the conversation;
 * - `itemId` — optional record to select once the target surface lands;
 * - `period` — optional register period when the target is History;
 * - plus the page's own view knobs (`sort`, `newSince`) so a deep link can carry
 *   the view it was opened from.
 *
 * It is data-layer only: it holds no store and performs no navigation. The
 * composition root turns it into store actions, and `filtersForHandoff` /
 * `registerFiltersForHandoff` keep that translation in one tested place.
 *
 * @module dsh-open-items/client/data/handoff
 */
import type { InboxSort, OpenItemRecord } from '../../shared/schema'
import type { InboxTab, PageFilters } from './page-store'
import {
  INITIAL_REGISTER_FILTERS,
  type RegisterFilters,
  type RegisterPeriod,
} from '../derive/register-view'

/** The sections a handoff can target (the page's current four). */
export type HandoffSection = InboxTab

/** Every section, for exhaustive copy and tests. */
export const HANDOFF_SECTIONS: readonly HandoffSection[] = [
  'needs-you',
  'candidates',
  'snoozed',
  'resolved',
]

/** One cross-surface navigation intent. */
export interface Handoff {
  /** Section that can contain the target (always present). */
  readonly section: HandoffSection
  /** Session to narrow the target surface to, when the handoff is scoped. */
  readonly sessionId?: string
  /** Record to select on arrival. */
  readonly itemId?: string
  /** History period, when the target is the register. */
  readonly period?: RegisterPeriod
  /** Page sort to carry, when the caller had an explicit one. */
  readonly sort?: InboxSort
  /** New-since watermark to carry, when the caller was in that view. */
  readonly newSince?: number
}

/** What the page store needs to apply a handoff (plus the record to select). */
export interface HandoffPagePatch {
  readonly filters: Partial<PageFilters>
  readonly itemId?: string
}

/** The section that contains one record. */
export function sectionForRecord(record: Pick<OpenItemRecord, 'state' | 'tier'>): HandoffSection {
  if (record.state === 'snoozed') return 'snoozed'
  // An answered-but-unacknowledged item shows in the register's in-flight band;
  // resolved/archived items are History records too.
  if (record.state === 'awaiting' || record.state === 'resolved' || record.state === 'archived') return 'resolved'
  if (record.tier === 'candidate') return 'candidates'
  return 'needs-you'
}

/**
 * Build the handoff for one record.
 * @param record - the durable record being pointed at.
 * @param overrides - explicit fields that win over the record's own values.
 * @returns the handoff, carrying item + session + section.
 */
export function handoffForRecord(
  record: Pick<OpenItemRecord, 'id' | 'state' | 'tier' | 'source'>,
  overrides: Partial<Handoff> = {},
): Handoff {
  return {
    section: overrides.section ?? sectionForRecord(record),
    sessionId: overrides.sessionId ?? record.source.sessionId,
    itemId: overrides.itemId ?? record.id,
    ...(overrides.period === undefined ? {} : { period: overrides.period }),
    ...(overrides.sort === undefined ? {} : { sort: overrides.sort }),
    ...(overrides.newSince === undefined ? {} : { newSince: overrides.newSince }),
  }
}

/**
 * Build a handoff into History (the register) with a preserved scope.
 * @param options - optional session, item and register period.
 * @returns a `resolved` handoff.
 */
export function handoffToRegister(options: {
  readonly sessionId?: string
  readonly itemId?: string
  readonly period?: RegisterPeriod
} = {}): Handoff {
  return {
    section: 'resolved',
    ...(options.sessionId === undefined ? {} : { sessionId: options.sessionId }),
    ...(options.itemId === undefined ? {} : { itemId: options.itemId }),
    ...(options.period === undefined ? {} : { period: options.period }),
  }
}

/**
 * The page filter patch one handoff means.
 *
 * `itemId` is not a filter: the caller applies the patch and then selects the
 * record (or uses {@link handoffPagePatch}).
 * @param handoff - the handoff to translate.
 * @returns the fields to merge into the page store's filters.
 */
export function filtersForHandoff(handoff: Handoff): Partial<PageFilters> {
  return {
    tab: handoff.section,
    ...(handoff.sessionId === undefined ? {} : { sessionId: handoff.sessionId }),
    ...(handoff.sort === undefined ? {} : { sort: handoff.sort }),
    ...(handoff.newSince === undefined ? {} : { newSince: handoff.newSince }),
  }
}

/**
 * The page store patch and selection one handoff means.
 * @param handoff - the handoff to translate.
 * @returns filters to merge and the item to select, when one was named.
 */
export function handoffPagePatch(handoff: Handoff): HandoffPagePatch {
  return {
    filters: filtersForHandoff(handoff),
    ...(handoff.itemId === undefined ? {} : { itemId: handoff.itemId }),
  }
}

/**
 * The register filter one handoff means, aligned with the page's vocabulary.
 *
 * A handoff without a session clears the previous session scope: the handoff is
 * the complete navigation intent, not a patch that leaves stale scope behind.
 * The period is kept when the handoff does not name one, so a plain "History"
 * click does not silently reset the reader's period.
 * @param handoff - the handoff to translate.
 * @param current - filters currently in the register store.
 * @returns the register filters to set.
 */
export function registerFiltersForHandoff(
  handoff: Handoff,
  current: RegisterFilters = INITIAL_REGISTER_FILTERS,
): RegisterFilters {
  return {
    ...current,
    ...(handoff.period === undefined ? {} : { period: handoff.period }),
    sessionId: handoff.sessionId,
  }
}

/**
 * The handoff a register filter and an optional selected row mean (History →
 * page or panel). Preserves the period and the per-session scope.
 * @param filters - current register filters.
 * @param itemId - optional register row to select.
 * @returns a `resolved` handoff.
 */
export function handoffFromRegister(
  filters: RegisterFilters,
  itemId?: string,
): Handoff {
  return {
    section: 'resolved',
    period: filters.period,
    ...(filters.sessionId === undefined ? {} : { sessionId: filters.sessionId }),
    ...(itemId === undefined ? {} : { itemId }),
  }
}
