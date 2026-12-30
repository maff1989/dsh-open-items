// @vitest-environment jsdom
/**
 * The current-chat panel: this chat's Needs-you cards, the compact waiting
 * line, the card actions, the shared answer path, harness-ask hand-off, the
 * visibility-gated reads and the 300px seat.
 *
 * Every case renders the real body over a scripted transport, so the DOM and the
 * route calls are asserted together (the panel's only read path is that route).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { OpenItemsPanel } from '../../../src/client/ui/panel/OpenItemsPanel'
import { createAnswerSignalStore } from '../../../src/client/data/answer-signal'
import { OpenItemsRpcError } from '../../../src/client/data/transport'
import type { SettleResult } from '../../../src/client/data/settle'
import { answerNotices } from '../../../src/client/ui/answer/notices'
import type { OpenItemRecord, ReplyPayload } from '../../../src/shared/schema'
import { PANEL_STYLES } from '../../../src/client/ui/panel/panelStyles'
import {
  SESSION,
  candidateItem,
  fakeSettle,
  fakeTab,
  fakeTransport,
  liveAsk,
  messagePlan,
  panelProps,
  replyValueOf,
  resolvedItem,
  settlePlan,
  steerPlan,
  textReply,
  toolItem,
  waitingItem,
} from './helpers'
import { t } from '../fixtures'

afterEach(() => {
  cleanup()
  const notice = answerNotices.getSnapshot()
  if (notice !== undefined) answerNotices.dismiss(notice.id)
  vi.restoreAllMocks()
})

/** Render the panel and return its render result plus the shared signal. */
function renderPanel(
  overrides: Parameters<typeof panelProps>[1] = {},
  transport = fakeTransport(),
  answerSignal = createAnswerSignalStore(() => 0),
) {
  const propsFor = (next: Parameters<typeof panelProps>[1]) => ({
    ...panelProps(transport, next),
    answerSignal,
  })
  const view = render(<OpenItemsPanel {...propsFor(overrides)} />)
  return {
    ...view,
    transport,
    answerSignal,
    rerenderPanel: (next: Parameters<typeof panelProps>[1]) => view.rerender(<OpenItemsPanel {...propsFor(next)} />),
  }
}

/** Wait for the first read to land. */
async function ready(transport: { calls: { list: unknown[] } }): Promise<void> {
  await waitFor(() => {
    expect(transport.calls.list.length).toBeGreaterThan(0)
  })
  await waitFor(() => {
    expect(screen.getByLabelText('Open items').getAttribute('data-panel-status')).toBe('ready')
  })
}

/** The visible outcome notice of the action under test. */
function outcomeNotice(): HTMLElement | undefined {
  return document.querySelector<HTMLElement>('.dsh-oi-ux-outcome') ?? undefined
}

/** The rendered card of one item. */
function cardOf(itemId: string): HTMLElement {
  const card = document.querySelector<HTMLElement>(`.dsh-oi-panelCard[data-item-id="${itemId}"]`)
  if (card === null) throw new Error(`card ${itemId} is not rendered`)
  return card
}

/** Submit the first option of the only card. */
function answerFirstOption(): void {
  fireEvent.click(screen.getByRole('radio', { name: 'Corporate registry' }))
  fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))
}

/** Build a settle result for one outcome kind. */
function resultOf(
  kind: 'applied' | 'sent' | 'recorded',
  item: OpenItemRecord,
  payload: ReplyPayload,
  deliveryId: string,
): SettleResult {
  if (kind === 'applied') {
    return { kind: 'settled', reply: replyValueOf(item, payload, deliveryId, 'applied'), deliveryId }
  }
  if (kind === 'recorded') {
    return { kind: 'recorded', reply: replyValueOf(item, payload, deliveryId, 'recorded'), deliveryId }
  }
  return { kind: 'sent', reply: replyValueOf(item, payload, deliveryId), deliveryId }
}

