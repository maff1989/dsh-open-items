// @vitest-environment jsdom
/**
 * ReviewRow: the review projection — evidence, inferred kind and the two
 * confirm actions.
 *
 * Proves the quote and the why-suggested lines, the inferred kind with its
 * picker, "It's an item" / "Not an item" with their pending and disabled
 * states, the failure slot with its retry, and that no answer form appears on
 * the row.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import { ReviewRow, type ReviewRowProps } from '../../../src/client/ui/components/ReviewRow'
import type { OpenItemRecord } from '../../../src/shared/schema'

afterEach(cleanup)

/** A fixed clock for the age/status chip. */
const NOW = 3_600_000

/** Substitute `{name}` placeholders the way the locale runtime does. */

/** The quote the end-of-turn check kept as evidence. */
const QUOTE = 'I need to know whether to keep five colours or three before the legend.'

/** One review suggestion, with every field overridable. */
function makeCandidate(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return {
    schemaVersion: 3,
    id: 'candidate-1',
    origin: 'install-1',
    kind: 'decision',
    state: 'open',
    tier: 'candidate',
    severity: 2,
    title: 'Keep 5 colours or 3?',
    body: 'Which palette ships?',
    quote: QUOTE,
    source: { sessionId: 'session-1', sessionTitle: 'dsh-highlights review', turn: 4 },
    blocking: false,
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    deliveries: [],
    occurrences: [{ sessionId: 'session-1', seq: 12, seenAt: 1 }],
    dedupeKey: 'candidate|session-1|4',
    detectedBy: ['regex-gate'],
    firstSeenAt: NOW - 120_000,
    lastSeenAt: NOW - 60_000,
    updatedAt: NOW - 60_000,
    version: 1,
    reopenCount: 0,
    retention: { class: 'active' },
    history: [{ at: NOW - 120_000, action: 'raised', detail: 'prose-gate:decision-request' }],
    ...overrides,
  }
}

/** Every prop a review row needs; a test overrides only what it proves. */
function reviewProps(): ReviewRowProps {
  return {
    item: makeCandidate(),
    t,
    now: NOW,
    kind: 'decision',
    onSelect: vi.fn(),
    onKindChange: vi.fn(),
    onPromote: vi.fn(),
    onSuppress: vi.fn(),
  }
}

/** Render one review row inside a list. */
function renderReview(overrides: Partial<ReviewRowProps> = {}): ReturnType<typeof render> {
  return render(
    <ul>
      <ReviewRow {...reviewProps()} {...overrides} />
    </ul>,
  )
}

describe('ReviewRow evidence', () => {
  it('renders the distinct quote, the turn it was inferred in and the why-suggested lines', () => {
    renderReview()
    const quote = screen.getByText(QUOTE)
    expect(quote.tagName).toBe('BLOCKQUOTE')
    expect(quote.className).toContain('dsh-oi-qreviewQuote')
    expect(screen.getByText(t('candidate.evidence.gateTurn', { turn: 4 }))).toBeTruthy()
    expect(screen.getByText(t('candidate.evidence.detail'))).toBeTruthy()
  })

  it('states the end-of-turn gate when the record has no turn', () => {
    renderReview({ item: makeCandidate({ source: { sessionId: 'session-1' } }) })
    expect(screen.getByText(t('candidate.evidence.gate'))).toBeTruthy()
  })

  it('renders the scan line through the shared row, with the session and chip', () => {
    const { container } = renderReview()
    expect(container.querySelector('.dsh-oi-qrow')?.getAttribute('data-variant')).toBe('review')
    expect(screen.getByText('dsh-highlights review')).toBeTruthy()
    expect(screen.getByText('waiting 2m')).toBeTruthy()
  })
})

describe('ReviewRow kind', () => {
  it('marks the inferred kind and offers the picker with its accessible name', () => {
    const onKindChange = vi.fn()
    const { container } = renderReview({ onKindChange })
    const chip = container.querySelector('.dsh-oi-kindTag')
    expect(chip?.textContent).toContain('Decision')
    expect(chip?.textContent).toContain(t('candidate.kind.inferred'))
    const picker = screen.getByRole('button', {
      name: t('candidate.kind.choose', { title: 'Keep 5 colours or 3?' }),
    })
    expect(picker.getAttribute('aria-haspopup')).toBe('menu')
    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('menuitem', { name: t('kind.task') }))
    expect(onKindChange).toHaveBeenCalledWith('task')
  })

  it('drops the inferred qualifier for a kind the reader already set', () => {
    const { container } = renderReview({ kind: 'task', inferred: false })
    const chip = container.querySelector('.dsh-oi-kindTag')
    expect(chip?.textContent).toContain('Task')
    expect(chip?.textContent).not.toContain(t('candidate.kind.inferred'))
  })
})

describe('ReviewRow actions', () => {
  it('promotes and suppresses through the two labelled actions', () => {
    const onPromote = vi.fn()
    const onSuppress = vi.fn()
    renderReview({ onPromote, onSuppress })
    fireEvent.click(screen.getByRole('button', { name: t('candidate.action.promote') }))
    fireEvent.click(screen.getByRole('button', { name: t('candidate.action.suppress') }))
    expect(onPromote).toHaveBeenCalledTimes(1)
    expect(onSuppress).toHaveBeenCalledTimes(1)
  })

  it('disables both actions and states the pending write, never a success', () => {
    renderReview({ pending: true })
    for (const name of [t('candidate.action.promote'), t('candidate.action.suppress')] as const) {
      expect(screen.getByRole('button', { name }).hasAttribute('disabled')).toBe(true)
    }
    expect(screen.getByRole('button', {
      name: t('candidate.kind.choose', { title: 'Keep 5 colours or 3?' }),
    }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('status').textContent).toContain(t('candidate.action.pending'))
  })

  it('keeps a refused write on the row with its retry', () => {
    const onRetry = vi.fn()
    renderReview({
      failure: { message: 'it changed since you saw it', retry: 'suppress' },
      onRetry,
    })
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain(t('candidate.notice.failed', {
      title: 'Keep 5 colours or 3?',
      message: 'it changed since you saw it',
    }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.retry') }))
    expect(onRetry).toHaveBeenCalledWith('suppress')
  })

  it('carries no answer form', () => {
    const { container } = renderReview()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(container.querySelector('textarea')).toBeNull()
  })
})

describe('ReviewRow selection', () => {
  it('expands the wired region when selected', () => {
    renderReview({ selected: true, expandableId: 'dsh-oi-detail-candidate-1' })
    const button = screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' })
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.getAttribute('aria-controls')).toBe('dsh-oi-detail-candidate-1')
  })
})
