/**
 * Deterministic render fixtures for the shared UI foundations.
 *
 * One typed catalogue covers every record shape the Phase 3 component set must
 * render — authored and mirrored approvals, an option question, a free-text
 * decision, a task, an awaiting row, a failed delivery, a suggested candidate,
 * a snoozed row, a resolved/history record, an FYI, a long title, an untitled
 * session and a CJK/RTL string — plus a small queue for triage previews.
 *
 * Everything is pure data: no React, no transport, no `ctx`. Times are relative
 * to {@link FIXTURE_NOW} and ids are derived from a fixed seed, so two runs (and
 * two screenshot builds) render byte-identical fixtures. The catalogue is the
 * input of the render harness and the demo page; it is never imported by a
 * production surface.
 *
 * @module dsh-open-items/client/ui/components/fixtures
 */
import {
  STORE_SCHEMA_VERSION,
  type ItemSourceRef,
  type OpenItemRecord,
  type SessionId,
  type WorkspaceId,
} from '../../../shared/schema'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * Fixed fixture clock: 2026-01-15T18:30:00.000Z.
 *
 * Components take `now` as a prop; every fixture age is measured from this one
 * instant so labels, wake dates and screenshot pixels never depend on the wall
 * clock.
 */
export const FIXTURE_NOW = Date.UTC(2026, 0, 15, 18, 30, 0)

/**
 * One deterministic, uuid-shaped fixture id.
 *
 * The seed is constant and the suffix is the caller's index, so ids sort,
 * compare and deduplicate exactly like the Host's uuidv7 ids without a random
 * source.
 * @param index - stable fixture index (unique within the catalogue).
 * @returns a fixture id that is identical on every run.
 */
export function fixtureId(index: number): string {
  return `0192f1c0-0000-7000-8000-${String(index).padStart(12, '0')}`
}

/** A session the fixtures refer to; enough for grouping and scope-line previews. */
interface FixtureSession {
  readonly id: SessionId
  readonly title: string
  readonly workspaceId: WorkspaceId
  readonly workspaceTitle: string
  readonly path: string
}

/** Six sessions across three workspaces, shared by the catalogue and the queue. */
const SESSIONS = [
  { id: 'session-fixture-foundations', title: 'Shared UI foundations', workspaceId: 'workspace-fixture-harness', workspaceTitle: 'Harness', path: '/home/me/harness' },
  { id: 'session-fixture-release', title: 'Release review', workspaceId: 'workspace-fixture-harness', workspaceTitle: 'Harness', path: '/home/me/harness' },
  { id: 'session-fixture-migration', title: 'Schema migration', workspaceId: 'workspace-fixture-registry', workspaceTitle: 'Registry', path: '/home/me/registry' },
  { id: 'session-fixture-search', title: 'Search scope audit', workspaceId: 'workspace-fixture-registry', workspaceTitle: 'Registry', path: '/home/me/registry' },
  { id: 'session-fixture-a11y', title: 'Accessibility pass', workspaceId: 'workspace-fixture-site', workspaceTitle: 'Site', path: '/home/me/site' },
  { id: 'session-fixture-docs', title: 'Client foundation docs', workspaceId: 'workspace-fixture-site', workspaceTitle: 'Site', path: '/home/me/site' },
] as const satisfies readonly FixtureSession[]

/**
 * Resolve one fixture session by catalogue position.
 * @param index - position in {@link SESSIONS}.
 * @returns the session descriptor.
 */
function sessionOf(index: number): FixtureSession {
  const session = SESSIONS[index]
  if (session === undefined) throw new Error(`fixture session ${index} is out of range`)
  return session
}

/**
 * The source pointer of one fixture session.
 * @param index - position in {@link SESSIONS}.
 * @param turn - transcript turn, when the fixture has one.
 * @returns a source ref with a workspace snapshot.
 */
function sourceOf(index: number, turn?: number): ItemSourceRef {
  const session = sessionOf(index)
  return {
    sessionId: session.id,
    sessionTitle: session.title,
    workspace: {
      workspaceId: session.workspaceId,
      title: session.workspaceTitle,
      path: session.path,
    },
    ...(turn === undefined ? {} : { turn }),
  }
}

/**
 * Build one complete, realistic record and let each test vary only its field.
 *
 * The default is a plain free-text decision in the foundations session; every
 * field is overridable, including `source` and `reply`. All times and ids are
 * deterministic.
 * @param overrides - record fields to replace.
 * @returns the fixture record.
 */
