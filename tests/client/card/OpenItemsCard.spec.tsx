// @vitest-environment jsdom
/**
 * The `open_items` tool row: one pointer line for a raise, one quiet summary
 * for every other result.
 *
 * The row never hydrates, never prints item details, never offers an answer
 * control and never invents a receipt from the raise snapshot. It exists to
 * point the reader at the live panel/page; the durable record and its receipts
 * belong there.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import { cleanup } from '@testing-library/react'

import { cardEn } from '../../../src/client/ui/card/card-locales'
import { OpenItemsCard } from '../../../src/client/ui/card/OpenItemsCard'
import type { OpenItemsCardProps } from '../../../src/client/ui/card/slot-contracts'
import {
  cardItem,
  cardT,
  fireEvent,
  legacyMetaOf,
  metaOf,
  render,
  renderCard,
  screen,
} from './card-harness'

afterEach(() => {
  cleanup()
})

/** No form, pager, item row or answer control may be present. */
function expectPointerOnly(): void {
  expect(screen.queryByRole('radiogroup')).toBeNull()
  expect(screen.queryByRole('radio')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Write an answer' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  expect(document.querySelectorAll('.dsh-oi-cardItem, li')).toHaveLength(0)
}

describe('raise pointer row', () => {
  it('renders one counted line and a Review action, never item details or controls', () => {
    const { openPanel } = renderCard()
    expect(screen.getByText(cardEn['card.toolTitle'])).toBeTruthy()
    expect(screen.getByText('1 item raised')).toBeTruthy()
    expect(screen.queryByText('Which registry should the build use?')).toBeNull()
    expect(screen.queryByText('The agent needs a choice before the migration can continue.')).toBeNull()
    expect(screen.queryByText('Corporate')).toBeNull()
    expect(screen.queryByText(/1 of 1/u)).toBeNull()
    expectPointerOnly()
    const review = screen.getByRole('button', { name: cardEn['card.review'] })
    fireEvent.click(review)
    expect(openPanel).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1' })
  })

  it('reports the raised total and opens the first item when several were raised', () => {
    const { openPanel } = renderCard({
      items: [
        cardItem({ id: 'first', title: 'First decision' }),
        cardItem({ id: 'second', title: 'Second decision' }),
      ],
    })
    expect(screen.getByText('2 items raised')).toBeTruthy()
    expect(screen.queryByText('First decision')).toBeNull()
    expect(screen.queryByText('Second decision')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.review'] }))
    expect(openPanel).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'first' })
  })

  it('keeps the reported total of a truncated raise in the pointer count', () => {
    renderCard({ meta: metaOf([cardItem()], { total: 5, truncated: true }) })
    expect(screen.getByText('5 items raised')).toBeTruthy()
    expect(screen.queryByText(/and 4 more/u)).toBeNull()
  })

  it('keeps a legacy raise whose row belongs to this Session and call', () => {
    const { openPanel } = renderCard({ meta: legacyMetaOf([cardItem()]) })
    expect(screen.getByText('1 item raised')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.review'] }))
    expect(openPanel).toHaveBeenCalledWith({ sessionId: 'session-1', itemId: 'item-1' })
  })
})

describe('non-raise results stay quiet', () => {
  it('renders no item rows, count or Review action for a list result with foreign rows', () => {
    renderCard({
      meta: metaOf([
        cardItem({ id: 'own', title: 'Own row' }),
        cardItem({ id: 'foreign', title: 'Foreign row', sessionId: 'session-2' }),
      ], { action: 'list', total: 205, truncated: true }),
    })
    expect(screen.getByText(cardEn['card.toolTitle'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: cardEn['card.review'] })).toBeNull()
    expect(screen.queryByText('Own row')).toBeNull()
    expect(screen.queryByText('Foreign row')).toBeNull()
    expect(screen.queryByText(/205/u)).toBeNull()
    expect(screen.queryByText(/items? raised/u)).toBeNull()
    expectPointerOnly()
  })

  it('renders no item rows or Review action for a resolve or dismiss result', () => {
    for (const action of ['resolve', 'dismiss'] as const) {
      renderCard({ meta: metaOf([cardItem()], { action }) })
      expect(screen.queryByRole('button', { name: cardEn['card.review'] })).toBeNull()
      expect(screen.queryByText('Which registry should the build use?')).toBeNull()
      expect(screen.queryByText(/items? raised/u)).toBeNull()
      expectPointerOnly()
      cleanup()
    }
  })

  it('prints the recorded summary as a quiet line', () => {
    renderCard({
      meta: metaOf([cardItem()], { action: 'list' }),
      content: [{ type: 'text', text: 'Listed 12 items.' }],
    })
    expect(screen.getByText('Listed 12 items.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: cardEn['card.review'] })).toBeNull()
  })

  it('drops legacy rows from another call or Session', () => {
    renderCard({
      meta: legacyMetaOf([
        cardItem({ id: 'other-call', callId: 'call-other', title: 'Other call' }),
        cardItem({ id: 'other-session', sessionId: 'session-2', title: 'Other session' }),
      ]),
    })
    expect(screen.queryByText('Other call')).toBeNull()
    expect(screen.queryByText('Other session')).toBeNull()
    expect(screen.queryByRole('button', { name: cardEn['card.review'] })).toBeNull()
    expectPointerOnly()
  })
})

describe('degraded results', () => {
  it('summarizes an isError result without offering a pointer', () => {
    renderCard({ isError: true, error: { reason: 'the store refused' } })
    expect(screen.getByText('the store refused')).toBeTruthy()
    expect(screen.getByText(cardEn['card.errorDetail'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: cardEn['card.review'] })).toBeNull()
    expectPointerOnly()
  })

  it('degrades unreadable metadata to the quiet legacy line', () => {
    renderCard({ meta: undefined })
    expect(screen.getByText(cardEn['card.legacy'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: cardEn['card.review'] })).toBeNull()
    expectPointerOnly()
  })

  it('never throws on hostile metadata', () => {
    expect(() => {
      renderCard({ meta: { v: 1, items: [{ id: 7, title: null }, null, 'x'], total: 'many' } })
    }).not.toThrow()
    expect(screen.getByText(cardEn['card.legacy'])).toBeTruthy()
  })

  it('renders nothing before the result stage', () => {
    const props = {
      callId: 'call-1',
      toolName: 'open_items',
      phase: 'preparing',
      block: {},
      t: cardT(),
      sessionId: 'session-1',
      openPanel: () => undefined,
    } as unknown as OpenItemsCardProps
    const { container } = render(<OpenItemsCard {...props} />)
    expect(container.textContent).toBe('')
  })
})
