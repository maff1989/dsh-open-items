// @vitest-environment jsdom
/**
 * The `open_items` tool row: the durable replay/pointer seat.
 *
 * With the raise seat present (the shipped host), this row must never render a
 * live answer control — the turn-tail raise card owns that, and one record may
 * not have two. It still hydrates, still shows exact receipts for settled
 * records, still explains legacy/error/foreign/subagent/read-only states, and
 * still hands a harness-owned ask off with one action.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import { cleanup } from '@testing-library/react'

import type { CardItem } from '../../../src/shared/schema'
import { createAnswerSignalStore } from '../../../src/client/data/answer-signal'
import { OpenItemsRpcError } from '../../../src/client/data/transport'
import { cardEn } from '../../../src/client/ui/card/card-locales'
import { OpenItemsCard } from '../../../src/client/ui/card/OpenItemsCard'
import type { OpenItemsCardProps } from '../../../src/client/ui/card/slot-contracts'
import {
  cardItem,
  cardT,
  fireEvent,
  legacyMetaOf,
  makeRecord,
  makeSnapshot,
  makeTransport,
  metaOf,
  render,
  renderCard,
  screen,
  waitFor,
  within,
} from './card-harness'

afterEach(() => {
  cleanup()
})

describe('pointer row (raise seat present)', () => {
  it('renders a pointer, not live controls, for an open item', () => {
    renderCard()
    expect(screen.getByText('Open items')).toBeTruthy()
    expect(screen.getByText('1 item raised')).toBeTruthy()
    expect(screen.getByText('Decision')).toBeTruthy()
    expect(screen.getByText('Which registry should the build use?')).toBeTruthy()
    // The row's one action is the detail handoff; the raise card owns answering.
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Write an answer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open in Open items' })).toBeTruthy()
    expect(document.querySelector('.dsh-oi-card')?.getAttribute('data-card-mode')).toBe('pointer')
  })

  it('hydrates on mount with the session-scoped read', async () => {
    const transport = makeTransport()
    renderCard({ transport })
    await waitFor(() => { expect(transport.list).toHaveBeenCalledTimes(1) })
    expect(transport.list.mock.calls[0]?.[0]).toEqual({
      query: { scope: { sessionId: 'session-1' }, status: 'all', limit: 200 },
    })
  })

  it('shows the durable receipt — and no pointer — for a settled record', async () => {
    const resolution = {
      kind: 'answered' as const,
      at: 1_700_000_000_000,
      actor: 'user' as const,
      payload: { type: 'option' as const, option: 'Corporate' },
    }
    const transport = makeTransport({
      list: vi.fn(async () => ({ snapshot: makeSnapshot([makeRecord({ version: 4, state: 'resolved', resolution })]) })),
    })
    renderCard({ transport })
    await screen.findByText(/Answered in Open items/)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('reports a record another surface settled and offers no control', async () => {
    const answerSignal = createAnswerSignalStore(() => 0)
    answerSignal.publish('item-1', 2)
    const transport = makeTransport({
      list: vi.fn(async () => ({ snapshot: makeSnapshot([makeRecord({ version: 2 })]) })),
    })
    const { openInbox } = renderCard({ transport, answerSignal })
    await screen.findByText(cardEn['card.receipt.answeredElsewhere'])
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Open items' }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })

  it('caps the printed rows and links to the inbox for the remainder', () => {
    const items = Array.from({ length: 7 }, (_, index) => cardItem({ id: `item-${index}`, title: `Raised ${index}` }))
    const { openInbox } = renderCard({ items, meta: metaOf(items, { total: 7, truncated: true }) })
    expect(document.querySelectorAll('.dsh-oi-cardItem')).toHaveLength(5)
    expect(screen.getByText('and 2 more')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Review all 7' }))
    expect(openInbox).toHaveBeenCalledWith()
  })
})

describe('non-raise results', () => {
  it('renders no item rows or answer controls for a list result with foreign-session rows', () => {
    const transport = makeTransport()
    const items = [
      cardItem({ id: 'own', title: 'Own row' }),
      cardItem({ id: 'foreign', title: 'Foreign row', sessionId: 'session-2' }),
    ]
    renderCard({ transport, meta: metaOf(items, { action: 'list', total: 205, truncated: true }) })
    expect(screen.getByText('Open items')).toBeTruthy()
    expect(document.querySelectorAll('.dsh-oi-cardItem')).toHaveLength(0)
    expect(screen.queryByText('Own row')).toBeNull()
    expect(screen.queryByText('Foreign row')).toBeNull()
    expect(screen.queryByText(/205/u)).toBeNull()
    expect(screen.queryByText(/items? raised/u)).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(transport.list).not.toHaveBeenCalled()
  })

  it('never falls back to live controls for a list result without the raise seat', () => {
    const transport = makeTransport()
    renderCard({
      transport,
      raiseSeat: false,
      meta: metaOf([cardItem()], { action: 'list', total: 205, truncated: true }),
    })
    expect(document.querySelectorAll('.dsh-oi-cardItem')).toHaveLength(0)
    expect(screen.queryByText(/205/u)).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(transport.list).not.toHaveBeenCalled()
  })

  it('renders no item rows or answer controls for a resolve or dismiss result', () => {
    for (const action of ['resolve', 'dismiss'] as const) {
      const transport = makeTransport()
      renderCard({ transport, meta: metaOf([cardItem()], { action }) })
      expect(document.querySelectorAll('.dsh-oi-cardItem')).toHaveLength(0)
      expect(screen.queryByText('Which registry should the build use?')).toBeNull()
      expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
      expect(transport.list).not.toHaveBeenCalled()
      cleanup()
    }
  })
})

describe('candidate tier', () => {
  it('never offers reply controls for an inferred candidate and hands off to Candidates', async () => {
    const transport = makeTransport({
      list: vi.fn(async () => ({
        snapshot: makeSnapshot([makeRecord({
          tier: 'candidate',
          version: 2,
          title: '- **E** — Ship together as one PR or two?',
          detectedBy: ['regex-gate'],
        })]),
      })),
    })
    const { openInbox } = renderCard({ transport })
    await screen.findByText('E — Ship together as one PR or two?')
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.openCandidates'] }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })
})

describe('harness-owned asks hand off', () => {
  it('renders an approval as a pointer: no Allow/Deny, one action to the record', () => {
    const approval = cardItem({
      kind: 'approval',
      blocking: true,
      reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
    })
    const { openInbox } = renderCard({ items: [approval] })
    expect(screen.getByText(cardEn['card.ask.approval'])).toBeTruthy()
    expect(screen.getByText(cardEn['card.ask.blocking'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Allow/iu })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Deny' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Open items' }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })

  it('offers "Show in chat" when the reveal seam exists and uses it', () => {
    const revealHarnessAsk = vi.fn(() => true)
    const approval = cardItem({ kind: 'approval', reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false } })
    const { openInbox } = renderCard({ items: [approval], revealHarnessAsk })
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.ask.show'] }))
    expect(revealHarnessAsk).toHaveBeenCalledWith('session-1', expect.objectContaining({
      kind: 'approval',
      itemId: 'item-1',
    }))
    expect(openInbox).not.toHaveBeenCalled()
  })

  it('falls back to the record when the native card is gone', () => {
    const revealHarnessAsk = vi.fn(() => false)
    const { openInbox } = renderCard({ items: [cardItem({ kind: 'plan-review' })], revealHarnessAsk })
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.ask.show'] }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })

  it('falls back to the record when a reveal throws', () => {
    const revealHarnessAsk = vi.fn((): boolean => { throw new Error('no card') })
    const { openInbox } = renderCard({ items: [cardItem({ kind: 'plan-review' })], revealHarnessAsk })
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.ask.show'] }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })

  it('does not claim the harness owns an authored approval', () => {
    const transport = makeTransport({
      list: vi.fn(async () => ({
        snapshot: makeSnapshot([makeRecord({
          kind: 'approval',
          version: 2,
          dedupeKey: 'authored|approval-1',
          detectedBy: ['tool'],
          reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
        })]),
      })),
    })
    renderCard({ transport })
    return screen.findByText(cardEn['card.approvalNoLive']).then(() => {
      expect(screen.queryByText(cardEn['card.ask.approval'])).toBeNull()
      expect(screen.queryByRole('button', { name: /Allow/iu })).toBeNull()
    })
  })
})

describe('degraded states', () => {
  it('degrades to the legacy row when meta is absent or unreadable', () => {
    const transport = makeTransport()
    renderCard({ transport, meta: undefined })
    expect(screen.getByText(/This build of Open items cannot show this card/u)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Open items' }))
    expect(screen.queryByText('Which registry should the build use?')).toBeNull()
  })

  it('never throws on hostile metadata', () => {
    const transport = makeTransport()
    expect(() => {
      renderCard({ transport, meta: { v: 1, items: [{ id: 7, title: null }, null, 'x'], total: 'many' } })
    }).not.toThrow()
    expect(screen.getByText(/This build of Open items cannot show this card/u)).toBeTruthy()
  })

  it('renders an error row for an isError result', () => {
    const transport = makeTransport()
    const props = {
      callId: 'call-1',
      toolName: 'open_items',
      phase: 'result',
      block: { kind: 'tool-result', callId: 'call-1', isError: true, error: { reason: 'the store refused' } },
      t: cardT(),
      sessionId: 'session-1',
      transport,
      openInbox: vi.fn(),
      now: () => 1,
      isSubagent: () => false,
      peerReadOnly: () => false,
    } as unknown as OpenItemsCardProps
    render(<OpenItemsCard {...props} />)
    expect(screen.getByText(/the store refused/u)).toBeTruthy()
    expect(screen.getByText(/nothing here is answerable/u)).toBeTruthy()
  })

  it('renders no card before the result stage', () => {
    const props = {
      callId: 'call-1',
      toolName: 'open_items',
      phase: 'preparing',
      block: {},
      t: cardT(),
      sessionId: 'session-1',
      transport: makeTransport(),
      openInbox: vi.fn(),
      now: () => 1,
      isSubagent: () => false,
      peerReadOnly: () => false,
    } as unknown as OpenItemsCardProps
    const { container } = render(<OpenItemsCard {...props} />)
    expect(container.textContent).toBe('')
  })
})

describe('no-control rules', () => {
  it('does not answer a v2 raise row from another call', async () => {
    renderCard({ items: [cardItem({ callId: 'call-other' })] })
    await screen.findByText(/raised earlier and is answered in Open items/u)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('drops a legacy row from another call', () => {
    renderCard({ meta: legacyMetaOf([cardItem({ callId: 'call-other' })]) })
    expect(screen.queryByText('Which registry should the build use?')).toBeNull()
    expect(document.querySelectorAll('.dsh-oi-cardItem')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('drops a legacy row from another session', () => {
    renderCard({ meta: legacyMetaOf([cardItem({ sessionId: 'session-2' })]) })
    expect(screen.queryByText('Which registry should the build use?')).toBeNull()
    expect(document.querySelectorAll('.dsh-oi-cardItem')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('keeps a legacy raise from the same Session and call', () => {
    renderCard({ meta: legacyMetaOf([cardItem()]) })
    expect(screen.getByText('Which registry should the build use?')).toBeTruthy()
    expect(screen.getByText('1 item raised')).toBeTruthy()
    expect(document.querySelectorAll('.dsh-oi-cardItem')).toHaveLength(1)
  })

  it('explains a subagent session instead of offering controls', async () => {
    renderCard({ isSubagent: true })
    await screen.findByText(/subagent session cannot answer/iu)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('explains a read-only peer instead of offering controls', async () => {
    renderCard({ peerReadOnly: true })
    await screen.findByText(/Read-only session/iu)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('opens the inbox with the item preselected', () => {
    const { openInbox } = renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Open items' }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })
})

describe('error containment', () => {
  it('keeps the pointer when hydration fails', async () => {
    const broken = makeTransport()
    broken.list = vi.fn(async () => { throw new OpenItemsRpcError('transport', 'offline') })
    renderCard({ transport: broken })
    // A failed hydration leaves the raise snapshot readable; the pointer stands.
    expect(screen.getByText('Which registry should the build use?')).toBeTruthy()
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(1)
    await waitFor(() => { expect(broken.list).toHaveBeenCalled() })
  })
})
