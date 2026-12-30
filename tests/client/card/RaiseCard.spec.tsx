// @vitest-environment jsdom
/**
 * The turn-tail raise card: one decision at a time, honest outcomes, a receipt
 * when the raise settles, and no live control for anything another surface owns.
 *
 * The Chat target is faked by `./card-harness` (the Turn Location index plus its
 * root Tool rows), which is exactly the slice the component declares; the route
 * face is the same fake the tool-row suites use.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import { cleanup } from '@testing-library/react'

import type { ReplyRequest } from '../../../src/shared/protocol'
import { createAnswerSignalStore } from '../../../src/client/data/answer-signal'
import { OpenItemsRpcError } from '../../../src/client/data/transport'
import { answerNotices } from '../../../src/client/ui/answer/notices'
import { cardEn } from '../../../src/client/ui/card/card-locales'
import {
  cardItem,
  chatOf,
  fireEvent,
  legacyMetaOf,
  makeRecord,
  makeSnapshot,
  makeTransport,
  metaOf,
  replyValue,
  renderCard,
  renderRaiseCard,
  screen,
  toolResultNode,
  waitFor,
} from './card-harness'

afterEach(() => {
  cleanup()
  const notice = answerNotices.getSnapshot()
  if (notice !== undefined) answerNotices.dismiss(notice.id)
})

/** Two answerable decisions in one Turn's raise. */
function twoDecisionMeta(): ReturnType<typeof metaOf> {
  return metaOf([
    cardItem({ id: 'item-1', title: 'Which registry?' }),
    cardItem({ id: 'item-2', title: 'Ship one PR or two?' }),
  ])
}

describe('turn association', () => {
  it('renders only the raises of its own Turn', () => {
    const chat = chatOf({
      4: [toolResultNode('call-4', 12, metaOf([cardItem({ id: 'item-4', title: 'Turn four question' })]))],
      5: [toolResultNode('call-5', 22, metaOf([cardItem({ id: 'item-5', title: 'Turn five question' })]))],
    })
    renderRaiseCard({ turn: 4, seq: 40, chat })
    expect(screen.getByText('Turn four question')).toBeTruthy()
    expect(screen.queryByText('Turn five question')).toBeNull()
  })

  it('ignores other tools and rows settled after the Turn closed', () => {
    const chat = chatOf({
      4: [
        toolResultNode('call-other', 10, metaOf([cardItem({ id: 'other' })]), 'read_file'),
        toolResultNode('call-late', 50, metaOf([cardItem({ id: 'late' })])),
      ],
    })
    // A Turn with nothing readable renders no raise card at all.
    renderRaiseCard({ turn: 4, seq: 40, chat })
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
  })

  it('does not read the register for a Turn that raised nothing', () => {
    const transport = makeTransport()
    renderRaiseCard({ chat: chatOf({ 4: [] }), transport })
    expect(transport.list).not.toHaveBeenCalled()
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
  })

  it('drops a list result with foreign-session rows and its large total', () => {
    const transport = makeTransport()
    const chat = chatOf({
      4: [toolResultNode('call-list', 12, metaOf([
        cardItem({ id: 'own', title: 'Own row' }),
        cardItem({ id: 'foreign', title: 'Foreign row', sessionId: 'session-2' }),
      ], { action: 'list', total: 205, truncated: true }))],
    })
    renderRaiseCard({ turn: 4, seq: 40, chat, transport })
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
    expect(screen.queryByText('Own row')).toBeNull()
    expect(screen.queryByText('Foreign row')).toBeNull()
    expect(screen.queryByText(/205/u)).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(transport.list).not.toHaveBeenCalled()
  })

  it('drops a resolve or dismiss result', () => {
    for (const action of ['resolve', 'dismiss'] as const) {
      const transport = makeTransport()
      const chat = chatOf({ 4: [toolResultNode('call-1', 12, metaOf([cardItem()], { action }))] })
      renderRaiseCard({ turn: 4, seq: 40, chat, transport })
      expect(document.querySelector('[data-raise-turn]')).toBeNull()
      expect(screen.queryByText('Which registry should the build use?')).toBeNull()
      expect(transport.list).not.toHaveBeenCalled()
      cleanup()
    }
  })

  it('renders a legacy raise from its own Session and call', () => {
    renderRaiseCard({ meta: legacyMetaOf([cardItem()]) })
    expect(screen.getByText('Which registry should the build use?')).toBeTruthy()
    expect(screen.getByText('1 of 1')).toBeTruthy()
  })

  it('drops legacy rows from another call or Session', () => {
    const transport = makeTransport()
    const chat = chatOf({
      4: [toolResultNode('call-1', 12, legacyMetaOf([
        cardItem({ id: 'other-call', title: 'Other call', callId: 'call-9' }),
        cardItem({ id: 'other-session', title: 'Other session', sessionId: 'session-2' }),
      ]))],
    })
    renderRaiseCard({ turn: 4, seq: 40, chat, transport })
    expect(document.querySelector('[data-raise-turn]')).toBeNull()
    expect(screen.queryByText('Other call')).toBeNull()
    expect(screen.queryByText('Other session')).toBeNull()
    expect(transport.list).not.toHaveBeenCalled()
  })
})

