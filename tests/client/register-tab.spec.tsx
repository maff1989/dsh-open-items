// @vitest-environment jsdom
/**
 * History at the DOM level: the honest header, the in-flight band first, the
 * You decided / Closed automatically split with day grouping, the one filter
 * row, the archive period's truth, the period-specific empty states, visible
 * read failures, the load-more path and the export dialog wiring.
 *
 * Store behaviour (queries, paging, reopen, preview) is covered by the store
 * suite; this file asserts what a reader sees.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('./primitives-mock'))
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore } from 'react'

import type { RegisterStore } from '../../src/client/data/register-store'
import { en } from '../../src/client/locales'

import { RegisterTab } from '../../src/client/ui/register/register-tab'
import { t } from './fixtures'
import {
  NOW,
  makeAnswered,
  makeArchived,
  makeDetected,
  makeDismissed,
  makeInFlight,
  makeRecent,
} from './register-fixtures'
import { fakeRegisterStore, readyState } from './register-test-store'
import type { RegisterState } from '../../src/client/data/register-store'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** Subscribing host for the tab, so a store action re-renders it like the page. */
function Harness({ store, sessionTitle, onSessionScope }: {
  readonly store: RegisterStore
  readonly sessionTitle?: (sessionId: string) => string | undefined
  readonly onSessionScope?: (sessionId: string | undefined) => void
}) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return (
    <RegisterTab
      t={t}
      now={NOW}
      store={store}
      state={state}
      {...(sessionTitle === undefined ? {} : { sessionTitle })}
      {...(onSessionScope === undefined ? {} : { onSessionScope })}
    />
  )
}

/** Render the tab over a fake store. */
function renderTab(state: RegisterState, seams: {
  readonly sessionTitle?: (sessionId: string) => string | undefined
  readonly onSessionScope?: (sessionId: string | undefined) => void
} = {}): {
  actions: ReturnType<typeof fakeRegisterStore>['actions']
  setState: (patch: Partial<RegisterState>) => void
} {
  const fake = fakeRegisterStore(state)
  render(<Harness store={fake.store} {...seams} />)
  return { actions: fake.actions, setState: fake.setState }
}

/** ids of the rendered rows, in DOM order. */
function renderedIds(): string[] {
  return [...document.querySelectorAll<HTMLElement>('li.dsh-oi-regRow')]
    .map(node => node.dataset['itemId'] ?? '')
}

/** The section element of one side of the split. */
function sideOf(label: 'You decided' | 'Closed automatically'): HTMLElement {
  return screen.getByRole('region', { name: new RegExp(`^${label} — `, 'u') })
}

