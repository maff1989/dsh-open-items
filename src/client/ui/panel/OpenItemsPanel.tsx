/**
 * The session-scoped right-panel tab body: this chat's Open items *digest*.
 *
 * Session scope is structural, not a selection read: the right sidebar mints
 * this body per session and hands it that session's standard props, so there is
 * no "current session" lookup anywhere in this file and a record from another
 * session can never render. Switching chats unmounts it.
 *
 * The digest is not a second page. It states the two counts that matter
 * ("N open in this chat · M open across all sessions"), one **Needs you** band
 * of shared `QueueRow`s, the **Waiting on the agent** band, a **Review**
 * hand-off row (the page owns the confirm decisions), and a collapsed
 * **History here** disclosure. There is no search and no parallel
 * All/Needs-you/Waiting filter model; only a Show-more cap on the two bands.
 *
 * Answering is inline and only for plugin-owned records (raised by
 * `open_items`): the shared `AnswerForm` through this panel's own reply store,
 * with the explicit wake confirmation. A live harness ask is hand-off only —
 * one action reveals its card when this build has the seam, else it opens the
 * page path, and a line of words says which. Every hand-off carries the session
 * scope so the page lands on a section that can contain the target.
 *
 * Freshness: a read on mount only when visible (a restored panel is cold —
 * skeleton, never a false empty), a read when `tab.visible` turns true, window
 * focus, `connection/reset`, the tab's own Refresh command, and after every
 * write. Nothing polls while hidden.
 *
 * Layout contract of the seat: the tab body is a fixed, clipped box, so the root
 * fills it (`height:100%`) and the body element owns the scroll.
 *
 * @module dsh-open-items/client/ui/panel/OpenItemsPanel
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  Button,
  DisclosureRow,
  IconCheckCircleOutlineRegular,
  IconRefreshOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

import type { OpenItemRecord, ReplyPayload } from '../../../shared/schema'
import type { InboxTransport } from '../../data/transport'
import { EMPTY_ANSWER_SIGNAL_STATE, type AnswerSignalStore } from '../../data/answer-signal'
import type { OpenItemsNamespace } from '../../locales'
import { relativeLabel, type PageTranslate } from '../../format'
import { inboxTabFor, type OpenInboxOptions } from '../handoff'
import { KIND_META } from '../kind'
import { toPlainText } from '../prose-text'
import {
  LiveStatus,
  StatePanel,
  useAnnouncer,
  type StatePanelVariant,
} from '../components'
import { createPanelStore, type PanelOutcome, type PanelState } from './panel-store'
import { PanelRow } from './PanelRow'
import {
  PANEL_ROW_LIMIT,
  PANEL_ROW_STEP,
  derivePanelDigest,
  panelControlOf,
  choiceModelOf,
} from './derive'
import type { HandoffResult, RevealResult } from './reveal'

/** What the registration injects into the panel body. */
export interface OpenItemsPanelInjected {
  /** Typed route transport (the panel never touches `fetch` itself). */
  readonly transport: InboxTransport
  /** Opt-in visible-surface poll interval in ms (0 disables; the default). */
  readonly pollMs: number
  /** Navigate to the page, focused on one item and its containing section. */
  readonly openInbox: (options?: OpenInboxOptions) => void
  /**
   * App-scoped answer signal (H10). The panel publishes what it answers and
   * disarms a row another surface settled. Optional so a composition or a
   * component test without the signal still renders.
   */
  readonly answerSignal?: AnswerSignalStore
  /** Subscribe to the carrier's reconnect event. */
  readonly onConnectionReset: (listener: () => void) => () => void
  /** Focus a tool-raised item's transcript row. */
  readonly reveal: (item: OpenItemRecord) => RevealResult
  /** Hand a live shipped ask back to the surface that owns it. */
  readonly handoff: (item: OpenItemRecord) => HandoffResult
  /** Whether the shipped question card has a reveal seam in this build. */
  readonly canRevealAsk: boolean
  /** Clock override (tests pin the freshness window). */
  readonly clock?: () => number
}

