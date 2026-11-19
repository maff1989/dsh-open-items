// @vitest-environment jsdom
/**
 * BulkBar, SelectionToolbar and ShortcutSheet.
 *
 * BulkBar carries the section's batch verbs, the one Undo and Clear, and keeps
 * them visible but disabled while a batch runs. SelectionToolbar is the
 * always-mounted selection entry point: it states the selected/loaded count in
 * one live region and offers select-all/select-visible/clear. ShortcutSheet
 * renders the Phase 0 keyboard map from the copy contract.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import { keyboardText, keycapsOf } from '../../../src/client/data/copy-contract'
import { BulkBar, type BulkBarProps } from '../../../src/client/ui/components/BulkBar'
import { SelectionToolbar } from '../../../src/client/ui/components/SelectionToolbar'
import { SHORTCUT_SHEET_ACTIONS, ShortcutSheet } from '../../../src/client/ui/components/ShortcutSheet'

afterEach(cleanup)

/** The accessible group name every bar uses. */
const LABEL = t('bulk.aria')

/** The callbacks one rendered bar reports through. */
interface BarSpies {
  readonly onClear: ReturnType<typeof vi.fn>
  readonly onUndo: ReturnType<typeof vi.fn>
}

/** Render the bar with Clear and Undo spied. */
function renderBar(overrides: Partial<BulkBarProps> = {}): BarSpies {
  const spies: BarSpies = { onClear: vi.fn(), onUndo: vi.fn() }
  const props: BulkBarProps = { t, label: LABEL, ...spies, ...overrides }
  render(<BulkBar {...props} />)
  return spies
}

describe('bulk bar: verbs, Undo and Clear', () => {
  it('renders the caller verbs beside one Undo and Clear', () => {
    const spies = renderBar({ verbs: <button type="button">Dismiss selected</button> })
    expect(screen.getByRole('button', { name: 'Dismiss selected' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('inbox.undo') }))
    fireEvent.click(screen.getByRole('button', { name: t('bulk.clear') }))
    expect(spies.onUndo).toHaveBeenCalledTimes(1)
    expect(spies.onClear).toHaveBeenCalledTimes(1)
  })

  it('renders only the commands the caller can honour', () => {
    render(<BulkBar t={t} label={LABEL} onClear={() => undefined} />)
    expect(screen.getByRole('button', { name: t('bulk.clear') })).toBeTruthy()
    expect(screen.queryByRole('button', { name: t('inbox.undo') })).toBeNull()
  })

  it('keeps the bar commands visible but disabled while a batch runs', () => {
    renderBar({ pending: true })
    const group = screen.getByRole('group', { name: LABEL })
    expect(group.getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('button', { name: t('bulk.clear') })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: t('inbox.undo') })).toHaveProperty('disabled', true)
  })
})

describe('selection toolbar: the always-visible entry point', () => {
  it('offers select-all before anything is selected', () => {
    const onSelectAll = vi.fn()
    render(
      <SelectionToolbar
        t={t}
        selected={0}
        loaded={12}
        visible={12}
        onSelectAll={onSelectAll}
        onSelectVisible={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByRole('status').textContent).toBe(t('bulk.selectedOf.none', { loaded: 12 }))
    fireEvent.click(screen.getByRole('button', { name: t('bulk.selectAll', { count: 12 }) }))
    expect(onSelectAll).toHaveBeenCalledTimes(1)
  })

  it('states the selected count and offers visible-only selection', () => {
    const onSelectVisible = vi.fn()
    const onClear = vi.fn()
    render(
      <SelectionToolbar
        t={t}
        selected={3}
        loaded={12}
        visible={5}
        onSelectAll={vi.fn()}
        onSelectVisible={onSelectVisible}
        onClear={onClear}
      />,
    )
    expect(screen.getByRole('status').textContent).toBe(t('bulk.selectedOf', { selected: 3, loaded: 12 }))
    fireEvent.click(screen.getByRole('button', { name: t('bulk.selectVisible', { count: 5 }) }))
    expect(onSelectVisible).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: t('bulk.clear') }))
    expect(onClear).toHaveBeenCalledTimes(1)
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