export function makeItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  const firstSeenAt = FIXTURE_NOW - 2 * HOUR
  const lastSeenAt = FIXTURE_NOW - 30 * MINUTE
  return {
    schemaVersion: STORE_SCHEMA_VERSION,
    id: fixtureId(0),
    origin: 'fixture-install',
    kind: 'decision',
    state: 'open',
    tier: 'structural',
    severity: 2,
    title: 'Choose the release cut line',
    body: 'The release notes claim the compact header ships; the queue still renders the old header.',
    source: sourceOf(0, 4),
    blocking: false,
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    deliveries: [],
    occurrences: [{ sessionId: sessionOf(0).id, seq: 12, seenAt: firstSeenAt }],
    dedupeKey: 'fixture|decision|session-fixture-foundations|1',
    detectedBy: ['projection'],
    firstSeenAt,
    lastSeenAt,
    updatedAt: lastSeenAt,
    version: 1,
    reopenCount: 0,
    retention: { class: 'active' },
    history: [{ at: firstSeenAt, action: 'raised' }],
    ...overrides,
  }
}

/** The three choices of the option-question fixture. */
const OPTION_CHOICES = ['Ship it', 'Hold one more day', 'Split the change'] as const

/** A deliberately long title, still one unwrapped string. */
const LONG_TITLE = 'Refactor the session-scope queue projection so grouping, filtering, selection, keyboard navigation and announcement all read from one derived view before the release candidate is cut and the temporary compatibility path is removed'

/** The stable identity of one catalogue entry. */
export type FixtureKey =
  | 'authoredApproval'
  | 'mirroredApproval'
  | 'optionQuestion'
  | 'freeTextDecision'
  | 'task'
  | 'awaiting'
  | 'failedDelivery'
  | 'candidate'
  | 'snoozed'
  | 'resolved'
  | 'severityFyi'
  | 'longTitle'
  | 'missingSessionTitle'
  | 'cjkRtlText'

/** One named render fixture. */
export interface RenderFixture {
  /** Stable catalogue key, also the preview harness's state name. */
  readonly key: FixtureKey
  /** The deterministic record to render. */
  readonly item: OpenItemRecord
}

