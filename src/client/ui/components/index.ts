/**
 * Shared UI foundation: the one component set the page, card and panel consume.
 *
 * Phase 3 builds these render-only components so the surfaces cannot drift into
 * three different rows, details, answer forms and notices. They take props and
 * callbacks, never reach for `ctx` or the transport, and every user-visible
 * string flows through an injected translator plus the Phase 2 copy contract
 * (`src/client/data/copy-contract.ts`).
 *
 * No surface imports this barrel yet; Phase 4/5 migrate behind local flags.
 * The stylesheet is exported as strings and injected by the composition root
 * (or the preview harness) — components do not inject their own CSS.
 *
 * @module dsh-open-items/client/ui/components
 */

// Styles ---------------------------------------------------------------------
export { DETAIL_COMPONENT_STYLES } from './detail-styles'
export { QUEUE_COMPONENT_STYLES } from './queue-styles'

// Foundations ----------------------------------------------------------------
export {
  FIXTURE_NOW,
  RENDER_FIXTURES,
  fixtureId,
  fixtureOf,
  makeItem,
  queueFixture,
} from './fixtures'
export type { FixtureKey, RenderFixture } from './fixtures'
export { focusElement, focusIfRequested, nextRowId, restoreFocus } from './focus'
export type { FocusRow, FocusTarget } from './focus'
export { createQueueKeyboard, queueKeyActionOf, queueKeycaps } from './keyboard'
export type {
  KeyGesture,
  QueueKeyboard,
  QueueKeyboardActions,
  QueueKeyboardOptions,
  QueueKeyboardProbes,
} from './keyboard'
export { LiveStatus, useAnnouncer } from './announce'
export type { Announcer, LiveStatusProps, LiveStatusState } from './announce'

// Queue / data display -------------------------------------------------------
export { FilterBar } from './FilterBar'
export type { FilterBarProps, FilterBarValue, FilterOption } from './FilterBar'
export { GroupHeader } from './GroupHeader'
export type { GroupCountUnit, GroupHeaderKind, GroupHeaderProps } from './GroupHeader'
export { QueueHeader } from './QueueHeader'
export type { QueueHeaderProps } from './QueueHeader'
export { QueueRow } from './QueueRow'
export type { QueueRowProps, QueueRowVariant } from './QueueRow'
export { ReviewRow } from './ReviewRow'
export type { ReviewRowProps } from './ReviewRow'

// Detail / answer / feedback -------------------------------------------------
export { AnswerForm } from './AnswerForm'
export type { AnswerApprovalContext, AnswerFormProps } from './AnswerForm'
export { BulkBar } from './BulkBar'
export type { BulkBarCopy, BulkBarProps } from './BulkBar'
export { CandidateDecision } from './CandidateDecision'
export type { CandidateDecisionProps } from './CandidateDecision'
export { ItemDetail, DETAIL_WHY_KEY } from './ItemDetail'
export type { ItemDetailProps } from './ItemDetail'
export { OutcomeNotice } from './OutcomeNotice'
export type { OutcomeNoticeProps } from './OutcomeNotice'
export { ShortcutSheet, SHORTCUT_SHEET_ACTIONS } from './ShortcutSheet'
export type { ShortcutSheetProps } from './ShortcutSheet'
export { SNOOZE_HORIZONS, SnoozeMenu } from './SnoozeMenu'
export type { SnoozeHorizon, SnoozeMenuProps } from './SnoozeMenu'
export { StatePanel } from './StatePanel'
export type { StatePanelDiagnostics, StatePanelProps, StatePanelSection, StatePanelVariant } from './StatePanel'
