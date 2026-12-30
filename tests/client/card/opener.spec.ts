// @vitest-environment jsdom
/**
 * The shared panel opener: the current chat's right panel at the item when the
 * right sidebar exists, and the session-scoped page when it does not (or when
 * opening the panel fails).
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import type { OpenInboxOptions } from '../../../src/client/ui/handoff'
import { createPanelOpener, type PanelOpenerDeps, type SidebarRightOpener } from '../../../src/client/ui/header/opener'
import { PANEL_TAB_KIND } from '../../../src/client/ui/panel/register'

/** One fake right-sidebar navigation face. */
interface FakeSidebar {
  readonly openTab: ReturnType<typeof vi.fn>
}

/** One fake sidebar face. */
function sidebarOf(): FakeSidebar {
  return { openTab: vi.fn() }
}

/** Build an opener plus its spies. */
function openerOf(options: {
  readonly sidebar?: FakeSidebar | (() => FakeSidebar | undefined) | undefined
  readonly tab?: OpenInboxOptions['tab']
} = {}): {
  readonly openPanel: ReturnType<typeof createPanelOpener>
  readonly openInbox: ReturnType<typeof vi.fn>
  readonly tabOf: ReturnType<typeof vi.fn>
} {
  const sidebar = typeof options.sidebar === 'function' ? undefined : options.sidebar
  const sidebarRight = typeof options.sidebar === 'function'
    ? vi.fn(options.sidebar)
    : vi.fn(() => sidebar)
  const openInbox = vi.fn()
  const tabOf = vi.fn(() => options.tab)
  const deps: PanelOpenerDeps = {
    sidebarRight: sidebarRight as unknown as () => SidebarRightOpener | undefined,
    openInbox,
    tabOf,
  }
  return { openPanel: createPanelOpener(deps), openInbox, tabOf }
}

describe('createPanelOpener', () => {
  it('opens the right panel at the item when the sidebar exists', () => {
    const sidebar = sidebarOf()
    const { openPanel, openInbox, tabOf } = openerOf({ sidebar, tab: 'needs-you' })
    openPanel({ sessionId: 'session-1', itemId: 'item-1' })
    expect(sidebar.openTab).toHaveBeenCalledWith(PANEL_TAB_KIND, { params: { itemId: 'item-1' } })
    expect(openInbox).not.toHaveBeenCalled()
    expect(tabOf).not.toHaveBeenCalled()
  })

  it('opens the panel without an item for the session-header entry', () => {
    const sidebar = sidebarOf()
    const { openPanel, openInbox, tabOf } = openerOf({ sidebar })
    openPanel({ sessionId: 'session-1' })
    expect(sidebar.openTab).toHaveBeenCalledWith(PANEL_TAB_KIND)
    expect(sidebar.openTab.mock.calls[0]).toHaveLength(1)
    expect(openInbox).not.toHaveBeenCalled()
    expect(tabOf).not.toHaveBeenCalled()
  })

  it('falls back to the session-scoped page when the sidebar is absent', () => {
    const { openPanel, openInbox, tabOf } = openerOf({ tab: 'needs-you' })
    openPanel({ sessionId: 'session-1', itemId: 'item-1' })
    expect(tabOf).toHaveBeenCalledWith('item-1')
    expect(openInbox).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1', tab: 'needs-you' })
  })

  it('leaves the section unset when the app has never loaded the item', () => {
    const { openPanel, openInbox, tabOf } = openerOf({ tab: undefined })
    openPanel({ sessionId: 'session-1', itemId: 'item-1' })
    expect(tabOf).toHaveBeenCalledWith('item-1')
    expect(openInbox).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1' })
  })

  it('opens the session-scoped page with no item for the header entry', () => {
    const { openPanel, openInbox, tabOf } = openerOf({ tab: 'needs-you' })
    openPanel({ sessionId: 'session-1' })
    expect(tabOf).not.toHaveBeenCalled()
    expect(openInbox).toHaveBeenCalledWith({ sessionId: 'session-1' })
  })

  it('falls back when opening the panel throws', () => {
    const sidebar = { openTab: vi.fn((): void => { throw new Error('no session on screen') }) }
    const { openPanel, openInbox } = openerOf({ sidebar, tab: 'needs-you' })
    expect(() => { openPanel({ sessionId: 'session-1', itemId: 'item-1' }) }).not.toThrow()
    expect(openInbox).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1', tab: 'needs-you' })
  })

  it('falls back when the sidebar lookup throws', () => {
    const { openPanel, openInbox } = openerOf({
      sidebar: () => { throw new Error('service unavailable') },
      tab: 'needs-you',
    })
    expect(() => { openPanel({ sessionId: 'session-1', itemId: 'item-1' }) }).not.toThrow()
    expect(openInbox).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1', tab: 'needs-you' })
  })

  it('resolves the sidebar per click instead of at build time', () => {
    const sidebar = sidebarOf()
    let available = sidebar as unknown as SidebarRightOpener | undefined
    const openInbox = vi.fn()
    const openPanel = createPanelOpener({
      sidebarRight: () => available as unknown as SidebarRightOpener | undefined,
      openInbox,
      tabOf: () => 'needs-you',
    })
    openPanel({ sessionId: 'session-1', itemId: 'item-1' })
    available = undefined
    openPanel({ sessionId: 'session-1', itemId: 'item-1' })
    expect(sidebar.openTab).toHaveBeenCalledTimes(1)
    expect(openInbox).toHaveBeenCalledTimes(1)
  })
})
