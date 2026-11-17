/**
 * App-scoped register store: the Resolved tab's data, filters and write path.
 *
 * One store serves the tab, the resolved detail and the export dialog, so the
 * header counts, the list and the export always describe the same filter. It
 * owns no view state (selection is the only exception, because the detail pane
 * lives in the page shell) and it never mutates Host state except through the
 * typed transport.
 *
 * Reads:
 * - every loaded page of the current period/source/kind/search/session filter
 *   (a background refresh re-reads the pages the reader already loaded);
 * - the in-flight band (`status: 'awaiting'`), fetched separately because the
 *   Host register page takes one status per query;
 * - the archive count matching the same source/kind/search/session filters, so
 *   the header states archive truth and the export preview can offer a real
 *   active + archive union.
 *
 * Writes: `reopen` (DESIGN §7.4.3), delete-forever (OD-06) when the Host route
 * is injected, and local download of one generated file.
 *
 * Filters are applied twice: server-side through `registerQueryOf` (so paging
 * and totals are right) and client-side through `selectRegisterItems` (so a
 * page being slow, or a query field the Host does not know yet, cannot make the
 * list disagree with its header).
 *
 * @module dsh-open-items/client/data/register-store
 */
import type { InboxQuery, OpenItemRecord } from '../../shared/schema'
import { STORE_SCHEMA_VERSION } from '../../shared/schema'
import { LIMITS, type DeleteValue, type RegisterValue, type ReopenValue } from '../../shared/protocol'
import type { ExportOptions } from '../../shared/export'
import type { DownloadResult } from '../export/download'
import {
  dayHeadingOf,
  exportSummaryOf,
  groupRegisterByDay,
  inFlightOf,
  inFlightQueryOf,
  matchesRegisterFilters,
  registerHeaderFacts,
  registerQueryOf,
  archivedCountQueryOf,
  archivedUnionQueryOf,
  selectRegisterItems,
  sortRegisterItems,
  INITIAL_REGISTER_FILTERS,
  type RegisterDayGroup,
  type RegisterHeaderFacts,
  type RegisterExportSummary,
  type RegisterFilters,
} from '../derive/register-view'
import { downloadExport } from '../export/download'
import { isExportable } from '../../shared/export'

/** Load lifecycle of the register page. */
export type RegisterStatus = 'idle' | 'loading' | 'ready' | 'error'

/** A localized-by-the-component outcome notice; the store holds codes, not prose. */
export type RegisterNotice =
  | { readonly tone: 'ok'; readonly code: 'reopened' | 'deleted' | 'exported'; readonly filename?: string; readonly byteLength?: number }
  | { readonly tone: 'error'; readonly code: 'reopen-failed' | 'delete-failed' | 'export-failed' | 'unavailable'; readonly message: string }

/** Everything the register surfaces observe. */
export interface RegisterState {
  readonly status: RegisterStatus
  readonly filters: RegisterFilters
  /** Rows for the current filter (server page, client-mirrored). */
  readonly items: readonly OpenItemRecord[]
  /** Answers waiting on the session (UI.md §4.6 in-flight band). */
  readonly inFlight: readonly OpenItemRecord[]
  /** Server total matching the current filter (before paging). */
  readonly total: number
  /** Archived resolutions matching the current filter (all periods). */
  readonly archived: number
  /** The Host pruned older rows: the register is not complete. */
  readonly earlierRecordsPruned: boolean
  /** Cursor of the next register page, if any. */
  readonly nextCursor?: string
  /** True while a further page is loading. */
  readonly loadingMore: boolean
  readonly error?: string
  /** True when the last failure was a carrier fault rather than a Host refusal. */
  readonly offline: boolean
  readonly lastReadAt: number
  /** Selected register row (the detail pane lives in the page shell). */
  readonly selectedId: string | null
  /** Item currently being reopened (CAS write in flight). */
  readonly busyId?: string
  /** True while an export is being generated/downloaded. */
  readonly exporting: boolean
  readonly notice?: RegisterNotice
}

/** The seams the store consumes; all injectable so tests need no network. */
export interface RegisterStoreDeps {
  /** `register` endpoint; absent when the Host route has not landed yet. */
  readonly register?: (query: InboxQuery, signal?: AbortSignal) => Promise<RegisterValue>
  /** `reopen` endpoint. */
  readonly reopen?: (itemId: string, expectedVersion: number) => Promise<ReopenValue | OpenItemRecord>
  /** `delete` endpoint (OD-06): tombstone one record after an explicit confirmation. */
  readonly deleteRecord?: (itemId: string, expectedVersion: number) => Promise<DeleteValue>
  /** Download wrapper; defaults to the real browser download. */
  readonly download?: (records: readonly OpenItemRecord[], options: ExportOptions) => DownloadResult
  /** Clock injection for deterministic periods and `generatedAt`. */
  readonly now?: () => number
  /** Plugin version stamped into export headers. */
  readonly pluginVersion?: string
  /** Store schema version stamped into export headers. */
  readonly schemaVersion?: number
}