/** Props the renderer assembles for the tab body registration. */
export type OpenItemsPanelProps =
  PropsRuntime<'sidebar.right.pane.tab'>
  & PropsLocale<OpenItemsNamespace>
  & InjectFace<OpenItemsPanelInjected>

/** How often relative labels re-render. */
const CLOCK_TICK_MS = 60_000

/** Empty subscription for a composition (or a test) without the answer signal. */
function noAnswerSignalSubscribe(): () => void {
  return () => {}
}

/** Empty snapshot for a composition (or a test) without the answer signal. */
function emptyAnswerSignalSnapshot(): typeof EMPTY_ANSWER_SIGNAL_STATE {
  return EMPTY_ANSWER_SIGNAL_STATE
}

/** One read-only row of the History disclosure (a closed record, no write). */
function HistoryRow(props: {
  readonly item: OpenItemRecord
  readonly t: PageTranslate
  readonly now: number
  readonly onOpen: () => void
}): ReactNode {
  const { item, t, now, onOpen } = props
  const meta = KIND_META[item.kind]
  const title = toPlainText(item.title)
  return (
    <li className="dsh-oi-panelHistoryRow" data-item-id={item.id}>
      <button
        type="button"
        className="dsh-oi-panelHistoryTitle"
        onClick={onOpen}
        title={title}
      >
        {title}
      </button>
      <p className="dsh-oi-panelHistoryMeta">
        <span className="dsh-oi-kindMark">
          <span className="dsh-oi-panelKindGlyph" aria-hidden="true">{meta.render(12)}</span>
          <span>{t(meta.label)}</span>
        </span>
        <span>{t('detail.resolved', { time: relativeLabel(t, item.resolvedAt ?? item.updatedAt, now) })}</span>
      </p>
    </li>
  )
}

/**
 * Render this session's Open items digest.
 * @param props - slot standard props, copy, the transport and the reveal seams.
 * @returns the tab body element.
 */
