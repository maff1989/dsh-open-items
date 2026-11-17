/**
 * Presentation helpers of the Resolved register: the words a row and the
 * read-only detail render, derived from the structured record.
 *
 * The rules are intentionally split from the components so the copy is testable
 * without a DOM, and so the row and the detail can never phrase the same fact
 * differently: both call these functions.
 *
 * Design authority: UI.md §4.6 (row anatomy, source indicator) and §5.1
 * (resolved read-only detail); DESIGN §7.4.1 (verbatim payload) and §7.4.2
 * (acknowledgement honesty).
 *
 * @module dsh-open-items/client/ui/register/present
 */
import type { OpenItemRecord, Resolution } from '../../../shared/schema'
import type { RegisterNotice } from '../../data/register-store'
import { absoluteLabel, relativeLabel, type PageTranslate } from '../../format'
import {
  acknowledgementOf,
  decisionOf,
  detectorCodeOf,
  detectorFamilyOf,
  firstLineOf,
  registerTimestampOf,
  resolutionKindOf,
  sourceIndicatorOf,
  type DetectorFamily,
  type SourceIndicator,
} from '../../derive/register-view'

/** One-line decision summary of a row ("what was decided"). */
export function decisionHeadlineOf(t: PageTranslate, record: OpenItemRecord): string {
  const decision = decisionOf(record)
  switch (decision.kind) {
    case 'option':
      return decision.text
    case 'text':
      return `“${firstLineOf(decision.text)}”`
    case 'approval':
      return withNote(
        t,
        t(decision.outcome === 'allow-once' ? 'register.decision.allowedOnce' : 'register.decision.denied'),
        decision.note,
      )
    case 'task-action':
      return withNote(t, decision.action, decision.note)
    case 'dismiss':
      return withNote(t, t('register.decision.notAnItem'), decision.reason)
    case 'detector': {
      // The row's source word already says the closure was automatic, so the
      // headline states *why* it closed (the detector family). A candidate-tier
      // closure whose code has no named family still needs the not-reviewed
      // fact, which is the one case where the phrase must say it.
      const phrase = detectorPhraseOf(t, decision.code)
      return record.tier === 'candidate' && detectorFamilyOf(decision.code) === 'other'
        ? `${t('register.decision.notReviewed')} · ${phrase}`
        : phrase
    }
    case 'none':
      return '—'
  }
}

/** Append a note to a fixed decision phrase. */
function withNote(t: PageTranslate, text: string, note: string | undefined): string {
  return note === undefined ? text : t('register.decision.withNote', { text, note })
}

/** Full, verbatim decision text for the detail ("what you decided"). */
export function decisionBodyOf(t: PageTranslate, record: OpenItemRecord): string {
  const decision = decisionOf(record)
  switch (decision.kind) {
    case 'option':
    case 'text':
      return decision.text
    case 'approval':
      return withNote(
        t,
        t(decision.outcome === 'allow-once' ? 'register.decision.allowedOnce' : 'register.decision.denied'),
        decision.note,
      )
    case 'task-action':
      return withNote(t, decision.action, decision.note)
    case 'dismiss':
      return withNote(t, t('register.decision.notAnItem'), decision.reason)
    case 'detector':
      return record.tier === 'candidate'
        ? t('register.decision.closedAutomaticallyNotReviewed')
        : t('register.decision.closedAutomatically')
    case 'none':
      return '—'
  }
}

/** Source word of one row (the second, non-colour channel of the indicator). */
export function sourceWordOf(t: PageTranslate, indicator: SourceIndicator): string {
  switch (indicator) {
    case 'answered':
    case 'dismissed':
      return t('register.sourceWord.you')
    case 'in-flight':
      return t('register.sourceWord.inFlight')
    case 'automatic':
      return t('register.sourceWord.automatic')
  }
}

/** Source word of one record. */
export function sourceWordOfRecord(t: PageTranslate, record: OpenItemRecord): string {
  return sourceWordOf(t, sourceIndicatorOf(record))
}