/** A page of register rows, in the shape the UI renders. */
export interface RegisterPageView {
  readonly items: readonly OpenItemRecord[]
  readonly inFlight: readonly OpenItemRecord[]
  readonly header: RegisterHeaderFacts
  readonly nextCursor?: string
}

/** Result of collecting the whole filtered register for export. */
export type RegisterExportData =
  | { readonly ok: true; readonly records: readonly OpenItemRecord[]; readonly inFlight: number; readonly summary: RegisterExportSummary }
  | { readonly ok: false; readonly error: string }

/** Exact populations an export preview is computed from (H3). */
export type RegisterExportPreview =
  | { readonly ok: true; readonly active: number; readonly archived: number; readonly inFlight: number }
  | { readonly ok: false; readonly error: string }

/** Download outcome the dialog renders. */
export type RegisterDownloadResult =
  | { readonly ok: true; readonly filename: string; readonly byteLength: number }
  | { readonly ok: false; readonly error: string }

/** The register store face injected into the page. */
export interface RegisterStore {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => RegisterState
  /** Plugin version and schema version for export headers. */
  readonly pluginVersion: string
  readonly schemaVersion: number
  /** Current wall clock from the injected clock (export `generatedAt`). */
  now(): number
  readonly actions: {
    /** Merge filters, clear the selection and reload. */
    setFilters(patch: Partial<RegisterFilters>): void
    /**
     * Merge only the per-session scope, keeping a selection a handoff just made.
     * The page and the panel own the session chip, so History's scope is
     * always their scope (PHASE-7 H1/H2).
     */
    setSessionScope(sessionId: string | undefined): void
    /** Clear every filter except the tab-owned period default. */
    clearFilters(): void
    select(itemId: string | null): void
    /** Read the current filter (every loaded page + band + archive count). */
    refresh(): Promise<void>
    /** Append the next page of the current filter. */
    loadMore(): Promise<void>
    /** Reopen one settled item; a refusal is a typed notice, never a throw. */
    reopen(itemId: string): Promise<void>
    /** Delete one record forever (confirmed by the caller); resolves true on success. */
    delete(itemId: string, expectedVersion: number): Promise<boolean>
    /** Count exactly what the current filter would export, archive split out. */
    previewExport(): Promise<RegisterExportPreview>
    /** Collect every filtered record for a complete export. */
    collectForExport(includeArchive: boolean): Promise<RegisterExportData>
    /** Collect and download one export; failure is a notice, never a throw. */
    downloadArchive(options: ExportOptions): Promise<RegisterDownloadResult>
    /** Dismiss the current notice. */
    dismissNotice(): void
  }
}

/** Register page size: the Host's maximum page, so a typical store is one read. */
const PAGE_SIZE = LIMITS.listPageMax

/** Hard bound on pages collected for export (the store's resolution cap). */
const MAX_EXPORT_PAGES = Math.ceil(LIMITS.maxResolvedRecords / PAGE_SIZE)

/** Whether a thrown value is a transient carrier fault worth showing as offline. */
function isTransportError(error: unknown): boolean {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && (error as { code?: unknown }).code === 'transport'
}

/** Stable one-line description of a thrown value. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Create one register store.
 * @param deps - transport/seam injection.
 * @returns the store.
 */
