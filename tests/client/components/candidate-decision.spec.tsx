// @vitest-environment jsdom
/**
 * CandidateDecision: the Review decision pane's sections.
 *
 * Proves the pane answers the four questions in order — what is being asked,
 * where it came from, what can be corrected, what each answer does — that the
 * evidence is family-aware (prose check vs an automatic check), that choices
 * render, and that the confirm/refuse pair appears only when the pane is the
 * visible decision surface (the pushed narrow layout).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import {
  CandidateDecision,
  type CandidateDecisionProps,
} from '../../../src/client/ui/components/CandidateDecision'
import { DETAIL_COMPONENT_STYLES } from '../../../src/client/ui/components/detail-styles'
import type { OpenItemRecord } from '../../../src/shared/schema'

afterEach(cleanup)

/** A fixed clock for the pane's labels (the pane itself takes `now` from the detail). */
const NOW = 3_600_000

/** One suggestion, with every field overridable. */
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
    quote: 'I need to know whether to keep five colours or three before the legend.',
    options: ['Five colours', 'Three colours'],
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

/** Every prop a decision pane needs; a test overrides only what it proves. */
function decisionProps(overrides: Partial<CandidateDecisionProps> = {}): CandidateDecisionProps {
  return {
    t,
    item: makeCandidate(),
    kind: 'decision',
    title: 'Keep 5 colours or 3?',
    onKindChange: vi.fn(),
    onTitleChange: vi.fn(),
    onTitleCancel: vi.fn(),
    onPromote: vi.fn(),
    onSuppress: vi.fn(),
    ...overrides,
  }
}

/** Render one decision pane. */
function renderDecision(overrides: Partial<CandidateDecisionProps> = {}): ReturnType<typeof render> {
  return render(<CandidateDecision {...decisionProps()} {...overrides} />)
}

describe('CandidateDecision asks what the suggestion is', () => {
  it('states the decision context for a decision suggestion', () => {
    renderDecision()
    expect(screen.getByText(t('candidate.context.decision'))).toBeTruthy()
  })

  it('states the question context for a question suggestion', () => {
    renderDecision({ item: makeCandidate({ kind: 'question' }), kind: 'question' })
    expect(screen.getByText(t('candidate.context.question'))).toBeTruthy()
  })

  it('states the neutral context for any other kind', () => {
    renderDecision({ item: makeCandidate({ kind: 'follow-up' }), kind: 'follow-up' })
    expect(screen.getByText(t('candidate.context.other'))).toBeTruthy()
  })

  it('lists the choices the agent offered', () => {
    renderDecision()
    expect(screen.getByText(t('candidate.options.title'))).toBeTruthy()
    expect(screen.getByText('Five colours')).toBeTruthy()
    expect(screen.getByText('Three colours')).toBeTruthy()
  })
})

describe('CandidateDecision states where it came from', () => {
  it('renders the quote once and the prose check it was inferred by', () => {
    renderDecision()
    expect(screen.getByText('I need to know whether to keep five colours or three before the legend.')).toBeTruthy()
    expect(screen.getByText(t('candidate.evidence.gateTurn', { turn: 4 }))).toBeTruthy()
    expect(screen.getByText(t('candidate.evidence.detail'))).toBeTruthy()
    expect(screen.queryByText(t('candidate.evidence.auto'))).toBeNull()
  })

  it('states the neutral automatic check for a non-prose artifact', () => {
    renderDecision({
      item: makeCandidate({
        detectedBy: ['log-fold'],
        history: [{ at: NOW - 120_000, action: 'raised', detail: 'todo/write:unfinished-plan' }],
      }),
    })
    expect(screen.getByText(t('candidate.evidence.auto'))).toBeTruthy()
    expect(screen.queryByText(t('candidate.evidence.detail'))).toBeNull()
  })

  it('opens the source message when the caller can navigate', () => {
    const onOpenSession = vi.fn()
    renderDecision({ onOpenSession })
    fireEvent.click(screen.getByRole('button', { name: t('candidate.source.open') }))
    expect(onOpenSession).toHaveBeenCalledTimes(1)
  })
})

describe('CandidateDecision corrections', () => {
  it('reports a corrected kind', () => {
    const onKindChange = vi.fn()
    renderDecision({ onKindChange })
    fireEvent.click(screen.getByRole('button', { name: t('candidate.kind.choose', { title: 'Keep 5 colours or 3?' }) }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('kind.task') }))
    expect(onKindChange).toHaveBeenCalledWith('task')
  })

  it('opens the title editor on intent and can drop the correction', () => {
    const onTitleChange = vi.fn()
    const onTitleCancel = vi.fn()
    renderDecision({ onTitleChange, onTitleCancel })
    // Selecting a suggestion must not move the keyboard into a text field.
    expect(screen.queryByRole('textbox', { name: t('candidate.title.label') })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('candidate.title.edit') }))
    const field = screen.getByRole('textbox', { name: t('candidate.title.label') })
    fireEvent.change(field, { target: { value: 'Keep five colours' } })
    expect(onTitleChange).toHaveBeenCalledWith('Keep five colours')
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(onTitleCancel).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('textbox', { name: t('candidate.title.label') })).toBeNull()
  })
})

describe('CandidateDecision states the consequences', () => {
  it('states what confirming and refusing do before either click', () => {
    renderDecision()
    const section = screen.getByText(t('candidate.decide.consequences')).closest('section')
    expect(section?.textContent).toContain(t('candidate.decide.confirm'))
    expect(section?.textContent).toContain(t('candidate.suppress.body'))
  })

  it('carries the decision pair only when the pane is the visible surface', () => {
    const { unmount } = renderDecision()
    expect(screen.queryByRole('button', { name: t('candidate.action.promote') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('candidate.action.suppress') })).toBeNull()
    unmount()

    const onPromote = vi.fn()
    const onSuppress = vi.fn()
    renderDecision({ decisions: true, onPromote, onSuppress })
    fireEvent.click(screen.getByRole('button', { name: t('candidate.action.promote') }))
    expect(onPromote).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: t('candidate.action.suppress') }))
    expect(onSuppress).toHaveBeenCalledTimes(1)
  })

  it('disables the pair while saving and states the unavailable seam', () => {
    renderDecision({ decisions: true, pending: true })
    expect(screen.getByRole('button', { name: t('candidate.action.promote') })).toHaveProperty('disabled', true)
    expect(screen.getByText(t('candidate.action.pending'))).toBeTruthy()
    cleanup()

    renderDecision({ decisions: true, unavailable: true })
    expect(screen.getByRole('button', { name: t('candidate.action.promote') })).toHaveProperty('disabled', true)
    expect(screen.getByText(t('candidate.unavailable'))).toBeTruthy()
  })

  it('keeps a refused write with its retry', () => {
    const onRetry = vi.fn()
    renderDecision({
      decisions: true,
      failure: { message: 'changed elsewhere', retry: 'promote' },
      onRetry,
    })
    expect(screen.getByText(t('candidate.notice.failed', {
      title: 'Keep 5 colours or 3?',
      message: 'changed elsewhere',
    }))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('answer.retry') }))
    expect(onRetry).toHaveBeenCalledWith('promote')
  })
})

describe('CandidateDecision layout contract', () => {
  it('keeps its sections token-only and wraps in a narrow container', () => {
    expect(DETAIL_COMPONENT_STYLES).toContain('.dsh-oi-ux-decision {')
    expect(DETAIL_COMPONENT_STYLES).toContain('.dsh-oi-ux-decisionSection {')
    expect(DETAIL_COMPONENT_STYLES).toContain('flex-wrap: wrap')
  })
})
