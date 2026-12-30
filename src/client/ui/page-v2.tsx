/**
 * The rebuilt Open items page (Phase 4): one urgency-first triage queue with
 * Needs you / Review / History as its sections, one filter band, one detail, and
 * a keyboard loop that survives every action.
 *
 * Data and view state come from the shipped injection contract (`InboxPageInjected`
 * from `./page-contract`): the app-scoped inbox store, the app-scoped page store, the
 * settle/dismiss/snooze seams, the candidate actions, the answer signal, the
 * flags and the diagnostics ring. The page never patches the read model: a
 * successful write is followed by the Host's re-read, a failed one keeps the row
 * and the reason, and every claim is the claim the seam actually returned.
 *
 * The page owns its own responsive frame (`PAGE_V2_STYLES`, container queries):
 * wide (>=880 px) is list + independently scrolling detail, medium (640–879 px)
 * expands the selected row in place, narrow (<640 px) pushes the detail over the
 * list while the section strip stays. The legacy page's small
 * attempt/outcome/auto-advance pieces are ported here deliberately rather than
 * imported, so the old module can be deleted without touching this one.
 *
 * Phase 6 adds three Review/deferral behaviours without a second list: sibling
 * suggestions collapse into one disclosure per session/turn/detector set (each
 * member still individually reviewable, group decisions reporting per item), the
 * Host's automatic-closure report becomes a Review-section notice with a History
 * link, and a deferred row states its wake time, its repeat count when the
 * record's history proves one, and its change/wake/undo paths.
 *
 * @module dsh-open-items/client/ui/page-v2
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  Button,
  Checkbox,
  IconChevronRightOutlineRegular,
  Pill,
  RiskConfirmation,
  SegmentedTabs,
  type SegmentedTab,
} from '@deepseek-ai/dsh-client-ui-primitives'

import type { InboxSort, OpenItemKind, OpenItemRecord, ReplyPayload } from '../../shared/schema'
import { isAuthoredApproval } from '../../shared/item-origin'
import { LIMITS } from '../../shared/protocol'
import type { CandidateFailure } from '../data/candidate-actions'
import type { AnswerOutcomeStatus } from '../data/answer-state'
import type { RegisterState } from '../data/register-store'
import { isWakeConfirmationRefusal, type AnswerPlan, type SettleController, type SettleResult } from '../data/settle'
import { EMPTY_ANSWER_SIGNAL_STATE } from '../data/answer-signal'
import {
  ALL_WORKSPACES,
  UNGROUPED_WORKSPACE,
  WAKE_NOW_DELAY_MS,
  isNewSinceView,
  sessionGroupKey,
  sortOf,
  workspaceGroupKey,
  type InboxTab,
} from '../data/page-store'
import { skewOf } from '../data/compat'
import {
  COUNT_KEYS,
  absoluteLabel,
  relativeLabel,
  sessionLabelOf,
  tCount,
  type PageTranslate,
} from '../format'
import { deriveInboxView, itemsForTab, type InboxView, type SessionGroupView, type WorkspaceGroupView } from '../derive/inbox-view'
import {
  groupQueue,
  queueReasonsOf,
  showingFactsOf,
  type CandidateSiblingGroup,
  type QueueGrouping,
  type ShowingFacts,
} from '../derive/queue'
import {
  actionText,
  claimText,
  keyboardHintText,
  newSinceChipText,
  sectionText,
  sortLabelText,
  sortText,
  stateText,
} from '../data/copy-contract'
import {
  AnswerForm,
  BulkBar,
  CandidateDecision,
  FilterBar,
  GroupHeader,
  ItemDetail,
  LiveStatus,
  OutcomeNotice,
  QueueHeader,
  QueueRow,
  ReviewBatchSheet,
  ReviewRow,
  SelectionToolbar,
  ShortcutSheet,
  SnoozeMenu,
  StatePanel,
  SNOOZE_HORIZONS,
  createQueueKeyboard,
  focusElement,
  nextRowId,
  useAnnouncer,
  type AnswerApprovalContext,
  type FilterBarValue,
  type FilterOption,
  type StatePanelDiagnostics,
  type StatePanelVariant,
} from './components'
import { answerNotices } from './answer/notices'
import {
  attemptOf,
  refusalTextOf,
  sendingAttempt,
  type AnswerAttempt,
} from './answer/feedback'
import { SuppressConfirm } from './answer/SuppressConfirm'
import {
  candidateOptionsOf,
  candidateProvenanceLines,
  isProseOrigin,
  supplementalBodyOf,
  titleOf,
} from './candidate'
import { KIND_META } from './kind'
import { toPlainText } from './prose-text'
import { NO_REGISTER_SNAPSHOT, NO_REGISTER_SUBSCRIBE } from './register/contract'
import { RegisterTab } from './register/register-tab'
import { ResolvedDetail } from './register/resolved-detail'
import type { InboxPageProps, ItemWriteResult, SnoozeOptions } from './page-contract'
import { runBulkWrites, type BulkPlan, type BulkRunResult, type BulkUndoResult } from './page-v2/bulk'
import {
  comparatorOf,
  flatQueueRows,
  flattenGroupRows,
  focusRow,
  frameOf,
  hasOpenOverlay,
  isEditableElement,
  orderedRows,
  scrollRowIntoView,
  severityLabelOf,
  tabOf,
  type SectionFrame,
} from './page-v2/model'
import {
  decayReasonKindOf,
  hiddenSiblingItemIdsOf,
  lastSnoozedAt,
  reviewNodesOf,
  siblingCollapseKeyOf,
  siblingContentIdOf,
  siblingKeysByItemIdOf,
  snoozeCountOf,
  type DecayReasonKind,
  type ReviewNode,
} from './page-v2/review'

/** How often the relative labels (and the snooze horizons' labels) re-render. */
const CLOCK_TICK_MS = 60_000

/**
 * Page-store key of the FYI disclosure.
 *
 * The store's collapsed set treats an absent key as expanded; FYI must start
 * collapsed (it is a low-priority group, not a section), so the page stores the
 * *expanded* state under this key. The set is opaque by design; the legacy page
 * kept FYI in component state and lost it on unmount.
 */
const FYI_EXPANDED_KEY = 'fyi:expanded'

/** Fallback plan when the controller is absent or does not report one. */
const WARNED_MESSAGE_PLAN: AnswerPlan = {
  track: 'message',
  settles: false,
  steers: false,
  requiresWakeConfirmation: true,
}

/** The fixed gloss a surface may show for one observed outcome. */
type OutcomeClaim =
  | { readonly claim: 'sending' | 'applied' | 'awaiting' | 'acknowledged' }
  | { readonly claim: 'sent' | 'recorded' | 'unknown'; readonly session: string }
  | { readonly claim: 'failed'; readonly reason: string }

/** The one inline outcome seat of the page. */
interface OutcomeState {
  readonly claim: OutcomeClaim
  readonly retry?: () => void
  readonly undo?: () => void
}

/** A send that would resume an idle Session and waits for the explicit confirm. */
interface PendingWake {
  readonly item: OpenItemRecord
  readonly payload: ReplyPayload
  readonly plan: AnswerPlan
  /** The refused attempt's idempotency key, reused by the confirmed retry. */
  readonly deliveryId?: string
}

/** A refused dismiss/snooze, kept beside the item with its Retry. */
interface WriteFailure {
  readonly message: string
  readonly retry: () => void
}

/** Aggregated result of one bulk pass; failures are never hidden by the count. */
interface BulkOutcomeState {
  readonly intent: 'dismiss' | 'snooze'
  readonly done: number
  readonly total: number
  readonly failures: readonly { readonly item: OpenItemRecord; readonly message: string }[]
  readonly undo?: () => Promise<BulkUndoResult>
}

/** One Review batch's honest result: landed, attempted, and per-row failures. */
interface BulkReviewOutcome {
  readonly intent: 'promote' | 'suppress'
  readonly confirmed: number
  readonly total: number
  readonly failures: readonly { readonly item: OpenItemRecord; readonly message: string }[]
}

/** The write intent one single-item feedback line names. */
type WriteIntent = 'dismiss' | 'snooze' | 'wake'

/** Empty subscription for a composition or test without the answer signal. */
function noAnswerSubscribe(): () => void {
  return () => undefined
}

/** Empty snapshot for a composition or test without the answer signal. */
function emptyAnswerSnapshot(): typeof EMPTY_ANSWER_SIGNAL_STATE {
  return EMPTY_ANSWER_SIGNAL_STATE
}

/** `aria-*` id of the one detail region an item owns. */
function detailIdOf(itemId: string): string {
  return `dsh-oi-v2-detail-${itemId}`
}

/** The one toast/notice sentence of a landed dismiss/snooze. */
function writeOutcomeText(t: PageTranslate, item: OpenItemRecord, intent: WriteIntent): string {
  const title = toPlainText(item.title)
  switch (intent) {
    case 'dismiss':
      return t('inbox.dismissed', { title })
    case 'wake':
      return t('inbox.wakeNow', { title })
    case 'snooze':
      return t('inbox.snoozed', { title })
  }
}

/** The claim one settle result supports; never upgraded beyond the result itself. */
function claimOfResult(t: PageTranslate, result: SettleResult, sessionTitle: string): OutcomeClaim {
  switch (result.kind) {
    case 'settled':
    case 'host-settled':
      return { claim: 'applied' }
    case 'sent':
      return { claim: 'sent', session: sessionTitle }
    case 'recorded':
      return { claim: 'recorded', session: sessionTitle }
    case 'unavailable':
    case 'not-applied':
      return { claim: 'failed', reason: refusalTextOf(t, result.reason) }
    case 'unrecorded':
      return { claim: 'failed', reason: t('answer.result.unrecorded') }
    case 'refused':
      return { claim: 'failed', reason: refusalTextOf(t, result.code) }
  }
}

/** The local diagnostics counter one settle result belongs to. */
function diagnosticsStatusOf(result: SettleResult): AnswerOutcomeStatus {
  switch (result.kind) {
    case 'settled':
    case 'host-settled':
      return 'applied'
    case 'sent':
      return 'sent'
    case 'recorded':
      return 'recorded'
    case 'refused':
      return result.code === 'conflict' ? 'conflict' : 'failed'
    case 'unavailable':
    case 'not-applied':
    case 'unrecorded':
      return 'failed'
  }
}

/**
 * The one fixed gloss of an observed claim (Phase 0 claim matrix).
 *
 * The inline notice and the transient toast render the same sentence for the
 * same fact; neither rephrases the other.
 * @param t - namespace-bound translator.
 * @param claim - the claim the seam actually returned.
 * @returns the contract's wording of that claim.
 */
function claimLineOf(t: PageTranslate, claim: OutcomeClaim): string {
  switch (claim.claim) {
    case 'sent':
    case 'recorded':
    case 'unknown':
      return claimText(t, claim.claim, { session: claim.session })
    case 'failed':
      return claimText(t, 'failed', { reason: claim.reason })
    case 'sending':
    case 'applied':
    case 'awaiting':
    case 'acknowledged':
      return claimText(t, claim.claim)
  }
}

/**
 * The correction a Review promote carries: the chosen kind, the possibly edited
 * title (empty edits fall back to the record's own), and the options the check
 * captured, so a promotion cannot silently drop a correction.
 */
function promotePatchOf(
  item: OpenItemRecord,
  kind: OpenItemKind,
  editedTitle?: string,
): { kind: OpenItemKind; title: string; options?: readonly string[] } {
  const options = candidateOptionsOf(item)
  const title = editedTitle === undefined || editedTitle.trim() === ''
    ? titleOf(item)
    : editedTitle.trim()
  return {
    kind,
    title,
    ...(options.length === 0 ? {} : { options }),
  }
}

/** Display name of one workspace facet, without its count. */
function facetDisplayName(t: PageTranslate, facet: InboxView['facets'][number]): string {
  const name = facet.ungrouped
    ? t('controls.workspace.ungrouped')
    : facet.title !== undefined && facet.title !== ''
      ? facet.title
      : facet.workspaceId ?? t('controls.workspace.ungrouped')
  return facet.removed ? `${name} (${t('controls.workspace.removed')})` : name
}

/** One workspace facet menu label, with its count. */
function facetLabel(t: PageTranslate, facet: InboxView['facets'][number]): string {
  return `${facetDisplayName(t, facet)} (${String(facet.count)})`
}

/** Heading copy of a workspace group. */
function workspaceHeading(t: PageTranslate, group: WorkspaceGroupView): string {
  const name = group.ungrouped
    ? t('controls.workspace.ungrouped')
    : group.title !== undefined && group.title !== ''
      ? group.title
      : group.workspaceId ?? t('controls.workspace.ungrouped')
  return group.removed ? `${name} (${t('controls.workspace.removed')})` : name
}

/** Heading copy of a session group. */
function sessionHeading(t: PageTranslate, group: SessionGroupView): string {
  return group.title !== undefined && group.title !== ''
    ? group.title
    : t('group.untitledSession')
}

/** "N of M" summary of one bulk pass, with partial failure named as such. */
function bulkSummaryOf(t: PageTranslate, result: BulkOutcomeState): string {
  if (result.failures.length === 0) {
    return result.intent === 'dismiss'
      ? t(result.done === 1 ? 'bulk.result.dismissed.one' : 'bulk.result.dismissed.other', { count: result.done })
      : t(result.done === 1 ? 'bulk.result.snoozed.one' : 'bulk.result.snoozed.other', { count: result.done })
  }
  return t('bulk.result.partial', {
    done: result.done,
    total: result.total,
    failed: result.failures.length,
  })
}

/** Counted copy of one sibling group's size. */
const REVIEW_GROUP_COUNT_KEYS = {
  one: 'review.group.suggestions.one',
  other: 'review.group.suggestions.other',
} as const

/** One group decision's per-item result; failures are never folded into a count. */
interface ReviewGroupOutcome {
  readonly intent: 'promote' | 'suppress'
  readonly done: number
  readonly total: number
  /** The members the decision covered, so a changed group hides a stale result. */
  readonly itemIds: readonly string[]
  readonly failures: readonly { readonly item: OpenItemRecord; readonly message: string }[]
  /** A seam-level refusal with no per-item attribution (defensive only). */
  readonly error?: string
}

/**
 * The heading of one sibling group: the shared title when every suggestion has
 * one, else the message/turn the check read.
 * @param t - namespace-bound translator.
 * @param group - the Phase 2 sibling group.
 * @returns the localized heading (never empty).
 */
