/**
 * Local diagnostics counters: the measurement substrate for Phase 8.
 *
 * The counters exist so later phases can answer "how often did this happen?"
 * from this install's own history. They are strictly local: this module has no
 * transport, no fetch, no URL and no timer that could send them anywhere, and
 * no other module is allowed to export them. A diagnostics panel may read the
 * snapshot; nothing leaves the machine.
 *
 * The store keeps two bounded things:
 * - one count per {@link DiagnosticCounter}, a plain number (no identities);
 * - a bounded ring of the most recent events, newest first, of size
 *   {@link DIAGNOSTICS_RING_LIMIT} by default. When the ring is full the oldest
 *   event is dropped and counted in `dropped`, so a long-running install has a
 *   fixed memory cost and an honest statement about what it discarded.
 *
 * No record ids, titles, session ids or answer payloads are stored: an event is
 * a counter name and a timestamp only.
 *
 * @module dsh-open-items/client/data/diagnostics
 */
import type { AnswerOutcomeStatus } from './answer-state'

/** Every counter this build records. */
export const DIAGNOSTIC_COUNTERS = [
  /** An item was raised (Host `raise` or an accepted tool raise). */
  'raise',
  /** A page/section/panel was viewed. */
  'view',
  /** Answers, split by the outcome the acting surface reported. */
  'answer.applied',
  'answer.sent',
  'answer.recorded',
  'answer.conflict',
  'answer.failed',
  'answer.unknown',
  /** The agent's acknowledgement of an answer was observed. */
  'acknowledgement',
  /** Candidate review decisions. */
  'review.promoted',
  'review.suppressed',
  /** Deferrals and returns. */
  'snooze.set',
  'snooze.returned',
  'snooze.woken',
  /** The user explicitly confirmed a wake ("Send & resume now"). */
  'wake.confirmed',
] as const

/** One counter name. */
export type DiagnosticCounter = typeof DIAGNOSTIC_COUNTERS[number]

/** One recent event: a counter name and when it happened. Nothing identifying. */
export interface DiagnosticEvent {
  readonly name: DiagnosticCounter
  readonly at: number
}

/** A read-only view of the counters at one moment. */
export interface DiagnosticsSnapshot {
  /** When this store started (or was last reset), epoch ms. */
  readonly startedAt: number
  /** Lifetime counts since `startedAt`, per counter. */
  readonly counts: Readonly<Record<DiagnosticCounter, number>>
  /** The retained ring, newest event first, at most the configured limit. */
  readonly recent: readonly DiagnosticEvent[]
  /** How many events were dropped from the ring because it was full. */
  readonly dropped: number
}

/** Stable mapping from an answer outcome to its counter. */
const ANSWER_COUNTER: Readonly<Record<AnswerOutcomeStatus, DiagnosticCounter>> = {
  applied: 'answer.applied',
  sent: 'answer.sent',
  recorded: 'answer.recorded',
  conflict: 'answer.conflict',
  failed: 'answer.failed',
  unknown: 'answer.unknown',
}

/** How many recent events the ring keeps by default. */
export const DIAGNOSTICS_RING_LIMIT = 200

/** The diagnostics store face. */
export interface Diagnostics {
  getSnapshot(): DiagnosticsSnapshot
  subscribe(listener: () => void): () => void
  /** Record one counter occurrence. */
  record(name: DiagnosticCounter, at?: number): void
  /** Record one answer outcome under the matching `answer.*` counter. */
  recordAnswer(status: AnswerOutcomeStatus, at?: number): void
  /** Clear every count and the ring; keeps the same listeners. */
  reset(): void
}

/** Construction options (all injectable for deterministic tests). */
export interface DiagnosticsOptions {
  readonly now?: () => number
  /** Ring capacity; clamped to 0–1000. */
  readonly ringLimit?: number
}

/** An all-zero count record. */
function zeroCounts(): Record<DiagnosticCounter, number> {
  return Object.fromEntries(DIAGNOSTIC_COUNTERS.map(name => [name, 0])) as Record<DiagnosticCounter, number>
}

/**
 * Create one local diagnostics store (one per client root).
 * @param options - clock and ring capacity.
 * @returns the store.
 */
export function createDiagnostics(options: DiagnosticsOptions = {}): Diagnostics {
  const now = options.now ?? Date.now
  const limit = Math.max(0, Math.min(1000, Math.trunc(options.ringLimit ?? DIAGNOSTICS_RING_LIMIT)))
  const listeners = new Set<() => void>()

  let counts = zeroCounts()
  let recent: readonly DiagnosticEvent[] = []
  let dropped = 0
  let startedAt = now()
  let snapshot: DiagnosticsSnapshot = { startedAt, counts, recent, dropped }

  const publish = (): void => {
    snapshot = { startedAt, counts, recent, dropped }
    for (const listener of [...listeners]) listener()
  }

  const record = (name: DiagnosticCounter, at?: number): void => {
    counts = { ...counts, [name]: counts[name] + 1 }
    const event: DiagnosticEvent = { name, at: at ?? now() }
    if (limit === 0) {
      dropped += 1
    } else {
      const next = [event, ...recent]
      if (next.length > limit) {
        next.length = limit
        dropped += 1
      }
      recent = next
    }
    publish()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    record,
    recordAnswer(status, at) {
      record(ANSWER_COUNTER[status], at)
    },
    reset() {
      counts = zeroCounts()
      recent = []
      dropped = 0
      startedAt = now()
      publish()
    },
  }
}

/**
 * The count of one counter in a snapshot.
 * @param snapshot - diagnostics snapshot.
 * @param name - counter name.
 * @returns the lifetime count (0 when never recorded).
 */
export function diagnosticCountOf(snapshot: DiagnosticsSnapshot, name: DiagnosticCounter): number {
  return snapshot.counts[name]
}

/**
 * The total number of events the counters have recorded.
 * @param snapshot - diagnostics snapshot.
 * @returns the sum of every count.
 */
export function diagnosticTotal(snapshot: DiagnosticsSnapshot): number {
  return DIAGNOSTIC_COUNTERS.reduce((total, name) => total + snapshot.counts[name], 0)
}
