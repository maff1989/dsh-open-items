/**
 * The card surfaces' one write path.
 *
 * Both the tool-row card (on a host without the turn-tail seat) and the raise
 * card answer records through this hook, so the claim, retry and idempotency
 * behaviour is implemented once:
 *
 * - one `deliveryId` is minted per item attempt and reused for every retry, so
 *   a double-click, a lost response and an offline retry collapse into one
 *   delivery on the Host;
 * - a successful write publishes the acted-on version on the app-scoped answer
 *   signal, which disarms every other mounted surface rendering that version;
 * - a conflict re-reads the record and offers the winning answer, never a second
 *   control; another failure keeps the record and offers Retry;
 * - a dismissal goes through the Host's dismiss action (the reply route always
 *   refuses that payload), with the app-scoped Undo toast when the transport can
 *   reopen;
 * - nothing here writes a claim: the renderer decides which receipt line an
 *   outcome deserves, and `recorded` is never rendered as `applied`.
 *
 * @module dsh-open-items/client/ui/card/answering
 */
import { useCallback, useRef, useState, useSyncExternalStore } from 'react'

import type { DeliveryId, OpenItemRecord, ReplyPayload } from '../../../shared/schema'
import { EMPTY_ANSWER_SIGNAL_STATE, type AnswerSignalStore } from '../../data/answer-signal'
import { answerNotices } from '../answer/notices'
import type { OpenItemsCardKey } from './card-locales'
import { indexRecords, type EffectiveItem } from './items'
import {
  answerTextOf,
  dismissRequest,
  failureOf,
  hydrationRequest,
  newDeliveryId,
  recoveryOf,
  reopenRequest,
  replyRequest,
  type CardFailure,
  type CardOutcome,
} from './requests'
import type { CardTransport } from './slot-contracts'

/** The card dictionary translator shape. */
export type CardText = (key: OpenItemsCardKey, params?: Record<string, string | number>) => string

/** One transient interaction state (never the durable truth). */
export interface ItemUi {
  readonly sending?: boolean
  readonly settled?: {
    readonly outcome: CardOutcome
    readonly at: number
    readonly answer?: string
    readonly note?: string
    /** True when the write was a dismissal, which has no answered receipt. */
    readonly dismissed?: boolean
  }
  readonly conflict?: { readonly show: boolean }
  readonly failure?: {
    readonly kind: Exclude<CardFailure, 'conflict'>
    readonly message?: string
  }
}

/** What a failed attempt can be retried as, without a second reply path. */
type CardAttempt =
  | { readonly kind: 'reply'; readonly payload: ReplyPayload; readonly deliveryId: DeliveryId }
  | { readonly kind: 'dismiss' }

/** Inputs the hook needs from the owning surface. */
export interface AnsweringOptions {
  /** Typed route client (shared with the inbox page). */
  readonly transport: CardTransport
  /** Session the rendered rows belong to. */
  readonly sessionId: string
  /** App-scoped answer signal; absent means this surface has no cross-surface guard. */
  readonly answerSignal?: AnswerSignalStore | undefined
  /** Injected clock for receipts. */
  readonly now: () => number
  /** The surface's dictionary translator. */
  readonly t: CardText
  /** Called after a write this surface observed settles one item. */
  readonly onSettled?: (itemId: string) => void
}

/** The write path one card surface uses. */
export interface Answering {
  /** Durable records read for this session, by item id. */
  readonly records: ReadonlyMap<string, OpenItemRecord>
  /** True once the first hydration read finished (either way). */
  readonly hydrated: boolean
  /** This surface's transient state for one item. */
  readonly uiOf: (itemId: string) => ItemUi | undefined
  /** True when the Host refused a write for lack of ownership. */
  readonly refused: boolean
  /** True when another surface already settled the version this card renders. */
  readonly answeredElsewhere: (itemId: string, version: number) => boolean
  /** Send one answer (the caller has already decided this surface may write). */
  readonly answer: (item: EffectiveItem, payload: ReplyPayload, options?: { readonly confirmedWake?: boolean }) => void
  /** Dismiss one item through the action route. */
  readonly dismiss: (item: EffectiveItem) => void
  /** Re-send the exact attempt behind one item. */
  readonly retry: (item: EffectiveItem) => void
  /** Show or hide the winning answer of a conflict. */
  readonly toggleConflict: (item: EffectiveItem) => void
  /** Re-read the session's records (best effort). */
  readonly hydrate: () => void
}

/** Empty subscription for a composition without the answer signal. */
function noAnswerSignalSubscribe(): () => void {
  return () => {}
}