function reviewGroupTitle(t: PageTranslate, group: CandidateSiblingGroup): string {
  const titles = new Set(
    group.items.map(item => toPlainText(item.title)).filter(title => title !== ''),
  )
  const only = [...titles][0]
  if (titles.size === 1 && only !== undefined) return only
  return group.turn === undefined
    ? t('review.group.title.message')
    : t('review.group.title.turn', { turn: group.turn })
}

/**
 * The one result sentence of a group decision. A partial pass names how many
 * stayed; a complete one states the landed count. It never claims more than the
 * per-item results support.
 * @param t - namespace-bound translator.
 * @param outcome - the group's per-item results.
 * @returns the localized result line.
 */
function reviewGroupResultText(t: PageTranslate, outcome: ReviewGroupOutcome): string {
  const { intent, done, total, failures } = outcome
  if (done === 0) return t('review.group.result.none')
  if (failures.length > 0) {
    return t('review.group.result.partial', { done, total, failed: failures.length })
  }
  if (intent === 'promote') {
    return t(done === 1 ? 'review.group.promoted.one' : 'review.group.promoted.other', { count: done })
  }
  return t(done === 1 ? 'review.group.suppressed.one' : 'review.group.suppressed.other', { count: done })
}

/**
 * The copy sentence of one decay reason family.
 * @param t - namespace-bound translator.
 * @param kind - the named family of the closure code.
 * @returns the localized reason.
 */
function decayReasonText(t: PageTranslate, kind: DecayReasonKind): string {
  switch (kind) {
    case 'superseded':
      return t('review.decay.reason.superseded')
    case 'cap':
      return t('review.decay.reason.cap')
    case 'duplicate':
      return t('review.decay.reason.duplicate')
    case 'expired':
      return t('review.decay.reason.expired')
    case 'other':
      return t('review.decay.reason.other')
  }
}

/**
 * Render the Phase 4 queue page.
 * @param props - slot standard props, copy and the injected stores/seams.
 * @returns the page element.
 */
