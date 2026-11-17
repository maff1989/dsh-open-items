// @vitest-environment jsdom
/**
 * Settings → Open items capture page (Phase 7 H4): three plain-language consent
 * rows rendered from Host truth, with defaults and current values in words, the
 * egress statement, the deployment "not configured" state, row-attributed
 * save/conflict copy, values retained on a failed read, and a re-read on every
 * mount.
 *
 * The primitives are the shipped ones (a mock stands in for the platform shell);
 * the transport is a fake, so no harness is involved.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('./primitives-mock'))
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { SettingsPage, type SettingsPageProps } from '../../src/client/ui/settings/SettingsPage'
import { createSettingsController, type SettingsController } from '../../src/client/ui/settings/controller'
import type { SettingsTransport } from '../../src/client/data/transport'
import type {
  SettingsRecord,
  SettingsValue,
  SettingsWriteInput,
  SettingsWriteValue,
} from '../../src/shared/protocol'
import { DEFAULT_SETTINGS } from '../../src/shared/protocol'
import { t } from './fixtures'

afterEach(cleanup)

/** One settings record with the defaults and an overridden field. */
function record(overrides: Partial<SettingsRecord> = {}): SettingsRecord {
  return { ...DEFAULT_SETTINGS, ...overrides }
}

/** One deferred promise a test can settle explicitly. */
function deferred<T>(): { readonly promise: Promise<T>; readonly resolve: (value: T) => void; readonly reject: (reason: unknown) => void } {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

/** A fake settings transport; every test states the results it needs. */
function fakeTransport(overrides: Partial<SettingsTransport> = {}): SettingsTransport & {
  readonly reads: number
  readonly writes: SettingsWriteInput[]
} {
  const state = { reads: 0 }
  const writes: SettingsWriteInput[] = []
  return {
    get reads() { return state.reads },
    writes,
    async settingsRead() {
      state.reads += 1
      return { settings: record() }
    },
    async settingsWrite(input) {
      writes.push(input)
      return { status: 'written', settings: record({ version: input.expectedVersion + 1, ...input.patch }) } satisfies SettingsWriteValue
    },
    ...overrides,
  }
}

/** Create a controller over the fake transport. */
function controllerOf(transport: SettingsTransport): SettingsController {
  return createSettingsController({ transport })
}

/** Render the page with one controller. */
function renderPage(controller: SettingsController) {
  return render(<SettingsPage {...{ t, controller } as unknown as SettingsPageProps} />)
}

/** One switch by its accessible name. */
function switchNamed(name: string): HTMLButtonElement {
  return screen.getByRole('switch', { name }) as HTMLButtonElement
}

/** The words for one row's documented default and current value. */
function rowState(defaultOn: boolean, currentOn: boolean): string {
  return t('settings.row.state', {
    default: t(defaultOn ? 'settings.value.on' : 'settings.value.off'),
    value: t(currentOn ? 'settings.value.on' : 'settings.value.off'),
  })
}

describe('SettingsPage rows', () => {
  it('renders the title, intro and three question rows with defaults and current values', async () => {
    renderPage(controllerOf(fakeTransport()))
    expect(screen.getByRole('heading', { name: t('settings.page.title') })).toBeTruthy()
    expect(screen.getByText(t('settings.page.intro'))).toBeTruthy()
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })

    expect(screen.getAllByRole('switch').map(node => node.getAttribute('aria-label'))).toEqual([
      t('settings.modelNudge.title'),
      t('settings.proseCandidates.title'),
      t('settings.llmExtraction.title'),
    ])
    // The three rows are user questions, not deployment nouns.
    expect(t('settings.modelNudge.title')).toMatch(/^Let the agent ask me/)
    expect(t('settings.proseCandidates.title')).toMatch(/^Notice decisions in agent messages$/)
    expect(t('settings.llmExtraction.title')).toMatch(/^Use a model to improve suggestions$/)

    expect(switchNamed(t('settings.modelNudge.title')).getAttribute('aria-checked')).toBe('false')
    expect(switchNamed(t('settings.proseCandidates.title')).getAttribute('aria-checked')).toBe('true')
    // Model-assisted extraction is opt-in: off until the user enables it.
    expect(switchNamed(t('settings.llmExtraction.title')).getAttribute('aria-checked')).toBe('false')

    // Default and current value in words, per row.
    const nudgeRow = screen.getByRole('group', { name: t('settings.modelNudge.title') })
    const proseRow = screen.getByRole('group', { name: t('settings.proseCandidates.title') })
    const extractionRow = screen.getByRole('group', { name: t('settings.llmExtraction.title') })
    expect(within(nudgeRow).getByText(rowState(false, false))).toBeTruthy()
    expect(within(proseRow).getByText(rowState(true, true))).toBeTruthy()
    expect(within(extractionRow).getByText(rowState(false, false))).toBeTruthy()
    expect(screen.getByText(t('settings.modelNudge.desc'))).toBeTruthy()
    expect(screen.getByText(t('settings.proseCandidates.desc'))).toBeTruthy()
    expect(screen.getByText(t('settings.llmExtraction.desc'))).toBeTruthy()
  })

  it('states what leaves the machine on the extraction row and associates it with the row', async () => {
    renderPage(controllerOf(fakeTransport()))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })

    const egress = t('settings.llmExtraction.egress')
    expect(egress).toContain('What leaves this machine')
    expect(egress).toContain('off — nothing')
    expect(egress).toContain('last assistant message')
    expect(screen.getByText(egress)).toBeTruthy()

    const row = screen.getByRole('group', { name: t('settings.llmExtraction.title') })
    const describedBy = (row.getAttribute('aria-describedby') ?? '').split(' ')
    expect(describedBy).toContain('dsh-oi-settings-llmExtraction-egress')
    const note = document.getElementById('dsh-oi-settings-llmExtraction-egress')
    expect(note?.textContent).toBe(egress)
  })

  it('keeps the prose row honest about what a suggestion is and where it appears', async () => {
    renderPage(controllerOf(fakeTransport()))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    const copy = t('settings.proseCandidates.desc')
    expect(copy).toContain('suggested in Review')
    expect(copy).toContain('can miss some')
    expect(copy).toContain('never count as “Needs you” until you confirm')
    expect(screen.getByText(copy)).toBeTruthy()
  })
})

