/**
 * App-scoped answer state: what this browser believes happened to each record,
 * which attempts are still in flight, and which record another surface wrote.
 *
 * This is the Phase 2 store behind the Phase 1 answer-signal seed
 * (`./answer-signal.ts`). It exists so page, card, panel and History share one
 * honest account of a write instead of each surface inventing its own:
 *
 * - **answered elsewhere** — the version a write acted on. A mounted surface
 *   rendering that version (or an older one) must stop offering a control
 *   (Phase 0 invariant: a settled record never offers a control).
 * - **pending attempt** — an intent in flight, distinct from success. A surface
 *   disables its own controls while its attempt is pending and never patches the
 *   read model; the list stays the Host's truth.
 * - **last observed outcome** — the status the acting surface received, kept as
 *   the surface reported it. This store never derives, upgrades or claims a
 *   delivery outcome: `sent` and `recorded` are not `applied`, an unknown
 *   outcome stays unknown, and a conflict is never turned into a success.
 *
 * No transport, no persistence and no delivery semantics live here. Reads are
 * served by `inbox-store.ts`; writes and their claims belong to `settle.ts` and
 * the Host route. The store is observable through `getSnapshot`/`subscribe` so
 * a surface can use `useSyncExternalStore`.
 *
 * Version rule (kept from the Phase 1 seed): a signal hides a control only for
 * the same record at the same or an older version. An older signal never hides a
 * newer open record — the record changed after that write, so the surface must
 * re-read rather than pretend the new version was answered.
 *
 * @module dsh-open-items/client/data/answer-state
 */
import type { OpenItemState } from '../../shared/schema'

/** One answered record, as observed by this browser. */
export interface AnswerSignal {
  /** Monotonic version the write was sent against (the CAS token). */
  readonly version: number
  /** Epoch ms the write was observed, for tests and diagnostics only. */
  readonly at: number
  /**
   * Lifecycle state the write was seen to produce, when the acting surface knew
   * it (for example `resolved` after a dismiss). Absent means "not reported";
   * it never means the record is still open.
   */
  readonly state?: OpenItemState
}

/** Observable answered-elsewhere state every surface can subscribe to. */
export interface AnswerSignalState {
  /** item id → the answer's CAS version; last write wins per item. */
  readonly answered: ReadonlyMap<string, AnswerSignal>
}

/** What a surface is trying to do to one record. */
export type AnswerAttemptIntent =
  | 'answer'
  | 'dismiss'
  | 'snooze'
  | 'wake'
  | 'promote'
  | 'suppress'

/** One write in flight, before its outcome is known. */
export interface AnswerAttempt {
  /** Durable item id. */
  readonly itemId: string
  /** Store-local identity of this attempt (monotonic, never recycled). */
  readonly id: number
  /** CAS version the attempt is acting on. */
  readonly version: number
  readonly intent: AnswerAttemptIntent
  /** Epoch ms the attempt began. */
  readonly at: number
}

/** The token a surface keeps to settle its own attempt. */
export interface AnswerAttemptToken {
  readonly itemId: string
  readonly id: number
}

/**
 * The status a surface received for one write.
 *
 * `applied`, `sent` and `recorded` are distinct facts and must never be
 * collapsed: only the surface and the reply contract know which one happened.
 */
export type AnswerOutcomeStatus =
  /** The live ask was settled in place (track 1 or 2). */
  | 'applied'
  /** A message was delivered to the session. */
  | 'sent'
  /** The answer was recorded without being delivered. */
  | 'recorded'
  /** The CAS token was stale; another surface wrote first. */
  | 'conflict'
  /** The write was refused or the carrier failed; nothing was written. */
  | 'failed'
  /** The surface cannot tell what happened. */
  | 'unknown'

/** The outcome the acting surface reported, kept verbatim. */
export interface AnswerOutcome {
  readonly status: AnswerOutcomeStatus
  /** Version the attempt acted on. */
  readonly version: number
  readonly at: number
  /** Failure/conflict detail, when the surface had one. */
  readonly message?: string
}

/** What a surface passes when it settles its attempt. */
export interface AnswerOutcomeInput {
  readonly status: AnswerOutcomeStatus
  /** Override the observation time (tests, replay). Defaults to the store clock. */
  readonly at?: number
  readonly message?: string
  /** Lifecycle state the write produced, when the surface knows it. */
  readonly state?: OpenItemState
}

/** A fresh attempt to begin. */
export interface AnswerAttemptInput {
  readonly itemId: string
  readonly version: number
  readonly intent: AnswerAttemptIntent
  /** Override the start time (tests). Defaults to the store clock. */
  readonly at?: number
}

/** Everything every mounted surface observes. */
export interface AnswerState extends AnswerSignalState {
  /** item id → its single in-flight attempt (the last begin wins). */
  readonly attempts: ReadonlyMap<string, AnswerAttempt>
  /** item id → the last outcome this store was told about. */
  readonly outcomes: ReadonlyMap<string, AnswerOutcome>
}

/** The store's face: subscribe/getSnapshot for `useSyncExternalStore` plus writes. */
export interface AnswerSignalStore {
  readonly getSnapshot: () => AnswerSignalState
  readonly subscribe: (listener: () => void) => () => void
  /**
   * Record that one record was answered at this version.
   * @param itemId - durable item id.
   * @param version - the CAS version the answer was sent against.
   * @param state - the lifecycle state the write produced, when known.
   */
  readonly publish: (itemId: string, version: number, state?: OpenItemState) => void
  /**
   * Whether a surface rendering `version` must treat the record as answered
   * elsewhere. True only when the same record was answered at the same or a
   * newer version; an older answer signal never hides a newer open record.
   * @param itemId - durable item id.
   * @param version - version the surface is rendering.
   * @returns true when the surface must offer no live control.
   */
  readonly answeredElsewhere: (itemId: string, version: number) => boolean
}

