// @vitest-environment jsdom
/**
 * The session panel as the chat digest: header counts, shared QueueRows,
 * waiting band, Review hand-off, History disclosure, inline answering with the
 * wake confirmation, honest claim wording, harness-ask hand-off, scoped
 * handoffs, visibility-gated reads, and the 300px contract.
 *
 * Every case renders the real body over a scripted transport, so the DOM and the
 * route calls are asserted together (the panel's only data path is that route).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { OpenItemsPanel } from '../../../src/client/ui/panel/OpenItemsPanel'
import { createAnswerSignalStore } from '../../../src/client/data/answer-signal'
import { OpenItemsRpcError } from '../../../src/client/data/transport'
import type { HelloValue, ReplyRequest, ReplyValue } from '../../../src/shared/protocol'
import type { DeliveryRecord } from '../../../src/shared/schema'
import { PANEL_STYLES } from '../../../src/client/ui/panel/panelStyles'
import { QUEUE_COMPONENT_STYLES } from '../../../src/client/ui/components'
import {
  SESSION,
  candidateItem,
  fakeTab,
  fakeTransport,
  liveAsk,
  panelProps,
  resolvedItem,
  textReply,
  toolItem,
  waitingItem,
} from './helpers'
import { t } from '../fixtures'

afterEach(cleanup)

/** A hello value whose global probe reports `needsYou`. */
function helloWith(needsYou: number): HelloValue {
  return {
    protocol: 1,
    domainVersion: 3,
    schemaVersion: 3,
    installId: 'install-1',
    capabilities: { canSettleClient: true, canHostSettle: true, canDeliver: true, canRegister: true, hasContextLine: false },
    counts: { needsYou, candidates: 0, awaiting: 0 },
    earlierRecordsPruned: false,
  }
}

/** One scripted successful reply, so a row's claim can be asserted per outcome. */
function replyOutcome(outcome: 'applied' | 'sent' | 'recorded', note?: string) {
  return (request: ReplyRequest): ReplyValue => ({
    item: waitingItem({ id: request.itemId, version: 2 }),
    delivery: {
      deliveryId: request.deliveryId,
      at: 9_000,
      track: 'session-message',
      payload: request.payload,
      state: outcome === 'recorded' ? 'settled' : 'delivered',
    },
    outcome,
    ...(note === undefined ? {} : { note }),
  })
}

/** One failed delivery record (the honest-claim rows read it). */
function failedDelivery(code: NonNullable<NonNullable<DeliveryRecord['failure']>['code']>): DeliveryRecord {
  return {
    deliveryId: 'delivery-failed',
    at: 9_000,
    track: 'session-message',
    payload: { type: 'text', text: 'x' },
    state: 'failed',
    failure: { code, message: code },
  }
}

/** Render the panel and return its render result plus the spies. */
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

/** The visible outcome notice of the one action under test. */
function outcomeNotice(): HTMLElement | undefined {
  return document.querySelector<HTMLElement>('.dsh-oi-ux-outcome') ?? undefined
}

/** Open the only row's inline answer form and answer its first option. */
function answerFirstOption(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Corporate registry' }))
  fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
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

  it('shows the digest empty state when the session never raised anything', async () => {
    const transport = fakeTransport()
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByText('Nothing open in this session.')).toBeTruthy()
    expect(screen.getByText('Items appear here when the agent needs a decision.')).toBeTruthy()
  })

  it('shows a two-line error state with a retry when the first read fails', async () => {
    const transport = fakeTransport({ listError: new Error('boom') })
    renderPanel({}, transport)
    await waitFor(() => {
      expect(screen.getByText('Could not load open items. Nothing was changed; try again.')).toBeTruthy()
    })
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  })

  it('keeps the list and shows the offline notice when a later read fails', async () => {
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
      expect(screen.getByText(/Can't reach the harness/)).toBeTruthy()
    })
    expect(screen.getByText('Keep 5 colours or 3?')).toBeTruthy()
    // Offline disables the inline write with a visible reason, rather than
    // offering a control that cannot travel.
    expect((screen.getByRole('button', { name: 'Answer' }) as HTMLButtonElement).disabled).toBe(true)
    rerender(<OpenItemsPanel {...panelProps(transport, { clock: () => clock })} />)
  })

  it('never claims the session is empty when a read failed with no loaded rows', async () => {
    const base = fakeTransport({ items: [] })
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
      expect(screen.getByText(/Can't reach the harness/)).toBeTruthy()
    })
    expect(screen.queryByText('Nothing open in this session.')).toBeNull()
    rerender(<OpenItemsPanel {...panelProps(transport, { clock: () => clock })} />)
  })
})