describe('panel states', () => {
  it('shows a skeleton on a cold restored panel, never a false empty state', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({}, transport)
    expect(screen.getByRole('status', { name: 'Loading open items' })).toBeTruthy()
    expect(document.querySelectorAll('.dsh-oi-ux-skeletonLine').length).toBeGreaterThan(0)
    expect(screen.queryByText('Nothing open in this session.')).toBeNull()
    await ready(transport)
    expect(screen.queryByRole('status', { name: 'Loading open items' })).toBeNull()
  })

  it('shows the current-chat empty state when the chat has nothing open', async () => {
    const transport = fakeTransport()
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByText('Nothing open in this session.')).toBeTruthy()
    expect(screen.getByText('Items appear here when the agent needs a decision.')).toBeTruthy()
    expect(screen.queryByText(/Waiting on the agent/u)).toBeNull()
  })

  it('shows a two-line error state with a retry when the first read fails', async () => {
    const transport = fakeTransport({ listError: new Error('boom') })
    renderPanel({}, transport)
    await waitFor(() => {
      expect(screen.getByText('Could not load open items. Nothing was changed; try again.')).toBeTruthy()
    })
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.queryByText('Nothing open in this session.')).toBeNull()
  })

  it('shows the offline state on a cold carrier failure and never an empty state', async () => {
    const transport = fakeTransport({ listError: new OpenItemsRpcError('transport', 'offline') })
    renderPanel({}, transport)
    await waitFor(() => {
      expect(screen.getByText(/Can’t reach the harness|Can't reach the harness/u)).toBeTruthy()
    })
    expect(screen.queryByText('Nothing open in this session.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  })

  it('keeps the cards and disables writes when a later read fails', async () => {
    const base = fakeTransport({ items: [toolItem()] })
    let reads = 0
    const flaky = Object.assign({}, base, {
      list: async (request?: Parameters<typeof base.list>[0], signal?: AbortSignal) => {
        reads += 1
        if (reads > 1) throw new OpenItemsRpcError('transport', 'offline')
        return base.list(request, signal)
      },
    })
    const transport = Object.assign(flaky, { calls: base.calls }) as typeof base
    let clock = 1_000
    const { rerender } = render(<OpenItemsPanel {...panelProps(transport, { clock: () => clock })} />)
    await ready(transport)
    clock += 5_000
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => {
      expect(screen.getByText(/Can't reach the harness/u)).toBeTruthy()
    })
    expect(screen.getByRole('heading', { name: 'Keep 5 colours or 3?' })).toBeTruthy()
    expect((screen.getByRole('button', { name: t('answer.action.settle') }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: t('detail.dismiss') }) as HTMLButtonElement).disabled).toBe(true)
    rerender(<OpenItemsPanel {...panelProps(transport, { clock: () => clock })} />)
  })
})

describe('panel session scope and content', () => {
  it('reads only its own chat with one list call, never the register, hello or another chat', async () => {
    const mine = toolItem({ id: 'mine', title: 'Mine' })
    const other = toolItem({ id: 'other', title: 'Other', source: { sessionId: 'session-2', callId: 'call-2' } })
    const transport = fakeTransport({ items: [mine, other] })
    renderPanel({ sessionId: SESSION }, transport)
    await ready(transport)
    expect(screen.getByText('Mine')).toBeTruthy()
    expect(screen.queryByText('Other')).toBeNull()
    expect(transport.calls.list[0]?.query?.scope).toEqual({ sessionId: SESSION })
    expect(transport.calls.list[0]?.query?.status).toBe('all')
    expect(transport.calls.register).toHaveLength(0)
    expect(transport.calls.hello).toHaveLength(0)
    expect(transport.calls.all).toEqual(['list'])
  })

  it('remounts for another chat with that chat’s own scope', async () => {
    const transport = fakeTransport({ items: [] })
    const first = render(<OpenItemsPanel {...panelProps(transport, { sessionId: 'session-a' })} />)
    await waitFor(() => {
      expect(transport.calls.list.length).toBe(1)
    })
    first.unmount()
    render(<OpenItemsPanel {...panelProps(transport, { sessionId: 'session-b' })} />)
    await waitFor(() => {
      expect(transport.calls.list.length).toBe(2)
    })
    expect(transport.calls.list[1]?.query?.scope).toEqual({ sessionId: 'session-b' })
  })

  it('drops candidates, snoozed, FYI and history, and keeps no Review or History surface', async () => {
    const transport = fakeTransport({
      items: [
        toolItem({ id: 'a', title: 'Needs you decision' }),
        waitingItem({ id: 'waiting-1', title: 'Waiting one' }),
        waitingItem({ id: 'waiting-2', title: 'Waiting two' }),
        candidateItem({ id: 'candidate', title: 'Candidate title' }),
        toolItem({ id: 'fyi', severity: 3, title: 'FYI title' }),
        { ...toolItem({ id: 'snoozed', title: 'Snoozed title' }), state: 'snoozed' as const, snoozedUntil: 99_000 },
        resolvedItem({ id: 'resolved', title: 'Resolved title' }),
      ],
    })
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getAllByText('Needs you decision')).toHaveLength(1)
    expect(screen.queryByText('Candidate title')).toBeNull()
    expect(screen.queryByText('FYI title')).toBeNull()
    expect(screen.queryByText('Snoozed title')).toBeNull()
    expect(screen.queryByText('Resolved title')).toBeNull()
    expect(screen.getByText('Waiting on the agent · 2')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Review/u })).toBeNull()
    expect(screen.queryByText(/History/u)).toBeNull()
    expect(screen.queryByText(/across all sessions/u)).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(transport.calls.register).toHaveLength(0)
    expect(transport.calls.hello).toHaveLength(0)
  })

  it('shows the waiting line even when no card needs the reader', async () => {
    const transport = fakeTransport({ items: [waitingItem({ id: 'waiting-1', title: 'Waiting one' })] })
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByText('Waiting on the agent · 1')).toBeTruthy()
    expect(screen.queryByText('Nothing open in this session.')).toBeNull()
    expect(document.querySelector('.dsh-oi-panelCard')).toBeNull()
  })
})

