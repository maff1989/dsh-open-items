// @vitest-environment jsdom
/**
 * The session-header entry to Open items: one icon-only action registered in
 * the public header-actions slot, with no count, no guide entry and no
 * auto-open. A composition without the header slot still activates.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import { cleanup } from '@testing-library/react'
import type { Context } from '@deepseek-ai/cordis'

import { en } from '../../../src/client/locales'
import { t } from '../components/test-translate'
import { SessionHeaderAction, type SessionHeaderActionProps } from '../../../src/client/ui/header/SessionHeaderAction'
import {
  HEADER_ACTION_ID,
  HEADER_ACTION_ORDER,
  HEADER_ACTIONS_SEAT,
  registerOpenItemsHeader,
} from '../../../src/client/ui/header/register'
import { fireEvent, render, screen } from './card-harness'

afterEach(() => {
  cleanup()
  for (const style of document.head.querySelectorAll('style[data-plugin-css="dsh-open-items"]')) style.remove()
})

/** One registration the fake slot table captured. */
interface CapturedRegistration {
  readonly options: Record<string, unknown>
  readonly component: unknown
}

/**
 * A fake Cordis context whose `slots.inject` mirrors the real controller: the
 * callback runs only when the named slot is declared.
 */
function fakeContext(options: { headerSlot?: boolean } = {}): {
  ctx: Context
  registrations: CapturedRegistration[]
  injected: string[]
  disposers: (() => void)[]
} {
  const registrations: CapturedRegistration[] = []
  const injected: string[] = []
  const disposers: (() => void)[] = []
  const declared = new Set<string>()
  if (options.headerSlot !== false) declared.add(HEADER_ACTIONS_SEAT)
  const ctx = {
    effect: (fn: () => (() => void) | void) => {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
    },
    slots: {
      inject: (key: string, callback: () => () => void) => {
        injected.push(key)
        if (!declared.has(key)) return () => undefined
        disposers.push(callback())
        return () => undefined
      },
      register: (registration: Record<string, unknown>, component: unknown) => {
        registrations.push({ options: registration, component })
        return () => undefined
      },
    },
    locale: {
      register: () => () => undefined,
    },
  } as unknown as Context
  return { ctx, registrations, injected, disposers }
}

describe('registerOpenItemsHeader', () => {
  it('registers one entry in the public header-actions slot', () => {
    const { ctx, registrations, injected } = fakeContext()
    registerOpenItemsHeader(ctx, { openPanel: vi.fn() })

    expect(registrations).toHaveLength(1)
    expect(injected).toEqual([HEADER_ACTIONS_SEAT])
    const registration = registrations[0]
    expect(registration?.options).toMatchObject({
      name: 'conversation.session.header.actions',
      id: HEADER_ACTION_ID,
      order: HEADER_ACTION_ORDER,
      locale: 'openItems',
    })
    expect(typeof registration?.component).toBe('function')
  })

  it('injects only the session-bound opener and never opens on activation', () => {
    const { ctx, registrations } = fakeContext()
    const openPanel = vi.fn()
    registerOpenItemsHeader(ctx, { openPanel })
    expect(openPanel).not.toHaveBeenCalled()

    const inject = registrations[0]?.options.inject as (sessionId: string) => Record<string, unknown>
    const face = inject('session-1')
    expect(Object.keys(face)).toEqual(['openPanel'])
    expect(typeof face.openPanel).toBe('function')
    ;(face.openPanel as () => void)()
    expect(openPanel).toHaveBeenCalledTimes(1)
    expect(openPanel).toHaveBeenCalledWith({ sessionId: 'session-1' })
  })

  it('still activates when the header slot is absent', () => {
    const { ctx, registrations, injected } = fakeContext({ headerSlot: false })
    const openPanel = vi.fn()
    expect(() => { registerOpenItemsHeader(ctx, { openPanel }) }).not.toThrow()
    expect(registrations).toHaveLength(0)
    expect(injected).toEqual([HEADER_ACTIONS_SEAT])
    expect(openPanel).not.toHaveBeenCalled()
  })

  it('owns the header stylesheet and its disposer', () => {
    const { ctx, disposers } = fakeContext()
    registerOpenItemsHeader(ctx, { openPanel: vi.fn() })
    const style = document.head.querySelector('style[data-plugin-css="dsh-open-items"][data-plugin-css-part="header"]')
    expect(style).not.toBeNull()
    expect(style?.textContent).toContain('.dsh-oi-headerAction')
    expect(style?.textContent).toContain('28px')
    for (const dispose of disposers) dispose()
    expect(document.head.querySelector('style[data-plugin-css="dsh-open-items"]')).toBeNull()
  })
})

describe('SessionHeaderAction', () => {
  it('renders an icon-only button labeled with the panel title and calls the opener', () => {
    const openPanel = vi.fn()
    const props = { openPanel, t } as unknown as SessionHeaderActionProps
    render(<SessionHeaderAction {...props} />)

    const button = screen.getByRole('button', { name: en['panel.title'] })
    expect(button.textContent).toBe('')
    expect(button.getAttribute('aria-label')).toBe(en['panel.title'])
    expect(screen.queryByText(/\d/u)).toBeNull()
    fireEvent.click(button)
    expect(openPanel).toHaveBeenCalledTimes(1)
  })
})