describe('one decision at a time', () => {
  it('renders a header count, a pager and exactly one answer form', () => {
    renderRaiseCard({ items: twoDecisionMeta().items })
    expect(screen.getByText('Open items')).toBeTruthy()
    expect(screen.getByText('2 items raised')).toBeTruthy()
    expect(screen.getByText('1 of 2')).toBeTruthy()
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
    expect(screen.getByText('Which registry?')).toBeTruthy()
    expect(screen.queryByText('Ship one PR or two?')).toBeNull()
  })

  it('pages to the next and previous item', () => {
    renderRaiseCard({ items: twoDecisionMeta().items })
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.pager.next'] }))
    expect(screen.getByText('2 of 2')).toBeTruthy()
    expect(screen.getByText('Ship one PR or two?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.pager.prev'] }))
    expect(screen.getByText('1 of 2')).toBeTruthy()
    expect(screen.getByText('Which registry?')).toBeTruthy()
  })

  it('answers the first item with one reply, then advances to the second', async () => {
    const transport = makeTransport({
      list: vi.fn(async () => ({ snapshot: makeSnapshot([makeRecord({ id: 'item-1', version: 2 })]) })),
    })
    renderRaiseCard({ items: twoDecisionMeta().items, transport })
    await screen.findByText('Keep 5 colours or 3?')

    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))

    await waitFor(() => { expect(transport.reply).toHaveBeenCalledTimes(1) })
    const request = transport.reply.mock.calls[0]?.[0] as ReplyRequest
    expect(request).toMatchObject({
      itemId: 'item-1',
      expectedVersion: 2,
      payload: { type: 'option', option: 'Corporate' },
      requestedTrack: 'session-message',
    })
    expect(request).not.toHaveProperty('confirmedWake')
    // One form, now for the second item; the first got a receipt.
    await screen.findByText('2 of 2')
    expect(screen.getByText('Ship one PR or two?')).toBeTruthy()
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
  })

  it('collapses to the raise receipt when nothing is left to answer', async () => {
    const transport = makeTransport()
    renderRaiseCard({ items: twoDecisionMeta().items, transport })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText('2 of 2')
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))

    await screen.findByText(cardEn['card.raise.done'])
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('button', { name: cardEn['card.pager.next'] })).toBeNull()
    expect(document.querySelector('[data-raise-state="receipt"]')).toBeTruthy()
    expect(transport.reply).toHaveBeenCalledTimes(2)
  })

  it('advances after a dismissal through the action route', async () => {
    const transport = makeTransport()
    renderRaiseCard({ items: twoDecisionMeta().items, transport })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => { expect(transport.dismiss).toHaveBeenCalledTimes(1) })
    await screen.findByText('2 of 2')
    expect(transport.reply).not.toHaveBeenCalled()
  })

  it('starts on the first item that still needs the reader', async () => {
    const transport = makeTransport({
      list: vi.fn(async () => ({
        snapshot: makeSnapshot([
          makeRecord({ id: 'item-1', version: 4, state: 'resolved', title: 'Which registry?' }),
          makeRecord({ id: 'item-2', version: 2, title: 'Ship one PR or two?' }),
        ]),
      })),
    })
    renderRaiseCard({ items: twoDecisionMeta().items, transport })
    await screen.findByText('2 of 2')
    expect(screen.getByText('Ship one PR or two?')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeTruthy()
  })
})

