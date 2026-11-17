// @vitest-environment jsdom
/**
 * Shared UI foundations: the deterministic render fixtures, the focus helpers,
 * the queue keyboard map with its guards and keycaps, and the polite/assertive
 * announcement channels.
 *
 * These are foundation tests, not component tests: the fixtures must satisfy the
 * shared record contract, the keyboard helper must be provable without a
 * browser, and the announcer must write one region per call.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { act, cleanup, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'

import {
  KEYBOARD_KEYCAPS,
  keycapsOf,
  type KeyboardAction,
} from '../../../src/client/data/copy-contract'
import { LiveStatus, useAnnouncer, type Announcer } from '../../../src/client/ui/components/announce'
import {
  FIXTURE_NOW,
  RENDER_FIXTURES,
  fixtureId,
  fixtureOf,
  makeItem,
  queueFixture,
  type FixtureKey,
} from '../../../src/client/ui/components/fixtures'
import {
  focusElement,
  focusIfRequested,
  nextRowId,
  restoreFocus,
} from '../../../src/client/ui/components/focus'
import {
  createQueueKeyboard,
  queueKeyActionOf,
  queueKeycaps,
  type KeyGesture,
  type QueueKeyboardActions,
  type QueueKeyboardProbes,
} from '../../../src/client/ui/components/keyboard'
import { isAuthoredApproval } from '../../../src/shared/item-origin'
import type { OpenItemRecord } from '../../../src/shared/schema'

/** The announcer of the most recently rendered harness. */
let captured: Announcer | undefined

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  captured = undefined
})

/** Every shape the Phase 3 catalogue must cover, in catalogue order. */
const REQUIRED_FIXTURES: readonly FixtureKey[] = [
  'authoredApproval',
  'mirroredApproval',
  'optionQuestion',
  'freeTextDecision',
  'task',
  'awaiting',
  'failedDelivery',
  'candidate',
  'snoozed',
  'resolved',
  'severityFyi',
  'longTitle',
  'missingSessionTitle',
  'cjkRtlText',
]

/** Assert one record has the fields every render surface relies on. */
function expectCompleteRecord(item: OpenItemRecord): void {
  expect(item.schemaVersion).toBe(3)
  expect(item.id).toMatch(/^[0-9a-f-]{36}$/u)
  expect(item.origin).not.toBe('')
  expect(typeof item.title).toBe('string')
  expect(typeof item.body).toBe('string')
  expect(item.source.sessionId).not.toBe('')
  expect(item.dedupeKey).not.toBe('')
  expect(Number.isFinite(item.firstSeenAt)).toBe(true)
  expect(Number.isFinite(item.lastSeenAt)).toBe(true)
  expect(Number.isFinite(item.updatedAt)).toBe(true)
  expect(item.version).toBeGreaterThanOrEqual(1)
  expect(item.reopenCount).toBeGreaterThanOrEqual(0)
  expect(['structural', 'candidate']).toContain(item.tier)
  expect(['open', 'snoozed', 'awaiting', 'stale', 'archived', 'resolved']).toContain(item.state)
  expect([1, 2, 3]).toContain(item.severity)
  expect(['active', 'archived']).toContain(item.retention.class)
  expect(Array.isArray(item.deliveries)).toBe(true)
  expect(Array.isArray(item.occurrences)).toBe(true)
  expect(Array.isArray(item.history)).toBe(true)
  expect(Array.isArray(item.detectedBy)).toBe(true)
  expect(typeof item.reply.freeText).toBe('boolean')
}

