// @vitest-environment jsdom
/**
 * The no-seat fallback: a host that does not declare `conversation.chat.turnTail`
 * cannot mount the raise card, so the tool row keeps the live controls (and this
 * is the only composition where it does).
 *
 * These are the Phase 1 honesty behaviours that must not regress when the raise
 * seat exists: one reply request per answer, the inline wake confirmation, the
 * "saved" claim for a recorded send, the conflict disclosure, the retained
 * record after a failure with the same delivery identity on Retry, and the
 * app-scoped answer signal.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))

import { cleanup } from '@testing-library/react'

import type { ReplyRequest, ReplyValue } from '../../../src/shared/protocol'
import { createAnswerSignalStore } from '../../../src/client/data/answer-signal'
import { OpenItemsRpcError } from '../../../src/client/data/transport'
import { answerNotices } from '../../../src/client/ui/answer/notices'
import { cardEn } from '../../../src/client/ui/card/card-locales'
import { makeRecord, makeSnapshot, makeTransport, replyValue, renderCard, cardItem, fireEvent, screen, waitFor } from './card-harness'

afterEach(() => {
  cleanup()
  const notice = answerNotices.getSnapshot()
  if (notice !== undefined) answerNotices.dismiss(notice.id)
})

describe('fallback mode', () => {
  it('renders the live controls when the host has no raise seat', () => {
    renderCard({ raiseSeat: false })
    expect(document.querySelector('.dsh-oi-card')?.getAttribute('data-card-mode')).toBe('live')
    expect(screen.getByRole('radiogroup', { name: 'Answer choices' })).toBeTruthy()
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Answer' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy()
  })

  it('submits the chosen option as one reply request carrying the hydrated version', async () => {
    const transport = makeTransport({
      list: vi.fn(async () => ({ snapshot: makeSnapshot([makeRecord({ version: 2 })]) })),
    })
    renderCard({ transport, raiseSeat: false })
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
    expect(typeof request.deliveryId).toBe('string')
    expect(request).not.toHaveProperty('confirmedWake')

    await screen.findByText(/Answered ·/)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('disables the controls after the first send and never sends twice', async () => {
    let settle: (value: ReplyValue) => void = () => undefined
    const transport = makeTransport()
    transport.reply = vi.fn(() => new Promise<ReplyValue>((resolve) => { settle = resolve }))
    renderCard({ transport, raiseSeat: false })

    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sending…' }))
    expect(transport.reply).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Sending…' })).toHaveProperty('disabled', true)

    settle(replyValue(makeRecord({ state: 'awaiting' }), 'applied'))
    await screen.findByText(/Answered ·/)
  })

  it('says "saved" when the turn had already ended and renders the host note', async () => {
    const note = 'Saved, not sent: that session is idle, and sending would start a turn. Confirm "Send and resume now" to deliver it.'
    const transport = makeTransport({
      reply: vi.fn(async () => replyValue(makeRecord({ state: 'awaiting' }), 'recorded', note)),
    })
    renderCard({ transport, raiseSeat: false })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/Saved: the agent will see it when it next runs/u)
    expect(screen.getByText(note)).toBeTruthy()
    expect(screen.queryByText(/The agent will see this next step/u)).toBeNull()
  })

  it('sends free text only after the editor is explicitly opened', async () => {
    const transport = makeTransport()
    const freeText = cardItem({ reply: { controls: ['text'], freeText: true, requiresConfirm: false }, options: [] })
    renderCard({ items: [freeText], transport, raiseSeat: false })
    expect(screen.queryByRole('textbox', { name: 'Your answer' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Write an answer' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Your answer' }), { target: { value: '  Corporate registry  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => { expect(transport.reply).toHaveBeenCalledTimes(1) })
    expect(transport.reply.mock.calls[0]?.[0]).toMatchObject({
      payload: { type: 'text', text: 'Corporate registry' },
      requestedTrack: 'session-message',
    })
  })

  it('does not mount or focus an editor when a replayed card mounts', () => {
    const freeText = cardItem({ reply: { controls: ['text'], freeText: true, requiresConfirm: false }, options: [] })
    renderCard({ items: [freeText], raiseSeat: false })
    expect(screen.queryByRole('textbox', { name: 'Your answer' })).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('still saves with Enter inside the opened editor', async () => {
    const transport = makeTransport()
    const freeText = cardItem({ reply: { controls: ['text'], freeText: true, requiresConfirm: false }, options: [] })
    renderCard({ items: [freeText], transport, raiseSeat: false })
    fireEvent.click(screen.getByRole('button', { name: 'Write an answer' }))
    const editor = screen.getByRole('textbox', { name: 'Your answer' })
    fireEvent.change(editor, { target: { value: 'Corporate registry' } })
    fireEvent.keyDown(editor, { key: 'Enter' })
    await waitFor(() => { expect(transport.reply).toHaveBeenCalledTimes(1) })
    expect(transport.reply.mock.calls[0]?.[0]).toMatchObject({ payload: { type: 'text', text: 'Corporate registry' } })
  })

  it('dismisses through the dismiss action and never through the reply route', async () => {
    const transport = makeTransport()
    const { answerSignal } = renderCard({ transport, raiseSeat: false })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => { expect(transport.dismiss).toHaveBeenCalledTimes(1) })
    expect(transport.dismiss.mock.calls[0]?.[0]).toEqual({ itemId: 'item-1', expectedVersion: 1 })
    expect(transport.reply).not.toHaveBeenCalled()
    await screen.findByText(/Dismissed ·/)
    expect(answerSignal.answeredElsewhere('item-1', 1)).toBe(true)
  })

  it('offers an app-scoped Undo after a dismiss that reopens the record', async () => {
    const transport = makeTransport()
    renderCard({ transport, raiseSeat: false })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => { expect(transport.dismiss).toHaveBeenCalledTimes(1) })
    const notice = answerNotices.getSnapshot()
    expect(notice?.text).toBe(cardEn['card.notice.dismissed'].replace('{title}', 'Which registry should the build use?'))
    expect(notice?.tone).toBe('ok')
    expect(notice?.action?.label).toBe('Undo')
    notice?.action?.run()
    await waitFor(() => { expect(transport.reopen).toHaveBeenCalledTimes(1) })
    expect(transport.reopen.mock.calls[0]?.[0]).toEqual({ itemId: 'item-1', expectedVersion: 2 })
    await waitFor(() => { expect(screen.queryByText(/Dismissed ·/)).toBeNull() })
    expect(await screen.findByRole('button', { name: 'Dismiss' })).toBeTruthy()
  })

  it('removes the Dismiss control when the composition cannot route the dismiss action', () => {
    const transport = makeTransport()
    delete (transport as unknown as { dismiss?: unknown }).dismiss
    renderCard({ transport, raiseSeat: false })
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })

  it('warns before a send that would resume an idle session and only then sends confirmedWake', async () => {
    const transport = makeTransport()
    const item = cardItem({
      reply: { controls: ['option'], options: ['Corporate', 'Public npm'], freeText: false, requiresConfirm: true },
    })
    renderCard({ items: [item], transport, raiseSeat: false })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    expect(transport.reply).not.toHaveBeenCalled()
    expect(screen.getByText('Send and resume?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Send & resume now' }))
    await waitFor(() => { expect(transport.reply).toHaveBeenCalledTimes(1) })
    expect(transport.reply.mock.calls[0]?.[0]).toMatchObject({
      payload: { type: 'option', option: 'Corporate' },
      confirmedWake: true,
    })
  })

  it('shows the conflict copy and reveals the winning answer', async () => {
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
    renderCard({ transport, raiseSeat: false })

    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/already answered in another window/u)
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()

    const collapsedAnswer = screen.getByText(/Public npm/u) as HTMLElement
    expect(collapsedAnswer.hidden).toBe(true)
    const show = await screen.findByRole('button', { name: 'Show the answer' })
    expect(show.getAttribute('aria-controls')).toBe(collapsedAnswer.id)

    fireEvent.click(show)
    await waitFor(() => { expect((screen.getByText(/Public npm/u) as HTMLElement).hidden).toBe(false) })
    fireEvent.click(screen.getByRole('button', { name: 'Hide the answer' }))
    await waitFor(() => { expect((screen.getByText(/Public npm/u) as HTMLElement).hidden).toBe(true) })
  })

  it('keeps the controls after an offline failure and retries the same delivery id', async () => {
    const transport = makeTransport()
    transport.reply = vi.fn()
      .mockRejectedValueOnce(new OpenItemsRpcError('transport', 'network down'))
      .mockResolvedValueOnce(replyValue(makeRecord({ state: 'awaiting' }), 'applied'))
    renderCard({ transport, raiseSeat: false })

    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/Can't reach the harness/u)
    const firstRequest = transport.reply.mock.calls[0]?.[0] as ReplyRequest

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => { expect(transport.reply).toHaveBeenCalledTimes(2) })
    expect(transport.delivery).toHaveBeenCalledWith({ deliveryId: firstRequest.deliveryId })
    expect(transport.reply.mock.calls[1]?.[0]).toMatchObject({ deliveryId: firstRequest.deliveryId })
    await screen.findByText(/Answered ·/)
  })

  it('recovers a lost response through the delivery read', async () => {
    const transport = makeTransport()
    transport.reply = vi.fn(async () => { throw new OpenItemsRpcError('transport', 'response lost') })
    transport.delivery = vi.fn(async () => ({
      delivery: {
        deliveryId: 'd-1',
        at: 1,
        track: 'session-message' as const,
        payload: { type: 'option' as const, option: 'Corporate' },
        state: 'delivered' as const,
      },
      item: makeRecord({ state: 'awaiting' }),
    }))
    renderCard({ transport, raiseSeat: false })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/Can't reach the harness/u)

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText(/Answered ·/)
    expect(transport.reply).toHaveBeenCalledTimes(1)
  })
})

describe('cross-surface answer signal (H10)', () => {
  it('publishes the version a successful reply acted on', async () => {
    const answerSignal = createAnswerSignalStore(() => 0)
    const transport = makeTransport({
      list: vi.fn(async () => ({ snapshot: makeSnapshot([makeRecord({ version: 2 })]) })),
    })
    renderCard({ transport, answerSignal, raiseSeat: false })
    await screen.findByText('Keep 5 colours or 3?')
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/Answered ·/)
    expect(answerSignal.answeredElsewhere('item-1', 2)).toBe(true)
  })

  it('disarms a mounted card when another surface writes', async () => {
    const answerSignal = createAnswerSignalStore(() => 0)
    renderCard({ answerSignal, raiseSeat: false })
    expect(screen.getByRole('button', { name: 'Answer' })).toBeTruthy()
    answerSignal.publish('item-1', 1)
    await waitFor(() => {
      expect(screen.getByText(cardEn['card.receipt.answeredElsewhere'])).toBeTruthy()
    })
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('publishes nothing when the reply fails', async () => {
    const answerSignal = createAnswerSignalStore(() => 0)
    const transport = makeTransport()
    transport.reply = vi.fn(async () => { throw new OpenItemsRpcError('transport', 'network down') })
    renderCard({ transport, answerSignal, raiseSeat: false })
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await screen.findByText(/Can't reach the harness/u)
    expect(answerSignal.getSnapshot().answered.size).toBe(0)
    expect(answerSignal.answeredElsewhere('item-1', 1)).toBe(false)
  })
})