/** The catalogue definition, keyed so a missing fixture is a compile error. */
const FIXTURE_DEFINITIONS: Readonly<Record<FixtureKey, OpenItemRecord>> = {
  authoredApproval: makeItem({
    id: fixtureId(1),
    kind: 'approval',
    title: 'Grant the migration one run to rewrite the fixture registry',
    body: 'The migration is ready; it needs one unattended run before the release review.',
    source: sourceOf(0, 6),
    blocking: true,
    severity: 1,
    reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: true },
    dedupeKey: 'authored|approval|session-fixture-foundations|raise-1',
    detectedBy: ['tool'],
  }),
  mirroredApproval: makeItem({
    id: fixtureId(2),
    kind: 'approval',
    title: 'Allow the dependency bump before the release?',
    body: 'The shipped approval request is waiting in the release session.',
    source: { ...sourceOf(1, 8), approvalId: 'fixture-approval-1' },
    blocking: true,
    severity: 1,
    reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: true },
    dedupeKey: 'mirror|approval|session-fixture-release|turn-8',
    detectedBy: ['projection'],
  }),
  optionQuestion: makeItem({
    id: fixtureId(3),
    kind: 'question',
    title: 'Which release window should take this?',
    body: 'The change is ready but the window decides whether it waits a week.',
    source: sourceOf(1, 3),
    options: OPTION_CHOICES,
    reply: {
      controls: ['option'],
      options: OPTION_CHOICES,
      freeText: false,
      requiresConfirm: false,
    },
    dedupeKey: 'fixture|question|session-fixture-release|3',
  }),
  freeTextDecision: makeItem({
    id: fixtureId(4),
    kind: 'decision',
    title: 'Which caching strategy should the queue use?',
    body: 'Snapshot caching keeps the list instant; per-row caching stays fresher but costs more reads.',
    source: sourceOf(1, 4),
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    dedupeKey: 'fixture|decision|session-fixture-release|4',
  }),
  task: makeItem({
    id: fixtureId(5),
    kind: 'task',
    title: 'Regenerate the screenshot baselines at 320 px',
    body: 'The 320 px row wraps one line past the two-line budget.',
    source: { ...sourceOf(2, 2), taskId: 'fixture-task-1' },
    reply: { controls: ['task-action'], freeText: false, requiresConfirm: false },
    dedupeKey: 'fixture|task|session-fixture-migration|2',
  }),
  awaiting: makeItem({
    id: fixtureId(6),
    state: 'awaiting',
    title: 'Release window — waiting on the agent',
    body: 'The answer was written; the session has not shown an action yet.',
    source: sourceOf(1, 4),
    deliveries: [{
      deliveryId: 'fixture-delivery-6',
      at: FIXTURE_NOW - 20 * MINUTE,
      track: 'session-message',
      payload: { type: 'option', option: 'Ship it' },
      state: 'delivered',
    }],
    acknowledgement: { state: 'pending' },
    updatedAt: FIXTURE_NOW - 20 * MINUTE,
    version: 2,
    dedupeKey: 'fixture|question|session-fixture-release|awaiting',
  }),
  failedDelivery: makeItem({
    id: fixtureId(7),
    severity: 1,
    blocking: true,
    title: 'The answer could not reach the archived session',
    body: 'The session was archived while the answer was in flight.',
    source: sourceOf(2, 5),
    deliveries: [{
      deliveryId: 'fixture-delivery-7',
      at: FIXTURE_NOW - 15 * MINUTE,
      track: 'session-message',
      payload: { type: 'text', text: 'Skip the migration until the next window.' },
      state: 'failed',
      failure: {
        code: 'session-archived',
        message: 'session archived before the message was written',
      },
    }],
    updatedAt: FIXTURE_NOW - 15 * MINUTE,
    version: 3,
    dedupeKey: 'fixture|decision|session-fixture-migration|failed',
  }),
  candidate: makeItem({
    id: fixtureId(8),
    tier: 'candidate',
    kind: 'question',
    title: 'Add a feature flag for the new row layout?',
    body: 'Suggested by the transcript; the kind is inferred until someone confirms it.',
    quote: 'We could always add a feature flag and remove it after the release.',
    source: sourceOf(3, 7),
    dedupeKey: 'candidate|session-fixture-search|7|llm',
    detectedBy: ['llm'],
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
  }),
  snoozed: makeItem({
    id: fixtureId(9),
    state: 'snoozed',
    title: 'Decide the search-scope copy for the compact width',
    body: 'Deferred until the wording review finishes.',
    source: sourceOf(3, 2),
    snoozedUntil: FIXTURE_NOW + 3 * HOUR,
    updatedAt: FIXTURE_NOW - 1 * HOUR,
    version: 4,
    history: [
      { at: FIXTURE_NOW - 2 * HOUR, action: 'raised' },
      { at: FIXTURE_NOW - 1 * HOUR, action: 'snoozed' },
    ],
    dedupeKey: 'fixture|decision|session-fixture-search|snoozed',
  }),
  resolved: makeItem({
    id: fixtureId(10),
    state: 'resolved',
    title: 'Ship the compact queue header?',
    body: 'Answered in the previous release cycle.',
    source: sourceOf(0, 3),
    resolvedAt: FIXTURE_NOW - 2 * DAY,
    firstSeenAt: FIXTURE_NOW - 4 * DAY,
    lastSeenAt: FIXTURE_NOW - 2 * DAY,
    updatedAt: FIXTURE_NOW - 2 * DAY,
    version: 5,
    resolution: {
      kind: 'answered',
      at: FIXTURE_NOW - 2 * DAY,
      actor: 'user',
      payload: { type: 'option', option: 'Ship it' },
      deliveryId: 'fixture-delivery-10',
      evidence: { inboxId: 'fixture-inbox-10' },
    },
    deliveries: [{
      deliveryId: 'fixture-delivery-10',
      at: FIXTURE_NOW - 2 * DAY - 5 * MINUTE,
      track: 'session-message',
      payload: { type: 'option', option: 'Ship it' },
      state: 'acknowledged',
      evidence: { seq: 44 },
    }],
    acknowledgement: {
      state: 'observed',
      at: FIXTURE_NOW - 2 * DAY + 10 * MINUTE,
      evidence: { seq: 44, kind: 'turn-continued' },
    },
    occurrences: [{ sessionId: sessionOf(0).id, seq: 31, seenAt: FIXTURE_NOW - 4 * DAY }],
    history: [
      { at: FIXTURE_NOW - 4 * DAY, action: 'raised' },
      { at: FIXTURE_NOW - 2 * DAY, action: 'resolved' },
    ],
    dedupeKey: 'fixture|decision|session-fixture-foundations|resolved',
  }),
  severityFyi: makeItem({
    id: fixtureId(11),
    kind: 'follow-up',
    severity: 3,
    title: 'FYI: earlier records are pruned after 90 days',
    body: 'No action is needed; the retention window is stated so the count is not a surprise.',
    source: sourceOf(5, 1),
    dedupeKey: 'fixture|follow-up|session-fixture-docs|fyi',
  }),
  longTitle: makeItem({
    id: fixtureId(12),
    kind: 'plan-review',
    title: LONG_TITLE,
    body: 'The title is intentionally longer than one line so the two-line budget and truncation are visible.',
    source: sourceOf(4, 12),
    dedupeKey: 'fixture|plan-review|session-fixture-a11y|long',
  }),
  missingSessionTitle: makeItem({
    id: fixtureId(13),
    title: 'Triage the unlabelled session item',
    body: 'The session catalogue has no title for this pointer, so the surface must fall back.',
    source: { sessionId: 'session-fixture-untitled', turn: 1, cwd: '/home/me/untitled-workspace' },
    dedupeKey: 'fixture|decision|session-fixture-untitled|1',
  }),
  cjkRtlText: makeItem({
    id: fixtureId(14),
    kind: 'question',
    title: 'هل نضيف عمود 状態 إلى جدول الملفات؟',
    body: 'العنوان تجريبي فقط. 状態列を追加すると、表が読みやすくなります。',
    source: {
      sessionId: 'session-fixture-bidi',
      sessionTitle: 'مراجعة واجهة المستخدم / 状態確認',
      turn: 9,
    },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    dedupeKey: 'fixture|question|session-fixture-bidi|9',
  }),
}