export function createRegisterStore(deps: RegisterStoreDeps = {}): RegisterStore {
  const now = deps.now ?? Date.now
  let state: RegisterState = {
    status: 'idle',
    filters: INITIAL_REGISTER_FILTERS,
    items: [],
    inFlight: [],
    total: 0,
    archived: 0,
    earlierRecordsPruned: false,
    loadingMore: false,
    offline: false,
    lastReadAt: 0,
    selectedId: null,
    exporting: false,
  }
  const listeners = new Set<() => void>()
  let generation = 0
  /**
   * Pages currently loaded for this filter. A background refresh re-reads
   * exactly this many, so paging survives it even when the Host page is smaller
   * than the requested limit (PHASE-7 H2).
   */
  let loadedPages = 1

  const publish = (patch: Partial<RegisterState>): void => {
    state = { ...state, ...patch }
    for (const listener of [...listeners]) listener()
  }

  /**
   * The row that should be selected after `itemId` leaves the register: its
   * neighbour in render order, or null when it was the last one. Keeping a
   * selection (instead of clearing it) means a History click never lands on a
   * blank pane while the tab still has rows (H6).
   */
  const selectionAfter = (itemId: string): string | null => {
    const rows = [...state.items, ...state.inFlight]
    const index = rows.findIndex(record => record.id === itemId)
    if (index === -1) return state.selectedId
    const remaining = rows.filter(record => record.id !== itemId)
    return remaining[Math.min(Math.max(index, 0), Math.max(remaining.length - 1, 0))]?.id ?? null
  }

  const readPage = async (
    query: InboxQuery,
  ): Promise<RegisterValue> => {
    if (deps.register === undefined) {
      throw new Error('register-unavailable')
    }
    return deps.register(query)
  }

  const archivedCount = async (filters: RegisterFilters): Promise<number> => {
    const page = await readPage(archivedCountQueryOf(filters))
    return page.total
  }

  /**
   * Read every page of one query, bounded by the register's resolution cap.
   * Used by the export preview and the collector, so both see the same
   * population and the preview cannot promise a count the file does not write.
   * @param queryOf - builds the page query from paging extras.
   * @returns the collected rows, the server total and the completeness flag.
   */
  const readAll = async (
    queryOf: (extra: Pick<InboxQuery, 'cursor' | 'limit'>) => InboxQuery,
  ): Promise<{ records: OpenItemRecord[]; total: number; pruned: boolean }> => {
    const collected: OpenItemRecord[] = []
    let cursor: string | undefined
    let total = 0
    let pruned = false
    for (let page = 0; page < MAX_EXPORT_PAGES; page += 1) {
      const extra: Pick<InboxQuery, 'cursor' | 'limit'> = {
        limit: PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor }),
      }
      const value = await readPage(queryOf(extra))
      collected.push(...value.items)
      total = value.total
      pruned = pruned || value.earlierRecordsPruned
      if (value.nextCursor === undefined) return { records: collected, total, pruned }
      cursor = value.nextCursor
    }
    // A still-open cursor after the hard page bound means the read cannot be
    // complete; say so instead of exporting a silent subset.
    return { records: collected, total, pruned: true }
  }

  const refresh = async (): Promise<void> => {
    const token = ++generation
    const filters = state.filters
    publish({
      status: state.items.length === 0 ? 'loading' : 'ready',
      error: undefined,
    })
    try {
      const current = now()
      // A background refresh re-reads every page that was already loaded: a
      // refresh must never silently drop rows the reader paged in, and a
      // still-present selection survives (PHASE-7 H2).
      const [first, band, archived] = await Promise.all([
        readPage(registerQueryOf(filters, current, { limit: PAGE_SIZE })),
        readPage(inFlightQueryOf(filters)),
        archivedCount(filters),
      ])
      let pages: OpenItemRecord[] = [...first.items]
      let mainTotal = first.total
      let mainNext = first.nextCursor
      let pruned = first.earlierRecordsPruned
      let cursor = mainNext
      for (let page = 1; page < Math.max(1, loadedPages); page += 1) {
        if (cursor === undefined) break
        const value = await readPage(registerQueryOf(filters, current, { limit: PAGE_SIZE, cursor }))
        pages = pages.concat(value.items)
        mainTotal = value.total
        mainNext = value.nextCursor
        pruned = pruned || value.earlierRecordsPruned
        cursor = mainNext
      }
      if (token !== generation) return
      const items = selectRegisterItems(pages, filters, current)
      const inFlight = inFlightOf(band.items, filters)
      const header = registerHeaderFacts(mainTotal, inFlight, archived, pruned)
      publish({
        status: 'ready',
        filters,
        items,
        inFlight,
        total: header.resolved,
        archived: header.archived,
        earlierRecordsPruned: header.earlierRecordsPruned,
        nextCursor: mainNext,
        loadingMore: false,
        error: undefined,
        offline: false,
        lastReadAt: current,
        // A record in the in-flight band is still selectable: resolved-tab
        // handoffs for answered-but-unacknowledged items land there.
        ...(state.selectedId !== null
          && !items.some(item => item.id === state.selectedId)
          && !inFlight.some(item => item.id === state.selectedId)
          ? { selectedId: null }
          : {}),
      })
    } catch (error) {
      if (token !== generation) return
      publish({
        status: state.items.length === 0 ? 'error' : 'ready',
        loadingMore: false,
        error: describe(error),
        offline: isTransportError(error),
      })
    }
  }

  /**
   * Count exactly what an export of the current filter would write: the active
   * matches, the archive matches and the answers still waiting on a session.
   * The dialog renders this preview; the collector reads the same populations.
   * @returns the counts, or the read failure.
   */
  const previewExport = async (): Promise<RegisterExportPreview> => {
    const filters = state.filters
    const current = now()
    try {
      // The band is read too: the dialog must not claim a waiting count from a
      // stale snapshot, and in-flight answers are never exportable.
      const [main, band] = await Promise.all([
        readAll(extra => registerQueryOf(filters, current, extra)),
        readPage(inFlightQueryOf(filters)),
      ])
      // Mirror the same client-side filter the collector applies, so a Host
      // that ignores a query field cannot make the preview over-count.
      const activeExportable = selectRegisterItems(main.records, filters, current).filter(isExportable).length
      const inFlight = inFlightOf(band.items, filters).length
      if (filters.period === 'archive') {
        // The archive period's main read *is* the archive; there is no second
        // population to union with.
        return { ok: true, active: 0, archived: activeExportable, inFlight }
      }
      const archive = await readAll(extra => archivedUnionQueryOf(filters, extra))
      return {
        ok: true,
        active: activeExportable,
        archived: archive.records
          .filter(record => matchesRegisterFilters(record, { ...filters, period: 'archive' }, current))
          .filter(isExportable).length,
        inFlight,
      }
    } catch (error) {
      return { ok: false, error: describe(error) }
    }
  }

  /**
   * Collect the records one export request covers.
   *
   * The active filter is always read in full. When the archive option is on,
   * the archive matches for the same source/kind/session/search are added — a
   * real union, not a second filter and not a fixed 365-day window. The
   * generator still decides whether archived rows are written.
   * @param includeArchive - whether the archive option is on.
   * @returns the records, the in-flight count and the summary, or the failure.
   */
  const collectForExport = async (includeArchive: boolean): Promise<RegisterExportData> => {
    const filters = state.filters
    const current = now()
    try {
      const main = await readAll(extra => registerQueryOf(filters, current, extra))
      const archive = includeArchive && filters.period !== 'archive'
        ? await readAll(extra => archivedUnionQueryOf(filters, extra))
        : { records: [], total: 0, pruned: false }
      const activeRows = selectRegisterItems(main.records, filters, current)
      const archiveRows = archive.records.filter(record =>
        matchesRegisterFilters(record, { ...filters, period: 'archive' }, current))
      const seen = new Set<string>()
      const records: OpenItemRecord[] = []
      for (const record of sortRegisterItems([...activeRows, ...archiveRows])) {
        if (seen.has(record.id)) continue
        seen.add(record.id)
        records.push(record)
      }
      const inFlight = inFlightOf(state.inFlight, filters)
      return {
        ok: true,
        records,
        inFlight: inFlight.length,
        summary: exportSummaryOf(records, inFlight, main.pruned || archive.pruned),
      }
    } catch (error) {
      return { ok: false, error: describe(error) }
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => state,
    pluginVersion: deps.pluginVersion ?? 'unknown',
    schemaVersion: deps.schemaVersion ?? STORE_SCHEMA_VERSION,
    now,
    actions: {
      setFilters(patch) {
        const filters: RegisterFilters = { ...state.filters, ...patch }
        loadedPages = 1
        // Rows and filter labels change in one commit: a new filter must never
        // sit beside the previous filter's rows (H2).
        publish({
          filters,
          items: [],
          inFlight: [],
          total: 0,
          nextCursor: undefined,
          loadingMore: false,
          status: 'loading',
          error: undefined,
          selectedId: null,
          notice: undefined,
        })
        void refresh()
      },
      setSessionScope(sessionId) {
        if (state.filters.sessionId === sessionId) return
        loadedPages = 1
        const filters: RegisterFilters = { ...state.filters, sessionId }
        // Keep the selection: a handoff selects the record *and* narrows the
        // scope in the same navigation, so clearing here would blank the pane.
        publish({
          filters,
          items: [],
          inFlight: [],
          total: 0,
          nextCursor: undefined,
          loadingMore: false,
          status: 'loading',
          error: undefined,
          notice: undefined,
        })
        void refresh()
      },
      clearFilters() {
        loadedPages = 1
        const filters: RegisterFilters = { ...INITIAL_REGISTER_FILTERS }
        publish({
          filters,
          items: [],
          inFlight: [],
          total: 0,
          nextCursor: undefined,
          loadingMore: false,
          status: 'loading',
          error: undefined,
          selectedId: null,
          notice: undefined,
        })
        void refresh()
      },
      select(itemId) {
        if (itemId === state.selectedId) return
        publish({ selectedId: itemId })
      },
      refresh,
      async loadMore() {
        const cursor = state.nextCursor
        if (cursor === undefined || state.loadingMore) return
        const token = generation
        publish({ loadingMore: true })
        try {
          const value = await readPage(registerQueryOf(state.filters, now(), { limit: PAGE_SIZE, cursor }))
          // A refresh or filter change since this read started owns the list now.
          if (token !== generation) return
          const current = now()
          const merged = selectRegisterItems([...state.items, ...value.items], state.filters, current)
          loadedPages += 1
          publish({
            items: merged,
            nextCursor: value.nextCursor,
            loadingMore: false,
          })
        } catch (error) {
          publish({ loadingMore: false, error: describe(error), offline: isTransportError(error) })
        }
      },
      async reopen(itemId) {
        const record = state.items.find(candidate => candidate.id === itemId)
          ?? state.inFlight.find(candidate => candidate.id === itemId)
        if (record === undefined) return
        if (deps.reopen === undefined) {
          publish({ notice: { tone: 'error', code: 'unavailable', message: 'reopen-unavailable' } })
          return
        }
        publish({ busyId: itemId, notice: undefined })
        try {
          await deps.reopen(itemId, record.version)
          publish({
            busyId: undefined,
            selectedId: state.selectedId === itemId ? selectionAfter(itemId) : state.selectedId,
            items: state.items.filter(item => item.id !== itemId),
            inFlight: state.inFlight.filter(item => item.id !== itemId),
            total: Math.max(0, state.total - 1),
            notice: { tone: 'ok', code: 'reopened' },
          })
          // Reconcile with the Host: the reopened item now belongs to Needs you.
          void refresh()
        } catch (error) {
          publish({
            busyId: undefined,
            notice: { tone: 'error', code: 'reopen-failed', message: describe(error) },
          })
        }
      },
      async delete(itemId, expectedVersion) {
        if (deps.deleteRecord === undefined) {
          publish({ notice: { tone: 'error', code: 'unavailable', message: 'delete-unavailable' } })
          return false
        }
        publish({ busyId: itemId, notice: undefined })
        try {
          await deps.deleteRecord(itemId, expectedVersion)
          publish({
            busyId: undefined,
            selectedId: state.selectedId === itemId ? selectionAfter(itemId) : state.selectedId,
            items: state.items.filter(item => item.id !== itemId),
            inFlight: state.inFlight.filter(item => item.id !== itemId),
            total: Math.max(0, state.total - 1),
            notice: { tone: 'ok', code: 'deleted' },
          })
          // Reconcile with the Host: the tombstone must leave every surface.
          void refresh()
          return true
        } catch (error) {
          publish({
            busyId: undefined,
            notice: { tone: 'error', code: 'delete-failed', message: describe(error) },
          })
          return false
        }
      },
      previewExport,
      collectForExport,
      async downloadArchive(options) {
        publish({ exporting: true, notice: undefined })
        const collected = await collectForExport(options.includeArchive)
        if (!collected.ok) {
          publish({ exporting: false, notice: { tone: 'error', code: 'export-failed', message: collected.error } })
          return { ok: false, error: collected.error }
        }
        const download = deps.download ?? downloadExport
        let result: DownloadResult
        try {
          result = download(collected.records, options)
        } catch (error) {
          result = { ok: false, error: describe(error) }
        }
        if (!result.ok) {
          publish({ exporting: false, notice: { tone: 'error', code: 'export-failed', message: result.error } })
          return { ok: false, error: result.error }
        }
        publish({
          exporting: false,
          notice: { tone: 'ok', code: 'exported', filename: result.filename, byteLength: result.byteLength },
        })
        return { ok: true, filename: result.filename, byteLength: result.byteLength }
      },
      dismissNotice() {
        if (state.notice === undefined) return
        publish({ notice: undefined })
      },
    },
  }
}

/** Rows of one page grouped by day, with their headings resolved to copy keys. */
export function pageGroups(
  items: readonly OpenItemRecord[],
  now: number,
): readonly { readonly group: RegisterDayGroup; readonly heading: 'today' | 'yesterday' | 'date' }[] {
  return groupRegisterByDay(items).map(group => ({
    group,
    heading: dayHeadingOf(group.start, now),
  }))
}

/** Sorted in-flight rows (band order). */
export function sortedInFlight(records: readonly OpenItemRecord[]): readonly OpenItemRecord[] {
  return sortRegisterItems(records)
}
