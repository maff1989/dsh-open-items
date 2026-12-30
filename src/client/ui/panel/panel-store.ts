/**
 * The session-scoped read store behind the right-panel tab.
 *
 * One store per panel instance (therefore per session: the sidebar mints a tab
 * body only for the session it belongs to). It reads with the inbox list route
 * narrowed by `scope.sessionId`, so the panel can only ever list its own
 * session's items:
 *
 * - one `list` with `status: 'all'`, carrying this session's open, stale,
 *   awaiting, snoozed and candidate rows;
 * - the panel drops tombstones and any row whose source names another session.
 *
 * There is no register read and no global count probe: the panel shows no
 * History and no cross-session population. The page owns both.
 *
 * Reads are single-flight with a short freshness window. A failed read keeps the
 * last good rows, so a restored panel degrades to "stale cards + notice" instead
 * of a false empty state. Writes never live here: a card uses the shared settle
 * controller and the root's dismiss/snooze seams, then asks this store to
 * re-read.
 *
 * @module dsh-open-items/client/ui/panel/panel-store
 */
import type { OpenItemRecord } from '../../../shared/schema'
import { OpenItemsRpcError, type InboxTransport } from '../../data/transport'

/** Load lifecycle of the panel. */
export type PanelStatus = 'idle' | 'loading' | 'ready' | 'error'

/** Everything the panel renders. */
export interface PanelState {
  readonly status: PanelStatus
  /** This session's stored items, in the order the Host returned them. */
  readonly items: readonly OpenItemRecord[]
  readonly error: string | undefined
  /** True when the last failure was a carrier fault rather than a Host refusal. */
  readonly offline: boolean
  /** Epoch ms of the last successful read; 0 before the first one. */
  readonly lastReadAt: number
  readonly refreshing: boolean
  /** True once a read has landed: the difference between cold and empty. */
  readonly loaded: boolean
}

/** Options one panel store needs. */
export interface PanelStoreOptions {
  /** Session this panel belongs to; every read is narrowed to it. */
  readonly sessionId: string
  /** Injected clock (tests). */
  readonly now?: () => number
}

/** The store face injected into the panel body. */
export interface PanelStore {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => PanelState
  /**
   * Read this session's list.
   * @param force - ignore the freshness window and supersede an in-flight read.
   * @returns completion; never rejects.
   */
  refresh(force?: boolean): Promise<void>
  /** Drop listeners and abort an in-flight read. */
  dispose(): void
}

/** How long a successful read satisfies a non-forced refresh. */
const FRESHNESS_MS = 2_000

/** Whether a thrown value is a transient carrier fault worth showing as offline. */
function isTransportFailure(error: unknown): boolean {
  return error instanceof OpenItemsRpcError && error.code === 'transport'
}

/**
 * Create one panel store.
 * @param transport - typed route transport.
 * @param options - session scope and clock.
 * @returns the store.
 */
export function createPanelStore(transport: InboxTransport, options: PanelStoreOptions): PanelStore {
  const now = options.now ?? Date.now

  let state: PanelState = {
    status: 'idle',
    items: [],
    error: undefined,
    offline: false,
    lastReadAt: 0,
    refreshing: false,
    loaded: false,
  }
  const listeners = new Set<() => void>()
  let inflight: Promise<void> | undefined
  let abort: AbortController | undefined

  const publish = (patch: Partial<PanelState>): void => {
    const next: PanelState = { ...state, ...patch }
    state = next
    for (const listener of [...listeners]) listener()
  }

  const read = async (): Promise<void> => {
    const controller = new AbortController()
    abort = controller
    publish(state.loaded ? { refreshing: true, status: 'ready' } : { status: 'loading', refreshing: false })
    try {
      const scope = { sessionId: options.sessionId }
      const list = await transport.list(
        { query: { scope, status: 'all', limit: 200 } },
        controller.signal,
      )
      if (controller.signal.aborted) return
      // Defensive scope: the Host narrows by `scope.sessionId`, and the panel
      // refuses anything else anyway — it can never render another session's row.
      const items = list.snapshot.items.filter(record => record.deletedAt === undefined
        && record.source.sessionId === options.sessionId)
      publish({
        status: 'ready',
        items,
        error: undefined,
        offline: false,
        lastReadAt: now(),
        refreshing: false,
        loaded: true,
      })
    } catch (error) {
      if (controller.signal.aborted) {
        publish({ refreshing: false })
        return
      }
      publish({
        status: state.loaded ? 'ready' : 'error',
        error: error instanceof Error ? error.message : String(error),
        offline: isTransportFailure(error),
        refreshing: false,
      })
    } finally {
      if (abort === controller) abort = undefined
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
    async refresh(force = false) {
      if (inflight !== undefined) {
        if (!force) return inflight
        abort?.abort()
        await inflight.catch(() => undefined)
      }
      if (!force && state.loaded && now() - state.lastReadAt < FRESHNESS_MS) return
      inflight = read()
      try {
        await inflight
      } finally {
        inflight = undefined
      }
    },
    dispose() {
      abort?.abort()
      listeners.clear()
    },
  }
}
