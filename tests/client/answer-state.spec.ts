/**
 * Phase 2 answer-state store: pending attempts, observed outcomes and the
 * answered-elsewhere signal every mounted surface consumes.
 *
 * The safety property is negative-first: a write may hide a control only for the
 * record it actually wrote, at the version it acted on. A pending attempt is not
 * a success, a failure never invalidates another surface, and a stale token
 * cannot overwrite a newer attempt's outcome.
 */
import { describe, expect, it, vi } from 'vitest'

import {
  createAnswerStateStore,
  EMPTY_ANSWER_STATE,
} from '../../src/client/data/answer-state'
import { createAnswerSignalStore } from '../../src/client/data/answer-signal'

describe('answer state store', () => {
  it('starts empty and answers nothing', () => {
    const store = createAnswerStateStore(() => 0)
    expect(store.answeredElsewhere('item-1', 1)).toBe(false)
    expect(store.pendingOf('item-1')).toBeUndefined()
    expect(store.outcomeOf('item-1')).toBeUndefined()
    expect(store.recordOf('item-1')).toBeUndefined()
    expect(EMPTY_ANSWER_STATE.answered.size).toBe(0)
    expect(EMPTY_ANSWER_STATE.attempts.size).toBe(0)
    expect(EMPTY_ANSWER_STATE.outcomes.size).toBe(0)
  })

  it('marks the answered record only, at the same or a newer version', () => {
    const store = createAnswerStateStore(() => 1_700_000_000_000)
    store.publish('item-1', 4)
    expect(store.recordOf('item-1')).toEqual({ version: 4, at: 1_700_000_000_000 })

    expect(store.answeredElsewhere('item-1', 4)).toBe(true)
    // A surface rendering a newer version must not be hidden: the record moved on.
    expect(store.answeredElsewhere('item-1', 5)).toBe(false)
    // An older render is exactly what the signal protects.
    expect(store.answeredElsewhere('item-1', 3)).toBe(true)
    // Negative-first: a different record is untouched.
    expect(store.answeredElsewhere('item-2', 4)).toBe(false)
  })

  it('records the lifecycle state a write produced, when it is known', () => {
    const store = createAnswerStateStore(() => 10)
    store.publish('item-1', 2, 'resolved')
    expect(store.recordOf('item-1')).toEqual({ version: 2, at: 10, state: 'resolved' })
  })

  it('keeps a pending attempt distinct from success', () => {
    const store = createAnswerStateStore(() => 100)
    const attempt = store.beginAttempt({ itemId: 'item-1', version: 3, intent: 'answer' })

    expect(store.pendingOf('item-1')).toEqual(attempt)
    expect(store.getSnapshot().attempts.get('item-1')?.intent).toBe('answer')
    // Pending is intent, not a write: no control is disarmed yet.
    expect(store.answeredElsewhere('item-1', 3)).toBe(false)
    expect(store.outcomeOf('item-1')).toBeUndefined()

    expect(store.settleAttempt(attempt, { status: 'sent' })).toBe(true)
    expect(store.pendingOf('item-1')).toBeUndefined()
    expect(store.outcomeOf('item-1')).toEqual({ status: 'sent', version: 3, at: 100 })
    // A delivered answer at this version is still "answered elsewhere".
    expect(store.answeredElsewhere('item-1', 3)).toBe(true)
    expect(store.answeredElsewhere('item-2', 3)).toBe(false)
  })

  it('never turns a failure or conflict into an invalidation', () => {
    const store = createAnswerStateStore(() => 0)
    const failed = store.beginAttempt({ itemId: 'item-1', version: 2, intent: 'dismiss' })
    store.settleAttempt(failed, { status: 'failed', message: 'not applied' })
    expect(store.answeredElsewhere('item-1', 2)).toBe(false)
    expect(store.outcomeOf('item-1')).toMatchObject({ status: 'failed', message: 'not applied' })
    expect(store.recordOf('item-1')).toBeUndefined()

    const conflicted = store.beginAttempt({ itemId: 'item-2', version: 7, intent: 'answer' })
    store.settleAttempt(conflicted, { status: 'conflict', message: 'changed elsewhere' })
    expect(store.answeredElsewhere('item-2', 7)).toBe(false)
  })

  it('ignores a stale token after a newer attempt replaced it', () => {
    const store = createAnswerStateStore(() => 0)
    const first = store.beginAttempt({ itemId: 'item-1', version: 1, intent: 'answer' })
    const second = store.beginAttempt({ itemId: 'item-1', version: 2, intent: 'dismiss' })

    expect(store.pendingOf('item-1')?.id).toBe(second.id)
    // The slow surface cannot settle the newer attempt or overwrite its outcome.
    expect(store.settleAttempt(first, { status: 'applied' })).toBe(false)
    expect(store.outcomeOf('item-1')).toBeUndefined()
    expect(store.pendingOf('item-1')?.id).toBe(second.id)

    expect(store.settleAttempt(second, { status: 'applied', state: 'resolved' })).toBe(true)
    expect(store.outcomeOf('item-1')?.status).toBe('applied')
    expect(store.recordOf('item-1')).toEqual({ version: 2, at: 0, state: 'resolved' })
  })

  it('abandons an attempt without recording an outcome or a claim', () => {
    const store = createAnswerStateStore(() => 0)
    const attempt = store.beginAttempt({ itemId: 'item-1', version: 1, intent: 'answer' })
    expect(store.abandonAttempt(attempt)).toBe(true)
    expect(store.pendingOf('item-1')).toBeUndefined()
    expect(store.outcomeOf('item-1')).toBeUndefined()
    expect(store.answeredElsewhere('item-1', 1)).toBe(false)

    // The token is spent: a late settle must not resurrect it.
    expect(store.settleAttempt(attempt, { status: 'applied' })).toBe(false)
  })

  it('notifies subscribers per change and unsubscribes cleanly', () => {
    const store = createAnswerStateStore(() => 0)
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)

    store.publish('item-1', 1)
    expect(listener).toHaveBeenCalledTimes(1)
    const attempt = store.beginAttempt({ itemId: 'item-1', version: 2, intent: 'answer' })
    expect(listener).toHaveBeenCalledTimes(2)
    store.settleAttempt(attempt, { status: 'sent' })
    expect(listener).toHaveBeenCalledTimes(3)

    unsubscribe()
    store.publish('item-2', 1)
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('keeps the Phase 1 facade on the same store semantics', () => {
    const store = createAnswerSignalStore(() => 0)
    store.publish('item-1', 2)
    store.publish('item-1', 5)
    expect(store.getSnapshot().answered.get('item-1')?.version).toBe(5)
    expect(store.answeredElsewhere('item-1', 4)).toBe(true)
  })
})