describe('History: header and sections', () => {
  it('states the counts, the completeness claim and the freshness in plain words', () => {
    renderTab(readyState([makeAnswered(), makeDismissed(), makeRecent()], [makeInFlight()]))
    expect(screen.getByText(
      '3 records · 1 waiting on the agent · nothing pruned · updated just now',
    )).toBeTruthy()
  })

  it('says when earlier records were pruned, and when transcript text was dropped', () => {
    renderTab(readyState(
      [makeAnswered(), makeArchived()],
      [],
      { earlierRecordsPruned: true, total: 2, archived: 1 },
    ))
    expect(screen.getByText(/earlier records pruned/u)).toBeTruthy()
    expect(screen.getByText(/1 with transcript text dropped/u)).toBeTruthy()
    expect(screen.getByText(/1 archived/u)).toBeTruthy()
    expect(screen.queryByText(/nothing pruned/u)).toBeNull()
    // The old engineering nouns are gone.
    expect(document.body.textContent ?? '').not.toContain('compacted')
  })

  it('splits the journal into You decided and Closed automatically', () => {
    renderTab(readyState([makeAnswered(), makeDismissed(), makeDetected(), makeRecent()]))
    const decided = sideOf('You decided')
    const automatic = sideOf('Closed automatically')
    expect(within(decided).getAllByText('by you', { exact: false }).length).toBeGreaterThan(0)
    expect(within(automatic).getByText(/goal changed/u)).toBeTruthy()
    // The split is by actor, not by filter: each side carries only its rows.
    expect(within(decided).queryByText('Ship 0.2.2-rc.2')).toBeNull()
    expect(within(automatic).queryByText('Install the corporate registry')).toBeNull()
    expect(within(automatic).getByText(/Not reviewed — a check closed them/u)).toBeTruthy()
  })

  it('keeps the day grouping and per-day counts inside each side, newest first', () => {
    renderTab(readyState([makeAnswered(), makeDismissed(), makeDetected(), makeRecent()]))
    const decided = sideOf('You decided')
    const headings = [...decided.querySelectorAll<HTMLElement>('.dsh-oi-regDayTitle')]
      .map(node => node.textContent ?? '')
    // answered + dismissed today, recent three days back.
    expect(headings).toHaveLength(2)
    expect(headings[0]).toContain('Today')
    expect(headings[0]).toContain('2 records')
    expect(headings[1]).not.toContain('Today')
    const days = [...decided.querySelectorAll<HTMLElement>('section[data-day]')].map(node => node.dataset['day'])
    expect(days).toHaveLength(2)
    // The closed-automatically side keeps its own day groups.
    expect(automaticDays(automaticSection())).toHaveLength(1)
  })

  it('renders the row anatomy: source word, decision, title, provenance, acknowledgement', () => {
    renderTab(readyState([makeAnswered()]))
    expect(screen.getByText('by you')).toBeTruthy()
    expect(screen.getByText('allowed once — note: corporate registry only')).toBeTruthy()
    expect(screen.getByText('Install the corporate registry')).toBeTruthy()
    expect(screen.getByText('acknowledged by the retried call')).toBeTruthy()
    expect(screen.getByText('dsh-highlights review')).toBeTruthy()
    expect(screen.getByText(/turn 4/u)).toBeTruthy()
  })

  it('marks a dismissal as by you and not as a missing acknowledgement', () => {
    renderTab(readyState([makeDismissed()]))
    expect(screen.getByText('by you')).toBeTruthy()
    expect(screen.getByText('not an item — note: not an item, docs follow-up')).toBeTruthy()
    expect(screen.getByText('—')).toBeTruthy()
    expect(screen.queryByText('no acknowledgement observed')).toBeNull()
  })

  it('names what closed an automatically closed row, with its raw code', () => {
    renderTab(readyState([makeDetected()]))
    expect(screen.getByText('closed automatically')).toBeTruthy()
    expect(screen.getByText(/goal changed/u)).toBeTruthy()
    expect(screen.getByText('goal/change:resumed')).toBeTruthy()
  })

  it('renders a Phase 6 auto-closed suggestion as not reviewed, with its reason', () => {
    const expired = makeDetected({
      id: 'reg-expired',
      tier: 'candidate',
      title: 'Suggested docs update',
      resolution: {
        kind: 'detected-closed',
        at: NOW - 60_000,
        actor: 'detector',
        payload: { type: 'detector', code: 'prose-gate:expired-unreviewed' },
      },
      resolvedAt: NOW - 60_000,
    })
    renderTab(readyState([expired]))
    // The source word states the closure is automatic; the headline states why
    // it closed (no repeated "closed automatically" in both places).
    expect(screen.getByText('closed automatically')).toBeTruthy()
    expect(screen.getByText('expired before you reviewed it')).toBeTruthy()
    expect(screen.getByText('prose-gate:expired-unreviewed')).toBeTruthy()
  })

  it('labels archive rows as archived, never as resolved', () => {
    renderTab(readyState([makeArchived()], [], {
      filters: { ...readyState([]).filters, period: 'archive' },
      total: 1,
      archived: 1,
    }))
    expect(screen.getByText(/1 archived record/u)).toBeTruthy()
    expect(screen.queryByText(/0 archived/u)).toBeNull()
    expect(screen.getByText(/Archived: transcript text is no longer stored/u)).toBeTruthy()
    // The day count uses the archive unit too.
    expect(screen.getByText(/· 1 archived/u)).toBeTruthy()
  })

  it('selects a row and shows the read-only record inline', () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    fireEvent.click(screen.getByRole('button', { name: 'Select Install the corporate registry' }))
    expect(actions.select).toHaveBeenCalledWith('reg-answered')
    expect(screen.getByRole('region', { name: 'History record' })).toBeTruthy()
    expect(screen.getByText('What you decided')).toBeTruthy()
  })
})