describe('panel cards', () => {
  it('shows the full title, detail, quote and answer controls without an extra click', async () => {
    const title = `Decide whether the ${'very '.repeat(12)}long migration path stays`
    const transport = fakeTransport({
      items: [toolItem({ title, body: 'Five colours are load-bearing for the legend.', quote: 'Keep the five names.' })],
    })
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByRole('heading', { name: title })).toBeTruthy()
    expect(screen.getByText('Five colours are load-bearing for the legend.')).toBeTruthy()
    expect(screen.getByText('Keep the five names.')).toBeTruthy()
    expect(screen.getByText(t('kind.decision'))).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Corporate registry' })).toBeTruthy()
    expect(screen.getByRole('button', { name: t('answer.action.settle') })).toBeTruthy()
    expect(screen.getByRole('button', { name: t('detail.dismiss') })).toBeTruthy()
    expect(screen.getByRole('button', { name: t('detail.snooze') })).toBeTruthy()
    expect(screen.getByRole('button', { name: t('panel.action.openInbox') })).toBeTruthy()
    expect(screen.getByRole('button', { name: t('panel.action.newChat') })).toBeTruthy()
  })

  it('renders a harness-owned ask as a hand-off card with no second answer control', async () => {
    const transport = fakeTransport({ items: [liveAsk({ title: 'Ship the migration before Friday?', body: 'The shipped card owns this answer.' })] })
    const handoff = vi.fn(() => 'revealed' as const)
    const openInbox = vi.fn()
    renderPanel({ handoff, openInbox, canRevealAsk: true }, transport)
    await ready(transport)
    expect(screen.getByText('The shipped card owns this answer.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Allow once' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Deny' })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText(t('panel.handoff.inChat'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('panel.action.answerInChat') }))
    expect(handoff).toHaveBeenCalledTimes(1)
    expect(openInbox).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: t('panel.action.newChat') })).toBeNull()
  })

  it('falls back to the page, with the session scope, when the shipped card cannot be revealed', async () => {
    const transport = fakeTransport({ items: [liveAsk({ title: 'Ship the migration before Friday?' })] })
    const openInbox = vi.fn()
    renderPanel({ handoff: () => 'unavailable' as const, openInbox, canRevealAsk: true }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: t('panel.action.answerInChat') }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
  })

  it('explains the page path when this build has no reveal seam', async () => {
    const transport = fakeTransport({ items: [liveAsk({ title: 'Ship the migration before Friday?' })] })
    const openInbox = vi.fn()
    const handoff = vi.fn()
    renderPanel({ canRevealAsk: false, openInbox, handoff }, transport)
    await ready(transport)
    expect(screen.getByText(t('panel.handoff.fallback'))).toBeTruthy()
    expect(screen.queryByText(t('panel.handoff.inChat'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('panel.action.openInbox') }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
    expect(handoff).not.toHaveBeenCalled()
  })
})

