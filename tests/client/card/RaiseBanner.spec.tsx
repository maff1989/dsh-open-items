// @vitest-environment jsdom
/**
 * The turn-tail raise banner: one counted line per raising turn and one Review
 * action, with no item details, pager, answer form or hydration read.
 *
 * The Chat target is faked by `./card-harness` (the Turn Location index plus its
 * root Tool rows), which is exactly the slice the component declares.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import { cleanup } from '@testing-library/react'

import { cardEn } from '../../../src/client/ui/card/card-locales'
import {
  cardItem,
  chatOf,
  fireEvent,
  legacyMetaOf,
  metaOf,
  renderRaiseBanner,
  screen,
  toolResultNode,
} from './card-harness'

afterEach(() => {
  cleanup()
})

/** Two answerable decisions in one Turn's raise. */
function twoDecisionMeta(): ReturnType<typeof metaOf> {
  return metaOf([
    cardItem({ id: 'item-1', title: 'Which registry?' }),
    cardItem({ id: 'item-2', title: 'Ship one PR or two?' }),
  ])
}

/** No form, pager, item detail or answer control may be present. */
function expectPointerOnly(): void {
  expect(screen.queryByRole('radiogroup')).toBeNull()
  expect(screen.queryByRole('radio')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
  expect(document.querySelectorAll('li')).toHaveLength(0)
}

describe('turn association', () => {
  it('renders only the raises of its own Turn', () => {
    const chat = chatOf({
      4: [toolResultNode('call-4', 12, metaOf([cardItem({ id: 'item-4', title: 'Turn four question' })]))],
      5: [toolResultNode('call-5', 22, twoDecisionMeta())],
    })
    renderRaiseBanner({ turn: 4, seq: 40, chat })
    expect(screen.getByText('1 item raised')).toBeTruthy()
    expect(screen.queryByText('2 items raised')).toBeNull()
    expect(document.querySelectorAll('[data-raise-turn]')).toHaveLength(1)
  })

  it('ignores other tools and rows settled after the Turn closed', () => {
    const chat = chatOf({
      4: [
        toolResultNode('call-other', 10, metaOf([cardItem({ id: 'other' })]), 'read_file'),
        toolResultNode('call-late', 50, metaOf([cardItem({ id: 'late' })])),
      ],
    })
    renderRaiseBanner({ turn: 4, seq: 40, chat })
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
  })

  it('renders nothing for a Turn that raised nothing', () => {
    renderRaiseBanner({ chat: chatOf({ 4: [] }) })
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
    expect(screen.queryByRole('button', { name: cardEn['card.review'] })).toBeNull()
  })

  it('drops a list result with foreign-session rows and its large total', () => {
    const chat = chatOf({
      4: [toolResultNode('call-list', 12, metaOf([
        cardItem({ id: 'own', title: 'Own row' }),
        cardItem({ id: 'foreign', title: 'Foreign row', sessionId: 'session-2' }),
      ], { action: 'list', total: 205, truncated: true }))],
    })
    renderRaiseBanner({ turn: 4, seq: 40, chat })
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
    expect(screen.queryByText('Own row')).toBeNull()
    expect(screen.queryByText('Foreign row')).toBeNull()
    expect(screen.queryByText(/205/u)).toBeNull()
    expectPointerOnly()
  })

  it('drops a resolve or dismiss result', () => {
    for (const action of ['resolve', 'dismiss'] as const) {
      const chat = chatOf({ 4: [toolResultNode('call-1', 12, metaOf([cardItem()], { action }))] })
      renderRaiseBanner({ turn: 4, seq: 40, chat })
      expect(document.querySelector('[data-raise-turn]')).toBeNull()
      expect(screen.queryByText('Which registry should the build use?')).toBeNull()
      cleanup()
    }
  })

  it('renders a legacy raise from its own Session and call', () => {
    renderRaiseBanner({ meta: legacyMetaOf([cardItem()]) })
    expect(screen.getByText('1 item raised')).toBeTruthy()
  })

  it('drops legacy rows from another call or Session', () => {
    const chat = chatOf({
      4: [toolResultNode('call-1', 12, legacyMetaOf([
        cardItem({ id: 'other-call', title: 'Other call', callId: 'call-9' }),
        cardItem({ id: 'other-session', title: 'Other session', sessionId: 'session-2' }),
      ]))],
    })
    renderRaiseBanner({ turn: 4, seq: 40, chat })
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
    expect(screen.queryByText('Other call')).toBeNull()
    expect(screen.queryByText('Other session')).toBeNull()
  })
})

describe('one-line banner', () => {
  it('shows the count and Review, never item details or controls', () => {
    const { openPanel } = renderRaiseBanner({ items: twoDecisionMeta().items })
    expect(screen.getByText('2 items raised')).toBeTruthy()
    expect(screen.queryByText('Which registry?')).toBeNull()
    expect(screen.queryByText('Ship one PR or two?')).toBeNull()
    expect(screen.queryByText('1 of 2')).toBeNull()
    expectPointerOnly()
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.review'] }))
    expect(openPanel).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1' })
  })

  it('opens the first raised item when the Turn raised several', () => {
    const { openPanel } = renderRaiseBanner({ items: twoDecisionMeta().items })
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.review'] }))
    expect(openPanel).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1' })
  })

  it('keeps the reported total of a truncated raise in the count', () => {
    const meta = metaOf([cardItem()], { total: 5, truncated: true })
    renderRaiseBanner({ meta })
    expect(screen.getByText('5 items raised')).toBeTruthy()
    expect(screen.queryByText(/and 4 more/u)).toBeNull()
  })
})