describe('SettingsPage deployment state', () => {
  it('disables the extraction switch with an honest reason when the deployment configures no model', async () => {
    const transport = fakeTransport({
      async settingsRead() {
        return { settings: record(), extractionAvailable: false } satisfies SettingsValue
      },
    })
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    expect(switchNamed(t('settings.llmExtraction.title'))).toHaveProperty('disabled', true)
    expect(screen.getByText(t('settings.llmExtraction.unavailable'))).toBeTruthy()
    expect(screen.getByText(t('settings.llmExtraction.unavailable')).textContent)
      .toBe('Not configured by this deployment.')
    // The other two rows stay operable: the deployment state is per preference.
    expect(switchNamed(t('settings.modelNudge.title'))).toHaveProperty('disabled', false)
    expect(switchNamed(t('settings.proseCandidates.title'))).toHaveProperty('disabled', false)
  })

  it('leaves the extraction switch operable when the deployment configures a model', async () => {
    const transport = fakeTransport({
      async settingsRead() {
        return { settings: record(), extractionAvailable: true } satisfies SettingsValue
      },
    })
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    expect(switchNamed(t('settings.llmExtraction.title'))).toHaveProperty('disabled', false)
    expect(screen.queryByText(t('settings.llmExtraction.unavailable'))).toBeNull()
  })

  it('makes no configuration claim when the Host does not report availability', async () => {
    // `extractionAvailable` absent is an old Host, not "not configured".
    renderPage(controllerOf(fakeTransport()))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    expect(screen.queryByText(t('settings.llmExtraction.unavailable'))).toBeNull()
    expect(switchNamed(t('settings.llmExtraction.title'))).toHaveProperty('disabled', false)
  })

  it('lets the user withdraw consent even when the deployment has no model configured', async () => {
    const transport = fakeTransport({
      async settingsRead() {
        return { settings: record({ version: 2, llmExtraction: true }), extractionAvailable: false }
      },
    })
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    const toggle = switchNamed(t('settings.llmExtraction.title'))
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(toggle).toHaveProperty('disabled', false)
    fireEvent.click(toggle)
    await waitFor(() => { expect(transport.writes).toEqual([{ expectedVersion: 2, patch: { llmExtraction: false } }]) })
  })
})

