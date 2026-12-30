// @vitest-environment jsdom
/**
 * Registration contract of the two inline pointer seats: the raise banner at
 * the completed Turn's tail, the keyed tool row kept for replay, the injected
 * session/opener face, the style/disposer lifecycle and the card dictionary's
 * integrity.
 *
 * The seats own no transport, hydration or answer path, so the registration
 * takes no such dependencies and its injected face carries nothing else.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import type { Context } from '@deepseek-ai/cordis'

import { cardEn, cardZh, CARD_LOCALE_NAMESPACE, type OpenItemsCardKey } from '../../../src/client/ui/card/card-locales'
import { registerOpenItemsCard } from '../../../src/client/ui/card/register'
import {
  OPEN_ITEMS_TOOL_NAME,
  RAISE_BANNER_ENTRY_ID,
  RAISE_BANNER_ORDER,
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
function fakeContext(): {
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

describe('registerOpenItemsCard', () => {
  it('registers the raise banner and the keyed tool row', () => {
    const { ctx, registrations, injected } = fakeContext()
    registerOpenItemsCard(ctx, { openPanel: vi.fn() })

    expect(registrations).toHaveLength(2)
    expect(injected).toEqual([RAISE_SEAT, 'tool.call.toolview'])

    const raise = registrationOf(registrations, RAISE_SEAT)
    expect(raise?.options).toMatchObject({
      name: 'conversation.chat.turnTail',
      id: RAISE_BANNER_ENTRY_ID,
      order: RAISE_BANNER_ORDER,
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
    expect(RAISE_BANNER_ENTRY_ID).toBe('dsh-open-items/raise')
    expect(typeof row?.component).toBe('function')
    // Two different components: the seats cannot drift into one another.
    expect(raise?.component).not.toBe(row?.component)
  })

  it('injects only the session id and the shared panel opener', () => {
    const { ctx, registrations } = fakeContext()
    const openPanel = vi.fn()
    registerOpenItemsCard(ctx, { openPanel })

    for (const registration of registrations) {
      const inject = registration.options.inject as (sessionId: string) => Record<string, unknown>
      const face = inject('session-1')
      expect(face.sessionId).toBe('session-1')
      expect(face.openPanel).toBe(openPanel)
      expect(Object.keys(face).sort()).toEqual(['openPanel', 'sessionId'])
    }
  })

  it('owns a stylesheet and its disposers', () => {
    const { ctx, disposers } = fakeContext()
    registerOpenItemsCard(ctx, { openPanel: vi.fn() })
    const style = document.head.querySelector('style[data-plugin-css="dsh-open-items"][data-plugin-css-part="card"]')
    expect(style).not.toBeNull()
    expect(style?.textContent).toContain('.dsh-oi-pointer')
    expect(style?.textContent).toContain('.dsh-oi-quiet')
    expect(style?.textContent).not.toContain('.dsh-oi-cardItem')
    expect(document.head.querySelectorAll('style[data-plugin-css="dsh-open-items"]')).toHaveLength(1)
    for (const dispose of disposers) dispose()
    expect(document.head.querySelector('style[data-plugin-css="dsh-open-items"]')).toBeNull()
  })

  it('registers its own card dictionary with both baseline locales', () => {
    const { ctx, dictionaries } = fakeContext()
    registerOpenItemsCard(ctx, { openPanel: vi.fn() })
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
      expect([...(zhValue ?? '').matchAll(/\{(\w+)\}/gu)].map(match => match[1]).sort()).toEqual(
        [...value.matchAll(/\{(\w+)\}/gu)].map(match => match[1]).sort(),
      )
    }
  })

  it('keeps only the pointer-rail copy', () => {
    expect(Object.keys(cardEn).sort()).toEqual([
      'card.errorDetail',
      'card.legacy',
      'card.raise.aria',
      'card.raised.one',
      'card.raised.other',
      'card.review',
      'card.toolTitle',
    ])
    expect(cardEn['card.raised.one']).toContain('{count}')
    expect(cardEn['card.raised.other']).toContain('{count}')
    expect(cardEn['card.review']).toBe('Review')
  })
})
