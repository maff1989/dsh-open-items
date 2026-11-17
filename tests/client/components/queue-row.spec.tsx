// @vitest-environment jsdom
/**
 * QueueRow: the one scan projection every surface renders.
 *
 * Proves the contract-visible parts of the row — the two-line title class, the
 * why/urgency words, the session label, the age/status chip (snoozed, awaiting,
 * failed, new), selection with `aria-expanded`/`aria-controls`, the quiet
 * action slot, the review variant and the `div` root a review card composes.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

import { t } from './test-translate'
import { QUEUE_COMPONENT_STYLES } from '../../../src/client/ui/components/queue-styles'
import { QueueRow } from '../../../src/client/ui/components/QueueRow'
import type { OpenItemRecord } from '../../../src/shared/schema'

afterEach(cleanup)

/** A fixed clock: 60 000 means "one minute past the epoch" for every label. */
const NOW = 3_600_000

/** Substitute `{name}` placeholders the way the locale runtime does. */

/** One durable record, with every field overridable. */
function makeItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return {
    schemaVersion: 3,
    id: 'item-1',
    origin: 'install-1',
    kind: 'decision',
    state: 'open',
    tier: 'structural',
    severity: 2,
    title: 'Keep 5 colours or 3?',
    body: 'The five colours are load-bearing for the legend.',
    source: { sessionId: 'session-1', sessionTitle: 'dsh-highlights review', turn: 4 },
    blocking: false,
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    deliveries: [],
    occurrences: [{ sessionId: 'session-1', seq: 12, seenAt: 1 }],
    dedupeKey: 'dedupe-1',
    detectedBy: ['projection'],
    firstSeenAt: NOW - 120_000,
    lastSeenAt: NOW - 60_000,
    updatedAt: NOW - 60_000,
    version: 1,
    reopenCount: 0,
    retention: { class: 'active' },
    history: [{ at: NOW - 120_000, action: 'raised' }],
    ...overrides,
  }
}

/** Render one row inside a list. */
function renderRow(
  overrides: Partial<OpenItemRecord> = {},
  props: Partial<Parameters<typeof QueueRow>[0]> = {},
): ReturnType<typeof render> {
  return render(
    <ul>
      <QueueRow
        item={makeItem(overrides)}
        t={t}
        now={NOW}
        onSelect={vi.fn()}
        {...props}
      />
    </ul>,
  )
}

describe('QueueRow scan projection', () => {
  it('renders the title as a two-line class beside the session and the age chip', () => {
    renderRow()
    const title = screen.getByText('Keep 5 colours or 3?')
    expect(title.className).toContain('dsh-oi-qrowTitle')
    expect(screen.getByText('dsh-highlights review').className).toContain('dsh-oi-qrowSession')
    const chip = screen.getByText('waiting 2m')
    expect(chip.className).toContain('dsh-oi-qrowChip')
    expect(chip.getAttribute('data-tone')).toBe('age')
    expect(chip.getAttribute('aria-label')).toBe('Waiting 2m')
  })

  it('states urgency and why in words, with the dot as decoration only', () => {
    const { container } = renderRow({ severity: 1, blocking: true })
    expect(screen.getByText('Blocking · Urgent').className).toContain('dsh-oi-qrowWhy')
    expect(container.querySelector('.dsh-oi-qrowMark')?.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('.dsh-oi-qrowMark [data-state]')?.getAttribute('data-state'))
      .toBe('error')
  })

  it('does not repeat the age or the newness in the why phrase', () => {
    renderRow({ firstSeenAt: NOW - 26 * 3_600_000 }, { isNew: true })
    expect(screen.queryByText(/Blocking|Urgent/u)).toBeNull()
    expect(screen.getByText('New').getAttribute('data-tone')).toBe('new')
  })

  it('shows the snoozed return time instead of the age', () => {
    const { container } = renderRow({ state: 'snoozed', snoozedUntil: NOW + 2 * 3_600_000 })
    const chip = screen.getByText('Wakes in 2h')
    expect(chip.getAttribute('data-tone')).toBe('snoozed')
    expect(chip.getAttribute('aria-label')).toBe('Snoozed, wakes in 2h')
    expect(container.textContent).not.toContain('waiting')
  })

  it('shows the waiting claim for an awaiting item', () => {
    renderRow({ state: 'awaiting' })
    const chip = screen.getByText('Waiting on the agent')
    expect(chip.getAttribute('data-tone')).toBe('awaiting')
    expect(chip.getAttribute('aria-label')).toBe(t('contract.claim.awaiting'))
  })

  it('shows the contract failed claim with the host reason for a failed delivery', () => {
    renderRow({
      deliveries: [{
        deliveryId: 'delivery-1',
        at: NOW - 30_000,
        track: 'session-message',
        payload: { type: 'text', text: 'Ship it' },
        state: 'failed',
        failure: { code: 'session-archived', message: 'the session is archived' },
      }],
    })
    const chip = screen.getByText('Not sent — session archived.')
    expect(chip.getAttribute('data-tone')).toBe('failed')
    expect(screen.queryByText(/waiting/u)).toBeNull()
  })

  it('marks newness in the chip and names it for screen readers', () => {
    renderRow({ id: 'item-new' }, { isNew: true })
    const chip = screen.getByText('New')
    expect(chip.getAttribute('aria-label')).toBe('New since your last visit')
  })

  it('falls back to the honest untitled-session label', () => {
    renderRow({ source: { sessionId: 'session-1' } })
    expect(screen.getByText('(untitled session)')).toBeTruthy()
  })
})