export function OpenItemsPanel(props: OpenItemsPanelProps): ReactNode {
  const {
    t,
    transport,
    pollMs,
    openInbox,
    answerSignal,
    onConnectionReset,
    reveal,
    handoff,
    canRevealAsk,
    clock,
    sessionId,
    useTabInfo,
  } = props
  const { tab } = useTabInfo()
  const session = String(sessionId)
  const visible = tab.visible

  const store = useMemo(
    () => createPanelStore(transport, { sessionId: session, ...(clock === undefined ? {} : { now: clock }) }),
    [transport, session, clock],
  )
  const state: PanelState = useSyncExternalStore(store.subscribe, store.getSnapshot)
  useEffect(() => () => {
    store.dispose()
  }, [store])

  // H10: subscribe to the app-scoped answer signal, so a write on the page or in
  // a card disarms this already-mounted panel without a remount.
  const answerState = useSyncExternalStore(
    answerSignal?.subscribe ?? noAnswerSignalSubscribe,
    answerSignal?.getSnapshot ?? emptyAnswerSignalSnapshot,
  )
  const elsewhereOf = useMemo(
    () => (item: OpenItemRecord): boolean => answerSignal?.answeredElsewhere(item.id, item.version) === true,
    [answerSignal, answerState],
  )

  const { announce: announcePolite, announceFailure, live } = useAnnouncer()
  const announce = useCallback((message: string, failure = false): void => {
    if (failure) announceFailure(message)
    else announcePolite(message)
  }, [announceFailure, announcePolite])

  const [historyOpen, setHistoryOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [flashId, setFlashId] = useState<string | null>(null)
  // Show more raises the per-band visible cap; the store still owns the read.
  const [rowLimit, setRowLimit] = useState(PANEL_ROW_LIMIT)
  const listRef = useRef<HTMLDivElement | null>(null)
  const flashedKey = useRef<string | undefined>(undefined)

  // Visibility is read from a ref inside DOM listeners so a re-render is not
  // needed for the gate to be correct.
  const visibleRef = useRef(visible)
  visibleRef.current = visible

  // Cold read when the body is (or becomes) visible: a restored tab has its
  // identity but none of its data, and a panel mounted while collapsed must not
  // spend a request nobody can see.
  useEffect(() => {
    if (!visible) return
    void store.refresh(!store.getSnapshot().loaded)
  }, [visible, store])

  // Focus and reconnect re-reads, gated on visibility (never while put away).
  useEffect(() => {
    const onFocus = (): void => {
      if (!visibleRef.current) return
      void store.refresh()
    }
    window.addEventListener('focus', onFocus)
    const disposeReset = onConnectionReset(onFocus)
    return () => {
      window.removeEventListener('focus', onFocus)
      disposeReset()
    }
  }, [store, onConnectionReset])

  // Opt-in visible-surface fallback poll. Hidden panels never schedule one.
  useEffect(() => {
    if (pollMs <= 0 || !visible) return
    const timer = setInterval(() => {
      if (!document.hidden) void store.refresh()
    }, pollMs)
    return () => {
      clearInterval(timer)
    }
  }, [pollMs, visible, store])

  // The tab's own Refresh command (tab menu and the page.refresh shortcut, which
  // only reaches us while the panel holds focus).
  useEffect(() => {
    const actions = tab.actions as { bindCommands?: (commands: { refresh: () => void }) => () => void } | undefined
    if (typeof actions?.bindCommands !== 'function') return
    return actions.bindCommands({ refresh: () => { void store.refresh(true) } })
  }, [tab.actions, store])

  // Relative labels need a slow tick; a frozen clock reads as stale data.
  useEffect(() => {
    const timer = window.setInterval(() => { setNow(Date.now()) }, CLOCK_TICK_MS)
    return () => { window.clearInterval(timer) }
  }, [])

  const view = derivePanelDigest(state.items, state.resolved, state.resolvedTotal, rowLimit)

  // Deep link: `openTab('open-items', { params: { itemId } })` scrolls the target
  // row into view once per navigation revision and flashes it.
  const targetId = (tab.navigation?.params as { readonly itemId?: string } | undefined)?.itemId
  const navigationKey = `${String(tab.navigation?.revision ?? 0)}:${targetId ?? ''}`
  useEffect(() => {
    if (targetId === undefined || !visible || !state.loaded) return
    if (flashedKey.current === navigationKey) return
    const row = listRef.current?.querySelector<HTMLElement>(`[data-item-id="${targetId.replace(/["\\]/gu, '\\$&')}"]`)
    if (row === null || row === undefined) return
    flashedKey.current = navigationKey
    try {
      row.scrollIntoView({ block: 'center' })
    } catch {
      // A host without scrollIntoView still shows the flash.
    }
    setFlashId(targetId)
  }, [targetId, navigationKey, visible, state.loaded, state.items, state.resolved, rowLimit])
  useEffect(() => {
    if (flashId === null) return
    const timer = window.setTimeout(() => { setFlashId(null) }, 1_200)
    return () => { window.clearTimeout(timer) }
  }, [flashId])

  const reply = (item: OpenItemRecord, payload: ReplyPayload, options?: { readonly confirmedWake?: boolean }): void => {
    void store.reply(item, payload, options).then((outcome) => {
      // H10: only a write the Host accepted marks the version this row rendered;
      // a refusal publishes nothing.
      if (outcome.kind === 'sent') answerSignal?.publish(item.id, item.version)
    })
  }

  const openDetail = (item: OpenItemRecord): void => {
    openInbox({ sessionId: session, itemId: item.id, tab: inboxTabFor(item) })
  }
  const onReveal = (item: OpenItemRecord): void => {
    if (reveal(item) !== 'revealed') openDetail(item)
  }
  const onHandoff = (item: OpenItemRecord): void => {
    // No seam in this build: skip the call that must fail and take the page's
    // own path (the row's words say so).
    if (!canRevealAsk || handoff(item) === 'unavailable') openDetail(item)
  }

  const outcomeFor = (item: OpenItemRecord): PanelOutcome | undefined => (
    state.outcome !== undefined && state.outcome.itemId === item.id ? state.outcome : undefined
  )
  const renderRow = (item: OpenItemRecord): ReactNode => (
    <PanelRow
      key={item.id}
      item={item}
      t={t}
      now={now}
      control={panelControlOf(item)}
      choice={choiceModelOf(item)}
      pending={state.pending.has(item.id)}
      flash={flashId === item.id}
      outcome={outcomeFor(item)}
      answeredElsewhere={elsewhereOf(item)}
      canRevealAsk={canRevealAsk}
      offline={state.offline}
      announce={announce}
      onReply={(payload, options) => { reply(item, payload, options) }}
      onReveal={() => { onReveal(item) }}
      onHandoff={() => { onHandoff(item) }}
      onOpenInbox={() => { openDetail(item) }}
    />
  )

  const sectionHeading = (label: string, count: number): string => t('panel.filterCount', { label, count })
  const hasRows = view.counts.needsYou > 0
    || view.counts.waiting > 0
    || view.candidateCount > 0
    || view.resolvedTotal > 0

  // A failed read is never rendered as an empty session: while anything could
  // not be read, the state panel owns the body and says so.
  const failureVariant: StatePanelVariant | undefined = state.offline
    ? {
        kind: 'offline',
        ...(state.lastReadAt > 0
          ? { snapshotTime: relativeLabel(t, state.lastReadAt, now) }
          : {}),
      }
    : state.error !== undefined
      ? { kind: 'error', message: t('panel.error.reason') }
      : undefined
  const showEmpty = state.loaded && failureVariant === undefined && !hasRows
  const retry = (): void => { void store.refresh(true) }

  const body: ReactNode = !state.loaded
    ? (
      <StatePanel
        t={t}
        variant={failureVariant ?? { kind: 'loading' }}
        onRetry={retry}
        retryBusy={state.refreshing}
      />
    )
    : failureVariant !== undefined && !hasRows
      ? <StatePanel t={t} variant={failureVariant} onRetry={retry} retryBusy={state.refreshing} />
      : showEmpty
        ? <StatePanel t={t} variant={{ kind: 'empty', section: 'panel' }} />
        : (
          <div className="dsh-oi-panelSections" aria-label={t('panel.sections.aria')}>
            {failureVariant !== undefined && (
              <div className="dsh-oi-panelNotice">
                <StatePanel t={t} variant={failureVariant} onRetry={retry} retryBusy={state.refreshing} />
              </div>
            )}
            {view.counts.needsYou === 0 && hasRows && (
              <p className="dsh-oi-panelEmptyLine">{t('empty.needsYou.title')}</p>
            )}
            {view.counts.needsYou > 0 && (
              <section className="dsh-oi-panelSection" aria-label={t('tabs.needsYou')}>
                <h3 className="dsh-oi-panelSectionTitle">
                  {sectionHeading(t('tabs.needsYou'), view.counts.needsYou)}
                </h3>
                <ol className="dsh-oi-panelList">{view.needsYou.map(renderRow)}</ol>
              </section>
            )}
            {view.counts.waiting > 0 && (
              <section className="dsh-oi-panelSection" aria-label={t('panel.section.waiting')}>
                <h3 className="dsh-oi-panelSectionTitle">
                  {sectionHeading(t('panel.section.waiting'), view.counts.waiting)}
                </h3>
                <ol className="dsh-oi-panelList">{view.waiting.map(renderRow)}</ol>
              </section>
            )}
            {view.candidateCount > 0 && (
              <section className="dsh-oi-panelSection" aria-label={t('contract.section.review')}>
                <Button
                  size="sm"
                  variant="ghost"
                  className="dsh-oi-panelReviewRow"
                  aria-label={t('panel.review.aria', { count: view.candidateCount })}
                  onClick={() => { openInbox({ sessionId: session, tab: 'candidates' }) }}
                >
                  {t('panel.review.row', { count: view.candidateCount })}
                </Button>
              </section>
            )}
            {view.resolvedTotal > 0 && (
              <section className="dsh-oi-panelHistory" aria-label={t('contract.section.history')}>
                <DisclosureRow
                  icon={<IconCheckCircleOutlineRegular size={14} />}
                  title={t('panel.history.count', { count: view.resolvedTotal })}
                  open={historyOpen}
                  expandable
                  onToggle={() => { setHistoryOpen(open => !open) }}
                  headerAccessory={(
                    <Button
                      size="sm"
                      variant="ghost"
                      className="dsh-oi-panelHistoryAll"
                      onClick={() => { openInbox({ sessionId: session, tab: 'resolved' }) }}
                    >
                      {t('panel.resolved.viewAll')}
                    </Button>
                  )}
                >
                  <ol className="dsh-oi-panelHistoryList" aria-label={t('panel.resolved.aria')}>
                    {view.resolved.map(item => (
                      <HistoryRow
                        key={item.id}
                        item={item}
                        t={t}
                        now={now}
                        onOpen={() => { openInbox({ sessionId: session, itemId: item.id, tab: 'resolved' }) }}
                      />
                    ))}
                  </ol>
                </DisclosureRow>
              </section>
            )}
            {view.truncated && (
              <div className="dsh-oi-panelLimit">
                <span>
                  {t('panel.limit', {
                    shown: rowLimit,
                    total: Math.max(view.counts.needsYou, view.counts.waiting),
                  })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { setRowLimit(limit => limit + PANEL_ROW_STEP) }}
                >
                  {t('panel.showMore')}
                </Button>
              </div>
            )}
          </div>
        )

  return (
    <section
      className="dsh-oi-panel"
      aria-label={t('panel.title')}
      aria-busy={state.refreshing || (!state.loaded && state.status === 'loading')}
      data-panel-status={state.loaded ? 'ready' : state.status}
    >
      <LiveStatus {...live} />
      <header className="dsh-oi-panelHeader">
        <div className="dsh-oi-panelTitleRow">
          <h2 className="dsh-oi-panelTitle">{t('panel.title')}</h2>
          <Tooltip label={t('controls.refresh')} side="bottom">
            <Button
              size="sm"
              variant="ghost"
              className="dsh-oi-panelRefresh"
              aria-label={t('controls.refresh.aria')}
              aria-busy={state.refreshing || undefined}
              disabled={state.refreshing}
              icon={<IconRefreshOutlineRegular size={13} />}
              onClick={retry}
            />
          </Tooltip>
        </div>
        {state.loaded
          ? (
            <p
              className="dsh-oi-panelCounts"
              data-local-count={view.counts.needsYou}
              data-global-count={state.globalOpen}
              aria-label={t('panel.header.countsAria', {
                local: view.counts.needsYou,
                global: state.globalOpen,
              })}
            >
              {t('panel.header.counts', {
                local: view.counts.needsYou,
                global: state.globalOpen,
              })}
            </p>
          )
          : state.status === 'error'
            ? null
            : <span className="dsh-oi-panelCountsSkeleton" aria-hidden="true" />}
      </header>

      <div className="dsh-oi-panelBody" ref={listRef} data-panel-body="">
        {body}
      </div>

      <footer className="dsh-oi-panelFooter">
        <span
          className="dsh-oi-panelFooterCount"
          aria-label={t('panel.footer.countAria', { count: state.globalOpen })}
        >
          {state.loaded ? t('panel.footer.count', { count: state.globalOpen }) : ''}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => { openInbox({ sessionId: session }) }}
        >
          {t('panel.footer.open')}
        </Button>
      </footer>
    </section>
  )
}