describe('panel card actions', () => {
  it('dismisses through the root seam, publishes the acted-on version and re-reads', async () => {
    const item = toolItem()
    const suspend = vi.fn(async (target: OpenItemRecord) => ({ item: target, undo: async () => undefined }))
    const transport = fakeTransport({ items: [item] })
    const { answerSignal } = renderPanel({ dismiss: suspend }, transport)
    await ready(transport)
    const reads = transport.calls.list.length
    fireEvent.click(screen.getByRole('button', { name: t('detail.dismiss') }))
    await waitFor(() => {
      expect(suspend).toHaveBeenCalledWith(item)
    })
    await waitFor(() => {
      expect(document.querySelector('.dsh-oi-panelCard')).toBeNull()
    })
    expect(answerSignal.answeredElsewhere(item.id, item.version)).toBe(true)
    await waitFor(() => {
      expect(transport.calls.list.length).toBeGreaterThan(reads)
    })
    expect(transport.calls.dismiss).toHaveLength(0)
    expect(transport.calls.snooze).toHaveLength(0)
    expect(answerNotices.getSnapshot()?.text).toBe(t('inbox.dismissed', { title: 'Keep 5 colours or 3?' }))
    expect(answerNotices.getSnapshot()?.action?.label).toBe(t('inbox.undo'))
  })

  it('keeps the card and states the reason when dismiss fails, then retries', async () => {
    const item = toolItem()
    const suspend = vi.fn()
      .mockRejectedValueOnce(new Error('the harness is unreachable'))
      .mockResolvedValueOnce({ item })
    const transport = fakeTransport({ items: [item] })
    renderPanel({ dismiss: suspend }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: t('detail.dismiss') }))
    await waitFor(() => {
      expect(within(cardOf(item.id)).getByText(t('write.failed', { reason: 'the harness is unreachable' }))).toBeTruthy()
    })
    expect(cardOf(item.id)).toBeTruthy()
    expect(answerNotices.getSnapshot()).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: t('answer.retry') }))
    await waitFor(() => {
      expect(suspend).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(document.querySelector('.dsh-oi-panelCard')).toBeNull()
    })
  })

  it('snoozes through the root seam with the chosen horizon and re-reads', async () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000)
    const item = toolItem()
    const snooze = vi.fn(async (target: OpenItemRecord, _until: number) => ({ item: target }))
    const transport = fakeTransport({ items: [item] })
    const { answerSignal } = renderPanel({ snooze }, transport)
    await ready(transport)
    const reads = transport.calls.list.length
    fireEvent.click(screen.getByRole('button', { name: t('detail.snooze') }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('detail.snooze.tomorrow') }))
    await waitFor(() => {
      expect(snooze).toHaveBeenCalledTimes(1)
    })
    expect(snooze.mock.calls[0]?.[0]).toBe(item)
    expect(snooze.mock.calls[0]?.[1]).toBe(1_000 + 86_400_000)
    await waitFor(() => {
      expect(document.querySelector('.dsh-oi-panelCard')).toBeNull()
    })
    expect(answerSignal.answeredElsewhere(item.id, item.version)).toBe(true)
    await waitFor(() => {
      expect(transport.calls.list.length).toBeGreaterThan(reads)
    })
    expect(transport.calls.dismiss).toHaveLength(0)
    expect(transport.calls.snooze).toHaveLength(0)
    expect(nowSpy).toHaveBeenCalled()
  })

  it('keeps the card when snooze fails and retries the same horizon', async () => {
    const item = toolItem()
    const snooze = vi.fn<(target: OpenItemRecord, until: number) => Promise<{ item: OpenItemRecord }>>()
      .mockRejectedValueOnce(new Error('changed elsewhere'))
      .mockResolvedValueOnce({ item })
    const transport = fakeTransport({ items: [item] })
    renderPanel({ snooze }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: t('detail.snooze') }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('detail.snooze.tomorrow') }))
    await waitFor(() => {
      expect(within(cardOf(item.id)).getByText(t('write.failed', { reason: 'changed elsewhere' }))).toBeTruthy()
    })
    expect(cardOf(item.id)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('answer.retry') }))
    await waitFor(() => {
      expect(snooze).toHaveBeenCalledTimes(2)
    })
    expect(snooze.mock.calls[0]?.[1]).toBe(snooze.mock.calls[1]?.[1])
    await waitFor(() => {
      expect(document.querySelector('.dsh-oi-panelCard')).toBeNull()
    })
  })

  it('opens the item in Open items with its session and containing section', async () => {
    const openInbox = vi.fn()
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({ openInbox }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: t('panel.action.openInbox') }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
  })

  it('opens a new chat with the quoted item and never answers or sends', async () => {
    const item = toolItem({ source: { sessionId: SESSION, sessionTitle: 'Mock query builder', workspace: { workspaceId: 'ws-1' } } })
    const open = vi.fn(() => true)
    const transport = fakeTransport({ items: [item] })
    const settle = fakeSettle()
    renderPanel({ openNewChat: { available: () => true, open }, settle: settle.settle }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: t('panel.action.newChat') }))
    expect(open).toHaveBeenCalledWith(item)
    expect(settle.answers).toHaveLength(0)
    expect(transport.calls.reply).toHaveLength(0)
    expect(transport.calls.dismiss).toHaveLength(0)
    expect(transport.calls.snooze).toHaveLength(0)
  })

  it('renders no new-chat action when the workspace seam is unavailable', async () => {
    const open = vi.fn(() => true)
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({ openNewChat: { available: () => false, open } }, transport)
    await ready(transport)
    expect(screen.queryByRole('button', { name: t('panel.action.newChat') })).toBeNull()
    expect(screen.getByRole('button', { name: t('panel.action.openInbox') })).toBeTruthy()
  })
})

