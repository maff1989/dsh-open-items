/**
 * Behavioural tests for the app-scoped answer signal (Phase 1 H10 seed).
 *
 * The signal is tiny but it carries a safety property: it may hide a live
 * control only for the record that another surface actually answered, at the
 * version that surface acted on. These tests pin that property and the
 * observable contract every surface will subscribe to.
 */

import { describe, expect, it, vi } from 'vitest'

import { createAnswerSignalStore, EMPTY_ANSWER_SIGNAL_STATE } from '../../src/client/data/answer-signal'

describe('answer signal store', () => {
  it('starts empty and answers nothing', () => {
    const store = createAnswerSignalStore(() => 0)
    expect(store.answeredElsewhere('item-1', 1)).toBe(false)
    expect(EMPTY_ANSWER_SIGNAL_STATE.answered.size).toBe(0)
  })

  it('marks the answered record only, at the same or a newer version', () => {
    const store = createAnswerSignalStore(() => 1700000000000)
    store.publish('item-1', 4)

    expect(store.answeredElsewhere('item-1', 4)).toBe(true)
    // A surface rendering a *newer* version than the answer must not be hidden:
    // the record changed after the write, so it must re-read rather than pretend
    // the new version was answered.
    expect(store.answeredElsewhere('item-1', 5)).toBe(false)
    // A different record is untouched.
    expect(store.answeredElsewhere('item-2', 4)).toBe(false)
    // An older surface render is the one this signal protects.
    expect(store.answeredElsewhere('item-1', 3)).toBe(true)
    // A stale render of an older item version is likewise protected.
    store.publish('item-3', 7)
    expect(store.answeredElsewhere('item-3', 6)).toBe(true)
  })

  it('notifies subscribers once per publish and supports unsubscribe', () => {
    const store = createAnswerSignalStore(() => 0)
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)

    store.publish('item-1', 1)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().answered.get('item-1')).toEqual({ version: 1, at: 0 })

    store.publish('item-2', 3)
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    store.publish('item-3', 1)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('replaces an item signal only with a later write', () => {
    const store = createAnswerSignalStore(() => 0)
    store.publish('item-1', 2)
    store.publish('item-1', 5)
    expect(store.getSnapshot().answered.get('item-1')?.version).toBe(5)
  })
})
