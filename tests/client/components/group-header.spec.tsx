// @vitest-environment jsdom
/**
 * GroupHeader: one heading for a section, a Session or a workspace.
 *
 * Proves the disclosure contract (one title button carrying `aria-expanded`,
 * toggled by the owner), the counted copy, the new-activity time and the
 * "Open session" affordance’s accessible name.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import { GroupHeader } from '../../../src/client/ui/components/GroupHeader'

afterEach(cleanup)

/** A fixed clock for the relative activity label. */
const NOW = 3_600_000

/** Substitute `{name}` placeholders the way the locale runtime does. */

describe('GroupHeader headings', () => {
  it('renders the Session label, its counted rows and the new-activity time', () => {
    render(
      <GroupHeader
        t={t}
        kind="session"
        label="dsh-highlights review"
        count={3}
        updatedAt={NOW - 180_000}
        now={NOW}
        open
        onToggle={vi.fn()}
      />,
    )
    expect(screen.getByText('dsh-highlights review')).toBeTruthy()
    expect(screen.getByText('3 items')).toBeTruthy()
    expect(screen.getByText('updated 3m ago')).toBeTruthy()
  })

  it('uses the singular counted form and the sessions unit where asked', () => {
    render(
      <GroupHeader
        t={t}
        kind="workspace"
        label="Hookshot"
        count={1}
        sessionCount={2}
        now={NOW}
        open
        onToggle={vi.fn()}
      />,
    )
    expect(screen.getByText('1 item')).toBeTruthy()
    expect(screen.getByText('2 sessions')).toBeTruthy()
    expect(screen.queryByText(/updated/u)).toBeNull()
  })

  it('renders a section heading with its localized label and no count drift', () => {
    const { container } = render(
      <GroupHeader
        t={t}
        kind="section"
        label="Review"
        count={1}
        countUnit="items"
        now={NOW}
        open={false}
        onToggle={vi.fn()}
      />,
    )
    expect(container.querySelector('.dsh-oi-qgroup')?.getAttribute('data-kind')).toBe('section')
    expect(screen.getByText('1 item')).toBeTruthy()
  })
})

describe('GroupHeader disclosure', () => {
  it('carries aria-expanded on the title button and reports toggles', () => {
    const onToggle = vi.fn()
    const { rerender } = render(
      <GroupHeader t={t} kind="session" label="Session A" count={2} now={NOW} open onToggle={onToggle} />,
    )
    const button = screen.getByRole('button', { name: 'Session A' })
    expect(button.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalledTimes(1)

    rerender(
      <GroupHeader t={t} kind="session" label="Session A" count={2} now={NOW} open={false} onToggle={onToggle} />,
    )
    expect(screen.getByRole('button', { name: 'Session A' }).getAttribute('aria-expanded')).toBe('false')
  })
})

describe('GroupHeader open-session affordance', () => {
  it('opens the named Session through the injected hook', () => {
    const onOpenSession = vi.fn()
    render(
      <GroupHeader
        t={t}
        kind="session"
        label="Session A"
        count={2}
        now={NOW}
        open
        onToggle={vi.fn()}
        sessionId="session-1"
        onOpenSession={onOpenSession}
      />,
    )
    const button = screen.getByRole('button', { name: 'Open session Session A' })
    expect(button.textContent).toContain('Open session')
    fireEvent.click(button)
    expect(onOpenSession).toHaveBeenCalledWith('session-1')
  })

  it('offers no open-session control without the hook', () => {
    render(<GroupHeader t={t} kind="workspace" label="Hookshot" count={2} now={NOW} open onToggle={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Open session/u })).toBeNull()
  })
})
