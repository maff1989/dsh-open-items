// @vitest-environment jsdom
/**
 * Registration contract of the two in-session surfaces: the raise seat at the
 * completed Turn's tail, the keyed tool row kept for replay and the no-seat
 * fallback, the injected business face, the capability probe, the style/disposer
 * lifecycle and the card dictionary's integrity.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import type { Context } from '@deepseek-ai/cordis'

import { cardEn, cardZh, CARD_LOCALE_NAMESPACE, type OpenItemsCardKey } from '../../../src/client/ui/card/card-locales'
import { registerOpenItemsCard } from '../../../src/client/ui/card/register'
import {
  OPEN_ITEMS_TOOL_NAME,
  RAISE_CARD_ENTRY_ID,
  RAISE_CARD_ORDER,
  RAISE_SEAT,
} from '../../../src/client/ui/card/slot-contracts'

afterEach(() => {
  for (const style of document.head.querySelectorAll('style[data-plugin-css="dsh-open-items"]')) style.remove()
})

/** One registration the fake slot table captured. */
interface CapturedRegistration {
  readonly options: Record<string, unknown>
  readonly component: unknown
}

/** A fake Cordis context recording every contribution. */
function fakeContext(specs: Record<string, unknown> = { [RAISE_SEAT]: { kind: 'list', scope: 'session' } }): {
  ctx: Context
  registrations: CapturedRegistration[]
  injected: string[]
  dictionaries: { namespace: string; dicts: Record<string, Record<string, string>> }[]
  disposers: (() => void)[]
} {
  const registrations: CapturedRegistration[] = []
  const injected: string[] = []
  const dictionaries: { namespace: string; dicts: Record<string, Record<string, string>> }[] = []
  const disposers: (() => void)[] = []
  const ctx = {
    effect: (fn: () => (() => void) | void) => {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
    },
    slots: {
      inject: (key: string, callback: () => () => void) => {
        injected.push(key)
        disposers.push(callback())
      },
      register: (options: Record<string, unknown>, component: unknown) => {
        registrations.push({ options, component })
        return () => undefined
      },
      spec: (key: string) => specs[key],
    },
    locale: {
      register: (namespace: string, dicts: Record<string, Record<string, string>>) => {
        dictionaries.push({ namespace, dicts })
        return () => undefined
      },
    },
  } as unknown as Context
  return { ctx, registrations, injected, dictionaries, disposers }
}

/** The registration for one slot name. */
function registrationOf(registrations: readonly CapturedRegistration[], name: string): CapturedRegistration | undefined {
  return registrations.find(registration => registration.options.name === name)
}

/** Placeholder names of one template. */
function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/gu)].map(match => match[1] ?? '').sort()
}