describe('render fixtures', () => {
  it('covers every required shape with a stable, unique identity', () => {
    expect(RENDER_FIXTURES.map(fixture => fixture.key)).toEqual(REQUIRED_FIXTURES)
    const ids = RENDER_FIXTURES.map(fixture => fixture.item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(RENDER_FIXTURES.every(fixture => fixture.item.id.startsWith('0192f1c0-'))).toBe(true)
    for (const fixture of RENDER_FIXTURES) expectCompleteRecord(fixture.item)
  })

  it('builds deterministic defaults that every field can override', () => {
    const first = makeItem()
    const second = makeItem()
    expect(first).toEqual(second)
    expect(first.id).toBe(fixtureId(0))
    expect(first.firstSeenAt).toBeLessThanOrEqual(FIXTURE_NOW)

    const overridden = makeItem({ id: fixtureId(999), title: 'A different title' })
    expect(overridden.id).toBe(fixtureId(999))
    expect(overridden.title).toBe('A different title')
    expect(overridden.source.sessionId).toBe(first.source.sessionId)
  })

  it('classifies authored and mirrored approvals from the shared predicate', () => {
    expect(isAuthoredApproval(fixtureOf('authoredApproval'))).toBe(true)
    expect(isAuthoredApproval(fixtureOf('mirroredApproval'))).toBe(false)
    expect(fixtureOf('authoredApproval').source.approvalId).toBeUndefined()
    expect(fixtureOf('mirroredApproval').source.approvalId).toBeDefined()
  })

  it('covers the answerable record shapes', () => {
    const option = fixtureOf('optionQuestion')
    expect(option.reply.controls).toContain('option')
    expect(option.reply.options?.length).toBeGreaterThanOrEqual(2)
    expect(option.reply.options?.length).toBeLessThanOrEqual(4)
    expect(option.options).toEqual(option.reply.options)

    const freeText = fixtureOf('freeTextDecision')
    expect(freeText.reply.freeText).toBe(true)
    expect(freeText.reply.controls).toEqual(['text'])

    expect(fixtureOf('task').kind).toBe('task')
    expect(fixtureOf('task').reply.controls).toContain('task-action')
  })

  it('covers the waiting, failure and history shapes', () => {
    const awaiting = fixtureOf('awaiting')
    expect(awaiting.state).toBe('awaiting')
    expect(awaiting.acknowledgement?.state).toBe('pending')

    const failed = fixtureOf('failedDelivery')
    expect(failed.deliveries.at(-1)?.state).toBe('failed')
    expect(failed.deliveries.at(-1)?.failure?.code).toBe('session-archived')

    const snoozed = fixtureOf('snoozed')
    expect(snoozed.state).toBe('snoozed')
    expect(snoozed.snoozedUntil).toBeGreaterThan(FIXTURE_NOW)

    const resolved = fixtureOf('resolved')
    expect(resolved.state).toBe('resolved')
    expect(resolved.resolution?.kind).toBe('answered')
    expect(resolved.resolvedAt).toBeLessThan(FIXTURE_NOW)
    expect(resolved.acknowledgement?.state).toBe('observed')
  })

  it('covers the review, FYI, long-title, untitled-session and bidi cases', () => {
    const candidate = fixtureOf('candidate')
    expect(candidate.tier).toBe('candidate')
    expect(candidate.quote).not.toBe('')
    expect(typeof candidate.source.turn).toBe('number')
    expect(candidate.detectedBy).toContain('llm')

    expect(fixtureOf('severityFyi').severity).toBe(3)
    expect(fixtureOf('longTitle').title.length).toBeGreaterThan(160)
    expect(fixtureOf('missingSessionTitle').source.sessionTitle).toBeUndefined()

    const bidi = fixtureOf('cjkRtlText')
    expect(bidi.title).toMatch(/[\u0600-\u06ff]/u)
    expect(bidi.title).toMatch(/[\u3040-\u30ff\u4e00-\u9fff]/u)
  })

  it('builds a deterministic 15-row queue across six sessions', () => {
    const queue = queueFixture()
    expect(queue).toHaveLength(15)
    expect(new Set(queue.map(item => item.source.sessionId)).size).toBe(6)
    expect(new Set(queue.map(item => item.id)).size).toBe(15)
    for (const item of queue) expectCompleteRecord(item)
    expect(queue.some(item => item.state === 'awaiting')).toBe(true)
    expect(queue.some(item => item.state === 'snoozed')).toBe(true)
    expect(queue.some(item => item.state === 'resolved')).toBe(true)
    expect(queue.some(item => item.tier === 'candidate')).toBe(true)
    expect(queue.some(item => item.deliveries.at(-1)?.state === 'failed')).toBe(true)
    expect(queueFixture()).toEqual(queue)
    // The preview queue must not reuse a catalogue id (a screenshot selector
    // keyed by id would otherwise render two states as one).
    const catalogueIds = new Set(RENDER_FIXTURES.map(fixture => fixture.item.id))
    expect(queue.every(item => !catalogueIds.has(item.id))).toBe(true)
  })
})

/** Append one focusable button with a known id. */
function addButton(id: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.id = id
  button.textContent = id
  document.body.append(button)
  return button
}

describe('focus helpers', () => {
  it('picks the row that takes the removed row’s place, then the previous one', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(nextRowId(rows, 'a')).toBe('b')
    expect(nextRowId(rows, 'b')).toBe('c')
    expect(nextRowId(rows, 'c')).toBe('b')
    expect(nextRowId([{ id: 'only' }], 'only')).toBeNull()
    expect(nextRowId(rows, 'missing')).toBeNull()
    expect(nextRowId([], 'a')).toBeNull()
  })

  it('focuses by id and by ref, refusing unknown and detached targets', () => {
    const byId = addButton('focus-by-id')
    expect(focusElement('focus-by-id')).toBe(true)
    expect(document.activeElement).toBe(byId)

    const byRef = addButton('focus-by-ref')
    expect(focusElement({ current: byRef })).toBe(true)
    expect(document.activeElement).toBe(byRef)

    expect(focusElement('focus-missing')).toBe(false)
    expect(focusElement('')).toBe(false)
    expect(focusElement(null)).toBe(false)
    expect(focusElement(undefined)).toBe(false)
    const detached = document.createElement('button')
    expect(focusElement(detached)).toBe(false)
    expect(document.activeElement).toBe(byRef)
  })

  it('restores a trigger and falls back when the trigger left the document', () => {
    const trigger = addButton('restore-trigger')
    const elsewhere = addButton('restore-elsewhere')
    elsewhere.focus()
    expect(restoreFocus(trigger)).toBe(true)
    expect(document.activeElement).toBe(trigger)

    trigger.remove()
    const fallback = addButton('restore-fallback')
    expect(restoreFocus(trigger, fallback)).toBe(true)
    expect(document.activeElement).toBe(fallback)
  })

  it('never steals focus without an explicit one-shot request', () => {
    const current = addButton('request-current')
    const target = addButton('request-target')
    current.focus()

    expect(focusIfRequested(undefined, target)).toBe(false)
    expect(document.activeElement).toBe(current)
    expect(focusIfRequested(false, target)).toBe(false)
    expect(document.activeElement).toBe(current)
    expect(focusIfRequested(true, target)).toBe(true)
    expect(document.activeElement).toBe(target)
    expect(focusIfRequested(true, 'request-missing')).toBe(false)
  })
})

