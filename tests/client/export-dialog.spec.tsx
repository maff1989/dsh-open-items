// @vitest-environment jsdom
/**
 * The export dialog: the three formats, the two inclusion options, the exact
 * preview of what will be written, the per-format privacy defaults, the
 * deterministic note with the export time, and the single result announcement.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('./primitives-mock'))
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

import { ExportDialog, type ExportDialogProps } from '../../src/client/ui/register/export-dialog'
import { absoluteLabel } from '../../src/client/format'
import { NOW } from './register-fixtures'
import { t } from './fixtures'

afterEach(cleanup)

/** Render the dialog with spies. */
function renderDialog(overrides: Partial<ExportDialogProps> = {}): { onSubmit: ReturnType<typeof vi.fn>; onCancel: ReturnType<typeof vi.fn> } {
  const onSubmit = vi.fn()
  const onCancel = vi.fn()
  const props: ExportDialogProps = {
    t,
    filterLabel: '30 days · By you',
    archivePeriod: false,
    generatedAt: NOW,
    earlierRecordsPruned: false,
    preview: { active: 24, archived: 0, inFlight: 0 },
    busy: false,
    onCancel,
    onSubmit,
    ...overrides,
  }
  render(<ExportDialog {...props} />)
  return { onSubmit, onCancel }
}

/** The dialog region. */
function dialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Export History' })
}

/** The Export button of the footer. */
function exportButton(): HTMLButtonElement {
  return within(dialog()).getByRole('button', { name: /^Export \./u }) as HTMLButtonElement
}

describe('export dialog: content', () => {
  it('states the previewed count and the current filter in its accessible description', () => {
    renderDialog()
    expect(screen.getByText('24 records · filtered to: 30 days · By you')).toBeTruthy()
    expect(within(dialog()).getByText('This file will contain 24 records.')).toBeTruthy()
  })

  it('offers exactly the three formats with a description of what each contains', () => {
    renderDialog()
    expect(within(dialog()).getByRole('tablist', { name: 'Format' })).toBeTruthy()
    const tabs = within(dialog()).getAllByRole('tab')
    expect(tabs).toHaveLength(3)
    expect(within(dialog()).getByRole('tab', { name: 'CSV' })).toBeTruthy()
    expect(within(dialog()).getByRole('tab', { name: 'JSONL' })).toBeTruthy()
    expect(within(dialog()).getByRole('tab', { name: 'HTML' })).toBeTruthy()
    // HTML is the default: the human-readable snapshot is the common case.
    expect(within(dialog()).getByRole('tab', { name: 'HTML' }).getAttribute('aria-selected')).toBe('true')
    // The selected format's one-line description says what the file contains.
    expect(within(dialog()).getByText(/A self-contained page for reading and sharing/u)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'CSV' }))
    expect(within(dialog()).getByText(/One row per closure, with limited fields/u)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'JSONL' }))
    expect(within(dialog()).getByText(/One full record per line, for tooling/u)).toBeTruthy()
    // The old "re-importable" promise is gone: nothing can import these files.
    expect(document.body.textContent ?? '').not.toContain('re-importable')
  })

  it('defaults transcript text off for the sharing formats and on for JSONL', () => {
    renderDialog()
    const excerpts = (): HTMLInputElement =>
      screen.getByRole('checkbox', { name: /Include transcript text/u }) as HTMLInputElement
    // HTML default: off, and the dialog says so in words.
    expect(excerpts().checked).toBe(false)
    expect(within(dialog()).getByText('Transcript text is not included. The decision and provenance stay.')).toBeTruthy()
    // CSV stays off.
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'CSV' }))
    expect(excerpts().checked).toBe(false)
    // JSONL defaults to the full record.
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'JSONL' }))
    expect(excerpts().checked).toBe(true)
    expect(within(dialog()).getByText('Transcript text is included in the file.')).toBeTruthy()
    // An explicit choice survives a format change.
    fireEvent.click(excerpts())
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'HTML' }))
    expect(excerpts().checked).toBe(false)
  })

  it('defaults the archive option off unless the period already selects the archive', () => {
    renderDialog()
    expect((screen.getByRole('checkbox', { name: 'Include archived records' }) as HTMLInputElement).checked).toBe(false)
    cleanup()
    renderDialog({ archivePeriod: true, preview: { active: 0, archived: 7, inFlight: 0 } })
    expect((screen.getByRole('checkbox', { name: 'Include archived records' }) as HTMLInputElement).checked).toBe(true)
    expect(within(dialog()).getByText(/this deployment sets the archive length/u)).toBeTruthy()
    // No fixed 365-day claim anywhere.
    expect(document.body.textContent ?? '').not.toContain('365')
  })

  it('states the deterministic promise with the export time', () => {
    renderDialog()
    expect(within(dialog()).getByText(
      `Deterministic: the same records, options and export time (${absoluteLabel(NOW)}) produce an identical file.`,
    )).toBeTruthy()
  })

  it('previews the archive split so the file count matches the options', () => {
    renderDialog({ preview: { active: 20, archived: 4, inFlight: 0 } })
    expect(within(dialog()).getByText('This file will contain 20 records. (4 archived records are left out)')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include archived records' }))
    expect(within(dialog()).getByText('This file will contain 24 records. (4 from the archive)')).toBeTruthy()
  })

  it('warns that in-flight answers cannot be exported yet', () => {
    renderDialog({ preview: { active: 2, archived: 0, inFlight: 2 } })
    expect(within(dialog()).getByText(/2 waiting on the agent — not included until the session acknowledges them/u)).toBeTruthy()
  })

  it('warns when the retention cap pruned earlier records', () => {
    renderDialog({ earlierRecordsPruned: true })
    expect(within(dialog()).getByText(/Earlier records were pruned by the retention cap/u)).toBeTruthy()
  })

  it('disables Export when the options leave nothing to write', () => {
    renderDialog({ preview: { active: 0, archived: 3, inFlight: 0 } })
    expect(exportButton().disabled).toBe(true)
    expect(within(dialog()).getByText(/Nothing matches this filter with these options/u)).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include archived records' }))
    expect(exportButton().disabled).toBe(false)
  })

  it('waits for the preview before offering Export', () => {
    renderDialog({ preview: undefined })
    expect(within(dialog()).getByText('Counting what will be exported…')).toBeTruthy()
    expect(exportButton().disabled).toBe(true)
  })

  it('states a preview failure and keeps Export disabled rather than guessing', () => {
    renderDialog({ preview: undefined, previewError: 'transport' })
    expect(within(dialog()).getByRole('alert').textContent).toContain("Couldn't read the records for this filter")
    expect(exportButton().disabled).toBe(true)
  })
})