describe('History: in-flight band', () => {
  it('puts answers waiting on the agent in a band above the sections', () => {
    renderTab(readyState([makeAnswered()], [makeInFlight()]))
    const band = screen.getByRole('region', { name: 'Waiting on the agent · 1' })
    expect(within(band).getAllByText('waiting on the agent', { exact: false }).length).toBeGreaterThan(0)
    expect(within(band).getAllByText(/no confirmation yet/u).length).toBeGreaterThan(0)
    // Band first in the DOM, then the sections.
    expect(renderedIds()[0]).toBe('reg-inflight')
  })

  it('explains taking back a waiting answer in its detail', () => {
    renderTab(readyState([makeAnswered()], [makeInFlight()], { selectedId: 'reg-inflight' }))
    expect(screen.getByRole('button', { name: 'Take it back' })).toBeTruthy()
    expect(screen.getByText(/Returns the item to Needs you/u)).toBeTruthy()
  })
})

describe('History: one filter row', () => {
  it('shows period, source, kind and search menus with their current values', () => {
    renderTab(readyState([makeAnswered()]))
    for (const name of [
      'Period: 30 days',
      'Source: All sources',
      'Kind: All kinds',
    ]) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    expect(screen.getByLabelText('Search')).toBeTruthy()
    // The outcome menu is gone: the split answers that question.
    expect(screen.queryByRole('button', { name: /^Outcome:/u })).toBeNull()
  })

  it('maps a source menu selection to the store filter', () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    fireEvent.click(screen.getByRole('button', { name: 'Source: All sources' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Automatic' }))
    expect(actions.setFilters).toHaveBeenCalledWith({ source: 'detector' })
  })

  it('maps period and kind selections, including the explicit Archive period', () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    fireEvent.click(screen.getByRole('button', { name: 'Period: 30 days' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))
    expect(actions.setFilters).toHaveBeenCalledWith({ period: 'archive' })
    fireEvent.click(screen.getByRole('button', { name: 'Kind: All kinds' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Approval' }))
    expect(actions.setFilters).toHaveBeenCalledWith({ kind: 'approval' })
  })

  it('commits the search on blur so typing does not read the route per keystroke', () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    const search = screen.getByRole('textbox', { name: 'Search' })
    fireEvent.change(search, { target: { value: 'registry' } })
    fireEvent.blur(search)
    expect(actions.setFilters).toHaveBeenCalledWith({ search: 'registry' })
  })

  it('writes the session scope through the page seam, not the store directly', () => {
    const onSessionScope = vi.fn()
    const { actions } = renderTab(readyState([makeAnswered()]), { onSessionScope })
    fireEvent.click(screen.getByRole('button', { name: 'dsh-highlights review' }))
    expect(onSessionScope).toHaveBeenCalledWith('session-1')
    expect(actions.setFilters).not.toHaveBeenCalledWith({ sessionId: 'session-1' })
  })

  it('shows the session chip with its value and clears the scope through the seam', () => {
    const onSessionScope = vi.fn()
    renderTab(
      readyState([makeAnswered()], [], {
        filters: { ...readyState([]).filters, sessionId: 'session-1' },
        selectedId: null,
      }),
      { onSessionScope },
    )
    const chip = screen.getByRole('button', { name: /session: dsh-highlights review/u })
    fireEvent.click(chip)
    expect(onSessionScope).toHaveBeenCalledWith(undefined)
  })

  it('clears every filter with the Clear control', () => {
    const { actions } = renderTab(readyState([makeAnswered()], [], {
      filters: { ...readyState([]).filters, period: 'today' },
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(actions.clearFilters).toHaveBeenCalled()
  })

  it('refreshes through the tab’s own Refresh control', () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(actions.refresh).toHaveBeenCalledTimes(1)
  })
})

describe('History: states', () => {
  it('names the default period and offers all time and the archive instead of claiming emptiness', () => {
    const { actions } = renderTab(readyState([]))
    expect(screen.getByText('Nothing closed in the last 30 days.')).toBeTruthy()
    expect(screen.queryByText('No closed records yet.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show archive' }))
    expect(actions.setFilters).toHaveBeenCalledWith({ period: 'archive' })
    // The archive-empty state still offers All time.
    fireEvent.click(screen.getByRole('button', { name: 'Show all time' }))
    expect(actions.setFilters).toHaveBeenCalledWith({ period: 'all' })
  })

  it('names the today window when that period is empty', () => {
    renderTab(readyState([], [], { filters: { ...readyState([]).filters, period: 'today' } }))
    expect(screen.getByText('Nothing closed today.')).toBeTruthy()
  })

  it('renders the true empty state only for All time', () => {
    renderTab(readyState([], [], { filters: { ...readyState([]).filters, period: 'all' } }))
    expect(screen.getByText('No closed records yet.')).toBeTruthy()
  })

  it('renders the archive-empty state without offering the archive again', () => {
    renderTab(readyState([], [], { filters: { ...readyState([]).filters, period: 'archive' } }))
    expect(screen.getByText('The archive is empty.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Show archive' })).toBeNull()
  })

  it('renders the filtered empty state with a clear action', () => {
    const { actions } = renderTab(readyState([], [], { filters: { ...readyState([]).filters, search: 'nothing' } }))
    expect(screen.getByText('No records match these filters.')).toBeTruthy()
    const state = document.querySelector('.dsh-oi-state') as HTMLElement
    fireEvent.click(within(state).getByRole('button', { name: 'Clear filters' }))
    expect(actions.clearFilters).toHaveBeenCalled()
  })

  it('renders the loading skeleton', () => {
    renderTab(readyState([], [], { status: 'loading' }))
    expect(screen.getByRole('status', { name: 'Loading History…' })).toBeTruthy()
  })

  it('renders the hard error with its message and a retry', () => {
    const { actions } = renderTab(readyState([], [], { status: 'error', error: 'HTTP 500' }))
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText('HTTP 500')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(actions.refresh).toHaveBeenCalled()
  })

  it('says History is unavailable rather than pretending it is empty', () => {
    renderTab(readyState([], [], { status: 'error', error: 'register-unavailable' }))
    expect(screen.getByText("History isn't available in this build yet.")).toBeTruthy()
    expect(screen.queryByText('No closed records yet.')).toBeNull()
  })

  it('renders the unavailable state when the page has no History seam', () => {
    render(<RegisterTab t={t} now={NOW} />)
    expect(screen.getByText("History isn't available in this build yet.")).toBeTruthy()
  })

  it('keeps the stale rows and shows an offline banner on a carrier failure', () => {
    renderTab(readyState([makeAnswered()], [], { offline: true, lastReadAt: NOW - 120_000 }))
    expect(screen.getByText(/Can't reach the harness/u)).toBeTruthy()
    expect(screen.getByText('Install the corporate registry')).toBeTruthy()
  })

  it('surfaces a failed refresh instead of leaving silently stale rows', () => {
    renderTab(readyState([makeAnswered()], [], { error: 'HTTP 500', status: 'ready' }))
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain("Couldn't refresh History.")
    expect(screen.getByText('Install the corporate registry')).toBeTruthy()
    expect(alert.textContent).toContain('Retry')
  })

  it('offers Load more only when a cursor remains', () => {
    const withCursor = renderTab(readyState([makeAnswered()], [], { nextCursor: 'next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(withCursor.actions.loadMore).toHaveBeenCalled()
    cleanup()
    renderTab(readyState([makeAnswered()]))
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  })
})

describe('History: export dialog', () => {
  it('opens with the exact preview of the current filter', async () => {
    renderTab(readyState([makeAnswered(), makeDismissed()], [makeInFlight()]))
    fireEvent.click(screen.getByRole('button', { name: 'Export History…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Export History' })
    await waitFor(() => expect(within(dialog).getByText('This file will contain 2 records.')).toBeTruthy())
    expect(within(dialog).getByText('2 records · filtered to: 30 days · All sources')).toBeTruthy()
    expect(within(dialog).getByText(/1 waiting on the agent — not included/u)).toBeTruthy()
  })

  it('passes the chosen format, options and frozen header fields to the download seam', async () => {
    const { actions } = renderTab(readyState([makeAnswered()], [makeInFlight()]))
    fireEvent.click(screen.getByRole('button', { name: 'Export History…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Export History' })
    await waitFor(() => expect(within(dialog).getByText('This file will contain 1 record.')).toBeTruthy())
    fireEvent.click(within(dialog).getByRole('tab', { name: 'CSV' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export .csv' }))
    await waitFor(() => expect(actions.downloadArchive).toHaveBeenCalledTimes(1))
    expect(actions.downloadArchive).toHaveBeenCalledWith(expect.objectContaining({
      format: 'csv',
      // CSV is a sharing format: transcript text is off unless asked for.
      includeExcerpts: false,
      includeArchive: false,
      generatedAt: NOW,
      pluginVersion: '9.9.9-test',
      schemaVersion: 3,
      earlierRecordsPruned: false,
      filterLabel: '30 days · All sources',
    }))
  })

  it('defaults the archive box on in the Archive period and previews the archive total', async () => {
    renderTab(readyState([makeArchived()], [], {
      filters: { ...readyState([]).filters, period: 'archive' },
      total: 1,
      archived: 1,
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Export History…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Export History' })
    const archive = within(dialog).getByRole('checkbox', { name: 'Include archived records' }) as HTMLInputElement
    expect(archive.checked).toBe(true)
    await waitFor(() => expect(within(dialog).getByText('This file will contain 1 record. (1 from the archive)')).toBeTruthy())
  })

  it('disables Export when the chosen options leave nothing to write', async () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    actions.previewExport.mockResolvedValueOnce({ ok: true, active: 0, archived: 0, inFlight: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Export History…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Export History' })
    await waitFor(() => expect(within(dialog).getByText(/Nothing matches this filter/u)).toBeTruthy())
    expect((within(dialog).getByRole('button', { name: 'Export .html' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('reports success in the dialog once, and does not repeat it in the tab', async () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    actions.downloadArchive.mockResolvedValueOnce({ ok: true, filename: 'open-items-abc.html', byteLength: 4096 })
    fireEvent.click(screen.getByRole('button', { name: 'Export History…' }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Export .html' }))
    await waitFor(() => expect(screen.getByText(/Saved open-items-abc\.html \(4\.0 KB\)/u)).toBeTruthy())
    expect(screen.getAllByText(/Saved open-items-abc/u)).toHaveLength(1)
  })

  it('reports failure with the reason and keeps the dialog open', async () => {
    const { actions } = renderTab(readyState([makeAnswered()]))
    actions.downloadArchive.mockResolvedValueOnce({ ok: false, error: 'download-unavailable' })
    fireEvent.click(screen.getByRole('button', { name: 'Export History…' }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Export .html' }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy())
    expect(screen.getByText(/Export failed: download-unavailable/u)).toBeTruthy()
    expect(screen.getByRole('dialog', { name: 'Export History' })).toBeTruthy()
  })

  it('closes the dialog on Cancel', async () => {
    renderTab(readyState([makeAnswered()]))
    fireEvent.click(screen.getByRole('button', { name: 'Export History…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Export History' })
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Cancel' })[0] as HTMLElement)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('History: feedback survives the detail (H6)', () => {
  it('renders a reopen success as a tab-level status, not inside the unmounted detail', () => {
    renderTab(readyState([makeAnswered()], [], {
      notice: { tone: 'ok', code: 'reopened' },
    }))
    const status = screen.getByText('Reopened — it is back in Needs you.')
    expect(status.closest('[role="status"]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy()
  })

  it('renders a delete refusal as an alert with its reason', () => {
    renderTab(readyState([makeAnswered()], [], {
      notice: { tone: 'error', code: 'delete-failed', message: 'conflict' },
    }))
    expect(screen.getByRole('alert').textContent).toContain('Could not delete the record: conflict')
  })

  it('dismisses the tab-level notice through the store', () => {
    const { actions } = renderTab(readyState([makeAnswered()], [], {
      notice: { tone: 'ok', code: 'deleted' },
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(actions.dismissNotice).toHaveBeenCalledTimes(1)
  })

  it('gives the inline detail an explicit close control that clears the selection', () => {
    const { actions } = renderTab(readyState([makeAnswered()], [], { selectedId: 'reg-answered' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(actions.select).toHaveBeenCalledWith(null)
  })
})

describe('History: copy', () => {
  it('renders no internal code word in the whole tab', () => {
    renderTab(readyState(
      [makeAnswered(), makeDetected(), makeArchived()],
      [makeInFlight()],
      { notice: { tone: 'ok', code: 'deleted' }, selectedId: 'reg-answered', archived: 1, total: 3 },
    ))
    expect((document.body.textContent ?? '').toLowerCase()).not.toContain('register')
    expect((document.body.textContent ?? '').toLowerCase()).not.toContain('compacted')
  })

  it('never shows the code word "register" in History or export copy', () => {
    for (const [key, value] of Object.entries(en)) {
      if (!key.startsWith('register.') && !key.startsWith('export.')) continue
      expect(value.toLowerCase(), key).not.toContain('register')
    }
  })
})

/** The Closed automatically section element. */
function automaticSection(): HTMLElement {
  return sideOf('Closed automatically')
}

/** Day sections of one side. */
function automaticDays(side: HTMLElement): HTMLElement[] {
  return [...side.querySelectorAll<HTMLElement>('section[data-day]')]
}