describe('one live control per record', () => {
  it('leaves the tool row a pointer while the raise card owns the form', () => {
    renderRaiseCard({ items: twoDecisionMeta().items })
    renderCard()
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Answer' })).toHaveLength(1)
    // The transcript row's own action is the detail handoff.
    expect(screen.getAllByRole('button', { name: 'Open in Open items' }).length).toBeGreaterThan(1)
  })
})

describe('honest outcomes', () => {
  it('warns inline before a send that would resume an idle session', async () => {
    const transport = makeTransport()
    const needsWake = cardItem({
      reply: { controls: ['option'], options: ['Corporate', 'Public npm'], freeText: false, requiresConfirm: true },
    })
    renderRaiseCard({ items: [needsWake], transport })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    // Nothing is sent before the explicit confirmation.
    expect(transport.reply).not.toHaveBeenCalled()
    expect(screen.getByText('Send and resume?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Send & resume now' }))
    await waitFor(() => { expect(transport.reply).toHaveBeenCalledTimes(1) })
    expect(transport.reply.mock.calls[0]?.[0]).toMatchObject({
      payload: { type: 'option', option: 'Corporate' },
      confirmedWake: true,
    })
  })

  it('renders the recorded claim and the host note, never "applied"', async () => {
    const note = 'Saved, not sent: that session is idle, and sending would start a turn.'
    const transport = makeTransport({
      reply: vi.fn(async () => replyValue(makeRecord({ state: 'awaiting' }), 'recorded', note)),
    })
    renderRaiseCard({ transport })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/Saved: the agent will see it when it next runs/u)
    expect(screen.getByText(note)).toBeTruthy()
    expect(screen.queryByText(/The agent will see this next step/u)).toBeNull()
  })

  it('keeps the item and offers Retry after a failed write, reusing the attempt identity', async () => {
    const transport = makeTransport()
    transport.reply = vi.fn()
      .mockRejectedValueOnce(new OpenItemsRpcError('transport', 'network down'))
      .mockResolvedValueOnce(replyValue(makeRecord({ state: 'awaiting' }), 'applied'))
    renderRaiseCard({ transport })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/Can't reach the harness/u)
    const first = transport.reply.mock.calls[0]?.[0] as ReplyRequest
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => { expect(transport.reply).toHaveBeenCalledTimes(2) })
    expect(transport.delivery).toHaveBeenCalledWith({ deliveryId: first.deliveryId })
    expect(transport.reply.mock.calls[1]?.[0]).toMatchObject({ deliveryId: first.deliveryId })
    await screen.findByText(/Answered ·/)
  })

  it('re-reads and names the winning answer on a conflict, offering no second control', async () => {
    const resolution = {
      kind: 'answered' as const,
      at: 1_700_000_000_000,
      actor: 'user' as const,
      payload: { type: 'option' as const, option: 'Public npm' },
    }
    const transport = makeTransport()
    transport.list = vi.fn()
      .mockResolvedValueOnce({ snapshot: makeSnapshot([makeRecord({ version: 2 })]) })
      .mockResolvedValue({ snapshot: makeSnapshot([makeRecord({ version: 3, state: 'resolved', resolution })]) })
    transport.reply = vi.fn(async () => { throw new OpenItemsRpcError('conflict', 'changed elsewhere') })
    renderRaiseCard({ transport })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(cardEn['card.conflict'])
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    const show = await screen.findByRole('button', { name: 'Show the answer' })
    fireEvent.click(show)
    await waitFor(() => { expect((screen.getByText(/Public npm/u) as HTMLElement).hidden).toBe(false) })
  })

  it('renders a settled record as its receipt even while the raise snapshot says open', async () => {
    const transport = makeTransport({
      list: vi.fn(async () => ({ snapshot: makeSnapshot([makeRecord({ version: 4, state: 'resolved' })]) })),
    })
    renderRaiseCard({ transport })
    await screen.findByText(cardEn['card.raise.done'])
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('claims nothing for a record another surface settled', async () => {
    const answerSignal = createAnswerSignalStore(() => 0)
    answerSignal.publish('item-1', 2)
    const transport = makeTransport({
      list: vi.fn(async () => ({ snapshot: makeSnapshot([makeRecord({ version: 2 })]) })),
    })
    renderRaiseCard({ transport, answerSignal })
    await screen.findByText(cardEn['card.receipt.answeredElsewhere'])
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })
})