describe('export dialog: submit', () => {
  it('submits the chosen format and options', () => {
    const { onSubmit } = renderDialog()
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'JSONL' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include archived records' }))
    fireEvent.click(exportButton())
    expect(onSubmit).toHaveBeenCalledWith({ format: 'jsonl', includeExcerpts: true, includeArchive: true })
  })

  it('submits an explicitly unchecked transcript option', () => {
    const { onSubmit } = renderDialog()
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'JSONL' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Include transcript text/u }))
    fireEvent.click(exportButton())
    expect(onSubmit).toHaveBeenCalledWith({ format: 'jsonl', includeExcerpts: false, includeArchive: false })
  })

  it('names the button after the selected format', () => {
    renderDialog()
    expect(within(dialog()).getByRole('button', { name: 'Export .html' })).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('tab', { name: 'CSV' }))
    expect(within(dialog()).getByRole('button', { name: 'Export .csv' })).toBeTruthy()
  })

  it('disables the export while one is running', () => {
    renderDialog({ busy: true })
    const submit = within(dialog()).getByRole('button', { name: 'Exporting…' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
  })

  it('cancels and closes', () => {
    const { onCancel } = renderDialog()
    fireEvent.click(within(dialog()).getAllByRole('button', { name: 'Cancel' }).at(-1) as HTMLElement)
    expect(onCancel).toHaveBeenCalled()
    // Escape-to-close belongs to the shipped Modal, which the mock does not
    // emulate; the primitive's own suite owns that behaviour.
  })
})

describe('export dialog: result', () => {
  it('announces the saved file once, with Close as the exit', () => {
    const { onCancel } = renderDialog({ result: { ok: true, filename: 'open-items-abc.html', byteLength: 12_288 } })
    expect(within(dialog()).getAllByRole('status')).toHaveLength(1)
    expect(within(dialog()).getByRole('status').textContent).toContain('Saved open-items-abc.html (12 KB)')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('reports a failure with its reason and keeps Export available for a retry', () => {
    renderDialog({ result: { ok: false, error: 'download-unavailable' } })
    expect(within(dialog()).getByRole('alert').textContent).toContain('Export failed: download-unavailable')
    expect(within(dialog()).getByRole('button', { name: 'Export .html' })).toBeTruthy()
  })
})