export function QueuePageV2(props: InboxPageProps): ReactNode {
  const { t, page, refresh } = props
  const diagnosticsStore = props.diagnostics
  const inbox = props.useSnap(state => state)
  const viewState = useSyncExternalStore(page.subscribe, page.getSnapshot)
  const filters = viewState.filters
  const frame = frameOf(filters.tab)
  const sort = sortOf(filters)
  // D1: `none` is one flat Needs-you queue in the page's urgency order, not a
  // container. Review follows the same choice: when grouping is None it is one
  // flat urgency list like Needs you; only History keeps its register rendering.
  const flatQueue = (frame === 'needs-you' || frame === 'review') && filters.groupBy === 'none'
  const groupingAxis: 'session' | 'workspace' = filters.groupBy === 'workspace' ? 'workspace' : 'session'
  const sessionTitleOf = props.sessionTitle

  // ---- One app-scoped answer signal ---------------------------------------
  const answerSignal = props.answerSignal
  const answerState = useSyncExternalStore(
    answerSignal?.subscribe ?? noAnswerSubscribe,
    answerSignal?.getSnapshot ?? emptyAnswerSnapshot,
  )
  const seenAnswerState = useRef(answerState)
  useEffect(() => {
    if (seenAnswerState.current === answerState) return
    seenAnswerState.current = answerState
    refresh()
  }, [answerState, refresh])

  // ---- One 60-second clock ------------------------------------------------
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS)
    return () => clearInterval(timer)
  }, [])

  // ---- Snapshot and the shipped derivation --------------------------------
  const snapshot = inbox.snapshot
  const view = useMemo(
    () => deriveInboxView(snapshot, filters, sessionTitleOf),
    [snapshot, filters, sessionTitleOf],
  )
  const sectionPending = snapshot !== undefined
    && inbox.readKey !== undefined
    && inbox.readKey !== filters.tab

  // Captured once per mount: advancing the marker on open must not erase the
  // "new" marks the reader came to see (the legacy page's proven rule).
  const [visitMarker] = useState(() => props.lastVisit?.() ?? 0)
  const isNewRecord = useCallback(
    (item: OpenItemRecord): boolean => visitMarker > 0 && item.firstSeenAt >= visitMarker,
    [visitMarker],
  )
  const newSinceTotal = useMemo(() => {
    if (snapshot === undefined) return 0
    const local = visitMarker > 0
      ? itemsForTab(snapshot.items, 'needs-you').filter(item => item.firstSeenAt >= visitMarker).length
      : 0
    return Math.max(snapshot.counts.newSinceLastVisit, local)
  }, [snapshot, visitMarker])

  // ---- Local filter state the page store does not own ---------------------
  // The page store has no kind/urgency fields (Phase 2 is frozen), so the two
  // Facets FilterBar can express are page-local. Section, search, workspace,
  // session, sort and new-since stay in the app-scoped store, which is what makes
  // leaving for a Session and returning restore the view.
  const [kind, setKind] = useState<OpenItemKind | undefined>(undefined)
  const [severity, setSeverity] = useState<1 | undefined>(undefined)

  const baseItems = useMemo(
    () => view.items.filter(item => (kind === undefined || item.kind === kind)
      && (severity === undefined || item.severity === severity)),
    [view.items, kind, severity],
  )
  const fyiItems = useMemo(
    () => view.fyi.filter(item => (kind === undefined || item.kind === kind)
      && (severity === undefined || item.severity === severity)),
    [view.fyi, kind, severity],
  )
  const orderedItems = useMemo(() => orderedRows(baseItems, sort), [baseItems, sort])
  const orderedFyi = useMemo(() => orderedRows(fyiItems, sort), [fyiItems, sort])
  const grouping: QueueGrouping = useMemo(
    () => groupQueue(orderedItems, groupingAxis, {
      ...(snapshot === undefined ? {} : { snapshot }),
      ...(sessionTitleOf === undefined ? {} : { resolveSessionTitle: sessionTitleOf }),
      compare: comparatorOf(sort),
    }),
    [orderedItems, groupingAxis, snapshot, sessionTitleOf, sort],
  )
  const isOpen = useCallback(
    (key: string): boolean => !viewState.collapsed.has(key),
    [viewState.collapsed],
  )
  const fyiOpen = viewState.collapsed.has(FYI_EXPANDED_KEY)
  const flatRows = useMemo(() => flatQueueRows(orderedItems), [orderedItems])
  // R2: sibling collapse is a Review projection, never a filter. The page still
  // holds every item in `orderedItems` (so counts and bulk sets are unchanged);
  // a collapsed group only hides its members from the rendered/keyboard order.
  const reviewNodes = useMemo(
    () => (frame === 'review' ? reviewNodesOf(orderedItems) : []),
    [frame, orderedItems],
  )
  const hiddenSiblingIds = useMemo(
    () => (frame === 'review' ? hiddenSiblingItemIdsOf(reviewNodes, isOpen) : new Set<string>()),
    [frame, reviewNodes, isOpen],
  )
  const siblingKeysByItemId = useMemo(
    () => (frame === 'review' ? siblingKeysByItemIdOf(reviewNodes) : new Map<string, string>()),
    [frame, reviewNodes],
  )
  const visibleRows = useMemo(() => {
    const rows = flatQueue ? flatRows : flattenGroupRows(grouping, isOpen)
    return hiddenSiblingIds.size === 0
      ? rows
      : rows.filter(row => !hiddenSiblingIds.has(row.item.id))
  }, [flatQueue, flatRows, grouping, isOpen, hiddenSiblingIds])
  const allRows = useMemo(() => {
    const rows = flatQueue ? flatRows : flattenGroupRows(grouping, () => true)
    if (siblingKeysByItemId.size === 0) return rows
    // Auto-advance walks every row and opens a collapsed sibling group before
    // moving focus into it (the Session/workspace disclosure rule).
    return rows.map((row) => {
      const siblingKey = siblingKeysByItemId.get(row.item.id)
      return siblingKey === undefined
        ? row
        : { item: row.item, groupKeys: [...row.groupKeys, siblingKey] }
    })
  }, [flatQueue, flatRows, grouping, siblingKeysByItemId])
  const visibleIds = useMemo(
    () => [
      ...visibleRows.map(row => row.item.id),
      ...(fyiOpen ? orderedFyi.map(item => item.id) : []),
    ],
    [visibleRows, fyiOpen, orderedFyi],
  )
  const advanceRows = useMemo(
    () => [
      ...allRows.map(row => ({ id: row.item.id })),
      ...(fyiOpen ? orderedFyi.map(item => ({ id: item.id })) : []),
    ],
    [allRows, fyiOpen, orderedFyi],
  )

  // ---- Layout mode the CSS container cannot switch by itself ---------------
  // jsdom has no ResizeObserver, so tests keep the wide column path; a browser
  // gets the exact same thresholds the container query uses.
  const pageRef = useRef<HTMLDivElement | null>(null)
  const [layout, setLayout] = useState<'wide' | 'medium' | 'narrow'>('wide')
  useEffect(() => {
    const node = pageRef.current
    if (node === null || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0
      setLayout(width < 640 ? 'narrow' : width < 880 ? 'medium' : 'wide')
    })
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [])

  // ---- Selection and the state the page owns ------------------------------
  const [attempts, setAttempts] = useState<ReadonlyMap<string, AnswerAttempt>>(() => new Map())
  const [pendingWake, setPendingWake] = useState<PendingWake | null>(null)
  const [outcome, setOutcome] = useState<OutcomeState | undefined>(undefined)
  const [writeFailures, setWriteFailures] = useState<ReadonlyMap<string, WriteFailure>>(() => new Map())
  const [candidateBusy, setCandidateBusy] = useState<ReadonlySet<string>>(() => new Set())
  const [candidateFailures, setCandidateFailures] = useState<ReadonlyMap<string, CandidateFailure>>(() => new Map())
  const [candidateKinds, setCandidateKinds] = useState<ReadonlyMap<string, OpenItemKind>>(() => new Map())
  const [candidateTitles, setCandidateTitles] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [groupOutcomes, setGroupOutcomes] = useState<ReadonlyMap<string, ReviewGroupOutcome>>(() => new Map())
  const [groupBusy, setGroupBusy] = useState<ReadonlySet<string>>(() => new Set())
  const [suppressGroup, setSuppressGroup] = useState<CandidateSiblingGroup | undefined>(undefined)
  const [suppressGroupAck, setSuppressGroupAck] = useState(false)
  const [decayOpen, setDecayOpen] = useState(false)
  const [confirmSuppressId, setConfirmSuppressId] = useState<string | undefined>(undefined)
  const [submitSignal, setSubmitSignal] = useState(0)
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  const [shortcutOpen, setShortcutOpen] = useState(false)
  const [focusTarget, setFocusTarget] = useState<string | null>(null)
  const [cleared, setCleared] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkKinds, setBulkKinds] = useState<ReadonlyMap<string, OpenItemKind>>(() => new Map())
  const [bulkReviewOpen, setBulkReviewOpen] = useState(false)
  const [bulkSuppressOpen, setBulkSuppressOpen] = useState(false)
  const [bulkSuppressAck, setBulkSuppressAck] = useState(false)
  const [bulkReviewOutcome, setBulkReviewOutcome] = useState<BulkReviewOutcome | undefined>(undefined)
  const [bulkResult, setBulkResult] = useState<BulkOutcomeState | undefined>(undefined)
  const [bulkSnoozeOpen, setBulkSnoozeOpen] = useState(false)
  const [bulkStale, setBulkStale] = useState<number | undefined>(undefined)
  const bulkAnchorRef = useRef<string | undefined>(undefined)
  const bulkShiftRef = useRef(false)
  // One answer per item at a time, even if a second click lands before the
  // pending state has rendered (the form also disables itself).
  const answeringRef = useRef<Set<string>>(new Set())
  // One dismiss/snooze per item at a time: a double click must not race the
  // first write's CAS token and leave a failure for a row that already left.
  const writingRef = useRef<Set<string>>(new Set())
  // One bulk pass at a time.
  const bulkRunningRef = useRef(false)
  // One group decision per sibling group at a time.
  const groupRunningRef = useRef<Set<string>>(new Set())

  const announcer = useAnnouncer()

  const selectedItem = useMemo(
    () => view.items.find(item => item.id === viewState.selectedId)
      ?? view.fyi.find(item => item.id === viewState.selectedId)
      ?? snapshot?.items.find(item => item.id === viewState.selectedId),
    [view.items, view.fyi, snapshot, viewState.selectedId],
  )

  // Refs read by the keyboard and auto-advance callbacks; they always describe
  // the last committed render, never a stale closure from an earlier action.
  const visibleIdsRef = useRef<readonly string[]>(visibleIds)
  visibleIdsRef.current = visibleIds
  const advanceRowsRef = useRef(advanceRows)
  advanceRowsRef.current = advanceRows
  const allRowsRef = useRef(allRows)
  allRowsRef.current = allRows
  const selectedItemRef = useRef<OpenItemRecord | undefined>(selectedItem)
  selectedItemRef.current = selectedItem
  const frameRef = useRef<SectionFrame>(frame)
  frameRef.current = frame

  // ---- History (the reused register) --------------------------------------
  const registerUi = props.registerUi
  const registerState: RegisterState | undefined = useSyncExternalStore(
    registerUi?.store.subscribe ?? NO_REGISTER_SUBSCRIBE,
    registerUi?.store.getSnapshot ?? NO_REGISTER_SNAPSHOT,
  )
  const resolvedSelected = registerState === undefined
    ? undefined
    : [...registerState.items, ...registerState.inFlight].find(item => item.id === registerState.selectedId)
  const registerDetailHandlers = useMemo(() => {
    if (registerUi === undefined) return undefined
    const store = registerUi.store
    // The session chip belongs to the page/panel: History writes the scope
    // through the page so one chip means the same session everywhere (PHASE-7 H1).
    const scopeSession = (sessionId: string | undefined): void => {
      page.actions.setSession(sessionId)
      store.actions.setSessionScope(sessionId)
    }
    return {
      onBack: () => { store.actions.select(null) },
      onSessionFilter: scopeSession,
      onReopen: (itemId: string) => {
        void store.actions.reopen(itemId).then(() => {
          if (store.getSnapshot().notice?.tone === 'ok') refresh()
        })
      },
      onDelete: (itemId: string, expectedVersion: number) => store.actions.delete(itemId, expectedVersion),
      ...(sessionTitleOf === undefined ? {} : { sessionTitle: sessionTitleOf }),
    }
  }, [page, registerUi, refresh, sessionTitleOf])

  // ---- Effects: visit, section read, Host search/sort, restore ------------
  const opened = props.onOpened
  useEffect(() => {
    opened?.()
  }, [opened])

  const readTab = useRef<InboxTab>(filters.tab)
  useEffect(() => {
    if (readTab.current === filters.tab) return
    readTab.current = filters.tab
    refresh()
  }, [filters.tab, refresh])

  const wholePopulationSearch = props.flags?.isEnabled('search.sort') === true
    && inbox.hello?.capabilities?.canSearch === true
  const hostSort = props.flags?.isEnabled('search.sort') === true
    && inbox.hello?.capabilities?.canSort === true
  const lastQuery = useRef({ search: filters.search, sort })
  useEffect(() => {
    const previous = lastQuery.current
    lastQuery.current = { search: filters.search, sort }
    if (previous.search === filters.search && previous.sort === sort) return undefined
    const searchChanged = previous.search !== filters.search
    if (searchChanged ? !wholePopulationSearch : !hostSort) return undefined
    // A whole-population search is a Host read; debounce typing so one keystroke
    // is not one route round trip. The explicit sort needs no debounce.
    const timer = window.setTimeout(refresh, searchChanged ? 250 : 0)
    return () => { window.clearTimeout(timer) }
  }, [filters.search, sort, wholePopulationSearch, hostSort, refresh])

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const detailScrollRef = useRef<HTMLDivElement | null>(null)
  const restored = useRef(false)
  useLayoutEffect(() => {
    if (restored.current) return
    const node = scrollRef.current
    if (node === null) return
    restored.current = true
    node.scrollTop = viewState.scrollTop
  }, [viewState.scrollTop, sectionPending, frame, layout])

  const onScroll = useCallback((): void => {
    const node = scrollRef.current
    if (node !== null) page.actions.rememberScroll(node.scrollTop)
  }, [page])

  // A new selection starts its detail at the top: predictable regardless of how
  // far the previous item was read (wide and pushed layouts share this column).
  useEffect(() => {
    const node = detailScrollRef.current
    if (node !== null) node.scrollTop = 0
  }, [layout, resolvedSelected?.id, viewState.selectedId])

  // Clear a selection the current section no longer contains — but never a
  // handoff selection whose section read has not landed yet (the legacy rule).
  useEffect(() => {
    if (viewState.selectedId === null) return
    if (frame === 'history') return
    if (inbox.readKey !== filters.tab) return
    const contained = view.items.some(item => item.id === viewState.selectedId)
      || view.fyi.some(item => item.id === viewState.selectedId)
    if (contained) {
      if (cleared) setCleared(false)
      return
    }
    page.actions.select(null)
    setCleared(true)
  }, [cleared, filters.tab, frame, inbox.readKey, page, view.items, view.fyi, viewState.selectedId])

  // A section change drops the bulk selection with the selection itself.
  useEffect(() => {
    setBulkResult(undefined)
    setBulkReviewOutcome(undefined)
    setBulkKinds(new Map())
    setBulkReviewOpen(false)
    setBulkSuppressOpen(false)
    setBulkSuppressAck(false)
    setBulkStale(undefined)
    setBulkSnoozeOpen(false)
    // The inline seat belongs to the action that produced it; a section change
    // closes that context rather than showing an old claim over a new list.
    setOutcome(undefined)
    setCleared(false)
    // A group decision and its per-item result belong to the section that
    // showed them; the disclosure starts closed on a fresh section.
    setGroupOutcomes(new Map())
    setGroupBusy(new Set())
    setSuppressGroup(undefined)
    setSuppressGroupAck(false)
    setDecayOpen(false)
  }, [filters.tab])

  // Ticked rows describe rows the reader can still see; dropping the rest is
  // reported, never silent (the legacy stale-tick rule).
  useEffect(() => {
    if (page.getSnapshot().selection.size === 0) return
    const dropped = page.actions.pruneSelection(baseItems.map(item => item.id))
    if (dropped > 0) setBulkStale(dropped)
  }, [baseItems, page, viewState.selection])

  // A closed detail closes its snooze popup; a keyboard `S` reopens it.
  useEffect(() => {
    setSnoozeOpen(false)
  }, [viewState.selectedId])

  // One focus move per requested row, after the commit that rendered it.
  useEffect(() => {
    if (focusTarget === null) return
    const root = pageRef.current
    if (root !== null) {
      const focused = focusRow(root, focusTarget)
      // A pushed (narrow) detail has no list row to focus: land on the next
      // detail's first control (its Back button) so focus never stays on the
      // removed row and the loop still moves forward.
      if (!focused) {
        const detail = document.getElementById(detailIdOf(focusTarget))
        focusElement(detail?.querySelector<HTMLElement>('button') ?? detail)
      }
      scrollRowIntoView(root, focusTarget)
    }
    setFocusTarget(null)
  }, [focusTarget, viewState.selectedId, layout])

  // Announce a sort change once, so the active order is audible as well as
  // visible in the heading meta line.
  const lastSort = useRef<InboxSort>(sort)
  useEffect(() => {
    if (lastSort.current === sort) return
    lastSort.current = sort
    announcer.announce(`${sortLabelText(t)}: ${sortText(t, sort)}`)
  }, [announcer, sort, t])

  // The page/panel owns the session scope; carry it into History on arrival —
  // including a cleared scope — so the same chip means the same thing in every
  // section and a stale History scope cannot outlive it. `setSessionScope`
  // preserves a selection a handoff just made (PHASE-7 H1/H2).
  useEffect(() => {
    if (frame !== 'history' || registerUi === undefined) return
    if (registerUi.store.getSnapshot().filters.sessionId === filters.sessionId) return
    registerUi.store.actions.setSessionScope(filters.sessionId)
  }, [filters.sessionId, frame, registerUi])

  // ---- Triage finish: next row, focus, scroll ------------------------------
  const expandRowGroups = useCallback((itemId: string): void => {
    const collapsed = page.getSnapshot().collapsed
    const row = allRowsRef.current.find(candidate => candidate.item.id === itemId)
    if (row !== undefined) {
      for (const key of row.groupKeys) {
        if (collapsed.has(key)) page.actions.toggleCollapsed(key)
      }
      return
    }
    // The target is an FYI row: open its one disclosure.
    if (!collapsed.has(FYI_EXPANDED_KEY)) page.actions.toggleCollapsed(FYI_EXPANDED_KEY)
  }, [page])

  const advanceFrom = useCallback((itemId: string): void => {
    if (page.getSnapshot().selectedId !== itemId) return
    const next = nextRowId(advanceRowsRef.current, itemId)
    if (next === null) {
      page.actions.select(null)
      setCleared(true)
      return
    }
    expandRowGroups(next)
    page.actions.select(next)
    setFocusTarget(next)
  }, [expandRowGroups, page])

  // ---- Snooze / dismiss ----------------------------------------------------
  const performWrite = useCallback((
    item: OpenItemRecord,
    intent: WriteIntent,
    keepRow: boolean,
    action: () => Promise<ItemWriteResult>,
  ): void => {
    if (writingRef.current.has(item.id)) return
    writingRef.current.add(item.id)
    // The feedback seat belongs to the latest action only.
    setOutcome(undefined)
    setWriteFailures((previous) => {
      if (!previous.has(item.id)) return previous
      const next = new Map(previous)
      next.delete(item.id)
      return next
    })
    void action().then((result) => {
      // Only a resolved write marks the record version: a refusal leaves every
      // surface free to retry the same version.
      answerSignal?.publish(item.id, item.version)
      if (!keepRow) advanceFrom(item.id)
      const text = writeOutcomeText(t, item, intent)
      const undo = result.undo
      answerNotices.show({
        tone: 'ok',
        text,
        ...(undo === undefined
          ? {}
          : {
              action: {
                label: t('inbox.undo'),
                run: () => {
                  void undo().catch((error: unknown) => {
                    answerNotices.show({
                      tone: 'error',
                      text: t('write.failed', { reason: error instanceof Error ? error.message : String(error) }),
                    })
                  })
                },
              },
            }),
      })
      announcer.announce(text)
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      setWriteFailures(previous => new Map(previous).set(item.id, {
        message,
        retry: () => { performWrite(item, intent, keepRow, action) },
      }))
      // The row never left: selection stands and focus returns to it.
      setFocusTarget(item.id)
      announcer.announceFailure(t('write.failed', { reason: message }))
    }).finally(() => {
      writingRef.current.delete(item.id)
    })
  }, [advanceFrom, announcer, answerSignal, t])

  const dismissAndClean = useCallback((item: OpenItemRecord): void => {
    const dismissal = props.dismiss
    if (dismissal === undefined) return
    performWrite(item, 'dismiss', false, () => dismissal(item))
  }, [performWrite, props.dismiss])

  const snoozeAndClean = useCallback((
    item: OpenItemRecord,
    until: number,
    options?: SnoozeOptions,
  ): void => {
    const snooze = props.snooze
    if (snooze === undefined) return
    // A re-snooze of a deferral, or a wake, keeps the row in its section; a
    // snooze from an open section leaves it.
    const keepRow = item.state === 'snoozed' || options?.wakeNow === true
    const write = options === undefined ? snooze(item, until) : snooze(item, until, options)
    performWrite(item, options?.wakeNow === true ? 'wake' : 'snooze', keepRow, () => write)
  }, [performWrite, props.snooze])

  // ---- Answering -----------------------------------------------------------
  const settle: SettleController | undefined = props.settle

  const runAnswer = useCallback(async (
    item: OpenItemRecord,
    payload: ReplyPayload,
    options: { readonly confirmedWake?: boolean; readonly deliveryId?: string } = {},
  ): Promise<void> => {
    if (settle === undefined) return
    const plan = settle.planFor?.(item, payload) ?? WARNED_MESSAGE_PLAN
    const confirmedWake = options.confirmedWake === true
    if (!confirmedWake && plan.requiresWakeConfirmation) {
      setPendingWake({
        item,
        payload,
        plan,
        ...(options.deliveryId === undefined ? {} : { deliveryId: options.deliveryId }),
      })
      // Keep the warned item open; selecting an already-selected row toggles it.
      if (page.getSnapshot().selectedId !== item.id) page.actions.select(item.id)
      return
    }
    if (answeringRef.current.has(item.id)) return
    setPendingWake(null)
    const sessionTitle = sessionLabelOf(t, item, sessionTitleOf)
    const attemptInput = {
      itemId: item.id,
      plan,
      payload,
      confirmedWake,
      ...(options.deliveryId === undefined ? {} : { deliveryId: options.deliveryId }),
    }
    setAttempts(previous => new Map(previous).set(item.id, sendingAttempt(t, attemptInput)))
    // The pending intent is its own state, never a success claim: one inline
    // seat states "Sending…" while the write is in flight.
    setOutcome({ claim: { claim: 'sending' } })
    answeringRef.current.add(item.id)
    const result = await settle.answer(item, payload, {
      confirmedWake,
      ...(options.deliveryId === undefined ? {} : { deliveryId: options.deliveryId }),
    }).finally(() => {
      answeringRef.current.delete(item.id)
    })
    // The Host refused to wake an idle session without the explicit confirm:
    // nothing was sent or recorded, so present the same wake step instead of a
    // failure claim and retry with the refused attempt's idempotency key.
    if (isWakeConfirmationRefusal(result)) {
      setAttempts((previous) => {
        if (!previous.has(item.id)) return previous
        const next = new Map(previous)
        next.delete(item.id)
        return next
      })
      setOutcome(undefined)
      setPendingWake({
        item,
        payload,
        plan: WARNED_MESSAGE_PLAN,
        deliveryId: result.deliveryId,
      })
      if (page.getSnapshot().selectedId !== item.id) page.actions.select(item.id)
      return
    }
    // Local-only diagnostics: one counter per observed outcome, plus whether
    // this click carried the explicit wake confirmation. Nothing egresses.
    diagnosticsStore?.recordAnswer(diagnosticsStatusOf(result))
    if (confirmedWake) diagnosticsStore?.record('wake.confirmed')
    const attempt = attemptOf(t, { ...attemptInput, sessionTitle, result })
    setAttempts(previous => new Map(previous).set(item.id, attempt))
    const claim = claimOfResult(t, result, sessionTitle)
    const retry = attempt.retryable
      ? () => {
          void runAnswer(item, payload, {
            ...(attempt.deliveryId === undefined ? {} : { deliveryId: attempt.deliveryId }),
          })
        }
      : undefined
    setOutcome({
      claim,
      ...(retry === undefined ? {} : { retry }),
    })
    // A successful write marks the version every other mounted surface must
    // stop offering a control for; a refusal publishes nothing.
    if (attempt.status !== 'failed') answerSignal?.publish(item.id, item.version)
    // One toast, stating the contract's exact gloss of the same fact the inline
    // notice shows. The one follow-up is the retry (failed), never a second
    // claim or a send after a recorded outcome.
    const text = claimLineOf(t, claim)
    answerNotices.show({
      tone: claim.claim === 'failed' ? 'error' : claim.claim === 'recorded' ? 'notice' : 'ok',
      text,
      ...(retry === undefined ? {} : { action: { label: t('answer.retry'), run: retry } }),
    })
    if (attempt.status === 'failed') {
      announcer.announceFailure(text)
      setFocusTarget(item.id)
      return
    }
    const remaining = Math.max(advanceRowsRef.current.length - 1, 0)
    announcer.announce(remaining > 0
      ? `${text} ${t(remaining === 1 ? 'answer.left.one' : 'answer.left.other', { count: remaining })}`
      : text)
    advanceFrom(item.id)
    refresh()
  }, [advanceFrom, announcer, answerSignal, diagnosticsStore, page, refresh, sessionTitleOf, settle, t])

  const wakeAttempt = useCallback((): void => {
    if (pendingWake === null) return
    const pending = pendingWake
    setPendingWake(null)
    void runAnswer(pending.item, pending.payload, {
      confirmedWake: true,
      ...(pending.deliveryId === undefined ? {} : { deliveryId: pending.deliveryId }),
    })
  }, [pendingWake, runAnswer])

  const cancelWake = useCallback((): void => {
    setPendingWake(null)
  }, [])

  // ---- Review (candidate) writes ------------------------------------------
  const runCandidate = useCallback((
    item: OpenItemRecord,
    action: 'promote' | 'suppress',
  ): void => {
    const candidates = props.candidates
    if (candidates === undefined) return
    setOutcome(undefined)
    setCandidateFailures((previous) => {
      if (!previous.has(item.id)) return previous
      const next = new Map(previous)
      next.delete(item.id)
      return next
    })
    setCandidateBusy(previous => new Set(previous).add(item.id))
    const write = action === 'promote'
      ? candidates.promote(item, promotePatchOf(
        item,
        candidateKinds.get(item.id) ?? item.kind,
        candidateTitles.get(item.id),
      ))
      : candidates.suppress(item)
    void write.then((result) => {
      if (result.ok) {
        diagnosticsStore?.record(action === 'promote' ? 'review.promoted' : 'review.suppressed')
        setCandidateKinds((previous) => {
          if (!previous.has(item.id)) return previous
          const next = new Map(previous)
          next.delete(item.id)
          return next
        })
        setCandidateTitles((previous) => {
          if (!previous.has(item.id)) return previous
          const next = new Map(previous)
          next.delete(item.id)
          return next
        })
        advanceFrom(item.id)
        return
      }
      setCandidateFailures(previous => new Map(previous).set(item.id, {
        message: result.message,
        retry: action,
      }))
      setFocusTarget(item.id)
    }).finally(() => {
      setCandidateBusy((previous) => {
        if (!previous.has(item.id)) return previous
        const next = new Set(previous)
        next.delete(item.id)
        return next
      })
    })
  }, [advanceFrom, candidateKinds, candidateTitles, diagnosticsStore, props.candidates])

  // ---- Group decisions over one sibling set -------------------------------
  // R2: one decision can apply to a whole sibling set, but the result is always
  // per item. Successes are counted, refusals stay on their own rows with their
  // own reason, and nothing is reported as an aggregate success.
  const runCandidateGroup = useCallback((
    group: CandidateSiblingGroup,
    intent: 'promote' | 'suppress',
  ): void => {
    const candidates = props.candidates
    if (candidates === undefined) return
    if (groupRunningRef.current.has(group.key)) return
    groupRunningRef.current.add(group.key)
    const ids = group.items.map(item => item.id)
    const total = group.items.length
    const selectedId = page.getSnapshot().selectedId
    setOutcome(undefined)
    setCandidateFailures((previous) => {
      if (!ids.some(id => previous.has(id))) return previous
      const next = new Map(previous)
      for (const id of ids) next.delete(id)
      return next
    })
    setCandidateBusy(previous => new Set([...previous, ...ids]))
    setGroupBusy(previous => new Set(previous).add(group.key))
    setGroupOutcomes((previous) => {
      if (!previous.has(group.key)) return previous
      const next = new Map(previous)
      next.delete(group.key)
      return next
    })
    void (async () => {
      let done = 0
      let succeeded: string[] = []
      const failures: { item: OpenItemRecord; message: string }[] = []
      let errorMessage: string | undefined
      try {
        if (intent === 'promote') {
          // One re-read for the whole batch (Phase 2 `promoteMany`): N
          // confirmations must not mean N inbox reads.
          const result = await candidates.promoteMany(group.items.map(item => ({
            item,
            patch: promotePatchOf(
              item,
              candidateKinds.get(item.id) ?? item.kind,
              candidateTitles.get(item.id),
            ),
          })))
          done = result.confirmed
          // One counter per landed decision; a refused row is not a promotion.
          for (let index = 0; index < done; index += 1) diagnosticsStore?.record('review.promoted')
          const failedIds = new Set<string>()
          for (const failure of result.failures) {
            failedIds.add(failure.itemId)
            const item = group.items.find(entry => entry.id === failure.itemId)
            if (item !== undefined) failures.push({ item, message: failure.message })
          }
          succeeded = ids.filter(id => !failedIds.has(id))
          setCandidateFailures((previous) => {
            const next = new Map(previous)
            for (const failure of result.failures) {
              const item = group.items.find(entry => entry.id === failure.itemId)
              if (item === undefined) continue
              next.set(item.id, { message: failure.message, retry: 'promote' })
            }
            return next
          })
        } else {
          for (const item of group.items) {
            const result = await candidates.suppress(item)
            if (result.ok) {
              done += 1
              succeeded.push(item.id)
              diagnosticsStore?.record('review.suppressed')
            } else {
              failures.push({ item, message: result.message })
              setCandidateFailures(previous => new Map(previous).set(item.id, {
                message: result.message,
                retry: 'suppress',
              }))
            }
            setCandidateBusy((previous) => {
              if (!previous.has(item.id)) return previous
              const next = new Set(previous)
              next.delete(item.id)
              return next
            })
          }
        }
      } catch (error) {
        // A seam that rejects instead of reporting is named as a failed write;
        // no per-item success is claimed for the batch.
        errorMessage = error instanceof Error ? error.message : String(error)
        if (intent === 'promote') succeeded = []
      }
      // The group is free to run again even if reporting below is interrupted.
      groupRunningRef.current.delete(group.key)
      const outcome: ReviewGroupOutcome = {
        intent,
        done,
        total,
        itemIds: ids,
        failures,
        ...(errorMessage === undefined ? {} : { error: errorMessage }),
      }
      setGroupOutcomes(previous => new Map(previous).set(group.key, outcome))
      setGroupBusy((previous) => {
        if (!previous.has(group.key)) return previous
        const next = new Set(previous)
        next.delete(group.key)
        return next
      })
      setCandidateBusy((previous) => {
        if (!ids.some(id => previous.has(id))) return previous
        const next = new Set(previous)
        for (const id of ids) next.delete(id)
        return next
      })
      if (succeeded.length > 0) {
        setCandidateKinds((previous) => {
          if (!succeeded.some(id => previous.has(id))) return previous
          const next = new Map(previous)
          for (const id of succeeded) next.delete(id)
          return next
        })
      }
      // A refused row stays readable: open the group so its reason is visible
      // even when the reader had collapsed it.
      if (failures.length > 0 || errorMessage !== undefined) {
        const collapseKey = siblingCollapseKeyOf(group.key)
        if (page.getSnapshot().collapsed.has(collapseKey)) page.actions.toggleCollapsed(collapseKey)
      }
      const text = reviewGroupResultText(t, outcome)
      if (failures.length > 0 || errorMessage !== undefined) announcer.announceFailure(text)
      else announcer.announce(text)
      if (selectedId !== null && succeeded.includes(selectedId)) advanceFrom(selectedId)
    })()
  }, [advanceFrom, announcer, candidateKinds, diagnosticsStore, page, props.candidates, t])

  const suppressTarget = confirmSuppressId === undefined
    ? undefined
    : view.items.find(item => item.id === confirmSuppressId)
      ?? snapshot?.items.find(item => item.id === confirmSuppressId)

  // ---- Bulk triage ---------------------------------------------------------
  // The selection lives in the app-scoped page store, so it outlives the page
  // and the section change that clears it. The local state is only one batch's
  // transient data: busy, result, corrections and dialogs.
  const selection = viewState.selection
  const bulkAvailable = props.dismiss !== undefined || props.snooze !== undefined
  const selectionEnabled = (frame === 'needs-you' || frame === 'review')
    && !inbox.offline
    && !sectionPending
    && snapshot !== undefined
    && (frame === 'review' ? props.candidates !== undefined : bulkAvailable)
  const selectedItems = useMemo(
    () => baseItems.filter(item => selection.has(item.id)),
    [baseItems, selection],
  )
  const selectedCandidates = useMemo(
    () => selectedItems.filter(item => item.tier === 'candidate'),
    [selectedItems],
  )

  // The store clears the selection on a section change; say so rather than
  // losing the ticks silently. A Clear click also empties the set, so the
  // announcement is tied to the tab change, never to the count alone.
  const lastTabRef = useRef(filters.tab)
  const selectionCountRef = useRef(selection.size)
  useEffect(() => {
    const tabChanged = lastTabRef.current !== filters.tab
    const before = selectionCountRef.current
    lastTabRef.current = filters.tab
    selectionCountRef.current = selection.size
    if (!tabChanged || before <= 0 || selection.size > 0) return
    announcer.announce(t(before === 1 ? 'bulk.sectionCleared.one' : 'bulk.sectionCleared.other', { count: before }))
  }, [announcer, filters.tab, selection.size, t])
  useEffect(() => {
    if (!selectionEnabled && viewState.selection.size > 0) page.actions.clearSelection()
  }, [page, selectionEnabled, viewState.selection.size])

  const clearBulk = useCallback((): void => {
    page.actions.clearSelection()
    setBulkStale(undefined)
  }, [page])

  const toggleBulk = useCallback((itemId: string): void => {
    const shift = bulkShiftRef.current
    bulkShiftRef.current = false
    setBulkStale(undefined)
    const anchor = bulkAnchorRef.current
    if (shift && anchor !== undefined && anchor !== itemId) {
      const ids = baseItems.map(item => item.id)
      const from = ids.indexOf(anchor)
      const to = ids.indexOf(itemId)
      if (from !== -1 && to !== -1) {
        const [start, end] = from <= to ? [from, to] : [to, from]
        const next = new Set(page.getSnapshot().selection)
        const selected = next.has(itemId)
        for (let index = start; index <= end; index += 1) {
          const id = ids[index]
          if (id === undefined) continue
          if (selected) next.delete(id)
          else next.add(id)
        }
        page.actions.selectMany(next)
        return
      }
    }
    page.actions.toggleSelected(itemId)
    bulkAnchorRef.current = itemId
  }, [baseItems, page])

  const selectVisibleBulk = useCallback((): void => {
    setBulkStale(undefined)
    page.actions.selectMany(visibleRows.map(row => row.item.id))
  }, [page, visibleRows])

  const selectAllBulk = useCallback((): void => {
    setBulkStale(undefined)
    page.actions.selectMany(baseItems.map(item => item.id))
  }, [baseItems, page])

  const runBulkUndo = useCallback(async (undo: () => Promise<BulkUndoResult>): Promise<void> => {
    setBulkBusy(true)
    const result = await undo()
    setBulkBusy(false)
    refresh()
    if (result.failures.length === 0) {
      setBulkResult(undefined)
      const text = t(result.undone === 1 ? 'bulk.undo.done.one' : 'bulk.undo.done.other', { count: result.undone })
      answerNotices.show({ tone: 'ok', text })
      announcer.announce(text)
      return
    }
    const reason = result.failures[0]?.message ?? ''
    const text = t('bulk.undo.failed', { reason })
    setBulkResult(previous => previous === undefined
      ? undefined
      : {
          ...previous,
          failures: result.failures.map(failure => ({ item: failure.item, message: failure.message })),
          undo: undefined,
        })
    answerNotices.show({ tone: 'error', text })
    announcer.announceFailure(text)
  }, [announcer, refresh, t])

  const runBulk = useCallback(async (plan: BulkPlan): Promise<void> => {
    if (bulkRunningRef.current) return
    const dismiss = props.dismiss
    const snooze = props.snooze
    if (plan.intent === 'dismiss' ? dismiss === undefined : snooze === undefined) return
    bulkRunningRef.current = true
    const targets = selectedItems
    if (targets.length === 0) {
      // One pass at a time, always released: a selection that emptied between
      // the click and the write must not wedge every later batch.
      page.actions.clearSelection()
      bulkRunningRef.current = false
      return
    }
    setBulkBusy(true)
    setBulkResult(undefined)
    setBulkStale(undefined)
    setOutcome(undefined)
    let run: BulkRunResult
    try {
      run = await runBulkWrites(targets, plan, {
        ...(dismiss === undefined ? {} : { dismiss }),
        ...(snooze === undefined ? {} : { snooze }),
        unavailableReason: stateText(t, 'unavailable'),
        onWritten: item => answerSignal?.publish(item.id, item.version),
      })
    } finally {
      bulkRunningRef.current = false
    }
    setBulkBusy(false)
    const result: BulkOutcomeState = {
      intent: plan.intent,
      done: run.done.length,
      total: targets.length,
      failures: run.failures.map(failure => ({ item: failure.item, message: failure.message })),
      ...(run.done.some(success => success.undo !== undefined) ? { undo: run.undo } : {}),
    }
    setBulkResult(result)
    // Failed rows stay ticked so the sticky bar remains their honest retry path.
    page.actions.selectMany(result.failures.map(failure => failure.item.id))
    refresh()
    const text = bulkSummaryOf(t, result)
    answerNotices.show({
      tone: result.failures.length > 0 ? 'error' : 'ok',
      text,
      ...(result.undo === undefined
        ? {}
        : {
            action: {
              label: t('inbox.undo'),
              run: () => { void runBulkUndo(result.undo as () => Promise<BulkUndoResult>) },
            },
          }),
    })
    if (result.failures.length > 0) announcer.announceFailure(text)
    else announcer.announce(text)
  }, [announcer, answerSignal, page, props.dismiss, props.snooze, refresh, runBulkUndo, selectedItems, t])

  // ---- Review batch decisions ---------------------------------------------
  const openReviewBatch = useCallback((): void => {
    setBulkKinds(new Map(candidateKinds))
    setBulkReviewOpen(true)
  }, [candidateKinds])
  const openBulkSuppress = useCallback((): void => {
    setBulkSuppressAck(false)
    setBulkSuppressOpen(true)
  }, [])

  const runReviewBatch = useCallback(async (): Promise<void> => {
    const candidates = props.candidates
    if (candidates === undefined || selectedCandidates.length === 0) return
    setBulkBusy(true)
    setBulkReviewOpen(false)
    setOutcome(undefined)
    setBulkReviewOutcome(undefined)
    try {
      const targets = selectedCandidates.map(item => ({
        item,
        patch: promotePatchOf(
          item,
          bulkKinds.get(item.id) ?? candidateKinds.get(item.id) ?? item.kind,
          candidateTitles.get(item.id),
        ),
      }))
      const result = await candidates.promoteMany(targets)
      for (let index = 0; index < result.confirmed; index += 1) diagnosticsStore?.record('review.promoted')
      const failures = result.failures.flatMap((failure) => {
        const item = selectedCandidates.find(entry => entry.id === failure.itemId)
        return item === undefined ? [] : [{ item, message: failure.message }]
      })
      setCandidateFailures((previous) => {
        const next = new Map(previous)
        for (const failure of failures) next.set(failure.item.id, { message: failure.message, retry: 'promote' })
        return next
      })
      setCandidateKinds((previous) => {
        const next = new Map(previous)
        for (const item of selectedCandidates) {
          if (!failures.some(failure => failure.item.id === item.id)) next.delete(item.id)
        }
        return next
      })
      setCandidateTitles((previous) => {
        const next = new Map(previous)
        for (const item of selectedCandidates) {
          if (!failures.some(failure => failure.item.id === item.id)) next.delete(item.id)
        }
        return next
      })
      setBulkReviewOutcome({ intent: 'promote', confirmed: result.confirmed, total: targets.length, failures })
      page.actions.selectMany(failures.map(failure => failure.item.id))
      refresh()
      const text = result.failed === 0
        ? t(result.confirmed === 1 ? 'candidate.bulk.promoted.one' : 'candidate.bulk.promoted.other', { count: result.confirmed })
        : t('review.group.result.partial', { done: result.confirmed, total: targets.length, failed: result.failed })
      answerNotices.show({ tone: result.failed > 0 ? 'error' : 'ok', text })
      if (result.failed > 0) announcer.announceFailure(text)
      else announcer.announce(text)
    } finally {
      setBulkBusy(false)
    }
  }, [announcer, bulkKinds, candidateKinds, candidateTitles, diagnosticsStore, page, props.candidates, refresh, selectedCandidates, t])

  const runBulkSuppress = useCallback(async (): Promise<void> => {
    const candidates = props.candidates
    if (candidates === undefined || selectedCandidates.length === 0) return
    setBulkBusy(true)
    setBulkSuppressOpen(false)
    setOutcome(undefined)
    setBulkReviewOutcome(undefined)
    try {
      const result = await candidates.suppressMany(selectedCandidates)
      for (let index = 0; index < result.confirmed; index += 1) diagnosticsStore?.record('review.suppressed')
      const failures = result.failures.flatMap((failure) => {
        const item = selectedCandidates.find(entry => entry.id === failure.itemId)
        return item === undefined ? [] : [{ item, message: failure.message }]
      })
      setCandidateFailures((previous) => {
        const next = new Map(previous)
        for (const failure of failures) next.set(failure.item.id, { message: failure.message, retry: 'suppress' })
        return next
      })
      setBulkReviewOutcome({ intent: 'suppress', confirmed: result.confirmed, total: selectedCandidates.length, failures })
      page.actions.selectMany(failures.map(failure => failure.item.id))
      refresh()
      const text = result.failed === 0
        ? t(result.confirmed === 1 ? 'candidate.bulk.suppressed.one' : 'candidate.bulk.suppressed.other', { count: result.confirmed })
        : t('review.group.result.partial', { done: result.confirmed, total: selectedCandidates.length, failed: result.failed })
      answerNotices.show({ tone: result.failed > 0 ? 'error' : 'ok', text })
      if (result.failed > 0) announcer.announceFailure(text)
      else announcer.announce(text)
    } finally {
      setBulkBusy(false)
      setBulkSuppressAck(false)
    }
  }, [announcer, diagnosticsStore, page, props.candidates, refresh, selectedCandidates, t])

  // ---- Keyboard ------------------------------------------------------------
  const primaryLabel = props.shortcuts?.keys().send[0]
    ?? (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/u.test(navigator.platform) ? '⌘' : 'Ctrl')
  const primaryModifier: 'meta' | 'control' = primaryLabel === '⌘' ? 'meta' : 'control'

  const moveSelection = useCallback((delta: number): void => {
    if (frameRef.current === 'history') return
    const ids = visibleIdsRef.current
    if (ids.length === 0) return
    const current = page.getSnapshot().selectedId
    const index = current === null ? -1 : ids.indexOf(current)
    const nextIndex = index === -1 ? 0 : Math.min(Math.max(index + delta, 0), ids.length - 1)
    const nextId = ids[nextIndex]
    if (nextId === undefined) return
    if (nextId !== current) page.actions.select(nextId)
    setFocusTarget(nextId)
  }, [page])

  const selectCurrent = useCallback((): void => {
    if (frameRef.current === 'history') return
    const ids = visibleIdsRef.current
    const first = ids[0]
    if (first === undefined) return
    const current = page.getSnapshot().selectedId
    const target = current !== null && ids.includes(current) ? current : first
    if (target !== current) page.actions.select(target)
    setFocusTarget(target)
  }, [page])

  const clearSelection = useCallback((): void => {
    setBulkSnoozeOpen(false)
    setSnoozeOpen(false)
    // Esc closes the detail of whichever section owns it: History's selection
    // lives in the register store, never in the page store.
    if (frameRef.current === 'history') registerUi?.store.actions.select(null)
    else page.actions.select(null)
  }, [page, registerUi])

  const sendCurrent = useCallback((): void => {
    if (frameRef.current === 'history') return
    if (page.getSnapshot().selectedId === null) return
    setSubmitSignal(value => value + 1)
  }, [page])

  const snoozeCurrent = useCallback((): void => {
    if (frameRef.current === 'history') return
    const item = selectedItemRef.current
    if (item === undefined || item.tier === 'candidate' || inbox.offline) return
    if (page.getSnapshot().selectedId !== item.id) page.actions.select(item.id)
    // Open the horizons on the next tick so a just-mounted detail sees the
    // intent as new instead of popping open for an unrelated selection.
    window.setTimeout(() => { setSnoozeOpen(true) }, 0)
  }, [inbox.offline, page])

  const dismissCurrent = useCallback((): void => {
    if (frameRef.current === 'history') return
    const item = selectedItemRef.current
    if (item === undefined || item.tier === 'candidate' || inbox.offline) return
    dismissAndClean(item)
  }, [dismissAndClean, inbox.offline])

  const keyboardActions = useMemo(() => ({
    next: () => { moveSelection(1) },
    previous: () => { moveSelection(-1) },
    select: selectCurrent,
    clear: clearSelection,
    send: sendCurrent,
    snooze: snoozeCurrent,
    dismiss: dismissCurrent,
    sheet: () => { setShortcutOpen(previous => !previous) },
  }), [clearSelection, dismissCurrent, moveSelection, selectCurrent, sendCurrent, snoozeCurrent])

  const isModalOpen = useCallback((): boolean => (
    shortcutOpen
    || bulkSnoozeOpen
    || hasOpenOverlay()
  ), [bulkSnoozeOpen, shortcutOpen])

  const domKeyboard = useMemo(() => createQueueKeyboard({
    // The injected shortcuts service already classifies the seven fixed keys on
    // a real client; the helper then only owns `?`. Without that service (tests,
    // a catalog-less composition) it owns the whole map.
    actions: props.shortcuts === undefined ? keyboardActions : { sheet: keyboardActions.sheet },
    enabled: () => typeof document === 'undefined' || !document.hidden,
    isEditable: () => isEditableElement(typeof document === 'undefined' ? null : document.activeElement),
    isModalOpen,
    primary: primaryModifier,
  }), [isModalOpen, keyboardActions, primaryModifier, props.shortcuts])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const action = domKeyboard.handleKey(event)
      if (action !== null) event.preventDefault()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [domKeyboard])

  useEffect(() => {
    const shortcuts = props.shortcuts
    if (shortcuts === undefined) return undefined
    return shortcuts.bind({
      isEnabled: () => !document.hidden,
      onShortcut: (action) => {
        const run = keyboardActions[action]
        run()
      },
    })
  }, [keyboardActions, props.shortcuts])

  // ---- Facets, scope and filter band copy ---------------------------------
  const workspaceOptions: readonly FilterOption[] = useMemo(() => {
    const ungrouped = view.facets.find(facet => facet.ungrouped) ?? {
      key: UNGROUPED_WORKSPACE,
      workspaceId: undefined,
      title: undefined,
      removed: false,
      ungrouped: true,
      count: 0,
    }
    // FilterBar renders the "All workspaces" row itself; only the real facets
    // and the derived Ungrouped bucket are passed in (a duplicate `w:all` key
    // would make the menu's identity unstable).
    return [
      ...view.facets.filter(facet => !facet.ungrouped).map(facet => ({
        value: facet.key,
        label: facetLabel(t, facet),
      })),
      { value: UNGROUPED_WORKSPACE, label: facetLabel(t, ungrouped) },
    ]
  }, [view.facets, t])

  const sessionOptions: readonly FilterOption[] = useMemo(() => {
    const ids = new Set<string>()
    for (const item of [...view.items, ...view.fyi]) ids.add(item.source.sessionId)
    if (filters.sessionId !== undefined) ids.add(filters.sessionId)
    return [...ids].sort().map((sessionId) => {
      const title = snapshot?.sessions.find(row => row.sessionId === sessionId)?.title
        ?? [...view.items, ...view.fyi].find(item => item.source.sessionId === sessionId)?.source.sessionTitle
        ?? sessionTitleOf?.(sessionId)
      return { value: sessionId, label: title !== undefined && title.trim() !== '' ? title : sessionId }
    })
  }, [view.items, view.fyi, filters.sessionId, snapshot, sessionTitleOf])

  const sessionLabelOfId = useCallback((sessionId: string): string => {
    const title = snapshot?.sessions.find(row => row.sessionId === sessionId)?.title
      ?? snapshot?.items.find(item => item.source.sessionId === sessionId)?.source.sessionTitle
      ?? sessionTitleOf?.(sessionId)
    return title !== undefined && title.trim() !== '' ? title : sessionId
  }, [snapshot, sessionTitleOf])

  const scopeFacts: ShowingFacts = useMemo(() => {
    const facts = showingFactsOf(view, filters, snapshot)
    return {
      shown: baseItems.length,
      total: facts.total,
      filters: facts.filters,
      // The scope line can only name the four filters of the Phase 2 contract;
      // kind/severity are named by the `filters.extra` line below it. Claiming
      // "filtered by" with an empty list would render broken copy.
      narrowed: facts.narrowed,
    }
  }, [view, filters, snapshot, baseItems.length])

  const extraFilterText = useMemo(() => [
    ...(kind === undefined ? [] : [t('scope.filter.kind', { kind: t(KIND_META[kind].label) })]),
    ...(severity === undefined ? [] : [t('scope.filter.severity', { severity: severityLabelOf(t, severity) })]),
  ].join(' · '), [kind, severity, t])

  const handleFilterChange = useCallback((patch: Partial<FilterBarValue>): void => {
    if (patch.search !== undefined) page.actions.setSearch(patch.search)
    if (patch.workspace !== undefined) page.actions.setWorkspace(patch.workspace)
    if ('sessionId' in patch) page.actions.setSession(patch.sessionId)
    if ('kind' in patch) setKind(patch.kind)
    if ('severity' in patch) setSeverity(patch.severity)
  }, [page])

  const clearFilters = useCallback((): void => {
    page.actions.setSearch('')
    page.actions.setWorkspace(ALL_WORKSPACES)
    page.actions.setSession(undefined)
    page.actions.setNewSince(undefined)
    setKind(undefined)
    setSeverity(undefined)
  }, [page])

  const switchSection = useCallback((next: SectionFrame): void => {
    page.actions.setTab(tabOf(next))
  }, [page])

  /** The header Refresh: the inbox read, plus History's own read when it is open. */
  const refreshAll = useCallback((): void => {
    refresh()
    if (frameRef.current === 'history') void registerUi?.store.actions.refresh()
  }, [refresh, registerUi])

  const toggleSnoozed = useCallback((): void => {
    page.actions.setTab(filters.tab === 'snoozed' ? 'needs-you' : 'snoozed')
  }, [filters.tab, page])

  const toggleNewSince = useCallback((): void => {
    if (isNewSinceView(page.getSnapshot().filters)) page.actions.setNewSince(undefined)
    else if (visitMarker > 0) page.actions.setNewSince(visitMarker)
  }, [page, visitMarker])

  const selectRow = useCallback((itemId: string): void => {
    setCleared(false)
    page.actions.select(itemId)
  }, [page])

  const toggleFyi = useCallback((): void => {
    page.actions.toggleCollapsed(FYI_EXPANDED_KEY)
  }, [page])

  // ---- Detail rendering ----------------------------------------------------
  /**
   * The Review decision pane.
   *
   * The candidate's own words move into labelled sections: the body loses the
   * lines the quote and the title already state, and the pane carries the
   * source, the agent's choices, the corrections and the consequences. The
   * detail stays read-only — confirming and refusing are the candidate controls
   * — and the pair appears in the pane only in the pushed layout, where the row
   * that normally carries it is off screen.
   */
  const renderCandidateDetail = (item: OpenItemRecord, escape: 'close' | 'back' | 'none'): ReactNode => {
    const sessionTitle = sessionLabelOf(t, item, sessionTitleOf)
    // A prose candidate's body is the detector's boilerplate, not item content;
    // a plan aggregate's body repeats the quote as its first item.
    const paneItem = {
      ...item,
      body: isProseOrigin(item) ? '' : supplementalBodyOf(item),
      quote: undefined,
    }
    const failure = candidateFailures.get(item.id)
    return (
      <ItemDetail
        t={t}
        item={paneItem}
        now={now}
        sessionTitle={sessionTitle}
        readOnly
        {...(escape === 'close' ? { onClose: () => { page.actions.select(null) } } : {})}
        {...(escape === 'back' ? { onBack: () => { page.actions.select(null) } } : {})}
        decisionForm={(
          <CandidateDecision
            key={item.id}
            t={t}
            item={item}
            kind={candidateKinds.get(item.id) ?? item.kind}
            title={candidateTitles.get(item.id) ?? titleOf(item)}
            decisions={escape === 'back'}
            unavailable={props.candidates === undefined}
            pending={candidateBusy.has(item.id)}
            {...(failure === undefined ? {} : { failure })}
            onKindChange={(next) => {
              setCandidateKinds(previous => new Map(previous).set(item.id, next))
            }}
            onTitleChange={(next) => {
              setCandidateTitles(previous => new Map(previous).set(item.id, next))
            }}
            onTitleCancel={() => {
              setCandidateTitles((previous) => {
                if (!previous.has(item.id)) return previous
                const next = new Map(previous)
                next.delete(item.id)
                return next
              })
            }}
            onPromote={() => { runCandidate(item, 'promote') }}
            onSuppress={() => { setConfirmSuppressId(item.id) }}
            onRetry={(retry) => {
              if (retry === 'promote') runCandidate(item, 'promote')
              else setConfirmSuppressId(item.id)
            }}
            {...(props.openSession === undefined
              ? {}
              : { onOpenSession: () => { props.openSession?.(item.source.sessionId) } })}
          />
        )}
      />
    )
  }

  const renderLiveDetail = (item: OpenItemRecord, escape: 'close' | 'back' | 'none'): ReactNode => {
    if (item.tier === 'candidate') return renderCandidateDetail(item, escape)
    const sessionTitle = sessionLabelOf(t, item, sessionTitleOf)
    const isTask = item.kind === 'task'
    const attempt = attempts.get(item.id)
    const pending = attempt?.status === 'sending'
    const answeredHere = attempt?.status === 'done'
    const answeredElsewhere = answerSignal?.answeredElsewhere(item.id, item.version) === true
    // A record another surface already settled has no answer control at all
    // (Phase 0 invariant); the detail states the fact instead.
    const showAnswerForm = item.state === 'open' && !isTask && !answeredElsewhere
    const options = item.reply.options ?? item.options ?? []
    const representative: ReplyPayload = item.kind === 'approval'
      ? { type: 'approval', outcome: 'allow-once' }
      : options.length > 0
        ? { type: 'option', option: options[0] ?? '' }
        : { type: 'text', text: ' ' }
    const plan = settle?.planFor?.(item, representative) ?? WARNED_MESSAGE_PLAN
    const canAnswerRecord = settle !== undefined
      && item.state === 'open'
      && settle.canAnswer(item)
    const approvalReady = settle !== undefined && (settle.canDecideApproval?.(item) ?? true)
    const approval = item.kind === 'approval'
      ? {
          title: toPlainText(item.title),
          session: sessionTitle,
          ...(item.source.turn === undefined ? {} : { turn: item.source.turn }),
          authored: isAuthoredApproval(item),
        } satisfies AnswerApprovalContext
      : undefined
    const disabled = inbox.offline
      || pending
      || answeredHere
      || answeredElsewhere
      || (approval !== undefined ? !approvalReady : !canAnswerRecord)
    const disabledReason = inbox.offline
      ? t('detail.offline')
      : answeredElsewhere
        ? stateText(t, 'answeredElsewhere')
        : answeredHere
          ? stateText(t, 'answeredHere')
          : approval !== undefined
            ? (settle === undefined ? t('detail.pending') : t('row.action.approvalNeedsSession'))
            : t('detail.pending')
    const reasons = queueReasonsOf(item, {
      now,
      ...(visitMarker > 0 ? { watermark: visitMarker } : {}),
    })
    const writesLocked = inbox.offline || pending || answeredHere || answeredElsewhere
    const snoozeDisabled = writesLocked
    const writeFailure = writeFailures.get(item.id)
    const offlineWrite = inbox.offline && !showAnswerForm
    return (
      <>
        <ItemDetail
          t={t}
          item={item}
          now={now}
          sessionTitle={sessionTitle}
          reasons={reasons}
          {...(props.openSession === undefined ? {} : { onOpenSession: () => { props.openSession?.(item.source.sessionId) } })}
          {...(showAnswerForm
            ? {
                answerForm: (
                  <AnswerForm
                    t={t}
                    {...(options.length === 0 ? {} : { options })}
                    freeText={item.reply.freeText}
                    {...(approval === undefined ? {} : { approval })}
                    plan={plan}
                    pending={pending}
                    disabled={disabled}
                    disabledReason={disabledReason}
                    awaitingWake={pendingWake?.item.id === item.id}
                    sessionTitle={sessionTitle}
                    submitSignal={submitSignal}
                    onAnswer={(payload) => { void runAnswer(item, payload) }}
                    // The shipped approval dialog names the session and the cost
                    // of sending, so its explicit confirmation is the wake
                    // consent for this decision.
                    onAllow={() => {
                      void runAnswer(item, { type: 'approval', outcome: 'allow-once' }, { confirmedWake: true })
                    }}
                    onDeny={(note) => {
                      void runAnswer(item, {
                        type: 'approval',
                        outcome: 'deny',
                        ...(note === undefined ? {} : { note }),
                      }, { confirmedWake: true })
                    }}
                    onConfirmWake={wakeAttempt}
                    onCancelWake={cancelWake}
                  />
                ),
              }
            : {})}
          {...(props.snooze === undefined || writesLocked
            ? {}
            : {
                snoozeMenu: (
                  <SnoozeMenu
                    t={t}
                    open={snoozeOpen}
                    onOpenChange={setSnoozeOpen}
                    now={now}
                    {...(item.state === 'snoozed' && item.snoozedUntil !== undefined
                      ? { snoozedUntil: item.snoozedUntil }
                      : {})}
                    disabled={snoozeDisabled}
                    {...(snoozeDisabled ? { disabledReason: t('detail.offline') } : {})}
                    onSnooze={(until) => {
                      setSnoozeOpen(false)
                      snoozeAndClean(item, until)
                    }}
                    {...(item.state === 'snoozed'
                      ? {
                          onWakeNow: () => {
                            setSnoozeOpen(false)
                            snoozeAndClean(item, Date.now() + WAKE_NOW_DELAY_MS, { wakeNow: true })
                          },
                        }
                      : {})}
                  />
                ),
              })}
          {...(props.dismiss === undefined || writesLocked
            ? {}
            : { onDismiss: () => { dismissAndClean(item) } })}
          {...(escape === 'close' ? { onClose: () => { page.actions.select(null) } } : {})}
          {...(escape === 'back' ? { onBack: () => { page.actions.select(null) } } : {})}
        />
        {writeFailure !== undefined && (
          <p className="dsh-oi-v2writeFailure" role="alert">
            <span>{t('write.failed', { reason: writeFailure.message })}</span>
            <Button size="sm" variant="outline" onClick={writeFailure.retry}>{t('answer.retry')}</Button>
          </p>
        )}
        {answeredElsewhere && (
          <p className="dsh-oi-v2viewMeta" role="status">{stateText(t, 'answeredElsewhere')}</p>
        )}
        {offlineWrite && <p className="dsh-oi-v2viewMeta">{t('write.offline')}</p>}
      </>
    )
  }

  const renderEmptyDetail = (): ReactNode => {
    if (!cleared && frame === 'review') {
      return (
        <div className="dsh-oi-v2detailEmpty">
          <p className="dsh-oi-v2detailEmptyTitle">{t('review.pane.empty.title')}</p>
          <p className="dsh-oi-v2detailEmptyBody">{t('review.pane.empty.body')}</p>
        </div>
      )
    }
    return (
      <div className="dsh-oi-v2detailEmpty">
        <p className="dsh-oi-v2detailEmptyTitle">
          {cleared ? t('detail.handled.title') : t('detail.empty.title')}
        </p>
        <p className="dsh-oi-v2detailEmptyBody">
          {cleared ? t('detail.handled.body') : t('detail.empty.body')}
        </p>
      </div>
    )
  }

  const renderResolvedDetail = (): ReactNode => {
    if (resolvedSelected !== undefined && registerDetailHandlers !== undefined) {
      return (
        <ResolvedDetail
          record={resolvedSelected}
          t={t}
          now={now}
          busy={registerState?.busyId === resolvedSelected.id}
          {...registerDetailHandlers}
          detailId="dsh-oi-v2-register-detail"
          {...(props.openSession === undefined ? {} : { openSession: props.openSession })}
        />
      )
    }
    return (
      <div className="dsh-oi-v2detailEmpty">
        <p className="dsh-oi-v2detailEmptyTitle">{t('detail.empty.history.title')}</p>
        <p className="dsh-oi-v2detailEmptyBody">{t('detail.empty.history.body')}</p>
      </div>
    )
  }

  const renderDetailColumn = (): ReactNode => {
    if (frame === 'history') return renderResolvedDetail()
    if (selectedItem === undefined) return renderEmptyDetail()
    return (
      <div className="dsh-oi-v2detail" id={detailIdOf(selectedItem.id)}>
        {renderLiveDetail(selectedItem, layout === 'narrow' ? 'back' : 'none')}
      </div>
    )
  }

  // ---- Rows and groups -----------------------------------------------------
  /**
   * R5: the gentle repeated-snooze hint.
   *
   * It is rendered only when the record's own audit history proves more than one
   * deferral (`snoozed` entries), so the page never scolds a row it cannot
   * account for. The absolute time of the last deferral is the tooltip, not a
   * second claim.
   */
  const renderSnoozeHint = (item: OpenItemRecord): ReactNode => {
    if (item.state !== 'snoozed') return null
    const count = snoozeCountOf(item)
    if (count <= 1) return null
    const last = lastSnoozedAt(item)
    return (
      <p
        className="dsh-oi-v2snoozeHint"
        {...(last === undefined ? {} : { title: absoluteLabel(last) })}
      >
        {t('snooze.repeated', { count })}
      </p>
    )
  }

  const renderDefaultRow = (item: OpenItemRecord, selectable = true): ReactNode => {
    const checked = selection.has(item.id)
    const failure = writeFailures.get(item.id)
    const mediumExpandable = layout === 'medium' && item.id === viewState.selectedId
    return (
      <Fragment key={item.id}>
        <li
          className="dsh-oi-v2row"
          data-checked={checked ? 'true' : 'false'}
        >
          {selectionEnabled && selectable && (
            <span
              className="dsh-oi-v2rowCheck"
              onClickCapture={(event) => { bulkShiftRef.current = event.shiftKey }}
            >
              <Checkbox
                checked={checked}
                disabled={bulkBusy}
                label={t('bulk.select', { title: toPlainText(item.title) })}
                onChange={() => { toggleBulk(item.id) }}
              />
            </span>
          )}
          <div className="dsh-oi-v2rowBody">
            <QueueRow
              root="div"
              item={item}
              t={t}
              now={now}
              selected={item.id === viewState.selectedId}
              onSelect={selectRow}
              isNew={isNewRecord(item)}
              {...(mediumExpandable ? { expandableId: detailIdOf(item.id) } : {})}
              {...(sessionTitleOf === undefined ? {} : { sessionTitle: sessionTitleOf })}
            />
            {renderSnoozeHint(item)}
            {failure !== undefined && item.id !== viewState.selectedId && (
              <p className="dsh-oi-v2writeFailure" role="alert">
                <span>{t('write.failed', { reason: failure.message })}</span>
                <Button size="sm" variant="outline" onClick={failure.retry}>{t('answer.retry')}</Button>
              </p>
            )}
          </div>
        </li>
        {mediumExpandable && (
          <li className="dsh-oi-v2inlineDetail" id={detailIdOf(item.id)}>
            {renderLiveDetail(item, 'close')}
          </li>
        )}
      </Fragment>
    )
  }

  const renderReviewRow = (item: OpenItemRecord): ReactNode => {
    const mediumExpandable = layout === 'medium' && item.id === viewState.selectedId
    const checked = selection.has(item.id)
    return (
      <Fragment key={item.id}>
        <li className="dsh-oi-v2row" data-checked={checked ? 'true' : 'false'}>
          {selectionEnabled && (
            <span
              className="dsh-oi-v2rowCheck"
              onClickCapture={(event) => { bulkShiftRef.current = event.shiftKey }}
            >
              <Checkbox
                checked={checked}
                disabled={bulkBusy}
                label={t('bulk.select', { title: toPlainText(item.title) })}
                onChange={() => { toggleBulk(item.id) }}
              />
            </span>
          )}
          <div className="dsh-oi-v2rowBody">
            <ReviewRow
              root="div"
              item={item}
              t={t}
              now={now}
              selected={item.id === viewState.selectedId}
              onSelect={selectRow}
              kind={candidateKinds.get(item.id) ?? item.kind}
              onPromote={() => { runCandidate(item, 'promote') }}
              onSuppress={() => { setConfirmSuppressId(item.id) }}
              pending={candidateBusy.has(item.id)}
              unavailable={props.candidates === undefined}
              {...(candidateFailures.get(item.id) === undefined
                ? {}
                : { failure: candidateFailures.get(item.id) as CandidateFailure })}
              onRetry={(retry) => {
                if (retry === 'promote') runCandidate(item, 'promote')
                else setConfirmSuppressId(item.id)
              }}
              {...(mediumExpandable ? { expandableId: detailIdOf(item.id) } : {})}
              isNew={isNewRecord(item)}
              {...(sessionTitleOf === undefined ? {} : { sessionTitle: sessionTitleOf })}
            />
          </div>
        </li>
        {mediumExpandable && (
          <li className="dsh-oi-v2inlineDetail" id={detailIdOf(item.id)}>
            {renderLiveDetail(item, 'close')}
          </li>
        )}
      </Fragment>
    )
  }

  /**
   * R2: one collapsed row for a sibling set, expanded by default.
   *
   * The disclosure header states the count and why the set exists; the members
   * render as the same `ReviewRow` the flat list uses, each with its own kind
   * correction, pending state and failure. Group decisions exist for speed, but
   * the result under the header is per item: refused rows keep their reason and
   * their Retry, and a partial pass says how many stayed.
   */
  const renderReviewGroup = (group: CandidateSiblingGroup): ReactNode => {
    const collapseKey = siblingCollapseKeyOf(group.key)
    const open = isOpen(collapseKey)
    const contentId = siblingContentIdOf(group.key)
    const count = group.items.length
    const title = reviewGroupTitle(t, group)
    const provenance = group.items[0] === undefined
      ? []
      : candidateProvenanceLines(t, group.items[0])
    // A result is shown only for the exact set it covered: a row promoted
    // individually later must not leave an old "2 of 4" over a changed group.
    const recorded = groupOutcomes.get(group.key)
    const outcome = recorded !== undefined
      && recorded.itemIds.length === count
      && recorded.itemIds.every(id => group.items.some(item => item.id === id))
      ? recorded
      : undefined
    const busy = groupBusy.has(group.key)
      || group.items.some(item => candidateBusy.has(item.id))
    const unavailable = props.candidates === undefined
    return (
      <li
        className="dsh-oi-v2reviewGroup"
        key={collapseKey}
        data-open={open ? 'true' : 'false'}
        data-busy={busy ? 'true' : 'false'}
      >
        <div className="dsh-oi-v2reviewGroupHeader">
          <button
            type="button"
            className="dsh-oi-v2reviewGroupToggle"
            aria-expanded={open}
            aria-controls={contentId}
            onClick={() => { page.actions.toggleCollapsed(collapseKey) }}
          >
            <IconChevronRightOutlineRegular size={12} aria-hidden="true" />
            <span className="dsh-oi-v2reviewGroupTitle" dir="auto">{title}</span>
            <span className="dsh-oi-v2reviewGroupCount">
              {tCount(t, REVIEW_GROUP_COUNT_KEYS, count)}
            </span>
          </button>
          <div
            className="dsh-oi-v2reviewGroupActions"
            role="group"
            aria-label={t('review.group.actions.aria', { count })}
          >
            <Button
              size="sm"
              variant="primary"
              disabled={busy || unavailable}
              aria-busy={busy}
              onClick={() => { runCandidateGroup(group, 'promote') }}
            >
              {actionText(t, 'promote')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || unavailable}
              onClick={() => {
                setSuppressGroupAck(false)
                setSuppressGroup(group)
              }}
            >
              {actionText(t, 'suppress')}
            </Button>
          </div>
        </div>
        {provenance.map(line => (
          <p className="dsh-oi-v2reviewGroupWhy" key={line}>{line}</p>
        ))}
        {unavailable && <p className="dsh-oi-v2reviewGroupWhy">{t('candidate.unavailable')}</p>}
        {busy && outcome === undefined && (
          <p className="dsh-oi-v2reviewGroupPending">{t('candidate.action.pending')}</p>
        )}
        {outcome !== undefined && (
          <div className="dsh-oi-v2reviewGroupResult">
            <p className="dsh-oi-v2reviewGroupResultLine">{reviewGroupResultText(t, outcome)}</p>
            {outcome.failures.map(failure => (
              <p className="dsh-oi-v2reviewGroupFailure" key={failure.item.id}>
                {t('bulk.failure.line', {
                  title: toPlainText(failure.item.title),
                  reason: failure.message,
                })}
              </p>
            ))}
            {outcome.error !== undefined && (
              <p className="dsh-oi-v2reviewGroupFailure">
                {t('write.failed', { reason: outcome.error })}
              </p>
            )}
          </div>
        )}
        {/* Rendered but hidden while collapsed: `aria-controls` must always name
            a live element, and the members keep their own pending/failure state
            without teardown. Hidden rows leave the accessibility and keyboard
            orders (the visible-row projection filters them too). */}
        <ul className="dsh-oi-v2groupRows dsh-oi-v2reviewGroupRows" id={contentId} hidden={!open}>
          {group.items.map(item => renderReviewRow(item))}
        </ul>
      </li>
    )
  }

  /** Render one Review node: a sibling group header or a single review row. */
  const renderReviewNode = (node: ReviewNode): ReactNode => (
    node.kind === 'siblings'
      ? renderReviewGroup(node.group)
      : renderReviewRow(node.item)
  )

  const renderRow = (item: OpenItemRecord, mode: 'default' | 'review'): ReactNode => (
    mode === 'review' ? renderReviewRow(item) : renderDefaultRow(item)
  )

  const renderSessionGroup = (
    group: SessionGroupView,
    nested: boolean,
    mode: 'default' | 'review',
  ): ReactNode => {
    const key = sessionGroupKey(group.sessionId)
    const open = isOpen(key)
    const title = sessionHeading(t, group)
    return (
      <section
        className="dsh-oi-v2group"
        key={key}
        data-nested={nested ? 'true' : undefined}
        aria-label={title}
      >
        <GroupHeader
          t={t}
          kind="session"
          label={title}
          count={group.items.length}
          updatedAt={group.updatedAt}
          now={now}
          open={open}
          onToggle={() => { page.actions.toggleCollapsed(key) }}
          {...(props.openSession === undefined
            ? {}
            : { sessionId: group.sessionId, onOpenSession: props.openSession })}
        />
        {open && (
          <ul className="dsh-oi-v2groupRows" aria-label={title}>
            {mode === 'review'
              // R2: a sibling set collapses inside its own Session group; the
              // Session heading still states the exact row count above.
              ? reviewNodesOf(group.items).map(node => renderReviewNode(node))
              : group.items.map(item => renderRow(item, mode))}
          </ul>
        )}
      </section>
    )
  }

  const renderWorkspaceGroup = (group: WorkspaceGroupView, mode: 'default' | 'review'): ReactNode => {
    const key = workspaceGroupKey(group.key)
    const open = isOpen(key)
    const title = workspaceHeading(t, group)
    return (
      <section className="dsh-oi-v2group" key={key} aria-label={title}>
        <GroupHeader
          t={t}
          kind="workspace"
          label={title}
          count={group.itemCount}
          sessionCount={group.sessionCount}
          updatedAt={group.updatedAt}
          now={now}
          open={open}
          onToggle={() => { page.actions.toggleCollapsed(key) }}
        />
        {open && (
          <div className="dsh-oi-v2groupRows">
            {group.sessions.map(session => renderSessionGroup({
              ...session,
              workspaceKey: group.key,
              workspaceTitle: group.title,
            }, true, mode))}
          </div>
        )}
      </section>
    )
  }

  const renderGroups = (mode: 'default' | 'review'): ReactNode => {
    if (grouping.by === 'session') {
      return grouping.groups.map(group => renderSessionGroup(group, false, mode))
    }
    return grouping.groups.map(group => renderWorkspaceGroup(group, mode))
  }

  /**
   * The D1 flat queue (`groupBy: 'none'`): one list in the page's urgency order,
   * for Needs you and for Review alike.
   *
   * No Session/workspace disclosure headers, so nothing can hide a row or
   * reorder it behind a group's recency; Review still collapses its sibling sets
   * in place. The list reuses the grouped rows' container style so row rhythm
   * and keyboard/scroll behaviour stay identical.
   */
  const renderFlatQueue = (mode: 'default' | 'review'): ReactNode => {
    const label = sectionText(t, mode === 'review' ? 'review' : 'needsYou')
    return (
      <ul className="dsh-oi-v2groupRows" aria-label={label}>
        {mode === 'review'
          // One flat urgency list across Sessions, with sibling sets collapsed
          // in place (never across Sessions: the group key carries the Session).
          ? reviewNodes.map(node => renderReviewNode(node))
          : orderedItems.map(item => renderRow(item, mode))}
      </ul>
    )
  }

  const renderFyi = (): ReactNode => {
    if (frame !== 'needs-you' || orderedFyi.length === 0) return null
    const title = t('severity.fyi')
    const ariaLabel = t(orderedFyi.length === 1 ? 'fyi.title.one' : 'fyi.title.other', { count: orderedFyi.length })
    return (
      <section className="dsh-oi-v2group" aria-label={ariaLabel}>
        <GroupHeader
          t={t}
          kind="section"
          label={title}
          count={orderedFyi.length}
          now={now}
          open={fyiOpen}
          onToggle={toggleFyi}
        />
        {fyiOpen && (
          <ul className="dsh-oi-v2groupRows" aria-label={ariaLabel}>
            {orderedFyi.map(item => renderDefaultRow(item, false))}
          </ul>
        )}
      </section>
    )
  }

  // ---- Bulk bar and result seat -------------------------------------------
  const renderBulk = (): ReactNode => (
    <>
      {bulkStale !== undefined && bulkStale > 0 && (
        <p className="dsh-oi-v2bulkResultLine" role="status">
          {t(bulkStale === 1 ? 'bulk.stale.one' : 'bulk.stale.other', { count: bulkStale })}
        </p>
      )}
      {selectionEnabled && selection.size > 0 && (
        <BulkBar
          t={t}
          label={t('bulk.aria')}
          pending={bulkBusy}
          onClear={clearBulk}
          verbs={frame === 'review'
            ? (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={bulkBusy || selectedCandidates.length === 0}
                  onClick={openReviewBatch}
                >
                  {t(selectedCandidates.length === 1 ? 'candidate.bulk.confirm.one' : 'candidate.bulk.confirm.other', {
                    count: selectedCandidates.length,
                  })}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkBusy || selectedCandidates.length === 0}
                  onClick={openBulkSuppress}
                >
                  {t('candidate.action.suppress')}
                </Button>
              </>
            )
            : (
              <>
                {props.dismiss !== undefined && (
                  <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => { void runBulk({ intent: 'dismiss' }) }}>
                    {actionText(t, 'batchDismiss')}
                  </Button>
                )}
                {props.snooze !== undefined && (
                  <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => { setBulkSnoozeOpen(true) }}>
                    {actionText(t, 'batchSnooze')}
                  </Button>
                )}
              </>
            )}
          {...(frame === 'needs-you' && bulkResult?.undo !== undefined && selection.size > 0
            ? { onUndo: () => { if (bulkResult.undo !== undefined) void runBulkUndo(bulkResult.undo) } }
            : {})}
        />
      )}
      {frame === 'needs-you' && selectionEnabled && bulkSnoozeOpen && (
        <div className="dsh-oi-v2horizons" role="group" aria-label={t('bulk.snooze.prompt')}>
          {SNOOZE_HORIZONS.map(horizon => (
            <Button
              key={horizon.id}
              size="sm"
              variant="outline"
              disabled={bulkBusy}
              onClick={() => {
                setBulkSnoozeOpen(false)
                void runBulk({ intent: 'snooze', until: Date.now() + horizon.offsetMs })
              }}
            >
              {t(horizon.label)}
            </Button>
          ))}
        </div>
      )}
      {bulkResult !== undefined && (
        <div className="dsh-oi-v2bulkResults" role="group" aria-label={t('bulk.aria')}>
          <p className="dsh-oi-v2bulkResultLine" role="status">{bulkSummaryOf(t, bulkResult)}</p>
          {bulkResult.failures.map(failure => (
            <p className="dsh-oi-v2bulkFailure" key={failure.item.id}>
              {t('bulk.failure.line', {
                title: toPlainText(failure.item.title),
                reason: failure.message,
              })}
            </p>
          ))}
          {bulkResult.undo !== undefined && selection.size === 0 && (
            <div>
              <Button
                size="sm"
                variant="outline"
                disabled={bulkBusy}
                onClick={() => {
                  if (bulkResult.undo !== undefined) void runBulkUndo(bulkResult.undo)
                }}
              >
                {t('inbox.undo')}
              </Button>
            </div>
          )}
        </div>
      )}
      {bulkReviewOutcome !== undefined && (
        <div className="dsh-oi-v2bulkResults" role="group" aria-label={t('bulk.aria')}>
          <p className="dsh-oi-v2bulkResultLine" role="status">
            {bulkReviewOutcome.failures.length === 0
              ? (bulkReviewOutcome.intent === 'promote'
                ? t(bulkReviewOutcome.confirmed === 1
                  ? 'candidate.bulk.promoted.one'
                  : 'candidate.bulk.promoted.other', { count: bulkReviewOutcome.confirmed })
                : t(bulkReviewOutcome.confirmed === 1
                  ? 'candidate.bulk.suppressed.one'
                  : 'candidate.bulk.suppressed.other', { count: bulkReviewOutcome.confirmed }))
              : t('review.group.result.partial', {
                done: bulkReviewOutcome.confirmed,
                total: bulkReviewOutcome.total,
                failed: bulkReviewOutcome.failures.length,
              })}
          </p>
          {bulkReviewOutcome.failures.map(failure => (
            <p className="dsh-oi-v2bulkFailure" key={failure.item.id}>
              {t('bulk.failure.line', {
                title: toPlainText(failure.item.title),
                reason: failure.message,
              })}
            </p>
          ))}
        </div>
      )}
    </>
  )

  // ---- State priorities ----------------------------------------------------
  const diagnosticsDisclosure: StatePanelDiagnostics | undefined = (() => {
    const capture = inbox.hello?.capture
    if (capture === undefined) return undefined
    const text = capture.backfill === true && capture.lastBackfill === undefined
      ? t('state.scanning')
      : t('state.scanned', { scanned: capture.cursors, sessions: capture.catalogSessions ?? 0 })
    return {
      label: t('state.diagnostics'),
      content: <p className="dsh-oi-v2viewMeta">{text}</p>,
    }
  })()

  const narrowedNow = view.narrowed || kind !== undefined || severity !== undefined
  const emptySection = filters.tab === 'snoozed'
    ? 'snoozed'
    : frame === 'review'
      ? 'candidates'
      : 'needsYou'
  const statePanel: StatePanelVariant | undefined = sectionPending
    ? { kind: 'loading' }
    : snapshot === undefined
      ? inbox.offline
        ? { kind: 'offline' }
        : inbox.error !== undefined
          ? { kind: 'error', message: inbox.error }
          : { kind: 'loading' }
      : baseItems.length === 0 && !(frame === 'needs-you' && orderedFyi.length > 0)
        ? narrowedNow
          ? { kind: 'filtered-empty' }
          : { kind: 'empty', section: emptySection }
        : undefined

  const skew = skewOf(inbox.hello)
  const noticeVariant: StatePanelVariant | undefined = snapshot !== undefined
    ? skew !== 'none'
      ? {
          kind: 'skew',
          ...(skew === 'protocol' ? { protocol: inbox.hello?.protocol ?? 0 } : {}),
          ...(skew === 'domain' ? { domain: inbox.hello?.domainVersion ?? 0 } : {}),
        }
      : inbox.error !== undefined && !inbox.offline
        ? { kind: 'error', message: inbox.error }
        : inbox.offline
          ? {
              kind: 'offline',
              ...(inbox.lastReadAt > 0 ? { snapshotTime: relativeLabel(t, inbox.lastReadAt, now) } : {}),
            }
          : undefined
    : undefined

  const historyOwnSessionChip = frame === 'history'
    && filters.sessionId !== undefined
    && registerState?.filters.sessionId !== filters.sessionId

  const renderSessionChip = (): ReactNode => {
    if (filters.sessionId === undefined) return null
    if (frame === 'history' && !historyOwnSessionChip) return null
    const title = sessionLabelOfId(filters.sessionId)
    return (
      <Pill
        active
        className="dsh-oi-v2chip"
        aria-label={t('controls.session.clear')}
        onClick={() => {
          page.actions.setSession(undefined)
          if (frame === 'history') registerUi?.store.actions.setFilters({ sessionId: undefined })
        }}
      >
        {t('controls.session.chip', { title })} ×
      </Pill>
    )
  }

  /** The localized name of one section, as its tab states it. */
  const sectionLabelOf = (target: SectionFrame): string => sectionText(
    t,
    target === 'needs-you' ? 'needsYou' : target === 'review' ? 'review' : 'history',
  )

  /**
   * The section strip: the page's navigation.
   *
   * It sits under the page bar so navigation precedes the content it switches,
   * and each tab carries the actionable count of its own section, so a number is
   * never separated from its section and a zero count stays hidden. The filter
   * band owns the view narrowing; the strip owns only which population reads.
   */
  const renderSectionStrip = (): ReactNode => {
    const tabOf = (target: SectionFrame): SegmentedTab<SectionFrame> => {
      const count = target === 'needs-you'
        ? view.counts.needsYou
        : target === 'review'
          ? view.counts.candidates
          : 0
      return {
        value: target,
        id: `dsh-oi-v2-tab-${target}`,
        panelId: 'dsh-oi-v2-section-panel',
        label: (
          <>
            {sectionLabelOf(target)}
            {count > 0 && (
              <span className="dsh-oi-v2tabCount">
                {tCount(t, target === 'review' ? COUNT_KEYS.candidates : COUNT_KEYS.needsYou, count)}
              </span>
            )}
          </>
        ),
      }
    }
    const tabs: [SegmentedTab<SectionFrame>, ...SegmentedTab<SectionFrame>[]] = [
      tabOf('needs-you'),
      tabOf('review'),
      tabOf('history'),
    ]
    return (
      <SegmentedTabs
        className="dsh-oi-v2sectionStrip"
        size="sm"
        label={t('sections.aria')}
        items={tabs}
        value={frame}
        onChange={switchSection}
      />
    )
  }

  /**
   * The scope chips of the one filter band.
   *
   * Snoozed, the session narrowing and the new-since view narrow the same list,
   * so they sit in the band that owns narrowing. History has no filter band and
   * keeps its own session chip. A chip never navigates and never moves a count.
   */
  const renderScopeChips = (): ReactNode => {
    const snoozedChip = frame === 'needs-you' && view.counts.snoozed > 0
    const newSinceChip = frame === 'needs-you' && visitMarker > 0 && newSinceTotal > 0
    const sessionChip = filters.sessionId !== undefined
      && (frame !== 'history' || historyOwnSessionChip)
    if (!snoozedChip && !newSinceChip && !sessionChip) return null
    return (
      <div className="dsh-oi-v2scopeChips">
        {snoozedChip && (
          <Pill
            className="dsh-oi-v2chip"
            active={filters.tab === 'snoozed'}
            aria-pressed={filters.tab === 'snoozed'}
            onClick={toggleSnoozed}
          >
            {tCount(t, COUNT_KEYS.snoozed, view.counts.snoozed)}
          </Pill>
        )}
        {sessionChip && renderSessionChip()}
        {newSinceChip && (
          <Pill
            className="dsh-oi-v2chip"
            active={isNewSinceView(filters)}
            aria-pressed={isNewSinceView(filters)}
            onClick={toggleNewSince}
          >
            {newSinceChipText(t)}
          </Pill>
        )}
      </div>
    )
  }

  /**
   * R3: the automatic-closure notice of the Review section.
   *
   * The count is rendered only from the Host's `hello.candidateExpiry` report:
   * an older Host omits it and the page makes no expiry claim at all, never a
   * fabricated zero. The bounded reason breakdown sits behind a disclosure, the
   * link lands in History (where each auto-closed suggestion is an ordinary
   * resolved record), and the notice never moves a Needs-you count.
   */
  const renderDecayNotice = (): ReactNode => {
    const report = inbox.hello?.candidateExpiry
    if (frame !== 'review' || report === undefined || report.closed <= 0) return null
    const reasons = report.reasons
      .filter(reason => reason.count > 0)
      .slice(0, LIMITS.expiryReportMaxReasons)
    const contentId = 'dsh-oi-v2-decay-reasons'
    return (
      <section className="dsh-oi-v2decay" aria-label={t('review.decay.aria')}>
        <p className="dsh-oi-v2decayLine">
          {t(report.closed === 1 ? 'review.decay.notice.one' : 'review.decay.notice.other', {
            count: report.closed,
          })}
        </p>
        <div className="dsh-oi-v2decayActions">
          {reasons.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={decayOpen}
              aria-controls={contentId}
              onClick={() => { setDecayOpen(previous => !previous) }}
            >
              {t('review.decay.why')}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => { page.actions.setTab('resolved') }}
          >
            {t('review.decay.history')}
          </Button>
        </div>
        {reasons.length > 0 && (
          <ul className="dsh-oi-v2decayReasons" id={contentId} hidden={!decayOpen}>
            {reasons.map(reason => (
              <li key={reason.code}>
                {t('review.decay.reasonLine', {
                  reason: decayReasonText(t, decayReasonKindOf(reason.code)),
                  count: reason.count,
                })}
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  const renderHeader = (): ReactNode => (
    <QueueHeader t={t} refreshing={inbox.refreshing} onRefresh={refreshAll} />
  )

  const renderFilters = (): ReactNode => (
    <>
      {renderScopeChips()}
      <div className="dsh-oi-v2filters" role="region" aria-label={t('filters.label')}>
        <FilterBar
          t={t}
          value={{
            search: filters.search,
            workspace: filters.workspace,
            ...(filters.sessionId === undefined ? {} : { sessionId: filters.sessionId }),
            ...(kind === undefined ? {} : { kind }),
            ...(severity === undefined ? {} : { severity }),
          }}
          onChange={handleFilterChange}
          workspaceOptions={workspaceOptions}
          sessionOptions={sessionOptions}
          groupBy={filters.groupBy}
          onGroupBy={groupBy => page.actions.setGroupBy(groupBy)}
          sort={sort}
          onSort={next => page.actions.setSort(next)}
          scope={scopeFacts}
          wholePopulationSearch={wholePopulationSearch}
          onClear={clearFilters}
        />
      </div>
      {extraFilterText !== '' && (
        <p className="dsh-oi-v2extraScope">
          {t('filters.extra', { filters: extraFilterText })}
        </p>
      )}
    </>
  )

  const renderOutcome = (): ReactNode => (
    <>
      {outcome !== undefined && (
        <div className="dsh-oi-v2status">
          <OutcomeNotice
            t={t}
            {...outcome.claim}
            {...(outcome.retry === undefined ? {} : { onRetry: outcome.retry })}
            {...(outcome.undo === undefined ? {} : { onUndo: outcome.undo })}
          />
        </div>
      )}
      {noticeVariant !== undefined && (
        <div className="dsh-oi-v2notice">
          <StatePanel
            t={t}
            variant={noticeVariant}
            onRetry={refresh}
            retryBusy={inbox.refreshing}
            {...(diagnosticsDisclosure === undefined ? {} : { diagnostics: diagnosticsDisclosure })}
          />
          {noticeVariant.kind === 'skew' && (
            <Button size="sm" variant="outline" onClick={refresh}>{t('banner.offline.retry')}</Button>
          )}
        </div>
      )}
    </>
  )

  const renderList = (): ReactNode => (
    <>
      {frame === 'review' && view.counts.candidates > 0 && (
        <p className="dsh-oi-v2caption">
          {t('candidates.caption', { count: view.counts.candidates })}
        </p>
      )}
      {filters.tab === 'needs-you' && view.awaiting > 0 && (
        <p className="dsh-oi-v2awaiting" role="status">
          <span>{t(view.awaiting === 1 ? 'needsYou.awaiting.one' : 'needsYou.awaiting.other', { count: view.awaiting })}</span>
          <Button size="sm" variant="ghost" onClick={() => { page.actions.setTab('resolved') }}>
            {t('page.awaiting.action')}
          </Button>
        </p>
      )}
      {statePanel !== undefined
        ? (
          <>
            <StatePanel
              t={t}
              variant={statePanel}
              onRetry={refresh}
              retryBusy={inbox.refreshing}
              onClearFilters={clearFilters}
              {...(diagnosticsDisclosure === undefined ? {} : { diagnostics: diagnosticsDisclosure })}
            />
            {/* Discoverability (Phase 7 H4): a plain pointer, never a dead
                button — the host owns the Settings shell, so this plugin has no
                seam to open its section. Shown where the capture preference is
                the reason the section can be empty: Review. */}
            {statePanel.kind === 'empty' && frame === 'review' && (
              <p className="dsh-oi-v2viewMeta">{t('settings.pointer')}</p>
            )}
          </>
        )
        : (
          flatQueue
            ? renderFlatQueue(frame === 'review' ? 'review' : 'default')
            : <div className="dsh-oi-v2groups">{renderGroups(frame === 'review' ? 'review' : 'default')}</div>
        )}
      {renderFyi()}
      {!sectionPending && snapshot !== undefined && inbox.nextCursor !== undefined && (
        <div className="dsh-oi-v2loadMore">
          <Button
            size="sm"
            variant="outline"
            disabled={inbox.loadingMore === true}
            onClick={() => { void props.loadMore?.() }}
          >
            {inbox.loadingMore === true ? t('list.loadingMore') : t('list.loadMore')}
          </Button>
          <p className="dsh-oi-v2loadMoreNote">{t('page.list.truncated')}</p>
        </div>
      )}
      {!sectionPending && inbox.loadMoreError !== undefined && (
        <p className="dsh-oi-v2loadMoreError" role="alert">
          {t('list.loadMoreFailed', { message: inbox.loadMoreError })}{' '}
          <Button size="sm" variant="outline" onClick={() => { void props.loadMore?.() }}>
            {t('answer.retry')}
          </Button>
        </p>
      )}
      <p className="dsh-oi-v2shortcutHint">{keyboardHintText(t, primaryLabel)}</p>
    </>
  )

  const renderRegister = (inlineDetail: boolean): ReactNode => (
    <RegisterTab
      t={t}
      now={now}
      onReopened={refresh}
      inlineDetail={inlineDetail}
      {...(registerUi === undefined ? {} : { store: registerUi.store, state: registerState })}
      {...(props.openSession === undefined ? {} : { openSession: props.openSession })}
      {...(props.onConnectionReset === undefined ? {} : { onConnectionReset: props.onConnectionReset })}
      {...(sessionTitleOf === undefined ? {} : { sessionTitle: sessionTitleOf })}
      onSessionScope={(sessionId) => {
        page.actions.setSession(sessionId)
        registerUi?.store.actions.setSessionScope(sessionId)
      }}
    />
  )

  // ---- Render --------------------------------------------------------------
  const pushed = layout === 'narrow' && frame !== 'history' && selectedItem !== undefined
  const pushedRegister = layout === 'narrow' && frame === 'history' && resolvedSelected !== undefined

  return (
    <div
      ref={pageRef}
      className="dsh-oi-v2page"
      data-frame={frame}
      data-layout={layout}
    >
      <LiveStatus {...announcer.live} />
      <span className="dsh-oi-v2srOnly" role="status">
        {inbox.refreshing ? t('a11y.refreshing') : ''}
      </span>
      {renderHeader()}
      {renderSectionStrip()}
      {renderDecayNotice()}
      {renderOutcome()}
      {frame !== 'history' && !pushed && snapshot !== undefined && renderFilters()}
      {frame === 'history' && snapshot !== undefined && renderScopeChips()}
      {pushed
        ? (
          <div
            className="dsh-oi-v2body"
            data-layout="narrow"
            role="region"
            aria-label={t('page.title')}
          >
            <div className="dsh-oi-v2detailColumn" ref={detailScrollRef}>
              <div className="dsh-oi-v2detail" id={detailIdOf(selectedItem.id)} tabIndex={-1}>
                {renderLiveDetail(selectedItem, 'back')}
              </div>
            </div>
          </div>
        )
        : frame === 'history'
          ? (
            <div
              className="dsh-oi-v2body"
              data-layout={layout}
              role="tabpanel"
              id="dsh-oi-v2-section-panel"
              aria-labelledby="dsh-oi-v2-tab-history"
            >
              {pushedRegister
                ? (
                  <div className="dsh-oi-v2detailColumn" ref={detailScrollRef}>
                    {renderResolvedDetail()}
                  </div>
                )
                : (
                  <>
                    <div className="dsh-oi-v2listColumn">{renderRegister(layout !== 'wide')}</div>
                    {layout === 'wide' && (
                      <div className="dsh-oi-v2detailColumn" ref={detailScrollRef}>{renderResolvedDetail()}</div>
                    )}
                  </>
                )}
            </div>
          )
          : (
            <div
              className="dsh-oi-v2body"
              data-layout={layout}
              role="tabpanel"
              id="dsh-oi-v2-section-panel"
              aria-labelledby={`dsh-oi-v2-tab-${frame}`}
            >
              <div className="dsh-oi-v2listColumn">
                {selectionEnabled && baseItems.length > 0 && (
                  <SelectionToolbar
                    t={t}
                    selected={selection.size}
                    loaded={baseItems.length}
                    visible={visibleRows.length}
                    pending={bulkBusy}
                    onSelectAll={selectAllBulk}
                    onSelectVisible={selectVisibleBulk}
                    onClear={clearBulk}
                  />
                )}
                <div className="dsh-oi-v2listScroll" ref={scrollRef} onScroll={onScroll}>
                  {renderList()}
                </div>
                {renderBulk()}
              </div>
              {layout === 'wide' && (
                <div className="dsh-oi-v2detailColumn" ref={detailScrollRef}>{renderDetailColumn()}</div>
              )}
            </div>
          )}
      <SuppressConfirm
        t={t}
        open={suppressTarget !== undefined}
        onCancel={() => { setConfirmSuppressId(undefined) }}
        onConfirm={() => {
          const item = suppressTarget
          setConfirmSuppressId(undefined)
          if (item !== undefined) runCandidate(item, 'suppress')
        }}
      />
      {/* R2: suppressing a whole sibling set is permanent N times over, so it
          gets the shipped acknowledgement-gated confirmation, stating the count
          it will hide. */}
      <RiskConfirmation
        open={suppressGroup !== undefined}
        title={suppressGroup === undefined
          ? ''
          : t('review.group.suppress.title', { count: suppressGroup.items.length })}
        description={suppressGroup === undefined
          ? ''
          : t('review.group.suppress.body', { count: suppressGroup.items.length })}
        acknowledgeLabel={t('review.group.suppress.acknowledge')}
        cancelLabel={t('answer.approval.cancel')}
        closeLabel={t('answer.approval.close')}
        confirmLabel={actionText(t, 'suppress')}
        acknowledged={suppressGroupAck}
        onAcknowledgedChange={setSuppressGroupAck}
        onCancel={() => {
          setSuppressGroup(undefined)
          setSuppressGroupAck(false)
        }}
        onConfirm={() => {
          const group = suppressGroup
          setSuppressGroup(undefined)
          setSuppressGroupAck(false)
          if (group !== undefined) runCandidateGroup(group, 'suppress')
        }}
      />
      <ShortcutSheet
        t={t}
        open={shortcutOpen}
        primary={primaryLabel}
        onClose={() => { setShortcutOpen(false) }}
      />
      <ReviewBatchSheet
        t={t}
        open={bulkReviewOpen}
        items={selectedCandidates}
        kinds={bulkKinds}
        pending={bulkBusy}
        onClose={() => { setBulkReviewOpen(false) }}
        onKindChange={(itemId, next) => {
          setBulkKinds(previous => new Map(previous).set(itemId, next))
        }}
        onConfirm={() => { void runReviewBatch() }}
      />
      <RiskConfirmation
        open={bulkSuppressOpen}
        title={t('candidate.bulk.suppress.title', { count: selectedCandidates.length })}
        description={t('candidate.bulk.suppress.body', { count: selectedCandidates.length })}
        acknowledgeLabel={t('candidate.bulk.suppress.acknowledge')}
        cancelLabel={t('answer.approval.cancel')}
        closeLabel={t('answer.approval.close')}
        confirmLabel={t('candidate.action.suppress')}
        acknowledged={bulkSuppressAck}
        onAcknowledgedChange={setBulkSuppressAck}
        onCancel={() => { setBulkSuppressOpen(false) }}
        onConfirm={() => { void runBulkSuppress() }}
      />
    </div>
  )
}