/** A keyboard helper whose every action records into `calls`. */
function keyboardWith(probes: QueueKeyboardProbes = {}): {
  readonly keyboard: ReturnType<typeof createQueueKeyboard>
  readonly calls: KeyboardAction[]
} {
  const calls: KeyboardAction[] = []
  const actionMap: Record<string, () => void> = {}
  for (const action of Object.keys(KEYBOARD_KEYCAPS) as KeyboardAction[]) {
    actionMap[action] = () => { calls.push(action) }
  }
  const actions = actionMap as QueueKeyboardActions
  return { keyboard: createQueueKeyboard({ actions, ...probes }), calls }
}

/** One key gesture, defaulting to plain J. */
function keyOf(overrides: Partial<KeyGesture> = {}): KeyGesture {
  return { key: 'j', ...overrides }
}

describe('queue keyboard helper', () => {
  it('maps the Phase 0 keys to actions and their handlers', () => {
    const { keyboard, calls } = keyboardWith()
    const cases: readonly (readonly [KeyGesture, KeyboardAction])[] = [
      [keyOf({ key: 'j' }), 'next'],
      [keyOf({ key: 'J' }), 'next'],
      [keyOf({ key: 'k' }), 'previous'],
      [keyOf({ key: 'Enter' }), 'select'],
      [keyOf({ key: 'Escape' }), 'clear'],
      [keyOf({ key: 'Enter', ctrlKey: true }), 'send'],
      [keyOf({ key: 'Enter', metaKey: true }), 'send'],
      [keyOf({ key: 's' }), 'snooze'],
      [keyOf({ key: 'd' }), 'dismiss'],
      [keyOf({ key: '?' }), 'sheet'],
    ]
    for (const [gesture, expected] of cases) {
      expect(keyboard.handleKey(gesture)).toBe(expected)
      expect(calls.at(-1)).toBe(expected)
    }
    expect(calls).toEqual([
      'next', 'next', 'previous', 'select', 'clear',
      'send', 'send', 'snooze', 'dismiss', 'sheet',
    ])
  })

  it('accepts a DOM KeyboardEvent structurally', () => {
    const { keyboard, calls } = keyboardWith()
    expect(keyboard.handleKey(new KeyboardEvent('keydown', { key: 'j' }))).toBe('next')
    expect(keyboard.handleKey(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }))).toBe('send')
    expect(calls).toEqual(['next', 'send'])
  })

  it('never fires while typing, composing, repeating, consumed or modal', () => {
    const { keyboard, calls } = keyboardWith()
    expect(keyboard.handleKey(keyOf({ isComposing: true }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ key: 'Process' }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ keyCode: 229 }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ defaultPrevented: true }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ repeat: true }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ ctrlKey: true }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ altKey: true }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ shiftKey: true }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ key: 'x' }))).toBeNull()
    expect(calls).toEqual([])
  })

  it('honours the enabled, editable and modal probes on every key', () => {
    let enabled = true
    let editable = false
    let modal = false
    const { keyboard, calls } = keyboardWith({
      enabled: () => enabled,
      isEditable: () => editable,
      isModalOpen: () => modal,
    })

    editable = true
    expect(keyboard.handleKey(keyOf())).toBeNull()
    editable = false
    modal = true
    expect(keyboard.handleKey(keyOf())).toBeNull()
    modal = false
    enabled = false
    expect(keyboard.handleKey(keyOf())).toBeNull()
    enabled = true
    expect(keyboard.handleKey(keyOf())).toBe('next')
    expect(calls).toEqual(['next'])
  })

  it('honours the platform primary modifier', () => {
    const control = keyboardWith({ primary: 'control' }).keyboard
    expect(control.handleKey(keyOf({ key: 'Enter', ctrlKey: true }))).toBe('send')
    expect(control.handleKey(keyOf({ key: 'Enter', metaKey: true }))).toBeNull()

    const meta = keyboardWith({ primary: 'meta' }).keyboard
    expect(meta.handleKey(keyOf({ key: 'Enter', metaKey: true }))).toBe('send')
    expect(meta.handleKey(keyOf({ key: 'Enter', ctrlKey: true }))).toBeNull()
  })

  it('does nothing for a matched action that the surface has not wired', () => {
    const calls: KeyboardAction[] = []
    const keyboard = createQueueKeyboard({ actions: { next: () => { calls.push('next') } } })
    expect(keyboard.handleKey(keyOf({ key: 'd' }))).toBeNull()
    expect(keyboard.handleKey(keyOf({ key: 'j' }))).toBe('next')
    expect(calls).toEqual(['next'])
  })

  it('classifies without a surface and never dispatches on its own', () => {
    expect(queueKeyActionOf(keyOf())).toBe('next')
    expect(queueKeyActionOf(keyOf({ key: 'Enter', ctrlKey: true }))).toBe('send')
    expect(queueKeyActionOf(keyOf(), { enabled: () => false })).toBeNull()
    expect(queueKeyActionOf(keyOf(), { isEditable: () => true })).toBeNull()
    expect(queueKeyActionOf(keyOf(), { isModalOpen: () => true })).toBeNull()
  })

  it('resolves every keycap through the copy contract', () => {
    const caps = queueKeycaps('Ctrl')
    for (const action of Object.keys(KEYBOARD_KEYCAPS) as KeyboardAction[]) {
      expect(caps[action]).toEqual(keycapsOf(action, 'Ctrl'))
    }
    expect(caps.next).toEqual(['J'])
    expect(caps.previous).toEqual(['K'])
    expect(caps.clear).toEqual(['Esc'])
    expect(caps.sheet).toEqual(['?'])
    expect(queueKeycaps('Ctrl').send).toEqual(['Ctrl', '↵'])
    expect(queueKeycaps('⌘').send).toEqual(['⌘', '↵'])
    expect(keyboardWith().keyboard.keycaps('⌘')).toEqual(queueKeycaps('⌘'))
  })
})

