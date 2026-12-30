/**
 * The session-scoped right-panel tab body: this chat's Open items cards.
 *
 * Session scope is structural, not a selection read: the right sidebar mints
 * this body per session and hands it that session's standard props, so there is
 * no "current session" lookup anywhere in this file and a record from another
 * session can never render. Switching chats unmounts it.
 *
 * The body is the current chat only: Needs-you cards with their readable
 * context and answer controls, plus one compact Waiting-on-the-agent line. The
 * page keeps the cross-session view, Review, History and global counts; the
 * panel reads neither the register nor a global probe.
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
  IconRefreshOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

import type { OpenItemRecord } from '../../../shared/schema'
import type { InboxTransport } from '../../data/transport'
import { EMPTY_ANSWER_SIGNAL_STATE, type AnswerSignalStore } from '../../data/answer-signal'
import type { SettleController } from '../../data/settle'
import type { OpenItemsNamespace } from '../../locales'
import {
  relativeLabel,
  sessionLabelOf,
  type SessionTitleResolver,
} from '../../format'
import { inboxTabFor, type OpenInboxOptions } from '../handoff'
import type { ItemWriteResult, SnoozeOptions } from '../page-contract'
import {
  LiveStatus,
  StatePanel,
  useAnnouncer,
  type StatePanelVariant,
} from '../components'
import type { HandoffResult } from './reveal'
import type { NewChatOpener } from './new-chat'
import { createPanelStore } from './panel-store'
import { PanelCard } from './PanelCard'
import {
  choiceModelOf,
  derivePanelView,
  handoffActionKeyOf,
  panelControlOf,
} from './derive'

/** What the registration injects into the panel body. */
export interface OpenItemsPanelInjected {
  /** Typed route transport (the panel never touches `fetch` itself). */
  readonly transport: InboxTransport
  /** Opt-in visible-surface poll interval in ms (0 disables; the default). */
  readonly pollMs: number
  /**
   * Shared answer controller. The panel's cards route every answer through the
   * same plan as the page: running steers, idle/cold needs the explicit wake
   * confirmation, and a wake refusal reuses its delivery id.
   */
  readonly settle?: SettleController
  /** Resolve a Session display title from the client catalogue. */
  readonly sessionTitle?: SessionTitleResolver
  /**
   * App-scoped answer signal. The panel publishes the version its own write
   * acted on and disarms a card another surface settled. Optional so a
   * composition or component test without the signal still renders.
   */
  readonly answerSignal?: AnswerSignalStore
  /** Navigate to the page, focused on one item and its containing section. */
  readonly openInbox: (options?: OpenInboxOptions) => void
  /** Dismiss seam of the composition root; absent hides the action. */
  readonly dismiss?: (item: OpenItemRecord) => Promise<ItemWriteResult>
  /** Snooze seam of the composition root; absent hides the action. */
  readonly snooze?: (item: OpenItemRecord, until: number, options?: SnoozeOptions) => Promise<ItemWriteResult>
  /** The workspace new-chat seam; absent or unavailable hides the action. */
  readonly openNewChat?: NewChatOpener
  /** Hand a live shipped ask back to the surface that owns it. */
  readonly handoff: (item: OpenItemRecord) => HandoffResult
  /** Whether the shipped question card has a reveal seam in this build. */
  readonly canRevealAsk: boolean
  /** Subscribe to the carrier's reconnect event. */
  readonly onConnectionReset: (listener: () => void) => () => void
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

/**
 * Render this chat's Open items panel.
 * @param props - slot standard props, copy, the transport and the action seams.
 * @returns the tab body element.
 */
export function OpenItemsPanel(props: OpenItemsPanelProps): ReactNode {
  const {
    t,
    transport,
    pollMs,
    settle,
    sessionTitle: resolveSessionTitle,
    answerSignal,
    openInbox,
    dismiss,
    snooze,
    openNewChat,
    handoff,
    canRevealAsk,
    onConnectionReset,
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
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)
  useEffect(() => () => {
    store.dispose()
  }, [store])

  // Subscribe to the app-scoped answer signal, so a write on the page or in a
  // card disarms this already-mounted panel without a remount.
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

  const [now, setNow] = useState(() => Date.now())
  const [flashId, setFlashId] = useState<string | null>(null)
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

  const refresh = useCallback((): void => {
    void store.refresh(true)
  }, [store])

  const onWritten = useCallback((item: OpenItemRecord): void => {
    answerSignal?.publish(item.id, item.version)
    void store.refresh(true)
  }, [answerSignal, store])

  const view = derivePanelView(state.items)

  // Deep link: `openTab('open-items', { params: { itemId } })` scrolls the target
  // card into view once per navigation revision and flashes it.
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
  }, [targetId, navigationKey, visible, state.loaded, state.items])
  useEffect(() => {
    if (flashId === null) return
    const timer = window.setTimeout(() => { setFlashId(null) }, 1_200)
    return () => { window.clearTimeout(timer) }
  }, [flashId])

  const openDetail = (item: OpenItemRecord): void => {
    openInbox({ sessionId: session, itemId: item.id, tab: inboxTabFor(item) })
  }
  const onHandoff = (item: OpenItemRecord): void => {
    // No seam in this build: skip the call that must fail and take the page's
    // own path (the card's words say so).
    if (!canRevealAsk || handoff(item) === 'unavailable') openDetail(item)
  }

  const renderCard = (item: OpenItemRecord): ReactNode => {
    const control = panelControlOf(item)
    const handoffOfCard = control === 'handoff'
      ? {
          label: t(handoffActionKeyOf(item, canRevealAsk)),
          note: canRevealAsk && item.source.callId !== undefined
            ? t('panel.handoff.inChat')
            : t('panel.handoff.fallback'),
          run: () => { onHandoff(item) },
        }
      : undefined
    const newChat = control !== 'handoff' && openNewChat?.available() === true
      ? () => { openNewChat.open(item) }
      : undefined
    const dismissOfCard = control !== 'handoff' && dismiss !== undefined
      ? () => dismiss(item)
      : undefined
    const snoozeOfCard = control !== 'handoff' && snooze !== undefined
      ? (until: number) => snooze(item, until)
      : undefined
    return (
      <PanelCard
        key={item.id}
        item={item}
        t={t}
        now={now}
        control={control}
        choice={choiceModelOf(item)}
        flash={flashId === item.id}
        answeredElsewhere={elsewhereOf(item)}
        offline={state.offline}
        {...(settle === undefined ? {} : { settle })}
        sessionTitle={sessionLabelOf(t, item, resolveSessionTitle)}
        {...(handoffOfCard === undefined ? {} : { handoff: handoffOfCard })}
        {...(dismissOfCard === undefined ? {} : { dismiss: dismissOfCard })}
        {...(snoozeOfCard === undefined ? {} : { snooze: snoozeOfCard })}
        {...(control === 'handoff' ? {} : { openInbox: () => { openDetail(item) } })}
        {...(newChat === undefined ? {} : { openNewChat: newChat })}
        onRefresh={refresh}
        onWritten={onWritten}
        announce={announce}
      />
    )
  }

  const hasRows = view.needsYou.length > 0 || view.waiting > 0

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

  const body: ReactNode = !state.loaded
    ? (
      <StatePanel
        t={t}
        variant={failureVariant ?? { kind: 'loading' }}
        onRetry={refresh}
        retryBusy={state.refreshing}
      />
    )
    : failureVariant !== undefined && !hasRows
      ? <StatePanel t={t} variant={failureVariant} onRetry={refresh} retryBusy={state.refreshing} />
      : showEmpty
        ? <StatePanel t={t} variant={{ kind: 'empty', section: 'panel' }} />
        : (
          <div className="dsh-oi-panelSections" aria-label={t('panel.sections.aria')}>
            {failureVariant !== undefined && (
              <div className="dsh-oi-panelNotice">
                <StatePanel t={t} variant={failureVariant} onRetry={refresh} retryBusy={state.refreshing} />
              </div>
            )}
            {view.needsYou.length > 0 && (
              <ul className="dsh-oi-panelCards" aria-label={t('tabs.needsYou')}>
                {view.needsYou.map(renderCard)}
              </ul>
            )}
            {view.waiting > 0 && (
              <p
                className="dsh-oi-panelWaiting"
                aria-label={t('panel.waiting.aria', { count: view.waiting })}
              >
                {t('panel.waiting.line', { count: view.waiting })}
              </p>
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
              onClick={refresh}
            />
          </Tooltip>
        </div>
      </header>

      <div className="dsh-oi-panelBody" ref={listRef} data-panel-body="">
        {body}
      </div>

      <footer className="dsh-oi-panelFooter">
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