describe('panel session scope', () => {
  it('asks only for its own session and drops rows from another one', async () => {
    const mine = toolItem({ id: 'mine', title: 'Mine' })
    const other = toolItem({ id: 'other', title: 'Other', source: { sessionId: 'session-2', callId: 'call-2' } })
    const transport = fakeTransport({ items: [mine, other] })
    renderPanel({ sessionId: SESSION }, transport)
    await ready(transport)
    expect(screen.getByText('Mine')).toBeTruthy()
    expect(screen.queryByText('Other')).toBeNull()
    expect(transport.calls.list[0]?.query?.scope).toEqual({ sessionId: SESSION })
    expect(transport.calls.register[0]?.query?.scope).toEqual({ sessionId: SESSION })
  })

  it('remounts for another session with that session’s own scope', async () => {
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
})

describe('panel header counts', () => {
  it('states this chat’s needs-you count and the global probe, excluding candidates and FYI', async () => {
    const transport = fakeTransport({
      items: [
        toolItem({ id: 'a' }),
        toolItem({ id: 'b', title: 'Second decision' }),
        waitingItem(),
        candidateItem(),
        toolItem({ id: 'fyi', severity: 3, title: 'FYI item' }),
      ],
      helloValue: helloWith(7),
    })
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByText('2 open in this chat · 7 open across all sessions')).toBeTruthy()
    expect(screen.getByText('7 open across all sessions')).toBeTruthy()
  })

  it('never changes the header counts when a band expands', async () => {
    const items = Array.from({ length: 7 }, (_, index) => toolItem({ id: `i-${String(index)}`, title: `Item ${String(index)}` }))
    const transport = fakeTransport({ items, helloValue: helloWith(7) })
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByText('7 open in this chat · 7 open across all sessions')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(screen.getByText('7 open in this chat · 7 open across all sessions')).toBeTruthy()
    expect(screen.getByLabelText('7 open in this chat; 7 open across all sessions')).toBeTruthy()
  })
})

describe('panel digest sections', () => {
  /** Two bands, one candidate and one register page. */
  function fixtureTransport() {
    return fakeTransport({
      items: [
        toolItem({ id: 'urgent', title: 'Registry access for the pnpm add', severity: 1, firstSeenAt: 2_000 }),
        waitingItem({ id: 'waiting', title: 'Palette sent' }),
        candidateItem({ id: 'candidate', title: 'Palette candidate' }),
      ],
      resolved: [resolvedItem({ id: 'r1', title: 'Keep five colours' })],
      resolvedTotal: 4,
      helloValue: helloWith(2),
    })
  }

  it('renders needs-you and waiting rows on the shared QueueRow, with their own band counts', async () => {
    const transport = fixtureTransport()
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByRole('heading', { name: 'Needs you (1)' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Waiting on the agent (1)' })).toBeTruthy()
    expect(document.querySelectorAll('.dsh-oi-qrow')).toHaveLength(2)
    // The old custom row is gone; kind and state are words, never colour alone.
    expect(document.querySelector('.dsh-oi-panelRowTitle')).toBeNull()
    expect(screen.getAllByText('Decision').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Waiting on the agent').length).toBeGreaterThan(0)
  })

  it('removes the parallel All/Needs you/Waiting pills and the search box', async () => {
    const transport = fixtureTransport()
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.queryByRole('button', { name: 'All (2)' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Needs you (1)' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Waiting on the agent (1)' })).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByPlaceholderText('Filter list')).toBeNull()
  })

  it('hands the Review count off to the page’s Review section', async () => {
    const transport = fixtureTransport()
    const openInbox = vi.fn()
    renderPanel({ openInbox }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Review 1 suggested items in Open items' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, tab: 'candidates' })
  })

  it('keeps History collapsed and opens a row in the page’s History section', async () => {
    const transport = fixtureTransport()
    const openInbox = vi.fn()
    renderPanel({ openInbox }, transport)
    await ready(transport)
    const toggle = screen.getByRole('button', { name: 'History here · 4' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Keep five colours')).toBeNull()
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Keep five colours' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'r1', tab: 'resolved' })
  })

  it('caps the bands with Show more while the headings keep their totals', async () => {
    const items = Array.from({ length: 7 }, (_, index) => toolItem({ id: `i-${String(index)}`, title: `Item ${String(index)}` }))
    const transport = fakeTransport({ items })
    renderPanel({}, transport)
    await ready(transport)
    expect(document.querySelectorAll('.dsh-oi-qrow')).toHaveLength(5)
    expect(screen.getByRole('heading', { name: 'Needs you (7)' })).toBeTruthy()
    expect(screen.getByText('Showing the first 5 of 7.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(document.querySelectorAll('.dsh-oi-qrow')).toHaveLength(7)
    expect(screen.queryByText('Showing the first 5 of 7.')).toBeNull()
  })

  it('shows the Review hand-off when the session has only candidates', async () => {
    const transport = fakeTransport({ items: [candidateItem({ id: 'candidate', title: 'Palette candidate' })] })
    const openInbox = vi.fn()
    renderPanel({ openInbox }, transport)
    await ready(transport)
    expect(screen.queryByText('Nothing open in this session.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Review 1 suggested items in Open items' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, tab: 'candidates' })
  })
})

describe('panel inline answering', () => {
  it('answers a tool-raised item in place through the route, with one answer control', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({}, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    // The row action became Close; the shared form owns the one Answer button.
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Answer' })).toHaveLength(1)
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
    fireEvent.click(screen.getByRole('radio', { name: 'Corporate registry' }))
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    await waitFor(() => {
      expect(transport.calls.reply).toHaveLength(1)
    })
    expect(transport.calls.reply[0]).toMatchObject({
      itemId: 'item-1',
      expectedVersion: 1,
      payload: { type: 'option', option: 'Corporate registry' },
    })
    expect(transport.calls.reply[0]?.confirmedWake).toBeUndefined()
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Waiting on the agent (1)' })).toBeTruthy()
    })
    expect(document.querySelector('.dsh-oi-ux-form')).toBeNull()
  })

  it('waits for the inline wake confirmation and sends confirmedWake only after it', async () => {
    const transport = fakeTransport({ items: [toolItem({ reply: textReply(true) })] })
    renderPanel({}, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Your reply' }), { target: { value: 'yes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    expect(transport.calls.reply).toHaveLength(0)
    expect(screen.getByText('Send and resume?')).toBeTruthy()
    expect(screen.getByText('Sending to Mock query builder starts a new turn and spends it.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Send & resume now' }))
    await waitFor(() => {
      expect(transport.calls.reply).toHaveLength(1)
    })
    expect(transport.calls.reply[0]?.confirmedWake).toBe(true)
    expect(transport.calls.reply[0]?.payload).toEqual({ type: 'text', text: 'yes' })
  })

  it('requires the shipped approval confirmation before posting an approval', async () => {
    const transport = fakeTransport({
      items: [toolItem({
        kind: 'approval',
        reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
        options: undefined,
      })],
    })
    renderPanel({}, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Allow once' }))
    expect(transport.calls.reply).toHaveLength(0)
    const dialog = screen.getByRole('dialog', { name: 'Allow once' })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'I understand this sends to the session' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Allow once' }))
    await waitFor(() => expect(transport.calls.reply).toHaveLength(1))
    expect(transport.calls.reply[0]).toMatchObject({
      payload: { type: 'approval', outcome: 'allow-once' },
      requestedTrack: 'session-message',
      confirmedWake: true,
    })
  })

  it('renders an applied outcome with the contract sentence and no overclaim', async () => {
    const transport = fakeTransport({ items: [toolItem()], replyValue: replyOutcome('applied') })
    renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(t('contract.claim.applied'))
    })
    expect(outcomeNotice()?.textContent).not.toContain('Applied')
  })

  it('renders a sent outcome with its session and never as applied', async () => {
    const transport = fakeTransport({ items: [toolItem()], replyValue: replyOutcome('sent') })
    renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(
        t('contract.claim.sent', { session: 'Mock query builder' }),
      )
    })
    expect(outcomeNotice()?.textContent).not.toContain(t('contract.claim.applied'))
  })

  it('renders a recorded outcome with the saved wording and the host note', async () => {
    const note = 'Saved, not sent: that session is idle, and sending would start a turn. Confirm "Send and resume now" to deliver it.'
    const transport = fakeTransport({ items: [toolItem()], replyValue: replyOutcome('recorded', note) })
    renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(
        t('contract.claim.recorded', { session: 'Mock query builder' }),
      )
    })
    expect(screen.getByText(note)).toBeTruthy()
    expect(outcomeNotice()?.textContent).not.toContain(t('contract.claim.applied'))
  })

  it('renders a failed outcome as "not sent" and keeps the row with Retry', async () => {
    const transport = fakeTransport({
      items: [toolItem()],
      replyError: new OpenItemsRpcError('agent-unavailable', 'no agent'),
    })
    renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(
        t('contract.claim.failed', { reason: t('answer.refusal.agent-unavailable') }),
      )
    })
    expect(screen.getByRole('heading', { name: 'Needs you (1)' })).toBeTruthy()
    fireEvent.click(within(outcomeNotice() as HTMLElement).getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(transport.calls.reply).toHaveLength(2)
    })
  })

  it('renders an unknown outcome as "we can’t tell", never as not applied', async () => {
    const transport = fakeTransport({
      items: [toolItem()],
      replyError: new OpenItemsRpcError('unknown-outcome', 'lost the response'),
    })
    renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(outcomeNotice()?.textContent).toContain(
        t('contract.claim.unknown', { session: 'Mock query builder' }),
      )
    })
    expect(outcomeNotice()?.textContent).not.toContain(t('contract.claim.failed', { reason: 'x' }))
  })

  it('never renders a settled delivery as "Applied" without an observed outcome', async () => {
    const settled: DeliveryRecord = {
      deliveryId: 'delivery-1',
      at: 9_000,
      track: 'session-message',
      payload: { type: 'option', option: 'Corporate registry' },
      state: 'settled',
    }
    const transport = fakeTransport({ items: [toolItem({ deliveries: [settled] })] })
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByText('Waiting on the agent')).toBeTruthy()
    expect(screen.queryByText('Applied')).toBeNull()
    expect(screen.queryByText(t('contract.claim.applied'))).toBeNull()
  })

  it('renders the contract’s unknown wording for a record whose delivery outcome is unknown', async () => {
    const style = document.createElement('style')
    style.textContent = PANEL_STYLES
    document.head.appendChild(style)
    try {
      const transport = fakeTransport({ items: [toolItem({ deliveries: [failedDelivery('unknown-outcome')] })] })
      renderPanel({}, transport)
      await ready(transport)
      expect(screen.getByText(t('contract.claim.unknown', { session: 'Mock query builder' }))).toBeTruthy()
      const row = document.querySelector<HTMLElement>('.dsh-oi-panelRow')
      expect(row?.dataset['unknown']).toBe('true')
      // The row's scan chip would otherwise state "Not sent — outcome unknown";
      // the digest hides it so the unknown claim is the only status shown.
      const chip = row?.querySelector<HTMLElement>('.dsh-oi-qrowChip')
      expect(chip).toBeTruthy()
      expect(window.getComputedStyle(chip as HTMLElement).display).toBe('none')
    } finally {
      style.remove()
    }
  })
})

