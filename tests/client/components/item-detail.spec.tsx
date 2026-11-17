// @vitest-environment jsdom
/**
 * ItemDetail: one detail anatomy for every layout, plus the read-only seat.
 *
 * The suite proves the header (kind, urgency, session, turn, age), the evidence
 * disclosure ("why you're seeing this", collapsed until asked), the answer-form
 * slot, the footer action slots, the close/back control and the History
 * variant that offers no live control.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

import { t } from './test-translate'
import type { OpenItemRecord } from '../../../src/shared/schema'
import type { QueueReason } from '../../../src/client/derive/queue'
import { DETAIL_WHY_KEY, ItemDetail, type ItemDetailProps } from '../../../src/client/ui/components/ItemDetail'

afterEach(cleanup)

/** Substitute `{name}` placeholders the way the locale runtime does. */

/** A stable clock three hours after the fixture was raised. */
const NOW = Date.UTC(2026, 0, 15, 18, 30, 0)
const THREE_HOURS = 3 * 60 * 60 * 1000

/** One durable record with a realistic default; every field is overridable. */
function makeItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return {
    schemaVersion: 3,
    id: 'item-1',
    origin: 'install-1',
    kind: 'decision',
    state: 'open',
    tier: 'structural',
    severity: 1,
    title: 'Keep 5 colours or 3?',
    body: 'The five colours are load-bearing for the legend.',
    quote: 'Should the legend keep five colours?',
    source: { sessionId: 'session-1', sessionTitle: 'Release review', turn: 4 },
    blocking: true,
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    deliveries: [],
    occurrences: [{ sessionId: 'session-1', seq: 12, seenAt: NOW - THREE_HOURS }],
    dedupeKey: 'dedupe-1',
    detectedBy: ['projection'],
    firstSeenAt: NOW - THREE_HOURS,
    lastSeenAt: NOW,
    updatedAt: NOW,
    version: 1,
    reopenCount: 0,
    retention: { class: 'active' },
    history: [{ at: NOW - THREE_HOURS, action: 'raised' }],
    ...overrides,
  }
}

/** Render the detail with a uniform clock and copy. */
function renderDetail(overrides: Partial<ItemDetailProps> = {}): void {
  const props: ItemDetailProps = { t, item: makeItem(), now: NOW, ...overrides }
  render(<ItemDetail {...props} />)
}

describe('item detail: header', () => {
  it('states kind, urgency, session, turn and age', () => {
    renderDetail()
    const region = screen.getByRole('region', { name: t('detail.aria') })
    expect(region.textContent).toContain(t('kind.decision'))
    expect(screen.getByText(t('detail.urgent'))).toBeTruthy()
    expect(screen.getByText('Release review')).toBeTruthy()
    expect(screen.getByText(t('detail.turn', { turn: 4 }))).toBeTruthy()
    expect(screen.getByText(t('detail.source', { time: '3h ago' }))).toBeTruthy()
    expect(screen.getByText(t('contract.reason.blocking'))).toBeTruthy()
  })

  it('uses the caller-resolved session label when one is passed', () => {
    renderDetail({ sessionTitle: 'Resolved catalogue title' })
    expect(screen.getByText('Resolved catalogue title')).toBeTruthy()
  })

  it('does not mark an ordinary record as urgent or blocking', () => {
    renderDetail({ item: makeItem({ severity: 2, blocking: false }) })
    expect(screen.queryByText(t('detail.urgent'))).toBeNull()
    expect(screen.queryByText(t('contract.reason.blocking'))).toBeNull()
  })
})

