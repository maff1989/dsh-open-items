/**
 * Candidate decay policy (Phase 6 R3, decision D3; contract W4 report).
 *
 * A suggestion nobody reviewed must not accumulate forever. After a
 * configurable window (`candidateDecayDays`, default 14) the Host closes a
 * **candidate-tier** item itself instead of waiting for a review that never
 * comes. The close is an ordinary detector resolution — `resolved`,
 * `detected-closed`, actor `detector`, with {@link CANDIDATE_EXPIRED_UNREVIEWED_CODE}
 * in the payload and a `resolved` history entry — so History keeps the record
 * and `hello.candidateExpiry` can state how many closed and why (W4).
 *
 * Deliberate boundaries:
 * - **No suppressor is written.** "Expired, not reviewed" is not "not an item":
 *   the same ask may be suggested again if the agent raises it later, and the
 *   earlier expiry stays visible in History (Phase 6 R3).
 * - **Candidate tier only.** A promoted (structural) row, a tombstone, a
 *   snoozed item (a deferral is an explicit user choice) and a resolved or
 *   archived row are never touched.
 * - **Tier-wide.** The `todo/write:unfinished-plan` aggregate is candidate-tier,
 *   so it decays with the prose asks; this phase does not change what the gate
 *   emits (Phase 6 R4 precision tuning is deferred).
 * - **Bounded.** At most {@link CANDIDATE_DECAY_MAX_PER_PASS} rows are closed in
 *   one pass. Close-the-oldest-first is a natural cursor: the closed rows leave
 *   the eligible set, so the next pass continues where this one stopped.
 *
 * The planning function is pure so the window boundary is testable; the store
 * applies the plan through its ordinary CAS write path.
 *
 * @module dsh-open-items/host/candidate-decay
 */
import { isCandidateRecord } from '../shared/records'
import type { OpenItemRecord } from '../shared/schema'
import { DAY_MS } from './retention'

/**
 * Default window before an unreviewed candidate is closed automatically.
 *
 * Fourteen days is long enough for a suggestion to survive a normal working
 * week plus an absence, and short enough that an ignored backlog cannot grow
 * without bound. Chosen here because the shared `LIMITS` module is frozen for
 * this phase; a deployment overrides it with `candidateDecayDays`.
 */
export const DEFAULT_CANDIDATE_DECAY_DAYS = 14

/**
 * Detector closure code recorded on an auto-closed suggestion.
 *
 * The name deliberately follows the shipped `prose-gate:` closure vocabulary
 * (`superseded-by-cap`, `duplicate-of-promoted`) so a client maps one detector
 * family; the pass itself is tier-wide, so the plan aggregate carries it too.
 */
export const CANDIDATE_EXPIRED_UNREVIEWED_CODE = 'prose-gate:expired-unreviewed'

/**
 * Upper bound on candidate closures one pass may write.
 *
 * A sweep is periodic, so deferring the tail to the next pass is cheap and
 * keeps a large backlog from turning one sweep into an unbounded write burst.
 * The pass reports `deferred: true` when the bound left rows behind.
 */
export const CANDIDATE_DECAY_MAX_PER_PASS = 200

/** Policy inputs of one decay pass. */
export interface CandidateDecayPolicy {
  /** Current millisecond timestamp (the store's clock at sweep time). */
  readonly now: number
  /** Days an unreviewed candidate stays live; `0` (or a negative/non-finite value) disables decay. */
  readonly candidateDecayDays: number
  /** Per-pass write bound; defaults to {@link CANDIDATE_DECAY_MAX_PER_PASS}. */
  readonly maxPerPass?: number
}

/** One candidate-decay pass's outcome (Phase 6 R3; reported like a backfill pass). */
export interface CandidateDecayReport {
  /** Candidate-tier suggestions eligible when the pass started (including any deferred tail). */
  readonly eligible: number
  /** How many were closed this pass (never more than `maxPerPass`). */
  readonly closed: number
  /** True when the per-pass bound left eligible rows for the next sweep. */
  readonly deferred: boolean
  /** Wall-clock duration of the pass in milliseconds. */
  readonly durationMs: number
}

/** What one decay pass should close. */
export interface CandidateDecayPlan {
  /** Oldest-first candidates to close, at most the per-pass bound. */
  readonly expire: readonly OpenItemRecord[]
  /** How many candidates were eligible in total, including the deferred tail. */
  readonly eligible: number
}

/**
 * Plan one decay pass: candidate-tier items in `open`/`stale` whose
 * `firstSeenAt` is at least `candidateDecayDays` old.
 * @param records - all stored records (any state).
 * @param policy - current time, window and optional write bound.
 * @returns the bounded plan and the eligible total.
 */
export function planCandidateDecay(
  records: readonly OpenItemRecord[],
  policy: CandidateDecayPolicy,
): CandidateDecayPlan {
  const days = policy.candidateDecayDays
  // `0` is the documented kill switch; a broken value disables rather than
  // closing everything because a mis-set window must never sweep the inbox.
  if (!Number.isFinite(days) || days <= 0) return { expire: [], eligible: 0 }
  const cutoff = policy.now - days * DAY_MS
  const eligible = records.filter(record => isCandidateRecord(record) && record.firstSeenAt <= cutoff)
  const bound = Math.max(1, Math.trunc(policy.maxPerPass ?? CANDIDATE_DECAY_MAX_PER_PASS))
  eligible.sort((left, right) =>
    left.firstSeenAt - right.firstSeenAt || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
  return { expire: eligible.slice(0, bound), eligible: eligible.length }
}