/** The Phase 2 store the app root owns. */
export interface AnswerStateStore extends AnswerSignalStore {
  readonly getSnapshot: () => AnswerState
  /**
   * Begin one attempt. If the item already has an attempt, it is replaced and
   * the older token's `settleAttempt` becomes a no-op (so a slow surface cannot
   * overwrite a newer attempt's outcome).
   * @param input - item, version and intent.
   * @returns the attempt token to settle with.
   */
  readonly beginAttempt: (input: AnswerAttemptInput) => AnswerAttempt
  /**
   * Settle one attempt with the outcome the surface received.
   *
   * A success status (`applied`/`sent`/`recorded`) also publishes the
   * answered-elsewhere signal, because the record was written at that version.
   * `conflict`, `failed` and `unknown` never publish a signal.
   * @param token - the token from {@link beginAttempt}.
   * @param outcome - the observed status.
   * @returns true when the token was still the item's pending attempt.
   */
  readonly settleAttempt: (token: AnswerAttemptToken, outcome: AnswerOutcomeInput) => boolean
  /**
   * Drop one attempt without recording an outcome (dialog cancelled, surface
   * unmounted). Prefer {@link settleAttempt} whenever a result was observed.
   * @param token - the token from {@link beginAttempt}.
   * @returns true when the token was still the item's pending attempt.
   */
  readonly abandonAttempt: (token: AnswerAttemptToken) => boolean
  /** The pending attempt for one item, if any. */
  readonly pendingOf: (itemId: string) => AnswerAttempt | undefined
  /** The last outcome this store was told about for one item. */
  readonly outcomeOf: (itemId: string) => AnswerOutcome | undefined
  /** The last answered-elsewhere signal for one item, if any. */
  readonly recordOf: (itemId: string) => AnswerSignal | undefined
}

/** Success statuses: the record was written and a control must stop offering. */
function isWritten(status: AnswerOutcomeStatus): boolean {
  return status === 'applied' || status === 'sent' || status === 'recorded'
}

/** Shared empty state, so a surface without the store still renders. */
export const EMPTY_ANSWER_STATE: AnswerState = {
  answered: new Map(),
  attempts: new Map(),
  outcomes: new Map(),
}

/**
 * Create one answer state store (one per client root).
 * @param now - injected clock, for deterministic tests and diagnostics.
 * @returns the store.
 */
export function createAnswerStateStore(now: () => number = Date.now): AnswerStateStore {
  let state: AnswerState = EMPTY_ANSWER_STATE
  let nextAttemptId = 0
  const listeners = new Set<() => void>()

  const publishState = (next: AnswerState): void => {
    state = next
    for (const listener of [...listeners]) listener()
  }

  const publish = (itemId: string, version: number, recordState?: OpenItemState): void => {
    const answered = new Map(state.answered)
    answered.set(itemId, {
      version,
      at: now(),
      ...(recordState === undefined ? {} : { state: recordState }),
    })
    publishState({ ...state, answered })
  }

  const settleAttempt = (token: AnswerAttemptToken, outcome: AnswerOutcomeInput): boolean => {
    const pending = state.attempts.get(token.itemId)
    if (pending === undefined || pending.id !== token.id) return false
    const at = outcome.at ?? now()
    const attempts = new Map(state.attempts)
    attempts.delete(token.itemId)
    const outcomes = new Map(state.outcomes)
    outcomes.set(token.itemId, {
      status: outcome.status,
      version: pending.version,
      at,
      ...(outcome.message === undefined ? {} : { message: outcome.message }),
    })
    let answered: ReadonlyMap<string, AnswerSignal> = state.answered
    if (isWritten(outcome.status)) {
      const nextAnswered = new Map(state.answered)
      nextAnswered.set(token.itemId, {
        version: pending.version,
        at,
        ...(outcome.state === undefined ? {} : { state: outcome.state }),
      })
      answered = nextAnswered
    }
    publishState({ ...state, answered, attempts, outcomes })
    return true
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    publish,
    answeredElsewhere(itemId, version) {
      const signal = state.answered.get(itemId)
      return signal !== undefined && signal.version >= version
    },
    beginAttempt(input) {
      nextAttemptId += 1
      const attempt: AnswerAttempt = {
        itemId: input.itemId,
        id: nextAttemptId,
        version: input.version,
        intent: input.intent,
        at: input.at ?? now(),
      }
      const attempts = new Map(state.attempts)
      attempts.set(input.itemId, attempt)
      publishState({ ...state, attempts })
      return attempt
    },
    settleAttempt,
    abandonAttempt(token) {
      const pending = state.attempts.get(token.itemId)
      if (pending === undefined || pending.id !== token.id) return false
      const attempts = new Map(state.attempts)
      attempts.delete(token.itemId)
      publishState({ ...state, attempts })
      return true
    },
    pendingOf(itemId) {
      return state.attempts.get(itemId)
    },
    outcomeOf(itemId) {
      return state.outcomes.get(itemId)
    },
    recordOf(itemId) {
      return state.answered.get(itemId)
    },
  }
}