/** Detector family phrase, e.g. `goal changed`; the raw code is shown beside it. */
export function detectorPhraseOf(t: PageTranslate, code: string | undefined): string {
  const family: DetectorFamily = detectorFamilyOf(code)
  switch (family) {
    case 'approval':
      return t('register.detector.approval')
    case 'goal':
      return t('register.detector.goal')
    case 'task':
      return t('register.detector.task')
    case 'question':
      return t('register.detector.question')
    case 'session':
      return t('register.detector.session')
    case 'cap':
      return t('register.detector.cap')
    case 'superseded':
      return t('register.detector.superseded')
    case 'duplicate':
      return t('register.detector.duplicate')
    case 'expired':
      return t('register.detector.expired')
    case 'other':
      return t('register.detector.other')
  }
}

/** The detector code shown beside the phrase (auditability, never hidden). */
export function detectorCodeLabel(record: OpenItemRecord): string | undefined {
  return detectorCodeOf(record)
}

/** "What happened next" phrase of one record (DESIGN §7.4.2). */
export function acknowledgementPhraseOf(t: PageTranslate, record: OpenItemRecord): string {
  const acknowledgement = acknowledgementOf(record)
  switch (acknowledgement.state) {
    case 'observed':
      return acknowledgement.evidence === undefined
        ? t('register.ack.observedPlain')
        : t('register.ack.observed', { evidence: t(`register.ack.evidence.${acknowledgement.evidence}`) })
    case 'pending':
      return t('register.ack.pending')
    case 'none':
      return t('register.ack.none')
    case 'not-applicable':
      return t('register.ack.na')
  }
}

/** Acknowledgement phrase with its time, when one was recorded. */
export function acknowledgementLineOf(t: PageTranslate, record: OpenItemRecord, now: number): string {
  const acknowledgement = acknowledgementOf(record)
  const phrase = acknowledgementPhraseOf(t, record)
  if (acknowledgement.at === undefined) return phrase
  return t('register.detail.ackedAt', {
    phrase,
    time: `${absoluteLabel(acknowledgement.at)} (${relativeLabel(t, acknowledgement.at, now)})`,
  })
}

/** Resolution time label of one row, with an absolute tooltip title. */
export function resolvedLabelOf(t: PageTranslate, record: OpenItemRecord, now: number): string {
  return relativeLabel(t, registerTimestampOf(record), now)
}

/** Absolute resolution time for `title`/`<time>` attributes. */
export function resolvedTitleOf(record: OpenItemRecord): string {
  return new Date(registerTimestampOf(record)).toISOString()
}

/** Localized label of one history resolution kind. */
export function historyKindLabelOf(t: PageTranslate, resolution: Resolution): string {
  switch (resolution.kind) {
    case 'answered':
      return t('register.history.answered')
    case 'dismissed':
      return t('register.history.dismissed')
    case 'superseded':
      return t('register.history.superseded')
    case 'detected-closed':
      return t('register.history.detectedClosed')
  }
}

/** Copy keys of the audit actions the Host records, so no raw action leaks. */
const HISTORY_ACTION_KEYS = {
  raised: 'register.history.action.raised',
  answered: 'register.history.action.answered',
  replied: 'register.history.action.replied',
  'reply-failed': 'register.history.action.replyFailed',
  dismissed: 'register.history.action.dismissed',
  promoted: 'register.history.action.promoted',
  reclassified: 'register.history.action.reclassified',
  suppressed: 'register.history.action.suppressed',
  acknowledged: 'register.history.action.acknowledged',
  reopened: 'register.history.action.reopened',
  snoozed: 'register.history.action.snoozed',
  'deleted-forever': 'register.history.action.deletedForever',
  delivery: 'register.history.action.delivery',
  'acknowledgement-none': 'register.history.action.noAcknowledgement',
  archived: 'register.history.action.archived',
  're-raise-suppressed': 'register.history.action.reRaiseSuppressed',
  're-raised': 'register.history.action.reRaised',
  resolved: 'register.history.action.resolved',
  woke: 'register.history.action.woke',
} as const

/**
 * Localized label of one audit action. An action this build does not know is
 * shown as its raw code: the audit trail stays readable and auditable, and the
 * surface never invents a meaning.
 * @param t - translator.
 * @param action - the recorded action string.
 * @returns the label to render.
 */
export function historyActionLabelOf(t: PageTranslate, action: string): string {
  const key = HISTORY_ACTION_KEYS[action as keyof typeof HISTORY_ACTION_KEYS]
  return key === undefined ? action : t(key)
}