describe('panel answer signal', () => {
  it('publishes the version a successful reply acted on', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const { answerSignal } = renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => { expect(transport.calls.reply).toHaveLength(1) })
    await waitFor(() => { expect(answerSignal.answeredElsewhere('item-1', 1)).toBe(true) })
  })

  it('shows the elsewhere note and no answer controls for an already marked record', async () => {
    const answerSignal = createAnswerSignalStore(() => 0)
    answerSignal.publish('item-1', 1)
    const transport = fakeTransport({ items: [toolItem()] })
    const openInbox = vi.fn()
    renderPanel({ openInbox }, transport, answerSignal)
    await ready(transport)
    expect(screen.getByText(t('panel.answeredElsewhere'))).toBeTruthy()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    // The title still provides a way to the page detail, carrying the session.
    fireEvent.click(screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
  })

  it('disarms a mounted row when another surface writes', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const { answerSignal } = renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByRole('button', { name: 'Answer' })).toBeTruthy()
    answerSignal.publish('item-1', 1)
    await waitFor(() => { expect(screen.getByText(t('panel.answeredElsewhere'))).toBeTruthy() })
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('publishes nothing when the reply fails', async () => {
    const transport = fakeTransport({ items: [toolItem()], replyError: new OpenItemsRpcError('agent-unavailable', 'no agent') })
    const { answerSignal } = renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => { expect(transport.calls.reply).toHaveLength(1) })
    expect(answerSignal.getSnapshot().answered.size).toBe(0)
    expect(answerSignal.answeredElsewhere('item-1', 1)).toBe(false)
  })
})