describe('QueueRow selection and expansion', () => {
  it('exposes aria-expanded and the controlled region while selected', () => {
    const onSelect = vi.fn()
    renderRow({}, { selected: true, expandableId: 'dsh-oi-detail-item-1', onSelect })
    const button = screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' })
    expect(button.tagName).toBe('BUTTON')
    expect(button.tabIndex).toBe(0)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.getAttribute('aria-controls')).toBe('dsh-oi-detail-item-1')
    expect(button.getAttribute('aria-current')).toBe('true')
    fireEvent.click(button)
    expect(onSelect).toHaveBeenCalledWith('item-1')
    expect(document.querySelector('.dsh-oi-qrow')?.getAttribute('data-selected')).toBe('true')
  })

  it('is collapsed, with no controlled region, when not selected', () => {
    renderRow({}, { expandableId: 'dsh-oi-detail-item-1' })
    const button = screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.hasAttribute('aria-controls')).toBe(false)
    expect(button.hasAttribute('aria-current')).toBe(false)
  })

  it('omits the disclosure contract when the row does not expand', () => {
    renderRow()
    const button = screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' })
    expect(button.hasAttribute('aria-expanded')).toBe(false)
  })
})

describe('QueueRow action slot and variants', () => {
  it('renders one-click actions in a labelled group that never selects the row', () => {
    const onSelect = vi.fn()
    const retry = vi.fn()
    renderRow({}, {
      onSelect,
      actions: <button type="button" onClick={retry}>Retry</button>,
    })
    const group = screen.getByRole('group', { name: 'Actions for Keep 5 colours or 3?' })
    fireEvent.click(within(group).getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('renders the review variant as a borderless scan line with no urgency claim', () => {
    const { container } = renderRow(
      { severity: 1, kind: 'decision' },
      { variant: 'review', root: 'div' },
    )
    const row = container.querySelector('.dsh-oi-qrow')
    expect(row?.tagName).toBe('DIV')
    expect(row?.getAttribute('data-variant')).toBe('review')
    expect(screen.queryByText('Urgent')).toBeNull()
  })
})

describe('queue stylesheet contract', () => {
  it('keeps the 76 px rhythm, the two-line title and the guarded hover', () => {
    expect(QUEUE_COMPONENT_STYLES).toContain('min-height: 76px')
    expect(QUEUE_COMPONENT_STYLES).toContain('@media (hover: hover)')
    expect(QUEUE_COMPONENT_STYLES).toContain('@media (prefers-reduced-motion: reduce)')
    // The primary title wraps to two lines; the single-line ellipsis belongs to
    // the quiet session label, never to the title (D12).
    const titleBlock = /\.dsh-oi-qrowTitle \{([^}]*)\}/u.exec(QUEUE_COMPONENT_STYLES)?.[1] ?? ''
    expect(titleBlock).toContain('-webkit-line-clamp: 2')
    expect(titleBlock).not.toContain('text-overflow')
  })
})