describe('item detail: evidence and prose', () => {
  const reasons: readonly QueueReason[] = [
    { kind: 'blocking' },
    { kind: 'severity', value: 1 },
    { kind: 'age', value: NOW - THREE_HOURS },
  ]

  it('keeps "why you are seeing this" collapsed until asked', () => {
    renderDetail({ reasons })
    const toggle = screen.getByRole('button', { name: t(DETAIL_WHY_KEY) })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('waiting 3h')).toBeNull()
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const list = screen.getByRole('list')
    expect(within(list).getByText(t('contract.reason.blocking'))).toBeTruthy()
    expect(within(list).getByText(t('detail.urgent'))).toBeTruthy()
    expect(within(list).getByText('waiting 3h')).toBeTruthy()
  })

  it('renders no evidence disclosure when there is no derived reason', () => {
    renderDetail()
    expect(screen.queryByRole('button', { name: t(DETAIL_WHY_KEY) })).toBeNull()
  })

  it('renders the body and a quote distinct from the title', () => {
    renderDetail()
    expect(screen.getByText('The five colours are load-bearing for the legend.')).toBeTruthy()
    expect(screen.getByText('Should the legend keep five colours?')).toBeTruthy()
  })

  it('does not print a quote that merely repeats the title', () => {
    const item = makeItem({ title: 'Keep 5 colours or 3?', quote: 'Keep 5 colours or 3?' })
    renderDetail({ item })
    expect(screen.queryByText('Keep 5 colours or 3?', { selector: 'blockquote' })).toBeNull()
  })
})

describe('item detail: slots and footer actions', () => {
  it('renders the caller answer form slot once', () => {
    renderDetail({ answerForm: <div>answer form slot</div> })
    expect(screen.getByText('answer form slot')).toBeTruthy()
  })

  it('renders the snooze slot and reports Dismiss and Open session', () => {
    const onDismiss = vi.fn()
    const onOpenSession = vi.fn()
    renderDetail({
      snoozeMenu: <button type="button">snooze slot</button>,
      onDismiss,
      onOpenSession,
    })
    expect(screen.getByText('snooze slot')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('detail.dismiss') }))
    fireEvent.click(screen.getByRole('button', { name: t('detail.openSession') }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onOpenSession).toHaveBeenCalledTimes(1)
  })

  it('omits the footer when the caller offers no action', () => {
    renderDetail({ answerForm: <div>answer form slot</div> })
    expect(screen.queryByRole('button', { name: t('detail.dismiss') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('detail.openSession') })).toBeNull()
  })

  it('offers the medium-layout Close and the pushed-layout Back controls', () => {
    const onClose = vi.fn()
    const onBack = vi.fn()
    renderDetail({ onClose, onBack })
    fireEvent.click(screen.getByRole('button', { name: t('detail.close') }))
    fireEvent.click(screen.getByRole('button', { name: t('detail.back') }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('states a stale record without claiming it is answerable', () => {
    renderDetail({ item: makeItem({ state: 'stale' }) })
    expect(screen.getByText(t('detail.stale'))).toBeTruthy()
  })
})

describe('item detail: read-only History seat', () => {
  it('shows the settled record and no live control', () => {
    const onDismiss = vi.fn()
    const onOpenSession = vi.fn()
    const item = makeItem({ state: 'resolved', resolvedAt: NOW - 60 * 60 * 1000 })
    renderDetail({
      item,
      readOnly: true,
      answerForm: <div>answer form slot</div>,
      snoozeMenu: <button type="button">snooze slot</button>,
      onDismiss,
      onOpenSession,
    })
    expect(screen.getByText(t('detail.resolved', { time: '1h ago' }))).toBeTruthy()
    expect(screen.queryByText('answer form slot')).toBeNull()
    expect(screen.queryByText('snooze slot')).toBeNull()
    expect(screen.queryByRole('button', { name: t('detail.dismiss') })).toBeNull()
    // The read-only seat still offers the way back into the record's context.
    expect(screen.getByRole('button', { name: t('detail.openSession') })).toBeTruthy()
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('uses the archived label for an archived record', () => {
    const item = makeItem({ state: 'archived', resolvedAt: NOW - 60 * 60 * 1000 })
    renderDetail({ item, readOnly: true })
    expect(screen.getByText(t('detail.archived', { time: '1h ago' }))).toBeTruthy()
  })

  it('makes no resolution claim before a settled moment exists', () => {
    renderDetail({ item: makeItem({ state: 'resolved' }), readOnly: true })
    expect(screen.queryByText(/Resolved/u)).toBeNull()
  })
})