describe('panel harness-ask hand-off', () => {
  it('renders no answer control for a live ask and hands it back to the chat card', async () => {
    const transport = fakeTransport({ items: [liveAsk({ title: 'Ship the migration before Friday?' })] })
    const handoff = vi.fn(() => 'revealed' as const)
    const openInbox = vi.fn()
    renderPanel({ handoff, openInbox, canRevealAsk: true }, transport)
    await ready(transport)
    expect(screen.queryByRole('button', { name: 'Allow once' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Deny' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
    expect(screen.getByText(t('panel.handoff.inChat'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Answer in chat' }))
    expect(handoff).toHaveBeenCalledTimes(1)
    expect(openInbox).not.toHaveBeenCalled()
  })

  it('falls back to the page’s detail, with the session scope, when the card cannot be revealed', async () => {
    const transport = fakeTransport({ items: [liveAsk({ title: 'Ship the migration before Friday?' })] })
    const openInbox = vi.fn()
    renderPanel({ handoff: () => 'unavailable' as const, openInbox, canRevealAsk: true }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Answer in chat' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
  })

  it('explains the page path when this build has no reveal seam', async () => {
    const transport = fakeTransport({ items: [liveAsk({ title: 'Ship the migration before Friday?' })] })
    const openInbox = vi.fn()
    renderPanel({ canRevealAsk: false, openInbox }, transport)
    await ready(transport)
    expect(screen.getByText(t('panel.handoff.fallback'))).toBeTruthy()
    expect(screen.queryByText(t('panel.handoff.inChat'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Open items' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
  })
})

describe('panel scoped handoffs', () => {
  it('carries the session scope from the footer', async () => {
    const transport = fakeTransport({ items: [toolItem()], helloValue: helloWith(7) })
    const openInbox = vi.fn()
    renderPanel({ openInbox }, transport)
    await ready(transport)
    expect(screen.getByText('7 open across all sessions')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'View all in Open items' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION })
  })

  it('opens a waiting row in the section that can contain it', async () => {
    const transport = fakeTransport({ items: [waitingItem({ id: 'waiting', title: 'Palette sent' })] })
    const openInbox = vi.fn()
    renderPanel({ openInbox }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Select Palette sent' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'waiting', tab: 'resolved' })
  })

  it('reveals a tool-raised row in the transcript and falls back to the page', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const reveal = vi.fn(() => 'revealed' as const)
    const openInbox = vi.fn()
    const { unmount } = renderPanel({ reveal, openInbox }, transport)
    await ready(transport)
    fireEvent.click(screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' }))
    expect(reveal).toHaveBeenCalledTimes(1)
    expect(openInbox).not.toHaveBeenCalled()
    unmount()

    renderPanel({ reveal: () => 'not-found' as const, openInbox }, fakeTransport({ items: [toolItem()] }))
    await waitFor(() => { expect(document.querySelector('.dsh-oi-qrow')).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' }))
    expect(openInbox).toHaveBeenCalledWith({ sessionId: SESSION, itemId: 'item-1', tab: 'needs-you' })
  })

  it('never opens anything by itself on mount', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    const openInbox = vi.fn()
    const reveal = vi.fn()
    const handoff = vi.fn()
    renderPanel({ openInbox, reveal, handoff }, transport)
    await ready(transport)
    expect(openInbox).not.toHaveBeenCalled()
    expect(reveal).not.toHaveBeenCalled()
    expect(handoff).not.toHaveBeenCalled()
  })
})

describe('panel freshness gate', () => {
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
})

describe('panel navigation target, a11y and 300px contract', () => {
  it('flashes the deep-linked row', async () => {
    const transport = fakeTransport({ items: [toolItem(), waitingItem({ id: 'waiting', title: 'Palette sent' })] })
    renderPanel({ tab: fakeTab({ navigation: { address: 'sidebar://open-items', revision: 1, params: { itemId: 'item-1' } } }) }, transport)
    await ready(transport)
    await waitFor(() => {
      expect(document.querySelector<HTMLElement>('.dsh-oi-panelRow[data-item-id="item-1"]')?.dataset['flash']).toBe('true')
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
    // The title clamp is the shared row's two-line contract, not a one-line
    // ellipsis owned by this sheet.
    expect(QUEUE_COMPONENT_STYLES).toMatch(/\.dsh-oi-qrowTitle \{[^}]*-webkit-line-clamp: 2;/u)
  })

  it('keeps the full title in the row’s accessible name and its two-line clamp', async () => {
    const longTitle = `Decide whether the ${'very '.repeat(20)}long migration path stays`
    const transport = fakeTransport({ items: [toolItem({ title: longTitle })] })
    renderPanel({}, transport)
    await ready(transport)
    expect(screen.getByRole('button', { name: `Select ${longTitle}` })).toBeTruthy()
    expect(QUEUE_COMPONENT_STYLES).toMatch(/\.dsh-oi-qrowTitle \{[^}]*-webkit-line-clamp: 2;[^}]*\}/u)
    // No single-line ellipsis is applied by the digest sheet to the row title.
    expect(PANEL_STYLES).not.toMatch(/\.dsh-oi-qrowTitle/u)
  })

  it('renders exactly one polite/assertive live-region pair', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({}, transport)
    await ready(transport)
    expect(document.querySelectorAll('.dsh-oi-announcer')).toHaveLength(1)
  })

  it('announces the same honest claim it renders after an answer', async () => {
    const transport = fakeTransport({ items: [toolItem()], replyValue: replyOutcome('recorded') })
    renderPanel({}, transport)
    await ready(transport)
    answerFirstOption()
    await waitFor(() => {
      expect(document.querySelector('.dsh-oi-announcer')?.textContent).toContain(
        t('contract.claim.recorded', { session: 'Mock query builder' }),
      )
    })
  })

  it('keeps rows and their actions keyboard reachable', async () => {
    const transport = fakeTransport({ items: [toolItem()] })
    renderPanel({}, transport)
    await ready(transport)
    const title = screen.getByRole('button', { name: 'Select Keep 5 colours or 3?' })
    title.focus()
    expect(document.activeElement).toBe(title)
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    const close = screen.getByRole('button', { name: 'Close' })
    close.focus()
    expect(document.activeElement).toBe(close)
    expect(screen.getByRole('radio', { name: 'Corporate registry' })).toBeTruthy()
  })
})