/** One history row: earlier resolutions plus the recorded audit actions. */
export interface HistoryLine {
  readonly key: string
  readonly at: number
  readonly label: string
  readonly detail?: string
}

/**
 * The history disclosure content: earlier resolutions of the same item (the
 * register is append-only, DESIGN §7.4.3) followed by the audit trail.
 * @param t - translator.
 * @param record - one register record.
 * @param now - current epoch milliseconds.
 * @returns the lines to render, newest first is not required; callers show order.
 */
export function historyLinesOf(t: PageTranslate, record: OpenItemRecord, now: number): readonly HistoryLine[] {
  const lines: HistoryLine[] = []
  const earlier = record.resolutionLog ?? []
  earlier.forEach((resolution, index) => {
    lines.push({
      key: `resolution-${String(index)}`,
      at: resolution.at,
      label: t('register.history.entry', {
        kind: historyKindLabelOf(t, resolution),
        time: `${absoluteLabel(resolution.at)} (${relativeLabel(t, resolution.at, now)})`,
      }),
    })
  })
  for (const [index, entry] of record.history.entries()) {
    lines.push({
      key: `history-${String(index)}`,
      at: entry.at,
      label: t('register.history.entry', {
        kind: historyActionLabelOf(t, entry.action),
        time: `${absoluteLabel(entry.at)} (${relativeLabel(t, entry.at, now)})`,
      }),
      ...(entry.detail === undefined || entry.detail === '' ? {} : { detail: entry.detail }),
    })
  }
  return lines
}

/** Whether the item has any earlier cycle worth a History disclosure. */
export function hasHistory(record: OpenItemRecord): boolean {
  return record.reopenCount > 0
    || (record.resolutionLog?.length ?? 0) > 0
    || record.history.length > 1
}

/** Reopened-count sentence, or an empty string when it never happened. */
export function reopenedCountOf(t: PageTranslate, record: OpenItemRecord): string {
  if (record.reopenCount === 0) return ''
  return t(record.reopenCount === 1 ? 'register.history.reopenedCount.one' : 'register.history.reopenedCount.other', {
    count: record.reopenCount,
  })
}

/** Whether the record is closed but still has its transcript text (active register). */
export function isCompacted(record: OpenItemRecord): boolean {
  return record.retention.class === 'archived'
}

/** Resolution kind of one record, for the detail header word. */
export function outcomeWordOf(t: PageTranslate, record: OpenItemRecord): string {
  const kind = resolutionKindOf(record)
  switch (kind) {
    case 'answered':
      return t('register.outcome.acknowledged')
    case 'dismissed':
      return t('register.outcome.dismissed')
    case 'superseded':
      return t('register.outcome.superseded')
    case 'detected-closed':
      return t('register.decision.closedAutomatically')
    case undefined:
      return t('register.sourceWord.inFlight')
  }
}

/**
 * Localized copy of one store notice.
 *
 * Owned here so the tab-level status line and any surviving surface phrase a
 * reopened/deleted/exported outcome identically (H6: feedback lives where it
 * survives the row/detail unmounting).
 * @param t - namespace-bound translator.
 * @param notice - typed store notice.
 * @returns the sentence to render.
 */
export function noticeTextOf(t: PageTranslate, notice: RegisterNotice): string {
  if (notice.tone === 'ok') {
    if (notice.code === 'reopened') return t('register.detail.reopen.ok')
    if (notice.code === 'deleted') return t('register.detail.delete.ok')
    return t('export.ok', {
      filename: notice.filename ?? '',
      size: notice.byteLength === undefined ? '0' : String(Math.max(1, Math.round(notice.byteLength / 1024))),
    })
  }
  switch (notice.code) {
    case 'reopen-failed':
      return t('register.detail.reopen.error', { message: notice.message })
    case 'delete-failed':
      return t('register.detail.delete.error', { message: notice.message })
    case 'unavailable':
      return notice.message === 'delete-unavailable'
        ? t('register.detail.delete.unavailable')
        : t('register.detail.reopen.unavailable')
    case 'export-failed':
      return t('export.error', { message: notice.message })
  }
}