describe('panel inline answering', () => {
  it('answers a tool-raised item through the shared controller and publishes the acted-on version', async () => {
    const item = toolItem({ version: 4 })
    const transport = fakeTransport({ items: [item] })
    const settle = fakeSettle({ planFor: () => settlePlan })
    const { answerSignal } = renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    const reads = transport.calls.list.length
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate registry' }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))
    await waitFor(() => {
      expect(settle.answers).toHaveLength(1)
    })
    expect(settle.answers[0]).toEqual({
      itemId: item.id,
      payload: { type: 'option', option: 'Corporate registry' },
      options: { confirmedWake: false },
    })
    await waitFor(() => {
      expect(answerSignal.answeredElsewhere(item.id, 4)).toBe(true)
    })
    await waitFor(() => {
      expect(transport.calls.list.length).toBeGreaterThan(reads)
    })
    expect(transport.calls.reply).toHaveLength(0)
  })

  it('shows the applied outcome with the shared claim wording', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const settle = fakeSettle({
      planFor: () => settlePlan,
      answer: async (item, payload, options) => {
        const deliveryId = options?.deliveryId ?? 'delivery-1'
        return resultOf('applied', item, payload, deliveryId)
      },
    })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(t('contract.claim.applied'))
    })
    expect(outcomeNotice()?.getAttribute('data-outcome-claim')).toBe('applied')
    expect(outcomeNotice()?.textContent).not.toContain('Applied')
  })

  it('shows the sent outcome honestly and never as applied', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const settle = fakeSettle({ planFor: () => settlePlan })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(t('contract.claim.sent', { session: 'Mock query builder' }))
    })
    expect(outcomeNotice()?.getAttribute('data-outcome-claim')).toBe('sent')
    expect(outcomeNotice()?.textContent).not.toContain(t('contract.claim.applied'))
    expect(screen.queryByRole('button', { name: t('answer.action.settle') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.retry') })).toBeNull()
  })

  it('shows a recorded outcome as saved, with no post-record send or retry action', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const settle = fakeSettle({
      planFor: () => settlePlan,
      answer: async (item, payload, options) => {
        const deliveryId = options?.deliveryId ?? 'delivery-1'
        return resultOf('recorded', item, payload, deliveryId)
      },
    })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(
        t('contract.claim.recorded', { session: 'Mock query builder' }),
      )
    })
    expect(outcomeNotice()?.getAttribute('data-outcome-claim')).toBe('recorded')
    expect(screen.queryByRole('button', { name: t('answer.action.settle') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.action.send') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.wake.confirm') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.retry') })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('keeps an ordinary refusal in the card with the shared claim and retry, reusing the delivery id', async () => {
    let calls = 0
    const transport = fakeTransport({ items: [toolItem()] })
    const settle = fakeSettle({
      planFor: () => settlePlan,
      answer: async (item, payload, options) => {
        calls += 1
        if (calls === 1) {
          return { kind: 'refused', code: 'conflict', message: 'stale item', deliveryId: 'conflict-delivery' }
        }
        return { kind: 'sent', reply: replyValueOf(item, payload, 'conflict-delivery'), deliveryId: 'conflict-delivery' }
      },
    })
    const { answerSignal } = renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    const reads = transport.calls.list.length
    answerFirstOption()
    const failed = t('contract.claim.failed', { reason: t('answer.refusal.conflict') })
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(failed)
    })
    expect(outcomeNotice()?.getAttribute('data-outcome-claim')).toBe('failed')
    expect(cardOf('item-1')).toBeTruthy()
    expect(answerSignal.answeredElsewhere('item-1', 1)).toBe(false)
    expect(transport.calls.list).toHaveLength(reads)
    fireEvent.click(within(outcomeNotice() as HTMLElement).getByRole('button', { name: t('answer.retry') }))
    await waitFor(() => {
      expect(settle.answers).toHaveLength(2)
    })
    expect(settle.answers[1]).toEqual({
      itemId: 'item-1',
      payload: { type: 'option', option: 'Corporate registry' },
      options: { confirmedWake: false, deliveryId: 'conflict-delivery' },
    })
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(t('contract.claim.sent', { session: 'Mock query builder' }))
    })
    expect(answerSignal.answeredElsewhere('item-1', 1)).toBe(true)
  })

  it('requires the inline wake confirmation before resuming an idle session', async () => {
    const item = toolItem({ reply: textReply() })
    const transport = fakeTransport({ items: [item] })
    const settle = fakeSettle({ planFor: () => messagePlan })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    fireEvent.change(screen.getByRole('textbox', { name: t('detail.reply') }), { target: { value: 'resume it' } })
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.send') }))
    expect(settle.answers).toEqual([])
    expect(screen.getByRole('group', { name: t('answer.wake.confirmTitle') })).toBeTruthy()
    expect(screen.getByText(t('answer.wake.confirmBody', { title: 'Mock query builder' }))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('answer.wake.confirm') }))
    await waitFor(() => {
      expect(settle.answers).toHaveLength(1)
    })
    expect(settle.answers[0]).toEqual({
      itemId: item.id,
      payload: { type: 'text', text: 'resume it' },
      options: { confirmedWake: true },
    })
  })

  it('steers into a running turn without a wake confirmation', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const settle = fakeSettle({ planFor: () => steerPlan })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate registry' }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.send') }))
    await waitFor(() => {
      expect(settle.answers).toHaveLength(1)
    })
    expect(settle.answers[0]?.options).toEqual({ confirmedWake: false })
    expect(screen.queryByRole('group', { name: t('answer.wake.confirmTitle') })).toBeNull()
  })

  it('turns a wake-confirmation refusal into the wake step and reuses its delivery id', async () => {
    const item = toolItem()
    const transport = fakeTransport({ items: [item] })
    let calls = 0
    const settle = fakeSettle({
      planFor: () => settlePlan,
      answer: async (target, payload, options) => {
        calls += 1
        if (calls === 1) {
          return { kind: 'refused', code: 'confirmation-required', message: 'that session is idle', deliveryId: 'delivery-refused' }
        }
        return { kind: 'sent', reply: replyValueOf(target, payload, 'delivery-refused'), deliveryId: 'delivery-refused' }
      },
    })
    const { answerSignal } = renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    const reads = transport.calls.list.length
    answerFirstOption()
    await waitFor(() => {
      expect(screen.getByRole('group', { name: t('answer.wake.confirmTitle') })).toBeTruthy()
    })
    expect(settle.answers).toHaveLength(1)
    expect(settle.answers[0]?.options).toEqual({ confirmedWake: false })
    expect(outcomeNotice()).toBeUndefined()
    expect(answerNotices.getSnapshot()).toBeUndefined()
    expect(screen.queryByRole('button', { name: t('answer.sending') })).toBeNull()
    expect(transport.calls.list).toHaveLength(reads)
    expect(answerSignal.answeredElsewhere(item.id, item.version)).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: t('answer.wake.confirm') }))
    await waitFor(() => {
      expect(settle.answers).toHaveLength(2)
    })
    expect(settle.answers[1]).toEqual({
      itemId: item.id,
      payload: { type: 'option', option: 'Corporate registry' },
      options: { confirmedWake: true, deliveryId: 'delivery-refused' },
    })
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(t('contract.claim.sent', { session: 'Mock query builder' }))
    })
  })

  it('updates the waiting line after an answer lands', async () => {
    const items: OpenItemRecord[] = [
      toolItem({ id: 'decision', title: 'A decision' }),
      waitingItem({ id: 'waiting-1', title: 'Waiting one' }),
    ]
    const transport = fakeTransport({ items })
    const settle = fakeSettle({
      planFor: () => settlePlan,
      answer: async (item, payload, options) => {
        const deliveryId = options?.deliveryId ?? 'delivery-1'
        items.splice(0, items.length,
          waitingItem({ id: 'waiting-1', title: 'Waiting one' }),
          waitingItem({ id: item.id, title: 'Answered decision' }),
        )
        return { kind: 'sent', reply: replyValueOf(item, payload, deliveryId), deliveryId }
      },
    })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    expect(screen.getByText('Waiting on the agent · 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate registry' }))
    fireEvent.click(screen.getByRole('button', { name: t('answer.action.settle') }))
    await waitFor(() => {
      expect(screen.getByText('Waiting on the agent · 2')).toBeTruthy()
    })
    expect(document.querySelector('.dsh-oi-panelCard')).toBeNull()
  })

  it('requires the shipped approval confirmation before posting an approval decision', async () => {
    const approval = toolItem({
      kind: 'approval',
      reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
      options: undefined,
    })
    const transport = fakeTransport({ items: [approval] })
    const settle = fakeSettle({
      planFor: () => messagePlan,
      answer: async (item, payload, options) => {
        const deliveryId = options?.deliveryId ?? 'delivery-1'
        return { kind: 'sent', reply: replyValueOf(item, payload, deliveryId), deliveryId }
      },
    })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Allow once' }))
    expect(settle.answers).toHaveLength(0)
    const dialog = screen.getByRole('dialog', { name: 'Allow once' })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'I understand this sends to the session' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Allow once' }))
    await waitFor(() => {
      expect(settle.answers).toHaveLength(1)
    })
    expect(settle.answers[0]?.payload).toEqual({ type: 'approval', outcome: 'allow-once' })
    // The approval dialog names the session and the turn cost: its explicit
    // confirmation is the wake consent for this decision.
    expect(settle.answers[0]?.options).toEqual({ confirmedWake: true })
    expect(screen.queryByRole('group', { name: t('answer.wake.confirmTitle') })).toBeNull()
  })
})

