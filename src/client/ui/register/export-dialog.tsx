/**
 * The export dialog of History.
 *
 * One step, not a modal chain: format, the two inclusion options, the exact
 * preview of what will be written, and the deterministic note. The surface is
 * the shipped `Modal` (mask, focus trap, Escape, frame clearance) with the
 * shipped `SegmentedControl` for the exclusive format and `Checkbox` for the two
 * inclusion flags (S-03/S-09).
 *
 * The preview is counted from the same two populations the collector reads —
 * the active matches and the archive matches for the current filter — so it
 * cannot promise a number the file does not deliver. Formats do not change the
 * count: all three encode the same result set. Transcript excerpts are off for
 * CSV/HTML by default because those are sharing formats; JSONL defaults to the
 * full record, which is its purpose (PHASE-7 H3).
 *
 * It renders whatever the parent's download attempt reported — success names the
 * file and its size, failure says why — once, in one live region, because the
 * generators are byte-deterministic and a partial file must never be presented
 * as complete.
 *
 * @module dsh-open-items/client/ui/register/export-dialog
 */
import { useState, type ReactNode } from 'react'
import { Button, Checkbox, Modal, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'

import type { ExportFormat } from '../../../shared/export'
import type { RegisterDownloadResult } from '../../data/register-store'
import { exportPreviewOf } from '../../derive/register-view'
import { absoluteLabel, type PageTranslate } from '../../format'

/** The options the dialog collects; the parent adds the frozen header fields. */
export interface ExportDialogSelection {
  readonly format: ExportFormat
  readonly includeExcerpts: boolean
  readonly includeArchive: boolean
}

/** The populations the current filter offers for export, counted by the store. */
export interface ExportDialogPreview {
  /** Exportable records matching the filter in the active register. */
  readonly active: number
  /** Exportable records matching the filter in the archive. */
  readonly archived: number
  /** Answers still waiting on a session (never exportable until acknowledged). */
  readonly inFlight: number
}

/** Props of the export dialog. */
export interface ExportDialogProps {
  readonly t: PageTranslate
  /** Human description of the active filter. */
  readonly filterLabel: string
  /** True when the current period already selects archived records. */
  readonly archivePeriod: boolean
  /** Export time in epoch milliseconds; the file's only clock value. */
  readonly generatedAt: number
  /** A retention cap pruned older rows; the file will say so. */
  readonly earlierRecordsPruned: boolean
  /** Exact counts for the current filter, once the store has read them. */
  readonly preview?: ExportDialogPreview
  /** Why the preview could not be counted, when it could not. */
  readonly previewError?: string
  readonly busy: boolean
  readonly result?: RegisterDownloadResult
  readonly onCancel: () => void
  readonly onSubmit: (selection: ExportDialogSelection) => void
}

/** Format options in the dialog's order. */
const FORMATS: readonly ExportFormat[] = ['csv', 'jsonl', 'html']

/** Short tab label of one export format. */
function formatShortKey(format: ExportFormat): 'export.format.csv.short' | 'export.format.jsonl.short' | 'export.format.html.short' {
  return format === 'csv' ? 'export.format.csv.short' : format === 'jsonl' ? 'export.format.jsonl.short' : 'export.format.html.short'
}

/** One-line description of what one format contains. */
function formatDescriptionKey(format: ExportFormat): 'export.format.csv' | 'export.format.jsonl' | 'export.format.html' {
  return format === 'csv' ? 'export.format.csv' : format === 'jsonl' ? 'export.format.jsonl' : 'export.format.html'
}

/**
 * The format whose default is the full record: JSONL exists for tooling, so it
 * keeps transcript text unless the reader turns it off. CSV and HTML are
 * sharing formats and start without transcript text (privacy default, H3).
 * @param format - selected format.
 * @returns the default of the transcript-text option.
 */
export function defaultIncludeExcerpts(format: ExportFormat): boolean {
  return format === 'jsonl'
}

/** Human size of a byte count, in KB with one decimal below 10 KB. */
function sizeLabel(byteLength: number): string {
  const kilobytes = byteLength / 1024
  return kilobytes < 10 ? kilobytes.toFixed(1) : String(Math.round(kilobytes))
}

/**
 * Render the export dialog.
 * @param props - copy, counts and the submit/cancel seams.
 * @returns the dialog element.
 */
export function ExportDialog(props: ExportDialogProps): ReactNode {
  const { t, busy, result, preview, previewError } = props
  const [format, setFormat] = useState<ExportFormat>('html')
  const [excerptChoice, setExcerptChoice] = useState<boolean | undefined>(undefined)
  const [includeArchive, setIncludeArchive] = useState(props.archivePeriod)
  const includeExcerpts = excerptChoice ?? defaultIncludeExcerpts(format)
  const counts = exportPreviewOf(
    preview?.active ?? 0,
    preview?.archived ?? 0,
    preview?.inFlight ?? 0,
    includeArchive,
  )
  const nothingToExport = preview !== undefined && counts.included === 0
  const formatOptions = FORMATS.map(candidate => ({
    value: candidate,
    label: t(formatShortKey(candidate)),
  }))
  const submit = (): void => {
    props.onSubmit({ format, includeExcerpts, includeArchive })
  }
  const description = previewError !== undefined
    ? t('export.previewUnavailable')
    : preview === undefined
      ? t('export.counting')
      : t(counts.included === 1 ? 'export.summary.one' : 'export.summary.other', {
        count: counts.included,
        filter: props.filterLabel,
      })

  return (
    <Modal
      open
      onClose={props.onCancel}
      title={t('export.title')}
      closeLabel={t('export.cancel')}
      description={description}
      footer={(
        <>
          <Button size="sm" variant="outline" onClick={props.onCancel}>
            {result?.ok === true ? t('export.close') : t('export.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={busy || preview === undefined || nothingToExport}
            onClick={submit}
          >
            {busy ? t('export.busy') : t('export.submit', { format })}
          </Button>
        </>
      )}
    >
      <p className="dsh-oi-dialogLegend">{t('export.format')}</p>
      <SegmentedControl
        id="dsh-oi-export-format"
        value={format}
        options={formatOptions}
        onChange={setFormat}
        label={t('export.format')}
      />
      <p className="dsh-oi-dialogNote">{t(formatDescriptionKey(format))}</p>
      {preview !== undefined && (
        <>
          <p className="dsh-oi-dialogNote">
            {t(counts.included === 1 ? 'export.preview.line.one' : 'export.preview.line.other', {
              count: counts.included,
            })}
            {counts.archivedIncluded > 0 && ` ${t('export.preview.archivedIncluded', { count: counts.archivedIncluded })}`}
            {counts.archivedExcluded > 0 && ` ${t('export.preview.archivedExcluded', { count: counts.archivedExcluded })}`}
          </p>
          {nothingToExport && (
            <p className="dsh-oi-dialogNote" role="status">
              {t('export.preview.empty')}
            </p>
          )}
        </>
      )}
      <Checkbox
        checked={includeExcerpts}
        onChange={setExcerptChoice}
        label={t('export.includeExcerpts')}
        className="dsh-oi-dialogCheck"
      />
      <p className="dsh-oi-dialogNote">
        {includeExcerpts ? t('export.excerpts.included') : t('export.excerpts.excluded')}
      </p>
      <Checkbox
        checked={includeArchive}
        onChange={setIncludeArchive}
        label={t('export.includeArchive')}
        className="dsh-oi-dialogCheck"
      />
      <p className="dsh-oi-dialogNote">{t('export.includeArchive.note')}</p>
      {counts.inFlight > 0 && <p className="dsh-oi-dialogNote">{t('export.inFlightNote', { count: counts.inFlight })}</p>}
      {props.earlierRecordsPruned && <p className="dsh-oi-dialogNote">{t('export.prunedNote')}</p>}
      <p className="dsh-oi-dialogNote dsh-oi-dialogNote--deterministic">
        {t('export.deterministic', { time: absoluteLabel(props.generatedAt) })}
      </p>
      {props.previewError !== undefined && (
        <p className="dsh-oi-dialogResult dsh-oi-dialogResult--error" role="alert" title={props.previewError}>
          {t('export.previewFailed')}
        </p>
      )}
      {result !== undefined && (result.ok
        ? (
          <p className="dsh-oi-dialogResult dsh-oi-dialogResult--ok" role="status">
            {t('export.ok', { filename: result.filename, size: sizeLabel(result.byteLength) })}
          </p>
        )
        : (
          <p className="dsh-oi-dialogResult dsh-oi-dialogResult--error" role="alert">
            {t('export.error', { message: result.error })}
          </p>
        ))}
    </Modal>
  )
}