/** Empty snapshot for a composition without the answer signal. */
function emptyAnswerSignalSnapshot(): typeof EMPTY_ANSWER_SIGNAL_STATE {
  return EMPTY_ANSWER_SIGNAL_STATE
}

/**
 * Wire one card surface's answer writes.
 * @param options - route face, session, clock, dictionary and settle callback.
 * @returns the write path plus the read model it keeps.
 */
export function useAnswering(options: AnsweringOptions): Answering {
  const { transport, sessionId, answerSignal, now, t } = options
  const [records, setRecords] = useState<ReadonlyMap<string, OpenItemRecord>>(() => new Map())
  const [hydrated, setHydrated] = useState(false)
  const [ui, setUi] = useState<ReadonlyMap<string, ItemUi>>(() => new Map())
  const [refused, setRefused] = useState(false)
  const inflight = useRef(new Set<string>())
  const deliveryIds = useRef(new Map<string, DeliveryId>())
  /** The action to replay for each item: a reply keyed by delivery id, or a dismiss. */
  const attempts = useRef(new Map<string, CardAttempt>())
  const settledCallback = useRef(options.onSettled)
  settledCallback.current = options.onSettled

  // H10: an app-scoped signal, so a write on the page, the panel or the other
  // card disarms this already-mounted surface without a remount. The store owns
  // the version comparison; the snapshot makes the render reactive.
  const answerState = useSyncExternalStore(
    answerSignal?.subscribe ?? noAnswerSignalSubscribe,
    answerSignal?.getSnapshot ?? emptyAnswerSignalSnapshot,
  )
  const answeredElsewhere = useCallback(
    (itemId: string, version: number): boolean => answerSignal?.answeredElsewhere(itemId, version) === true,
    [answerSignal, answerState],
  )

  const hydrate = useCallback((): void => {
    void (async (): Promise<void> => {
      try {
        const value = await transport.list(hydrationRequest(sessionId))
        setRecords(indexRecords(value.snapshot.items))
      } catch {
        // A failed read leaves the raise snapshot readable; the card is not an
        // error surface and never invents a record.
      } finally {
        setHydrated(true)
      }
    })()
  }, [transport, sessionId])

  const patch = useCallback((itemId: string, next: ItemUi): void => {
    setUi((previous) => {
      const map = new Map(previous)
      map.set(itemId, next)
      return map
    })
  }, [])

  const applyRecord = useCallback((record: OpenItemRecord): void => {
    setRecords((previous) => {
      const map = new Map(previous)
      map.set(record.id, record)
      return map
    })
  }, [])

  /** Record one failed write on the item that produced it. */
  const failWrite = useCallback((itemId: string, error: unknown): void => {
    const failure = failureOf(error)
    if (failure === 'conflict') {
      patch(itemId, { conflict: { show: false } })
      hydrate()
    } else if (failure === 'forbidden') {
      setRefused(true)
      patch(itemId, { failure: { kind: 'forbidden' } })
    } else {
      patch(itemId, { failure: { kind: failure, ...(error instanceof Error ? { message: error.message } : {}) } })
    }
  }, [hydrate, patch])

  /** Send one reply attempt (the caller already claimed the item). */
  const runAttempt = useCallback(async (
    item: EffectiveItem,
    payload: ReplyPayload,
    deliveryId: DeliveryId,
    wake: { readonly confirmedWake?: boolean } = {},
  ): Promise<void> => {
    patch(item.id, { sending: true })
    try {
      const value = await transport.reply(replyRequest(item, payload, deliveryId, wake))
      // H10: the write succeeded at the version this card rendered; tell every
      // other mounted surface the record is settled (no delivery claim travels).
      answerSignal?.publish(item.id, item.version)
      applyRecord(value.item)
      const answer = answerTextOf(payload)
      patch(item.id, {
        settled: {
          outcome: value.outcome,
          at: now(),
          ...(answer === undefined ? {} : { answer }),
          ...(value.note === undefined ? {} : { note: value.note }),
        },
      })
      settledCallback.current?.(item.id)
      hydrate()
    } catch (error) {
      failWrite(item.id, error)
    } finally {
      inflight.current.delete(item.id)
    }
  }, [answerSignal, applyRecord, failWrite, hydrate, now, patch, transport])

  /** Dismiss one item through the action route (never a reply payload). */
  const runDismiss = useCallback(async (item: EffectiveItem): Promise<void> => {
    const route = transport.dismiss
    if (route === undefined) {
      inflight.current.delete(item.id)
      return
    }
    patch(item.id, { sending: true })
    try {
      const value = await route(dismissRequest(item))
      // H10: a dismissal is a user write on this record version too.
      answerSignal?.publish(item.id, item.version)
      applyRecord(value.item)
      patch(item.id, { settled: { outcome: 'applied', at: now(), dismissed: true } })
      settledCallback.current?.(item.id)
      const reopen = transport.reopen
      const action = reopen === undefined
        ? undefined
        : {
          label: t('card.notice.undo'),
          run: (): void => {
            void reopen(reopenRequest(value.item))
              .then((reopened) => {
                // The reopen response is authoritative for its own version (and
                // complete), so apply it instead of re-reading: a card still
                // rendering the dismissed version would otherwise read as
                // answered-elsewhere until that read landed.
                applyRecord(reopened.item)
                patch(item.id, {})
              })
              .catch((error: unknown) => {
                answerNotices.show({
                  tone: 'error',
                  text: error instanceof Error ? error.message : String(error),
                })
              })
          },
        }
      answerNotices.show({
        tone: 'ok',
        text: t('card.notice.dismissed', { title: item.title }),
        ...(action === undefined ? {} : { action }),
      })
      hydrate()
    } catch (error) {
      failWrite(item.id, error)
    } finally {
      inflight.current.delete(item.id)
    }
  }, [answerSignal, applyRecord, failWrite, hydrate, now, patch, t, transport])

  const answer = useCallback((
    item: EffectiveItem,
    payload: ReplyPayload,
    wake: { readonly confirmedWake?: boolean } = {},
  ): void => {
    // Defence in depth for H1: the Host's reply route always refuses a dismiss
    // payload, so the only legal destination is the dismiss action.
    if (payload.type === 'dismiss') {
      if (transport.dismiss === undefined) return
      if (inflight.current.has(item.id)) return
      inflight.current.add(item.id)
      attempts.current.set(item.id, { kind: 'dismiss' })
      void runDismiss(item)
      return
    }
    if (inflight.current.has(item.id)) return
    inflight.current.add(item.id)
    const existing = deliveryIds.current.get(item.id)
    const deliveryId = existing ?? newDeliveryId()
    if (existing === undefined) deliveryIds.current.set(item.id, deliveryId)
    attempts.current.set(item.id, { kind: 'reply', payload, deliveryId })
    void runAttempt(item, payload, deliveryId, wake)
  }, [runAttempt, runDismiss, transport])

  /** Dismiss through its own route; the reply route always refuses this shape. */
  const dismiss = useCallback((item: EffectiveItem): void => {
    if (transport.dismiss === undefined) return
    if (inflight.current.has(item.id)) return
    inflight.current.add(item.id)
    attempts.current.set(item.id, { kind: 'dismiss' })
    void runDismiss(item)
  }, [runDismiss, transport])

  const retry = useCallback((item: EffectiveItem): void => {
    if (inflight.current.has(item.id)) return
    const attempt = attempts.current.get(item.id)
    if (attempt === undefined) return
    inflight.current.add(item.id)
    if (attempt.kind === 'dismiss') {
      void runDismiss(item)
      return
    }
    void (async (): Promise<void> => {
      try {
        const recovered = await transport.delivery({ deliveryId: attempt.deliveryId })
        const recovery = recoveryOf(recovered.delivery)
        if (recovery !== undefined) {
          if (recovery.kind === 'settled') {
            // H10: the delivery read proved the earlier write landed.
            answerSignal?.publish(item.id, item.version)
            if (recovered.item !== undefined) applyRecord(recovered.item)
            patch(item.id, { settled: { outcome: recovery.outcome, at: now() } })
            settledCallback.current?.(item.id)
          } else {
            patch(item.id, { failure: { kind: recovery.failure } })
          }
          inflight.current.delete(item.id)
          return
        }
      } catch {
        // The recovery read is best-effort; fall through to re-sending the same id.
      }
      await runAttempt(item, attempt.payload, attempt.deliveryId)
    })()
  }, [answerSignal, applyRecord, now, patch, runAttempt, runDismiss, transport])

  /** Show/hide the settled answer of a conflict block. */
  const toggleConflict = useCallback((item: EffectiveItem): void => {
    setUi((previous) => {
      const current = previous.get(item.id)?.conflict
      if (current === undefined) return previous
      const next = { ...(previous.get(item.id) ?? {}), conflict: { show: !current.show } }
      const map = new Map(previous)
      map.set(item.id, next)
      return map
    })
  }, [])

  const uiOf = useCallback((itemId: string): ItemUi | undefined => ui.get(itemId), [ui])

  return {
    records,
    hydrated,
    uiOf,
    refused,
    answeredElsewhere,
    answer,
    dismiss,
    retry,
    toggleConflict,
    hydrate,
  }
}
