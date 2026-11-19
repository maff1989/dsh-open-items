/**
 * Page view state of the inbox: tabs, grouping, the workspace lens, filters,
 * folds, selection and the list scroll offset.
 *
 * It lives outside React on purpose. The `main` page unmounts whenever the
 * reader opens a conversation, and the inbox spec requires the reader's filters,
 * grouping and scroll position to come back unchanged. One app-scoped store is
 * created in the plugin's `apply` and injected into the page registration, so
 * navigation away and back is not a reset. The default grouping is `none`: one
 * flat urgency-first Needs-you queue (D1), with Session/Workspace as options.
 *
 * Every mutation is a named action over an immutable snapshot; the store holds
 * no data and no transport state (that is `inbox-store.ts`).
 *
 * @module dsh-open-items/client/data/page-store
 */
import type { InboxSort, OpenItemKind } from '../../shared/schema'

/** The four sections of the page. */
export type InboxTab = 'needs-you' | 'candidates' | 'snoozed' | 'resolved'

/**
 * Grouping axis of the list.
 *
 * `none` is the D1 default: one flat Needs-you queue in the page's urgency order
 * (blocking, severity, longest waiting), not a container. Session and Workspace
 * stay reader choices; the store only records the choice.
 */
export type GroupBy = 'none' | 'session' | 'workspace'

/** The grouping the page starts with: no grouping, the flat urgency order (D1). */
export const DEFAULT_GROUP_BY: GroupBy = 'none'

/** Workspace facet sentinel: no workspace narrowing. */
export const ALL_WORKSPACES = 'all'
/** Workspace facet sentinel: items whose session has no workspace membership. */
export const UNGROUPED_WORKSPACE = 'ungrouped'

/**
 * Shortest deferral the Host's snooze route accepts. "Wake now" is a re-snooze
 * to just past this instant: the Host has no unsnooze endpoint (D7), and its
 * next read wakes the due item, so this is the closest honest wake available.
 */
export const WAKE_NOW_DELAY_MS = 250

/** Current filter combination of the page. */
export interface PageFilters {
  readonly tab: InboxTab
  readonly groupBy: GroupBy
  /** `ALL_WORKSPACES`, `UNGROUPED_WORKSPACE`, or a workspace id. */
  readonly workspace: string
  /** Case-insensitive substring over title, session title and workspace title. */
  readonly search: string
  /** Session narrowing (OD-12): set by the panel "View all" and session links. */
  readonly sessionId?: string
  /**
   * Explicit list ordering (W1). Absent keeps the shipped triage order
   * (`urgency`), so an old caller and a persisted view stay unchanged.
   */
  readonly sort?: InboxSort
  /**
   * The new-since view (D11): show only records first observed at or after this
   * epoch-ms watermark. The value is captured when the reader turns the view on
   * (the durable last-visit marker), so it keeps meaning after the marker
   * advances. Absent or 0 means the view is off.
   */
  readonly newSince?: number
}

/** Immutable page view snapshot. */
export interface PageState {
  readonly filters: PageFilters
  /** Folded disclosure keys: `workspace:<key>` / `session:<id>`. */
  readonly collapsed: ReadonlySet<string>
  /** Selected item id, or null. */
  readonly selectedId: string | null
  /** Candidates ticked for a bulk confirm (Candidates tab only). */
  readonly selection: ReadonlySet<string>
  /** Last remembered list scroll offset in pixels. */
  readonly scrollTop: number
}

