/**
 * Prose-candidate read helpers shared by the row, the detail pane, the page and
 * the card.
 *
 * A prose candidate's provenance is already durable on the record — no new wire
 * field is needed: `detectedBy` carries `regex-gate` and the first history entry
 * carries the detector code (`prose-gate:decision-request`). These helpers name
 * that provenance once so every surface labels the same thing the same way.
 *
 * @module dsh-open-items/client/ui/candidate
 */
import type { OpenItemKind, OpenItemRecord } from '../../shared/schema'
import type { PageTranslate } from '../format'
import { sameProse, toPlainText } from './prose-text'

/** The detector code the prose gate stamps into `history[].detail`. */
const PROSE_DETECTOR = 'prose-gate:decision-request'

/** Detection sources that mean "the end-of-turn prose check inferred it". */
const PROSE_SOURCES: readonly string[] = ['regex-gate']

/**
 * Whether this record came from the end-of-turn prose check (or still carries
 * that provenance after promotion).
 * @param item - the durable record.
 * @returns true for a prose-gate artifact, candidate or promoted.
 */
export function isProseOrigin(item: Pick<OpenItemRecord, 'detectedBy' | 'history'>): boolean {
  return item.detectedBy.some(source => PROSE_SOURCES.includes(source))
    || item.history.some(entry => entry.detail?.startsWith('prose-gate:') === true)
}

/**
 * The detector code this record carries, for the provenance line.
 * @param item - the durable record.
 * @returns the code, or the gate's own constant when history was pruned.
 */
export function proseDetectorCodeOf(item: Pick<OpenItemRecord, 'detectedBy' | 'history'>): string | undefined {
  return item.history.find(entry => entry.detail?.startsWith('prose-gate:') === true)?.detail
    ?? (isProseOrigin(item) ? PROSE_DETECTOR : undefined)
}

/**
 * The projected title of one item: no block/emphasis markers.
 * @param item - the durable record.
 * @returns the display title.
 */
export function titleOf(item: Pick<OpenItemRecord, 'title'>): string {
  return toPlainText(item.title)
}

/**
 * The projected quote of one item, when it adds information the title does not.
 * A prose candidate's title is derived from its quote, so rendering both would
 * echo the same sentence (D3); this returns undefined in that case.
 * @param item - the durable record.
 * @returns the distinct display quote, or undefined.
 */
export function distinctQuoteOf(item: Pick<OpenItemRecord, 'title' | 'quote'>): string | undefined {
  const quote = item.quote === undefined ? '' : toPlainText(item.quote)
  if (quote === '') return undefined
  if (sameProse(item.title, item.quote)) return undefined
  return quote
}

/**
 * The choices the record carries, preferring the record-level array.
 * @param item - the durable record.
 * @returns the option labels (possibly empty).
 */
export function candidateOptionsOf(
  item: Pick<OpenItemRecord, 'options'> & { readonly reply: Pick<OpenItemRecord['reply'], 'options'> },
): readonly string[] {
  const options = item.options ?? item.reply.options ?? []
  return options.filter(option => toPlainText(option) !== '')
}

/**
 * The body lines a candidate pane should still show.
 *
 * A plan aggregate quotes its first pending item *and* lists it in the body,
 * and a prose candidate's title is derived from its own sentence; printing both
 * reads as the same claim twice. Lines that project to the quote or the title
 * are dropped, and everything that carries new information stays (the remaining
 * plan items, the fold's closing sentence).
 * @param item - the durable record.
 * @returns the body with the repeated lines removed.
 */
export function supplementalBodyOf(
  item: Pick<OpenItemRecord, 'title' | 'quote' | 'body'>,
): string {
  const kept = item.body.split('\n').filter((line) => {
    if (toPlainText(line) === '') return true
    return !sameProse(line, item.quote) && !sameProse(line, item.title)
  })
  return kept.join('\n').trim()
}

/**
 * The one sentence stating what is being asked of the reader right now.
 * @param t - namespace-bound translator.
 * @param kind - the kind the confirm would use.
 * @returns the localized context sentence.
 */
export function candidateContextText(t: PageTranslate, kind: OpenItemKind): string {
  if (kind === 'decision') return t('candidate.context.decision')
  if (kind === 'question') return t('candidate.context.question')
  return t('candidate.context.other')
}

/**
 * The two provenance lines of one inferred suggestion.
 *
 * Which check found it is durable data (`detectedBy` / the detector code), so
 * the pane states the prose check only for a prose artifact and a neutral
 * automatic check otherwise. Neither line is a claim the record cannot prove,
 * and the warning sentence is the same in both families.
 * @param t - namespace-bound translator.
 * @param item - the durable record.
 * @returns the gate line, then the honesty line.
 */
export function candidateProvenanceLines(
  t: PageTranslate,
  item: Pick<OpenItemRecord, 'detectedBy' | 'history' | 'source'>,
): readonly string[] {
  const gate = item.source.turn === undefined
    ? t('candidate.evidence.gate')
    : t('candidate.evidence.gateTurn', { turn: item.source.turn })
  return [gate, t(isProseOrigin(item) ? 'candidate.evidence.detail' : 'candidate.evidence.auto')]
}