/** One surface: the announcer hook plus its one LiveStatus. */
function AnnouncerHarness(): ReactElement {
  const announcer = useAnnouncer()
  captured = announcer
  return <LiveStatus {...announcer.live} />
}

/** Render the harness and expose the announcer it created. */
function renderAnnouncer(): {
  readonly announcer: Announcer
  readonly unmount: () => void
} {
  captured = undefined
  const view = render(<AnnouncerHarness />)
  if (captured === undefined) throw new Error('the announcer was not captured')
  return { announcer: captured, unmount: view.unmount }
}

describe('announcer', () => {
  it('renders one polite and one assertive region from the first render', () => {
    renderAnnouncer()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toBe('')
    expect(screen.getByRole('alert').textContent).toBe('')
  })

  it('announces a routine outcome politely and only once', () => {
    const { announcer } = renderAnnouncer()
    act(() => { announcer.announce('Saved to the queue.') })
    expect(screen.getByRole('status').textContent).toBe('Saved to the queue.')
    expect(screen.getByRole('alert').textContent).toBe('')
    expect(screen.getAllByRole('status')).toHaveLength(1)

    // A repeated identical outcome must not write the text twice.
    act(() => { announcer.announce('Saved to the queue.') })
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getAllByText('Saved to the queue.')).toHaveLength(1)
  })

  it('announces a failure assertively and clears the polite channel', () => {
    const { announcer } = renderAnnouncer()
    act(() => { announcer.announce('Saved to the queue.') })
    act(() => { announcer.announceFailure('Not sent — the session is archived.') })
    expect(screen.getByRole('alert').textContent).toBe('Not sent — the session is archived.')
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('uses one channel per call as the caller moves between outcomes', () => {
    const { announcer } = renderAnnouncer()
    act(() => { announcer.announceFailure('Failed once.') })
    act(() => { announcer.announce('Done.') })
    expect(screen.getByRole('alert').textContent).toBe('')
    expect(screen.getByRole('status').textContent).toBe('Done.')

    act(() => { announcer.announceFailure('Failed twice.') })
    expect(screen.getByRole('status').textContent).toBe('')
    expect(screen.getByRole('alert').textContent).toBe('Failed twice.')
  })

  it('ignores blank messages instead of announcing silence', () => {
    const { announcer } = renderAnnouncer()
    act(() => {
      announcer.announce('   ')
      announcer.announceFailure('')
    })
    expect(screen.getByRole('status').textContent).toBe('')
    expect(screen.getByRole('alert').textContent).toBe('')
  })

  it('cleans up on unmount and ignores a late announcement', () => {
    const { announcer, unmount } = renderAnnouncer()
    act(() => { announcer.announce('Before unmount.') })
    unmount()
    expect(() => { announcer.announce('After unmount.') }).not.toThrow()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