describe('panel answer signal', () => {
  it('shows the elsewhere note and no answer controls for an already marked record', async () => {
    const answerSignal = createAnswerSignalStore(() => 0)
    answerSignal.publish('item-1', 1)
    const transport = fakeTransport({ items: [toolItem()] })
    const openInbox = vi.fn()
    renderPanel({ openInbox }, transport, answerSignal)
    await ready(transport)
    expect(screen.getByText(t('panel.answeredElsewhere'))).toBeTruthy()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.action.settle') })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: t('detail.dismiss') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('detail.snooze') })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('panel.action.openInbox') }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
  })

  it('disarms a mounted card when another surface writes', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const { answerSignal } = renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByRole('radio', { name: 'Corporate registry' })).toBeTruthy()
    answerSignal.publish('item-1', 1)
    await waitFor(() => {
      expect(screen.getByText(t('panel.answeredElsewhere'))).toBeTruthy()
    })
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('button', { name: t('answer.action.settle') })).toBeNull()
  })

  it('disarms a hand-off card when another surface writes', async () => {
    const transport = fakeTransport({ items: [liveAsk()] })
    const handoff = vi.fn(() => 'revealed' as const)
    const { answerSignal } = renderPanel({ handoff, canRevealAsk: true }, transport)
    await ready(transport)
    expect(screen.getByRole('button', { name: t('panel.action.answerInChat') })).toBeTruthy()
    answerSignal.publish('item-1', 1)
    await waitFor(() => {
      expect(screen.getByText(t('panel.answeredElsewhere'))).toBeTruthy()
    })
    expect(screen.queryByRole('button', { name: t('panel.action.answerInChat') })).toBeNull()
    expect(handoff).not.toHaveBeenCalled()
  })

  it('publishes nothing when the reply fails', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const settle = fakeSettle({
      planFor: () => settlePlan,
      answer: async () => ({ kind: 'refused', code: 'agent-unavailable', message: 'no agent', deliveryId: 'delivery-1' }),
    })
    const { answerSignal } = renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(settle.answers).toHaveLength(1)
    })
    expect(answerSignal.getSnapshot().answered.size).toBe(0)
    expect(answerSignal.answeredElsewhere('item-1', 1)).toBe(false)
  })
})