/** Named actions over the page state. */
export interface PageStoreActions {
  setTab(tab: InboxTab): void
  /**
   * Set the grouping axis. `none` is the flat urgency queue (the default);
   * `session` and `workspace` are the reader's optional grouped views.
   */
  setGroupBy(groupBy: GroupBy): void
  /** Set the workspace facet: a workspace id, `all` or `ungrouped`. */
  setWorkspace(workspace: string): void
  setSearch(search: string): void
  /** Narrow the page to one Session, or clear the narrowing. */
  setSession(sessionId: string | undefined): void
  /**
   * Set the explicit list order. Passing `undefined` restores the shipped
   * triage order without persisting a default, so an untouched view keeps its
   * original filter shape.
   */
  setSort(sort: InboxSort | undefined): void
  /**
   * Turn the new-since view on with the watermark captured at the click, or off
   * with `undefined`.
   */
  setNewSince(since: number | undefined): void
  /** Replace the whole filter combination at once (used by lens arrivals). */
  setFilters(patch: Partial<PageFilters>): void
  toggleCollapsed(key: string): void
  select(itemId: string | null): void
  /** Tick/untick one row for a bulk action. */
  toggleSelected(itemId: string): void
  /** Drop one row from the bulk selection (it left the list). */
  untickSelected(itemId: string): void
  /** Clear the bulk selection. */
  clearSelection(): void
  /**
   * Replace the bulk selection with a set of row ids ("select all loaded",
   * "select visible", or a shift range).
   * @param itemIds - ids to select.
   */
  selectMany(itemIds: Iterable<string>): void
  /**
   * Drop ticks for candidates the list no longer shows.
   *
   * Called after every narrowing and snapshot refresh so the bulk bar can never
   * count a hidden row (the old `promoteSelected` silently filtered them out on
   * write). Returns how many ticks were dropped, so the page can say so instead
   * of losing them quietly.
   * @param visibleIds - ids the current section actually renders.
   * @returns the number of dropped ticks.
   */
  pruneSelection(visibleIds: Iterable<string>): number
  /** Remember the list scroll offset without notifying subscribers. */
  rememberScroll(scrollTop: number): void
  /** Explicit reset, used by tests and a future "clear view" control. */
  reset(): void
}

/** The injected page store: an observable read side plus named actions. */
export interface PageStore {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => PageState
  readonly actions: PageStoreActions
}

/**
 * Initial filters: Needs you as one flat urgency-first queue (D1), no workspace
 * narrowing. Grouping stays an optional view, never the default.
 */
export const INITIAL_FILTERS: PageFilters = {
  tab: 'needs-you',
  groupBy: DEFAULT_GROUP_BY,
  workspace: ALL_WORKSPACES,
  search: '',
}

/** The sort an absent filter means (the wire's default, not a persisted value). */
export const DEFAULT_INBOX_SORT: InboxSort = 'urgency'

/**
 * The effective list order of one filter combination.
 * @param filters - current page filters.
 * @returns the explicit sort, or the shipped default.
 */
export function sortOf(filters: PageFilters): InboxSort {
  return filters.sort ?? DEFAULT_INBOX_SORT
}

/**
 * Whether the new-since view is on for one filter combination.
 * @param filters - current page filters.
 * @returns true only for a positive watermark.
 */
export function isNewSinceView(filters: PageFilters): boolean {
  return filters.newSince !== undefined && filters.newSince > 0
}

/** Copy filters without the optional sort field, so "default" has one shape. */
function withoutSort(filters: PageFilters): PageFilters {
  const { sort: _sort, ...rest } = filters
  return rest
}

/** Copy filters without the optional new-since field. */
function withoutNewSince(filters: PageFilters): PageFilters {
  const { newSince: _newSince, ...rest } = filters
  return rest
}

/** Fold key of one workspace group. */
export function workspaceGroupKey(key: string): string {
  return `workspace:${key}`
}

/** Fold key of one session group. */
export function sessionGroupKey(sessionId: string): string {
  return `session:${sessionId}`
}

/**
 * Create one page store.
 * @param initial - optional initial filters (tests, deep links).
 * @param kinds - reserved for filter extensions; unused in the foundation.
 * @returns the store.
 */