describe('SettingsPage writes', () => {
  it('writes the model-nudge toggle with the version it read, then shows Host truth', async () => {
    const transport = fakeTransport()
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(switchNamed(t('settings.modelNudge.title')).getAttribute('aria-checked')).toBe('false') })
    fireEvent.click(switchNamed(t('settings.modelNudge.title')))
    await waitFor(() => { expect(transport.writes).toEqual([{ expectedVersion: 0, patch: { modelNudge: true } }]) })
    await waitFor(() => { expect(switchNamed(t('settings.modelNudge.title')).getAttribute('aria-checked')).toBe('true') })
    expect(switchNamed(t('settings.proseCandidates.title')).getAttribute('aria-checked')).toBe('true')
  })

  it('writes the prose-candidate toggle off', async () => {
    const transport = fakeTransport()
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(switchNamed(t('settings.proseCandidates.title')).getAttribute('aria-checked')).toBe('true') })
    fireEvent.click(switchNamed(t('settings.proseCandidates.title')))
    await waitFor(() => { expect(transport.writes).toEqual([{ expectedVersion: 0, patch: { proseCandidates: false } }]) })
    await waitFor(() => { expect(switchNamed(t('settings.proseCandidates.title')).getAttribute('aria-checked')).toBe('false') })
  })

  it('writes the model-assisted extraction toggle on with the read version', async () => {
    const transport = fakeTransport()
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    fireEvent.click(switchNamed(t('settings.llmExtraction.title')))
    await waitFor(() => { expect(transport.writes).toEqual([{ expectedVersion: 0, patch: { llmExtraction: true } }]) })
    await waitFor(() => { expect(switchNamed(t('settings.llmExtraction.title')).getAttribute('aria-checked')).toBe('true') })
  })

  it('shows a saving state and disables only the changing row', async () => {
    const pending = deferred<SettingsWriteValue>()
    const transport = fakeTransport({ settingsWrite: async () => await pending.promise })
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    fireEvent.click(switchNamed(t('settings.modelNudge.title')))
    await waitFor(() => {
      expect(screen.getByText(t('settings.saving', { row: t('settings.modelNudge.title') }))).toBeTruthy()
    })
    expect(switchNamed(t('settings.modelNudge.title'))).toHaveProperty('disabled', true)
    // Only the changing row: the other preferences stay operable.
    expect(switchNamed(t('settings.proseCandidates.title'))).toHaveProperty('disabled', false)
    expect(switchNamed(t('settings.llmExtraction.title'))).toHaveProperty('disabled', false)
    pending.resolve({ status: 'written', settings: record({ version: 1, modelNudge: true }) })
    await waitFor(() => {
      expect(screen.queryByText(t('settings.saving', { row: t('settings.modelNudge.title') }))).toBeNull()
    })
    expect(switchNamed(t('settings.modelNudge.title'))).toHaveProperty('disabled', false)
  })

  it('names the row in the failed-write copy and leaves Host truth unchanged', async () => {
    const transport = fakeTransport({
      async settingsWrite() {
        throw new Error('refused')
      },
    })
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    fireEvent.click(switchNamed(t('settings.proseCandidates.title')))
    await waitFor(() => {
      expect(screen.getByText(t('settings.saveFailed', { row: t('settings.proseCandidates.title') }))).toBeTruthy()
    })
    expect(switchNamed(t('settings.proseCandidates.title')).getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByText(t('settings.saveFailed'))).toBeNull()
  })

  it('names the row in the conflict copy and adopts the Host values', async () => {
    const transport = fakeTransport({
      async settingsWrite() {
        return {
          status: 'conflict',
          settings: record({ version: 5, modelNudge: true, proseCandidates: false, llmExtraction: true }),
        } satisfies SettingsWriteValue
      },
    })
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    fireEvent.click(switchNamed(t('settings.modelNudge.title')))
    await waitFor(() => {
      expect(screen.getByText(t('settings.conflict', { row: t('settings.modelNudge.title') }))).toBeTruthy()
    })
    expect(switchNamed(t('settings.modelNudge.title')).getAttribute('aria-checked')).toBe('true')
    expect(switchNamed(t('settings.proseCandidates.title')).getAttribute('aria-checked')).toBe('false')
    expect(switchNamed(t('settings.llmExtraction.title')).getAttribute('aria-checked')).toBe('true')
  })
})

describe('SettingsPage freshness', () => {
  it('re-reads on every mount and shows the newer Host values', async () => {
    let version = 0
    let reads = 0
    const transport = fakeTransport({
      async settingsRead() {
        version += 1
        reads += 1
        return { settings: record({ version, modelNudge: version > 1 }) }
      },
    })
    const controller = controllerOf(transport)
    const first = renderPage(controller)
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    expect(switchNamed(t('settings.modelNudge.title')).getAttribute('aria-checked')).toBe('false')
    first.unmount()
    renderPage(controller)
    await waitFor(() => { expect(reads).toBe(2) })
    await waitFor(() => { expect(switchNamed(t('settings.modelNudge.title')).getAttribute('aria-checked')).toBe('true') })
  })

  it('shows an alert with Retry when the first load fails and invents no values', async () => {
    let reads = 0
    const transport = fakeTransport({
      async settingsRead() {
        reads += 1
        if (reads === 1) throw new Error('offline')
        return { settings: record({ version: 2 }) }
      },
    })
    renderPage(controllerOf(transport))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain(t('settings.loadFailed')) })
    expect(screen.queryAllByRole('switch')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: t('settings.retry') }))
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })
    expect(reads).toBe(2)
  })

  it('keeps the last-known values when a later read fails and names them as the last read', async () => {
    let fail = false
    const transport = fakeTransport({
      async settingsRead() {
        if (fail) throw new Error('offline')
        return { settings: record({ version: 3, modelNudge: true }) }
      },
    })
    const controller = controllerOf(transport)
    const view = renderPage(controller)
    await waitFor(() => { expect(screen.getAllByRole('switch')).toHaveLength(3) })

    fail = true
    view.unmount()
    // The remount re-reads and fails; the controller keeps the last record.
    renderPage(controller)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain(t('settings.loadFailed.stale')) })
    expect(screen.getAllByRole('switch')).toHaveLength(3)
    expect(switchNamed(t('settings.modelNudge.title')).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('button', { name: t('settings.retry') })).toBeTruthy()
  })
})