describe('panel visibility and freshness', () => {
  it('does not read at all while the panel is hidden, and reads on the visible edge', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    let clock = 1_000
    const { rerender } = render(<OpenItemsPanel {...panelProps(transport, { tab: fakeTab({ visible: false }), clock: () => clock })} />)
    await Promise.resolve()
    expect(transport.calls.list).toHaveLength(0)
    window.dispatchEvent(new Event('focus'))
    await Promise.resolve()
    expect(transport.calls.list).toHaveLength(0)
    clock += 5_000
    rerender(<OpenItemsPanel {...panelProps(transport, { tab: fakeTab({ visible: true }), clock: () => clock })} />)
    await waitFor(() => {
      expect(transport.calls.list).toHaveLength(1)
    })
  })

  it('re-reads on window focus only while visible', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    let clock = 1_000
    const { rerender } = render(<OpenItemsPanel {...panelProps(transport, { tab: fakeTab({ visible: true }), clock: () => clock })} />)
    await waitFor(() => {
      expect(transport.calls.list).toHaveLength(1)
    })
    clock += 5_000
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => {
      expect(transport.calls.list).toHaveLength(2)
    })
    rerender(<OpenItemsPanel {...panelProps(transport, { tab: fakeTab({ visible: false }), clock: () => clock })} />)
    clock += 5_000
    window.dispatchEvent(new Event('focus'))
    await Promise.resolve()
    expect(transport.calls.list).toHaveLength(2)
  })

  it('re-reads on a carrier reset while visible', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    let reset: (() => void) | undefined
    let clock = 1_000
    const { rerender } = render(
      <OpenItemsPanel
        {...panelProps(transport, {
          tab: fakeTab({ visible: true }),
          clock: () => clock,
          onConnectionReset: (listener) => {
            reset = listener
            return () => {}
          },
        })}
      />,
    )
    await waitFor(() => {
      expect(transport.calls.list).toHaveLength(1)
    })
    clock += 5_000
    reset?.()
    await waitFor(() => {
      expect(transport.calls.list).toHaveLength(2)
    })
    rerender(<OpenItemsPanel {...panelProps(transport, { tab: fakeTab({ visible: false }), clock: () => clock })} />)
    reset?.()
    await Promise.resolve()
    expect(transport.calls.list).toHaveLength(2)
  })

  it('polls only while visible when the opt-in interval is configured', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    let clock = 1_000
    const alwaysStale = (): number => {
      clock += 5_000
      return clock
    }
    const { rerender } = render(
      <OpenItemsPanel {...panelProps(transport, { tab: fakeTab({ visible: false }), pollMs: 10, clock: alwaysStale })} />,
    )
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(transport.calls.list).toHaveLength(0)
    rerender(<OpenItemsPanel {...panelProps(transport, { tab: fakeTab({ visible: true }), pollMs: 10, clock: alwaysStale })} />)
    await waitFor(() => {
      expect(transport.calls.list.length).toBeGreaterThanOrEqual(2)
    })
  })

  it('binds the tab refresh command to the same forced read', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    let refresh: (() => void) | undefined
    render(
      <OpenItemsPanel
        {...panelProps(transport, {
          tab: fakeTab({ actions: { bindCommands: (commands) => { refresh = commands.refresh; return () => {} } } }),
        })}
      />,
    )
    await waitFor(() => {
      expect(transport.calls.list).toHaveLength(1)
    })
    refresh?.()
    await waitFor(() => {
      expect(transport.calls.list).toHaveLength(2)
    })
  })

  it('never opens anything by itself on mount', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const openInbox = vi.fn()
    const handoff = vi.fn()
    const openNewChat = { available: () => true, open: vi.fn(() => true) }
    renderPanel({ openInbox, handoff, openNewChat }, transport)
    await ready(transport)
    expect(openInbox).not.toHaveBeenCalled()
    expect(handoff).not.toHaveBeenCalled()
    expect(openNewChat.open).not.toHaveBeenCalled()
  })
})