export function createPageStore(initial: Partial<PageFilters> = {}): PageStore {
  let view: PageState = {
    filters: { ...INITIAL_FILTERS, ...initial },
    collapsed: new Set<string>(),
    selectedId: null,
    selection: new Set<string>(),
    scrollTop: 0,
  }
  const listeners = new Set<() => void>()

  const publish = (next: PageState): void => {
    if (next === view) return
    view = next
    for (const listener of [...listeners]) listener()
  }

  const setFilters = (patch: Partial<PageFilters>): void => {
    publish({ ...view, filters: { ...view.filters, ...patch } })
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => view,
    actions: {
      setTab(tab) {
        if (tab === view.filters.tab) return
        // Changing section keeps the workspace lens (the same axis still
        // applies) but drops the selection: the item may not be in the new tab.
        // A section change drops both the item selection and any bulk ticks.
        publish({ ...view, filters: { ...view.filters, tab }, selectedId: null, selection: new Set<string>() })
      },
      setGroupBy(groupBy) {
        if (groupBy === view.filters.groupBy) return
        publish({ ...view, filters: { ...view.filters, groupBy } })
      },
      setWorkspace(workspace) {
        if (workspace === view.filters.workspace) return
        publish({ ...view, filters: { ...view.filters, workspace }, selectedId: null })
      },
      setSearch(search) {
        if (search === view.filters.search) return
        publish({ ...view, filters: { ...view.filters, search } })
      },
      setSession(sessionId) {
        if (sessionId === view.filters.sessionId) return
        publish({ ...view, filters: { ...view.filters, sessionId }, selectedId: null })
      },
      setSort(sort) {
        if (sort === view.filters.sort) return
        const filters = sort === undefined
          ? withoutSort(view.filters)
          : { ...withoutSort(view.filters), sort }
        publish({ ...view, filters })
      },
      setNewSince(since) {
        const next = since === undefined || since <= 0 ? undefined : since
        if (next === view.filters.newSince) return
        const filters = next === undefined
          ? withoutNewSince(view.filters)
          : { ...withoutNewSince(view.filters), newSince: next }
        // A new-since view hides almost every row, so the open item may no
        // longer be visible: clear it rather than leave the detail pane on a
        // record the list no longer shows.
        publish({ ...view, filters, selectedId: null })
      },
      setFilters,
      toggleCollapsed(key) {
        const collapsed = new Set(view.collapsed)
        if (collapsed.has(key)) collapsed.delete(key)
        else collapsed.add(key)
        publish({ ...view, collapsed })
      },
      toggleSelected(itemId) {
        const selection = new Set(view.selection)
        if (selection.has(itemId)) selection.delete(itemId)
        else selection.add(itemId)
        publish({ ...view, selection })
      },
      untickSelected(itemId) {
        if (!view.selection.has(itemId)) return
        const selection = new Set(view.selection)
        selection.delete(itemId)
        publish({ ...view, selection })
      },
      clearSelection() {
        if (view.selection.size === 0) return
        publish({ ...view, selection: new Set<string>() })
      },
      selectMany(itemIds) {
        const selection = new Set(itemIds)
        if (selection.size === view.selection.size
          && [...selection].every(id => view.selection.has(id))) return
        publish({ ...view, selection })
      },
      pruneSelection(visibleIds) {
        if (view.selection.size === 0) return 0
        const visible = new Set(visibleIds)
        let removed = 0
        const selection = new Set<string>()
        for (const id of view.selection) {
          if (visible.has(id)) selection.add(id)
          else removed += 1
        }
        if (removed === 0) return 0
        publish({ ...view, selection })
        return removed
      },
      select(itemId) {
        // Re-selecting the open item closes it again: on the medium layout the
        // inline detail has no visible Back control, so the row itself must be
        // the toggle (the same click also restores the wide detail's resting
        // state). Selecting another item replaces the selection.
        if (itemId === view.selectedId) {
          publish({ ...view, selectedId: null })
          return
        }
        publish({ ...view, selectedId: itemId })
      },
      rememberScroll(scrollTop) {
        // Deliberately silent: preserving the position must not re-render the
        // list while the reader scrolls.
        view = { ...view, scrollTop }
      },
      reset() {
        publish({
          filters: { ...INITIAL_FILTERS },
          collapsed: new Set<string>(),
          selectedId: null,
          selection: new Set<string>(),
          scrollTop: 0,
        })
      },
    },
  }
}

/** Kind narrowing is reserved for the filter bar; typed here so callers agree. */
export type KindFilter = readonly OpenItemKind[] | undefined