describe('registerOpenItemsCard', () => {
  it('registers the raise seat and the keyed tool row', () => {
    const { ctx, registrations, injected } = fakeContext()
    registerOpenItemsCard(ctx, { transport: vi.fn() as never, openInbox: vi.fn() })

    expect(registrations).toHaveLength(2)
    expect(injected).toEqual([RAISE_SEAT, 'tool.call.toolview'])

    const raise = registrationOf(registrations, RAISE_SEAT)
    expect(raise?.options).toMatchObject({
      name: 'conversation.chat.turnTail',
      id: RAISE_CARD_ENTRY_ID,
      order: RAISE_CARD_ORDER,
      locale: CARD_LOCALE_NAMESPACE,
    })
    expect(typeof raise?.component).toBe('function')

    const row = registrationOf(registrations, 'tool.call.toolview')
    expect(row?.options).toMatchObject({
      name: 'tool.call.toolview',
      key: OPEN_ITEMS_TOOL_NAME,
      locale: CARD_LOCALE_NAMESPACE,
    })
    expect(OPEN_ITEMS_TOOL_NAME).toBe('open_items')
    expect(RAISE_CARD_ENTRY_ID).toBe('dsh-open-items/raise')
    expect(typeof row?.component).toBe('function')
    // Two different components: the seats cannot drift into one another.
    expect(raise?.component).not.toBe(row?.component)
  })

  it('injects the session id, the route face and the peer/session probes into both seats', () => {
    const { ctx, registrations } = fakeContext()
    const transport = { list: vi.fn(), reply: vi.fn(), delivery: vi.fn() }
    const openInbox = vi.fn()
    const now = (): number => 42
    const sessionIsSubagent = (sessionId: string): boolean => sessionId === 'sub-session'
    const peerReadOnly = (): boolean => true
    const revealHarnessAsk = vi.fn(() => true)
    registerOpenItemsCard(ctx, {
      transport: transport as never,
      openInbox,
      now,
      sessionIsSubagent,
      peerReadOnly,
      revealHarnessAsk,
    })

    for (const registration of registrations) {
      const inject = registration.options.inject as (sessionId: string) => Record<string, unknown>
      const face = inject('session-1')
      expect(face.sessionId).toBe('session-1')
      expect(face.transport).toBe(transport)
      expect(face.openInbox).toBe(openInbox)
      expect((face.now as () => number)()).toBe(42)
      expect((face.isSubagent as () => boolean)()).toBe(false)
      expect((face.peerReadOnly as () => boolean)()).toBe(true)
      expect(face.revealHarnessAsk).toBe(revealHarnessAsk)

      const subagentFace = inject('sub-session')
      expect((subagentFace.isSubagent as () => boolean)()).toBe(true)
    }
  })

  it('probes the live slot declaration for the capability fallback', () => {
    const withSeat = fakeContext({ [RAISE_SEAT]: { kind: 'list', scope: 'session' } })
    registerOpenItemsCard(withSeat.ctx, { transport: vi.fn() as never, openInbox: vi.fn() })
    const seatFace = (registrationOf(withSeat.registrations, 'tool.call.toolview')?.options.inject as
      (sessionId: string) => Record<string, unknown>)('session-1')
    expect((seatFace.raiseSeatAvailable as () => boolean)()).toBe(true)

    const olderHost = fakeContext({})
    registerOpenItemsCard(olderHost.ctx, { transport: vi.fn() as never, openInbox: vi.fn() })
    const legacyFace = (registrationOf(olderHost.registrations, 'tool.call.toolview')?.options.inject as
      (sessionId: string) => Record<string, unknown>)('session-1')
    expect((legacyFace.raiseSeatAvailable as () => boolean)()).toBe(false)
  })

  it('accepts a composition-supplied capability probe', () => {
    const { ctx, registrations } = fakeContext()
    registerOpenItemsCard(ctx, {
      transport: vi.fn() as never,
      openInbox: vi.fn(),
      raiseSeatAvailable: () => true,
    })
    const face = (registrationOf(registrations, RAISE_SEAT)?.options.inject as
      (sessionId: string) => Record<string, unknown>)('session-1')
    expect((face.raiseSeatAvailable as () => boolean)()).toBe(true)
  })

  it('owns a stylesheet and its disposers', () => {
    const { ctx, disposers } = fakeContext()
    registerOpenItemsCard(ctx, { transport: vi.fn() as never, openInbox: vi.fn() })
    const style = document.head.querySelector('style[data-plugin-css="dsh-open-items"][data-plugin-css-part="card"]')
    expect(style).not.toBeNull()
    expect(style?.textContent).toContain('.dsh-oi-card')
    expect(style?.textContent).toContain('.dsh-oi-raisePager')
    expect(document.head.querySelectorAll('style[data-plugin-css="dsh-open-items"]')).toHaveLength(1)
    for (const dispose of disposers) dispose()
    expect(document.head.querySelector('style[data-plugin-css="dsh-open-items"]')).toBeNull()
  })

  it('registers its own card dictionary with both baseline locales', () => {
    const { ctx, dictionaries } = fakeContext()
    registerOpenItemsCard(ctx, { transport: vi.fn() as never, openInbox: vi.fn() })
    expect(dictionaries).toHaveLength(1)
    expect(dictionaries[0]?.namespace).toBe('openItemsCard')
    expect(Object.keys(dictionaries[0]?.dicts ?? {})).toEqual(['en', 'zh'])
  })
})

describe('card locale dictionary', () => {
  it('keeps both locales key-for-key identical', () => {
    expect(Object.keys(cardZh).sort()).toEqual(Object.keys(cardEn).sort())
  })

  it('has no empty copy and no drifting placeholders', () => {
    for (const [key, value] of Object.entries(cardEn)) {
      expect(value.trim(), `en.${key}`).not.toBe('')
      const zhValue = cardZh[key as OpenItemsCardKey]
      expect(zhValue?.trim(), `zh.${key}`).not.toBe('')
      expect(placeholders(zhValue ?? ''), `zh.${key}`).toEqual(placeholders(value))
    }
  })

  it('keeps the two send claims as different sentences', () => {
    expect(cardEn['card.receipt.applied']).not.toBe(cardEn['card.receipt.recorded'])
    expect(cardEn['card.receipt.applied']).toContain('next step')
    expect(cardEn['card.receipt.recorded']).toContain('next runs')
  })

  it('does not claim the plugin owns a harness ask', () => {
    for (const key of ['card.ask.approval', 'card.ask.question', 'card.ask.plan-review'] as const) {
      expect(cardEn[key]).toContain('harness owns')
      expect(cardEn[key]).not.toContain('answered in Open items')
    }
    // The pager is a position, not a claim about the record.
    expect(cardEn['card.pager']).toContain('{index}')
    expect(cardEn['card.pager']).toContain('{total}')
  })
})