describe('panel navigation target, a11y and 300px contract', () => {
  it('flashes the deep-linked card', async () => {
    const transport = fakeTransport({ items: [toolItem(), waitingItem({ id: 'waiting', title: 'Palette sent' })] })
    renderPanel({ tab: fakeTab({ navigation: { address: 'sidebar://open-items', revision: 1, params: { itemId: 'item-1' } } }) }, transport)
    await ready(transport)
    await waitFor(() => {
      expect(document.querySelector<HTMLElement>('.dsh-oi-panelCard[data-item-id="item-1"]')?.dataset['flash']).toBe('true')
    })
  })

  it('fills the tab body, owns its own scroll and respects reduced motion', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({}, transport)
    await ready(transport)
    const root = screen.getByLabelText('Open items')
    expect(root.className).toContain('dsh-oi-panel')
    const body = root.querySelector('.dsh-oi-panelBody')
    expect(body?.getAttribute('data-panel-body')).toBe('')
    expect(PANEL_STYLES).toMatch(/\.dsh-oi-panel \{[^}]*height: 100%;[^}]*min-height: 0;/u)
    expect(PANEL_STYLES).toMatch(/\.dsh-oi-panelBody \{[^}]*overflow-y: auto;/u)
    expect(PANEL_STYLES).toContain('@media (prefers-reduced-motion: reduce)')
    expect(PANEL_STYLES).toMatch(/\.dsh-oi-panelCardTitle \{[^}]*overflow-wrap: anywhere;/u)
  })

  it('renders exactly one polite/assertive live-region pair', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({}, transport)
    await ready(transport)
    expect(document.querySelectorAll('.dsh-oi-announcer')).toHaveLength(1)
  })

  it('announces the same honest claim it renders after an answer', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const settle = fakeSettle({
      planFor: () => settlePlan,
      answer: async (item, payload, options) => {
        const deliveryId = options?.deliveryId ?? 'delivery-1'
        return resultOf('recorded', item, payload, deliveryId)
      },
    })
    renderPanel({ settle: settle.settle }, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(document.querySelector('.dsh-oi-announcer')?.textContent).toContain(
        t('contract.claim.recorded', { session: 'Mock query builder' }),
      )
    })
  })

  it('keeps the cards and their actions keyboard reachable', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({}, transport)
    await ready(transport)
    const radio = screen.getByRole('radio', { name: 'Corporate registry' })
    radio.focus()
    expect(document.activeElement).toBe(radio)
    const dismiss = screen.getByRole('button', { name: t('detail.dismiss') })
    dismiss.focus()
    expect(document.activeElement).toBe(dismiss)
    expect(screen.getByRole('button', { name: t('answer.action.settle') })).toBeTruthy()
  })
})
