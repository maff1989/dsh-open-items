/**
 * App-scoped answer signal: the Phase 1 seed kept as a compatibility facade
 * over the Phase 2 answer-state store (`./answer-state.ts`).
 *
 * Mounted surfaces already import `createAnswerSignalStore` and the
 * `AnswerSignalStore` type from this module, and they rely on exactly two
 * behaviours: `publish(itemId, version)` after a successful write, and
 * `answeredElsewhere(itemId, version)` to disarm a control for a record another
 * surface settled. Both are unchanged here.
 *
 * Phase 2 moved the real model to `answer-state.ts` (pending attempts, observed
 * outcomes, per-record state). This module re-exports it under the old names so
 * an import does not have to move before its surface is rewritten; new code
 * should import from `./answer-state` directly. The old and new names refer to
 * the same store: `createAnswerSignalStore(now)` is `createAnswerStateStore(now)`.
 *
 * @module dsh-open-items/client/data/answer-signal
 */

import { createAnswerStateStore, type AnswerStateStore } from './answer-state'

export type {
  AnswerAttempt,
  AnswerAttemptInput,
  AnswerAttemptIntent,
  AnswerAttemptToken,
  AnswerOutcome,
  AnswerOutcomeInput,
  AnswerOutcomeStatus,
  AnswerSignal,
  AnswerSignalState,
  AnswerSignalStore,
  AnswerState,
  AnswerStateStore,
} from './answer-state'

export {
  EMPTY_ANSWER_STATE as EMPTY_ANSWER_SIGNAL_STATE,
} from './answer-state'

/**
 * Create one answer signal store (one per client root).
 *
 * Compatibility alias of {@link createAnswerStateStore}: the returned store has
 * the Phase 1 methods and the Phase 2 attempt/outcome methods.
 * @param now - injected clock for tests and diagnostics.
 * @returns the store.
 */
export function createAnswerSignalStore(now: () => number = Date.now): AnswerStateStore {
  return createAnswerStateStore(now)
}
