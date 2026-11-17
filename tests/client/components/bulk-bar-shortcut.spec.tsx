// @vitest-environment jsdom
/**
 * BulkBar and ShortcutSheet: the atomic selection count and the keyboard map.
 *
 * BulkBar announces the selection once, as one atomic sentence, and its batch
 * commands keep their contract labels; pending disables the commands instead of
 * changing the count. ShortcutSheet renders the Phase 0 keyboard map from the
 * copy contract, closes on Escape and hands focus and trapping to the shipped
 * `Modal` (asserted through the autofocus seam it consumes).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import { keyboardText, keycapsOf } from '../../../src/client/data/copy-contract'
import { BulkBar, type BulkBarProps } from '../../../src/client/ui/components/BulkBar'
import { SHORTCUT_SHEET_ACTIONS, ShortcutSheet } from '../../../src/client/ui/components/ShortcutSheet'

afterEach(cleanup)

/** Substitute `{name}` placeholders the way the locale runtime does. */

/** Copy slots the dictionary does not bind yet (reported copy gap). */
const COPY = {
  label: 'Bulk actions',
  count: '2 selected',
  selectVisible: 'Select visible',
  selectAll: 'Select all',
} as const

/** The callbacks one rendered bar reports through. */
interface BarSpies {
  readonly onSelectVisible: ReturnType<typeof vi.fn>
  readonly onSelectAll: ReturnType<typeof vi.fn>
  readonly onClear: ReturnType<typeof vi.fn>
  readonly onDismiss: ReturnType<typeof vi.fn>
  readonly onSnooze: ReturnType<typeof vi.fn>
  readonly onUndo: ReturnType<typeof vi.fn>
}

/** Render the bar with every callback spied. */
function renderBar(overrides: Partial<BulkBarProps> = {}): BarSpies {
  const spies: BarSpies = {
    onSelectVisible: vi.fn(),
    onSelectAll: vi.fn(),
    onClear: vi.fn(),
    onDismiss: vi.fn(),
    onSnooze: vi.fn(),
    onUndo: vi.fn(),
  }
  const props: BulkBarProps = { t, copy: COPY, ...spies, ...overrides }
  render(<BulkBar {...props} />)
  return spies
}

describe('bulk bar: atomic selection count', () => {
  it('announces the selection as one polite, atomic sentence', () => {
    renderBar()
    const group = screen.getByRole('group', { name: COPY.label })
    const statuses = group.querySelectorAll('[role="status"]')
    expect(statuses).toHaveLength(1)
    const status = statuses[0] as HTMLElement
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.getAttribute('aria-atomic')).toBe('true')
    expect(status.textContent).toBe(COPY.count)
  })
})

describe('bulk bar: commands', () => {
  it('offers select-visible/all, both batch actions, Undo and Clear', () => {
    const spies = renderBar()
    fireEvent.click(screen.getByRole('button', { name: COPY.selectVisible }))
    fireEvent.click(screen.getByRole('button', { name: COPY.selectAll }))
    fireEvent.click(screen.getByRole('button', { name: t('contract.action.batchDismiss') }))
    fireEvent.click(screen.getByRole('button', { name: t('contract.action.batchSnooze') }))
    fireEvent.click(screen.getByRole('button', { name: t('inbox.undo') }))
    fireEvent.click(screen.getByRole('button', { name: t('candidate.bulk.clear') }))
    expect(spies.onSelectVisible).toHaveBeenCalledTimes(1)
    expect(spies.onSelectAll).toHaveBeenCalledTimes(1)
    expect(spies.onDismiss).toHaveBeenCalledTimes(1)
    expect(spies.onSnooze).toHaveBeenCalledTimes(1)
    expect(spies.onUndo).toHaveBeenCalledTimes(1)
    expect(spies.onClear).toHaveBeenCalledTimes(1)
  })

  it('renders only the commands the caller can honour', () => {
    render(
      <BulkBar
        t={t}
        copy={{ label: COPY.label, count: COPY.count }}
        onClear={() => undefined}
      />,
    )
    expect(screen.getByRole('button', { name: t('candidate.bulk.clear') })).toBeTruthy()
    expect(screen.queryByRole('button', { name: COPY.selectVisible })).toBeNull()
    expect(screen.queryByRole('button', { name: COPY.selectAll })).toBeNull()
    expect(screen.queryByRole('button', { name: t('inbox.undo') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('contract.action.batchDismiss') })).toBeNull()
  })

  it('keeps every command visible but disabled while a batch runs', () => {
    renderBar({ pending: true })
    const group = screen.getByRole('group', { name: COPY.label })
    expect(group.getAttribute('aria-busy')).toBe('true')
    for (const button of screen.getAllByRole('button')) {
      expect((button as HTMLButtonElement).disabled).toBe(true)
    }
    // Pending must not alter the count the bar states.
    expect(screen.getByRole('status').textContent).toBe(COPY.count)
  })
})

describe('shortcut sheet: the contract map', () => {
  it('lists every keyboard action with its platform keycaps', () => {
    const { container } = render(
      <ShortcutSheet t={t} open primary="Ctrl" onClose={() => undefined} />,
    )
    const dialog = screen.getByRole('dialog', { name: t('contract.keyboard.sheet') })
    expect(dialog).toBeTruthy()
    const labels = [...container.querySelectorAll('dt')].map(node => node.textContent)
    expect(labels).toEqual(SHORTCUT_SHEET_ACTIONS.map(action => keyboardText(t, action)))
    const keycaps = [...container.querySelectorAll('dd')].map(node => node.textContent)
    expect(keycaps).toHaveLength(SHORTCUT_SHEET_ACTIONS.length)
    expect(keycaps[SHORTCUT_SHEET_ACTIONS.indexOf('send')]).toBe(keycapsOf('send', 'Ctrl').join('+'))
    expect(keycaps[SHORTCUT_SHEET_ACTIONS.indexOf('next')]).toBe('J')
    expect(keycaps[SHORTCUT_SHEET_ACTIONS.indexOf('sheet')]).toBe('?')
  })

  it('renders nothing while closed', () => {
    render(<ShortcutSheet t={t} open={false} primary="Ctrl" onClose={() => undefined} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('shortcut sheet: dismissal and focus', () => {
  it('closes on Escape from inside the sheet body', () => {
    const onClose = vi.fn()
    const { container } = render(<ShortcutSheet t={t} open primary="⌘" onClose={onClose} />)
    const body = container.querySelector('[data-modal-autofocus]')
    expect(body).not.toBeNull()
    fireEvent.keyDown(body as HTMLElement, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('leaves other keys alone', () => {
    const onClose = vi.fn()
    const { container } = render(<ShortcutSheet t={t} open primary="⌘" onClose={onClose} />)
    fireEvent.keyDown(container.querySelector('[data-modal-autofocus]') as HTMLElement, { key: 'Enter' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('consumes the shipped Modal autofocus seam and its close control', () => {
    const onClose = vi.fn()
    const { container } = render(<ShortcutSheet t={t} open primary="⌘" onClose={onClose} />)
    const body = container.querySelector('[data-modal-autofocus]') as HTMLElement
    // The primitive focuses this node and traps Tab inside the dialog.
    expect(body.getAttribute('tabindex')).toBe('-1')
    fireEvent.click(screen.getByRole('button', { name: t('detail.close') }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