/** Every render fixture, in the order the preview harness should list them. */
export const RENDER_FIXTURES: readonly RenderFixture[] = (
  Object.keys(FIXTURE_DEFINITIONS) as FixtureKey[]
).map(key => ({ key, item: FIXTURE_DEFINITIONS[key] }))

/**
 * The one record of a named fixture.
 * @param key - catalogue key.
 * @returns the deterministic record.
 */
export function fixtureOf(key: FixtureKey): OpenItemRecord {
  return FIXTURE_DEFINITIONS[key]
}

/**
 * Build one queue fixture item.
 * @param index - 1-based position, also the id seed.
 * @param sessionIndex - position in {@link SESSIONS}.
 * @param overrides - record fields to replace.
 * @returns the deterministic record.
 */
function queueItem(
  index: number,
  sessionIndex: number,
  overrides: Partial<OpenItemRecord> = {},
): OpenItemRecord {
  const firstSeenAt = FIXTURE_NOW - (index * 37 + 20) * MINUTE
  const lastSeenAt = FIXTURE_NOW - index * MINUTE
  return makeItem({
    id: fixtureId(100 + index),
    source: sourceOf(sessionIndex, index + 1),
    firstSeenAt,
    lastSeenAt,
    updatedAt: lastSeenAt,
    occurrences: [{ sessionId: sessionOf(sessionIndex).id, seq: 10 + index, seenAt: firstSeenAt }],
    history: [{ at: firstSeenAt, action: 'raised' }],
    dedupeKey: `fixture|queue|${index}`,
    ...overrides,
  })
}

