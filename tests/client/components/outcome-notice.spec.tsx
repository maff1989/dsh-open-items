// @vitest-environment jsdom
/**
 * OutcomeNotice: one seat, one claim, one role.
 *
 * The suite pins the honesty rules the Phase 0 claim matrix depends on: the
 * notice renders exactly the claim the caller passed (no upgrading `recorded`
 * to `sent` and no second sentence beside it), routine outcomes are polite and
 * failures are assertive, Retry follows only a failure and Undo only a write.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import { OutcomeNotice } from '../../../src/client/ui/components/OutcomeNotice'

afterEach(cleanup)

/** Substitute `{name}` placeholders the way the locale runtime does. */

/** The one paragraph a claim is rendered as. */
function claimParagraph(): HTMLParagraphElement {
  const notice = screen.getByRole('status')
  const paragraphs = notice.querySelectorAll('p')
  expect(paragraphs).toHaveLength(1)
  const paragraph = paragraphs[0]
  if (paragraph === undefined) throw new Error('notice has no claim paragraph')
  return paragraph as HTMLParagraphElement
}

describe('outcome notice: the claim is exactly what was observed', () => {
  it('states an applied answer once, politely', () => {
    render(<OutcomeNotice t={t} claim="applied" />)
    const notice = screen.getByRole('status')
    expect(notice.textContent).toBe('Done — the agent continues.')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(claimParagraph().textContent).toBe('Done — the agent continues.')
  })

  it('keeps sent, recorded and unknown as three distinct facts', () => {
    render(<OutcomeNotice t={t} claim="sent" session="Release review" />)
    expect(claimParagraph().textContent).toBe('Sent to Release review — it will pick this up next turn.')
    cleanup()
    render(<OutcomeNotice t={t} claim="recorded" session="Release review" />)
    expect(claimParagraph().textContent).toBe('Saved — Release review is idle, so the agent will see this when it runs.')
    cleanup()
    render(<OutcomeNotice t={t} claim="unknown" session="Release review" />)
    expect(claimParagraph().textContent).toBe('We can’t tell whether the agent acted — check Release review.')
    // A recorded fact never borrows the sent wording.
    expect(document.body.textContent).not.toContain('it will pick this up')
  })

  it('reports a failure as an assertive, named reason', () => {
    render(<OutcomeNotice t={t} claim="failed" reason={t('answer.refusal.not-found')} />)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe('Not sent — the item no longer exists.')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('states awaiting and acknowledged without inventing a next step', () => {
    render(<OutcomeNotice t={t} claim="awaiting" />)
    expect(claimParagraph().textContent).toBe('Waiting on the agent — no confirmation yet.')
    cleanup()
    render(<OutcomeNotice t={t} claim="acknowledged" />)
    expect(claimParagraph().textContent).toBe('The agent confirmed this.')
  })
})

describe('outcome notice: follow-ups stay honest', () => {
  it('offers Retry only for a failure, and never Undo beside it', () => {
    const onRetry = vi.fn()
    const onUndo = vi.fn()
    render(
      <OutcomeNotice
        t={t}
        claim="failed"
        reason={t('answer.refusal.transport')}
        onRetry={onRetry}
        onUndo={onUndo}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(onUndo).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('offers Undo after a write, and no Retry', () => {
    const onUndo = vi.fn()
    render(<OutcomeNotice t={t} claim="recorded" session="Release review" onUndo={onUndo} />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it('never offers Undo for a state that wrote nothing here', () => {
    const onUndo = vi.fn()
    render(<OutcomeNotice t={t} claim="awaiting" onUndo={onUndo} />)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})

describe('outcome notice: seats', () => {
  it('renders the same claim as toast content', () => {
    const { container } = render(
      <OutcomeNotice t={t} variant="toast" claim="applied" onUndo={() => undefined} />,
    )
    const notice = screen.getByRole('status')
    expect(notice.getAttribute('data-outcome-variant')).toBe('toast')
    expect(notice.className).toContain('dsh-oi-ux-outcome--toast')
    expect(claimParagraph().textContent).toBe('Done — the agent continues.')
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1)
  })

  it('keeps the inline seat free of toast styling', () => {
    render(<OutcomeNotice t={t} claim="applied" />)
    const notice = screen.getByRole('status')
    expect(notice.getAttribute('data-outcome-variant')).toBe('inline')
    expect(notice.className).not.toContain('dsh-oi-ux-outcome--toast')
  })
})
