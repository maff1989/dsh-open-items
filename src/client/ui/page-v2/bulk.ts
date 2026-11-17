/**
 * Sequential bulk writes for the Phase 4 page.
 *
 * The client transport has no batch method (the Phase 2 `batch` endpoint exists
 * on the wire, but the page's injected seams are the single-item `dismiss` and
 * `snooze`), so a bulk action is deliberately a sequential loop with the same
 * per-item CAS write as a single action. This module keeps that loop honest and
 * testable:
 *
 * - one refused item never stops the rest, and its own reason is kept;
 * - every write that landed keeps its own undo seam, and the one Undo reverses
 *   all of them (newest first) and reports any reversal that failed;
 * - nothing is aggregated into a success claim here. The caller decides how to
 *   state the per-item outcome; this module only returns facts.
 *
 * @module dsh-open-items/client/ui/page-v2/bulk
 */
import type { OpenItemRecord } from '../../../shared/schema'

/** One item write's result, matching the page's injected `dismiss`/`snooze`. */
export interface BulkWriteResult {
  readonly item: OpenItemRecord
  readonly undo?: () => Promise<void>
}

/** One landed write and its reversal, when the route supports one. */
export interface BulkWriteSuccess {
  readonly item: OpenItemRecord
  readonly undo?: () => Promise<void>
}

/** One refused write, with the reason it must keep beside its row. */
export interface BulkWriteFailure {
  readonly item: OpenItemRecord
  readonly message: string
}

/** Outcome of one reversal attempt. */
export interface BulkUndoResult {
  /** Writes the reversal confirmed. */
  readonly undone: number
  /** Writes the reversal could not confirm, with their reasons. */
  readonly failures: readonly BulkWriteFailure[]
}

/** What one bulk pass does to each item. */
export type BulkPlan =
  | { readonly intent: 'dismiss' }
  | { readonly intent: 'snooze'; readonly until: number }

/** The injected write seams plus the one post-write hook the page owns. */
export interface BulkSeams {
  /** Dismiss one item (the single-item seam). */
  readonly dismiss?: (item: OpenItemRecord) => Promise<BulkWriteResult>
  /** Snooze one item until an instant (the single-item seam). */
  readonly snooze?: (item: OpenItemRecord, until: number) => Promise<BulkWriteResult>
  /** Called after each landed write, so the page can publish the answered version. */
  readonly onWritten?: (item: OpenItemRecord) => void
  /**
   * Localized reason a target was not written because its seam is absent. The
   * page guards against this; the helper keeps the failure honest if a caller
   * does not, instead of inventing English inside this data helper.
   */
  readonly unavailableReason: string
}

/** Everything one bulk pass observed. */
export interface BulkRunResult {
  readonly done: readonly BulkWriteSuccess[]
  readonly failures: readonly BulkWriteFailure[]
  /** Reverse every landed write; never throws. */
  readonly undo: () => Promise<BulkUndoResult>
}

/** The normalized reason of one thrown write. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Run one bulk action as sequential single-item writes.
 *
 * @param items - targets in the order the reader sees them.
 * @param plan - dismiss, or snooze to one instant chosen once for the batch.
 * @param seams - the single-item write seams and the post-write hook.
 * @returns the per-item facts and the one reversal seam.
 */
export async function runBulkWrites(
  items: readonly OpenItemRecord[],
  plan: BulkPlan,
  seams: BulkSeams,
): Promise<BulkRunResult> {
  const done: BulkWriteSuccess[] = []
  const failures: BulkWriteFailure[] = []
  for (const item of items) {
    try {
      const result = plan.intent === 'dismiss'
        ? await seams.dismiss?.(item)
        : await seams.snooze?.(item, plan.until)
      if (result === undefined) {
        failures.push({ item, message: seams.unavailableReason })
        continue
      }
      const success: BulkWriteSuccess = result.undo === undefined
        ? { item: result.item }
        : { item: result.item, undo: result.undo }
      done.push(success)
      seams.onWritten?.(item)
    } catch (error) {
      failures.push({ item, message: messageOf(error) })
    }
  }
  return {
    done,
    failures,
    async undo() {
      let undone = 0
      const undoFailures: BulkWriteFailure[] = []
      // Newest first: a later write's reversal may depend on an earlier one.
      for (const success of [...done].reverse()) {
        if (success.undo === undefined) continue
        try {
          await success.undo()
          undone += 1
        } catch (error) {
          undoFailures.push({ item: success.item, message: messageOf(error) })
        }
      }
      return { undone, failures: undoFailures }
    },
  }
}