const QUEUE_ITEMS: readonly OpenItemRecord[] = [
  queueItem(1, 0, {
    title: 'Approve the fixture registry migration',
    kind: 'approval',
    severity: 1,
    blocking: true,
    reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: true },
    dedupeKey: 'authored|approval|session-fixture-foundations|queue-1',
    detectedBy: ['tool'],
  }),
  queueItem(2, 1, {
    title: 'Which release window takes the shared row?',
    kind: 'question',
    severity: 1,
    blocking: true,
    options: OPTION_CHOICES,
    reply: { controls: ['option'], options: OPTION_CHOICES, freeText: false, requiresConfirm: false },
  }),
  queueItem(3, 1, {
    title: 'Allow the dependency bump before the release?',
    kind: 'approval',
    severity: 1,
    blocking: true,
    source: { ...sourceOf(1, 3), approvalId: 'fixture-approval-queue-1' },
    reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: true },
  }),
  queueItem(4, 0, {
    title: 'Pick the keyboard-hint wording',
    severity: 1,
    blocking: true,
  }),
  queueItem(5, 2, {
    title: 'The migration aborts when a workspace is deleted mid-run',
    kind: 'blocker',
    severity: 1,
    blocking: true,
  }),
  queueItem(6, 3, {
    title: 'Should search cover loaded rows only?',
    kind: 'question',
    options: ['Loaded rows only', 'Whole inbox', 'No search this release'] as const,
    reply: {
      controls: ['option'],
      options: ['Loaded rows only', 'Whole inbox', 'No search this release'] as const,
      freeText: false,
      requiresConfirm: false,
    },
  }),
  queueItem(7, 3, {
    title: 'Add a feature flag for the new row layout?',
    tier: 'candidate',
    kind: 'question',
    quote: 'We could always add a feature flag and remove it after the release.',
    detectedBy: ['llm'],
    dedupeKey: 'candidate|session-fixture-search|7|llm',
  }),
  queueItem(8, 4, {
    title: 'Give the announcement region a visible fallback?',
    tier: 'candidate',
    kind: 'decision',
    quote: 'Screen-reader-only feedback is easy to forget when visually reviewing the page.',
    detectedBy: ['regex-gate'],
    dedupeKey: 'candidate|session-fixture-a11y|8|regex-gate',
  }),
  queueItem(9, 4, {
    title: 'Screenshot baselines — waiting on the agent',
    state: 'awaiting',
    deliveries: [{
      deliveryId: 'fixture-delivery-queue-9',
      at: FIXTURE_NOW - 10 * MINUTE,
      track: 'session-message',
      payload: { type: 'text', text: 'Regenerate at 320 px.' },
      state: 'delivered',
    }],
    acknowledgement: { state: 'pending' },
    updatedAt: FIXTURE_NOW - 10 * MINUTE,
  }),
  queueItem(10, 2, {
    title: 'Schema note — waiting on the agent',
    state: 'awaiting',
    deliveries: [{
      deliveryId: 'fixture-delivery-queue-10',
      at: FIXTURE_NOW - 30 * MINUTE,
      track: 'session-message',
      payload: { type: 'text', text: 'Use the v3 field.' },
      state: 'delivered',
    }],
    acknowledgement: { state: 'pending' },
    updatedAt: FIXTURE_NOW - 30 * MINUTE,
  }),
  queueItem(11, 5, {
    title: 'Decide the docs paragraph for adoption flags',
    state: 'snoozed',
    snoozedUntil: FIXTURE_NOW + 2 * DAY,
    history: [
      { at: FIXTURE_NOW - 3 * HOUR, action: 'raised' },
      { at: FIXTURE_NOW - 2 * HOUR, action: 'snoozed' },
    ],
  }),
  queueItem(12, 5, {
    title: 'FYI: client-foundation docs list the new helpers',
    kind: 'follow-up',
    severity: 3,
  }),
  queueItem(13, 0, {
    title: 'The answer could not reach the archived session',
    kind: 'decision',
    severity: 1,
    blocking: true,
    deliveries: [{
      deliveryId: 'fixture-delivery-queue-13',
      at: FIXTURE_NOW - 5 * MINUTE,
      track: 'session-message',
      payload: { type: 'text', text: 'Do not migrate today.' },
      state: 'failed',
      failure: { code: 'session-archived', message: 'session archived before the write' },
    }],
    updatedAt: FIXTURE_NOW - 5 * MINUTE,
  }),
  queueItem(14, 1, {
    title: 'Ship the compact queue header?',
    state: 'resolved',
    resolvedAt: FIXTURE_NOW - 3 * DAY,
    firstSeenAt: FIXTURE_NOW - 5 * DAY,
    lastSeenAt: FIXTURE_NOW - 3 * DAY,
    updatedAt: FIXTURE_NOW - 3 * DAY,
    resolution: {
      kind: 'answered',
      at: FIXTURE_NOW - 3 * DAY,
      actor: 'user',
      payload: { type: 'option', option: 'Ship it' },
    },
    deliveries: [{
      deliveryId: 'fixture-delivery-queue-14',
      at: FIXTURE_NOW - 3 * DAY - 5 * MINUTE,
      track: 'session-message',
      payload: { type: 'option', option: 'Ship it' },
      state: 'acknowledged',
    }],
  }),
  queueItem(15, 4, {
    title: LONG_TITLE,
    kind: 'plan-review',
    body: 'A long title in the queue proves the two-line budget on the narrowest column.',
  }),
]

/**
 * Fifteen records across the six fixture sessions, in a preview-friendly
 * urgency-first order: blocking approvals, needs-you decisions, review
 * candidates, waiting rows, snoozed rows, an FYI, a failure and a history row.
 *
 * This is a catalogue order, not a derivation: Phase 4 owns ranking, so the
 * fixture set deliberately shows every section rather than pretending to be a
 * snapshot.
 * @returns a fresh array of the queue records.
 */
export function queueFixture(): readonly OpenItemRecord[] {
  return [...QUEUE_ITEMS]
}