describe('replay', () => {
  it('never mounts or focuses an editor on replay', () => {
    const freeText = cardItem({ reply: { controls: ['text'], freeText: true, requiresConfirm: false }, options: [] })
    renderRaiseCard({ items: [freeText] })
    expect(screen.queryByRole('textbox', { name: 'Your answer' })).toBeNull()
    expect(document.activeElement).toBe(document.body)
    fireEvent.click(screen.getByRole('button', { name: 'Write an answer' }))
    expect(screen.getByRole('textbox', { name: 'Your answer' })).toBeTruthy()
  })

  it('shows the truncated remainder with one link to the full register', () => {
    const items = Array.from({ length: 2 }, (_, index) => cardItem({ id: `item-${index}`, title: `Raised ${index}` }))
    const meta = metaOf(items, { total: 6, truncated: true })
    const { openInbox } = renderRaiseCard({ items, meta })
    expect(screen.getByText('and 4 more')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Review all 6' }))
    expect(openInbox).toHaveBeenCalledWith()
  })
})

describe('handoffs and explanations', () => {
  it('renders a harness-owned approval as a pointer with the reveal action', () => {
    const approval = cardItem({
      kind: 'approval',
      blocking: true,
      reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
    })
    const { openInbox, revealHarnessAsk } = renderRaiseCard({ items: [approval] })
    expect(screen.getByText(cardEn['card.ask.approval'])).toBeTruthy()
    expect(screen.getByText(cardEn['card.ask.blocking'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Allow/iu })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Deny' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.ask.show'] }))
    expect(revealHarnessAsk).toHaveBeenCalledWith('session-1', expect.objectContaining({ kind: 'approval', itemId: 'item-1' }))
    expect(openInbox).not.toHaveBeenCalled()
  })

  it('falls back to the record when the native ask card is gone', () => {
    const { openInbox } = renderRaiseCard({
      items: [cardItem({ kind: 'plan-review' })],
      revealHarnessAsk: () => false,
    })
    fireEvent.click(screen.getByRole('button', { name: cardEn['card.ask.show'] }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })

  it('explains a subagent session instead of offering controls', () => {
    renderRaiseCard({ isSubagent: true })
    expect(screen.getByText(cardEn['card.subagent'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('explains a read-only peer instead of offering controls', () => {
    renderRaiseCard({ peerReadOnly: true })
    expect(screen.getByText(cardEn['card.readOnly'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('opens the record in Open items from the item body', () => {
    const { openInbox } = renderRaiseCard()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Open items' }))
    expect(openInbox).toHaveBeenCalledWith('item-1')
  })
})
