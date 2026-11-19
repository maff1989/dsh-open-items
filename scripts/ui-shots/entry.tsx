/**
 * Phase 3–7 component preview — the REAL surfaces rendered from fixtures.
 *
 * This is a development-only page (no route, no transport, no `ctx`): it mounts
 * the actual exports of `src/client/ui/components`, the Phase 4 page, the
 * Phase 5 seats and the Phase 7 History/export/Settings surfaces with the
 * deterministic fixture catalogue and the real English dictionary, so
 * `scripts/ui-shots.mjs` can screenshot the state matrix without a Harness
 * session. Nothing here is shipped (`scripts/` is outside the built `lib/`),
 * and no component is modelled: the DOM, ARIA, class names and copy are the
 * components'.
 *
 * Scenario selection: `#scenario=<name>&dir=ltr|rtl&theme=light|dark`, read from
 * the hash or the query string. The orchestrator drives width/theme/RTL over
 * CDP; a human can open `preview.html#scenario=detail` in Chromium and toggle
 * the body attribute `data-ds-dark-theme` for the dark theme.
 *
 * The Phase 8 release evidence set adds two capture modes on top of the state
 * matrix: RTL (`dir=rtl`, applied before the first mount, so the capture is a
 * first-paint render) and 200 % zoom. Zoom is not a page parameter: the driver
 * halves the CSS viewport and doubles the device pixel ratio, which is the
 * layout a real browser zoom produces (media queries, container queries and
 * clipping all see the halved viewport). A CSS `zoom: 2` on the root would
 * leave those queries at the unzoomed width, so the preview does not offer one.
 *
 * Scenarios: `queue`, `review`, `detail`, `states`, `bulk`, `shortcuts`,
 * `settled`, `page`, `card`, `panel`, `history`, `export`, `settings`.
 * `node scripts/ui-shots.mjs --list` prints them. The `page` scenario also takes
 * `state=grouped` (Session grouping), `state=empty` (the empty section), or
 * `state=review` / `state=review-expanded` (the Review section over a curated
 * sibling-set snapshot) through the same real page; `card` takes
 * `state=second` or `state=receipt`, `panel` takes `state=empty` or
 * `state=offline`, and the Phase 7 seats take `state=archive`/`state=empty`
 * (`history`), `state=archive`/`state=empty` (`export`), or
 * `state=unavailable`/`state=failed` (`settings`).
 *
 * @module scripts/ui-shots/entry
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Button, ICON_SYMBOLS } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'

import {
  AnswerForm,
  BulkBar,
  DETAIL_COMPONENT_STYLES,
  FIXTURE_NOW,
  FilterBar,
  GroupHeader,
  ItemDetail,
  OutcomeNotice,
  QUEUE_COMPONENT_STYLES,
  QueueHeader,
  QueueRow,
  ReviewRow,
  SelectionToolbar,
  ShortcutSheet,
  SnoozeMenu,
  StatePanel,
  type FilterBarValue,
  type FilterOption,
} from '../../src/client/ui/components/index'
import {
  FIXTURE_NOW,
  fixtureId,
  fixtureOf,
  makeItem,
  queueFixture,
  type FixtureKey,
} from '../../src/client/ui/components/fixtures'
import {
  PAGE_STYLES,
  REGISTER_STYLES,
  ROW_STYLES,
  SETTINGS_STYLES,
} from '../../src/client/styles'
import { createAnswerSignalStore } from '../../src/client/data/answer-signal'
import type { CandidateActions } from '../../src/client/data/candidate-actions'
import { SUPPORTED_DOMAIN_VERSION } from '../../src/client/data/compat'
import { createDiagnostics } from '../../src/client/data/diagnostics'
import { createFeatureFlags } from '../../src/client/data/flags'
import type { InboxState } from '../../src/client/data/inbox-store'
import { OpenItemsRpcError, type InboxTransport, type SettingsTransport } from '../../src/client/data/transport'
import { INITIAL_REGISTER_FILTERS } from '../../src/client/derive/register-view'
import type { RegisterState, RegisterStore } from '../../src/client/data/register-store'
import { cardEn, type OpenItemsCardKey } from '../../src/client/ui/card/card-locales'
import type { CardTransport, ChatSelectorHook, RaiseCardProps } from '../../src/client/ui/card/slot-contracts'
import { CARD_STYLES } from '../../src/client/ui/card/card-styles'
import { RaiseCard } from '../../src/client/ui/card/RaiseCard'
import { OpenItemsPanel } from '../../src/client/ui/panel/OpenItemsPanel'
import { PANEL_STYLES } from '../../src/client/ui/panel/panelStyles'
import type { OpenItemsPanelInjected, OpenItemsPanelProps } from '../../src/client/ui/panel/OpenItemsPanel'
import { ExportDialog, type ExportDialogProps } from '../../src/client/ui/register/export-dialog'
import { RegisterTab } from '../../src/client/ui/register/register-tab'
import { createSettingsController, type SettingsController } from '../../src/client/ui/settings/controller'
import { SettingsPage, type SettingsPageProps } from '../../src/client/ui/settings/SettingsPage'
import type { RaiseChatNodeLike, RaiseChatSnapshotLike } from '../../src/client/ui/card/raises'
import {
  at as registerAt,
  makeAnswered,
  makeArchived,
  makeDetected,
  makeDismissed,
  makeInFlight,
  makeRecent,
  makeSuperseded,
  NOW as REGISTER_NOW,
} from '../../tests/client/register-fixtures'
import {
  ALL_WORKSPACES,
  createPageStore,
  type GroupBy,
} from '../../src/client/data/page-store'
import type { AnswerPlan, SettleController } from '../../src/client/data/settle'
import {
  actionText,
  sectionText,
} from '../../src/client/data/copy-contract'
import {
  candidateSiblingKeyOf,
  groupQueue,
  queueReasonsOf,
  type ShowingFacts,
} from '../../src/client/derive/queue'
import type { InboxPageInjected, InboxPageProps } from '../../src/client/ui/page-contract'
import { QueuePageV2 } from '../../src/client/ui/page-v2'
import { PAGE_V2_STYLES } from '../../src/client/ui/page-v2-styles'
import { siblingCollapseKeyOf } from '../../src/client/ui/page-v2/review'
import {
  STORE_SCHEMA_VERSION,
  type CardItem,
  type CardMeta,
  type InboxSnapshot,
  type InboxSort,
  type OpenItemKind,
  type OpenItemRecord,
  type SessionInboxRow,
  type WorkspaceInboxRow,
} from '../../src/shared/schema'
import {
  PROTOCOL_VERSION,
  type CandidateExpiryReport,
  type HelloValue,
  type ReplyRequest,
  type ReplyValue,
  type SettingsRecord,
} from '../../src/shared/protocol'
import { isCandidateRecord, isNeedsYouRecord } from '../../src/shared/records'
import { t } from '../../tests/client/components/test-translate'

declare global {
  interface Window {
    __ready?: boolean
    __preview?: { scenario: string; params: Record<string, string> }
  }
}

/** The one clock every component receives (fixtures are relative to it). */
const NOW = FIXTURE_NOW
const noop = (): void => {}

const SCENARIOS = [
  'queue', 'review', 'detail', 'states', 'bulk', 'shortcuts', 'settled', 'page', 'card', 'panel',
  'history', 'export', 'settings',
] as const
type Scenario = (typeof SCENARIOS)[number]

/** Workspace facet options drawn from the fixture catalogue's workspaces. */
const WORKSPACE_OPTIONS: readonly FilterOption[] = [
  { value: 'workspace-fixture-harness', label: 'Harness' },
  { value: 'workspace-fixture-registry', label: 'Registry' },
  { value: 'workspace-fixture-site', label: 'Site' },
]

/** Session facet options drawn from the fixture catalogue's sessions. */
const SESSION_OPTIONS: readonly FilterOption[] = [
  { value: 'session-fixture-foundations', label: 'Shared UI foundations' },
  { value: 'session-fixture-release', label: 'Release review' },
  { value: 'session-fixture-migration', label: 'Schema migration' },
  { value: 'session-fixture-search', label: 'Search scope audit' },
  { value: 'session-fixture-a11y', label: 'Accessibility pass' },
  { value: 'session-fixture-docs', label: 'Client foundation docs' },
]

// ---------------------------------------------------------------------------
// Harness chrome only (not product styles). Token-only, so it follows the
// theme; every class is `pv-` prefixed and never reaches a component.
// ---------------------------------------------------------------------------
const PREVIEW_CHROME_STYLES = `
.pv-root {
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  display: flex;
  flex-direction: column;
  font: var(--dsw-font-xs-13);
  gap: 16px;
  min-height: 100%;
  padding: 20px;
}
@media (max-width: 640px) {
  .pv-root { padding: 12px; }
}
.pv-bar {
  align-items: baseline;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  font: var(--dsw-font-xs-13);
  gap: 8px;
}
.pv-grid {
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
  min-width: 0;
}
.pv-grid--wide {
  grid-template-columns: repeat(auto-fit, minmax(min(560px, 100%), 1fr));
}
.pv-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.pv-card {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 16px;
}
.pv-label {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xs-13);
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.pv-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
  margin: 0;
  padding: 0;
}
.pv-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.pv-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
/* Seat of the real Phase 4 page. The page owns its frame and its internal
   scroll panes (PAGE_V2_STYLES sets height: 100%); a still review wants the
   whole page in one capture, so the harness lets it size to its content instead
   of cropping to a simulated host viewport. No other page rule is overridden. */
.pv-pagehost {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}
.pv-pagehost > .dsh-oi-v2page {
  height: auto;
}
/* Conversation-like seat of the raise card: the chat column's width and padding
   plus one modelled prose line above the Turn tail. The card's own geometry and
   the 4 px tool-row margin are the component's. */
.pv-chat {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-inline: auto;
  max-width: 760px;
  min-width: 0;
  padding: 4px 20px 24px;
  width: 100%;
}
.pv-prose {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13);
  line-height: 1.6;
  margin: 0;
  overflow-wrap: anywhere;
}
.pv-proseMeta {
  color: var(--dsw-alias-label-tertiary);
  display: block;
  font: var(--dsw-font-xxxs-11);
  margin-top: 4px;
}
/* Right-sidebar seat of the session panel: a fixed, clipped host box, which is
   the contract the tab body declares (height: 100%, body owns the scroll). */
.pv-panelhost {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  flex: none;
  height: 1000px;
  margin-inline: auto;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  width: 390px;
}
@media (max-width: 640px) {
  .pv-chat { padding: 0 12px 16px; }
  .pv-panelhost { border-radius: var(--dsw-radius-md); height: 1060px; }
}
/* Export seat: the History list the real dialog opens over. Harness chrome only
   (the modal mask dims and blurs it), modelled as material and row shapes — no
   fake History copy sits behind the real export surface. */
.pv-exportBackdrop {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 720px;
  overflow: hidden;
  padding: 16px;
}
.pv-fauxHeading {
  background: var(--dsw-alias-label-tertiary);
  border-radius: 999px;
  height: 9px;
  margin: 2px 2px 4px;
  opacity: 0.5;
  width: 96px;
}
.pv-fauxFilters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 2px 6px;
}
.pv-fauxChip {
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  height: 24px;
  width: 92px;
}
.pv-fauxChip--wide { width: 148px; }
.pv-fauxRow {
  background: var(--dsw-alias-settings-card-fill);
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 12px;
}
.pv-fauxLine {
  background: var(--dsw-alias-border-l1);
  border-radius: 999px;
  height: 7px;
  width: 34%;
}
.pv-fauxLine--wide { width: 62%; }
.pv-fauxLine--mid { width: 46%; }
/* Settings shell: a narrow panel-material seat, because the real Settings
   surface is a content column inside the host's settings dialog, not a page. */
.pv-settingshost {
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-panel);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  margin-inline: auto;
  max-width: 100%;
  min-width: 0;
  padding: 20px 24px 12px;
  width: 680px;
}
@media (max-width: 640px) {
  .pv-settingshost { border-radius: var(--dsw-radius-lg); padding: 16px 16px 8px; }
}
`
const previewStyle = document.createElement('style')
previewStyle.dataset.previewStyles = 'components'
// `.dsh-oi-visually-hidden` is the one app-level utility the components
// compose with (ItemDetail's severity line). Its rule lives in the shipped
// `src/client/styles.ts`; the preview copies that rule verbatim so the
// component renders exactly as in the GUI (see README fidelity notes).
const APP_UTILITY_STYLES = `
.dsh-oi-visually-hidden {
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}
`
previewStyle.textContent = `${QUEUE_COMPONENT_STYLES}\n${DETAIL_COMPONENT_STYLES}\n${PAGE_V2_STYLES}\n${APP_UTILITY_STYLES}`
document.head.append(previewStyle)
const chromeStyle = document.createElement('style')
chromeStyle.dataset.previewStyles = 'chrome'
chromeStyle.textContent = PREVIEW_CHROME_STYLES
document.head.append(chromeStyle)

/**
 * Mount the host's product-icon sprite.
 *
 * `dsh-client-ui-theme` normally keeps a hidden `<svg data-dsh-icon-sprite>` of
 * `<symbol>` definitions in `document.body`; the components' icons are `<use
 * href="#dsw-icon-…">` references into it (that is why they are blank without
 * the sprite). The preview has no theme plugin, so this replicates the theme's
 * own `toSymbol` mount from the same `ICON_SYMBOLS` artwork the host uses —
 * no icon artwork is re-drawn here.
 */
function installIconSprite(): void {
  const SVG_NS = 'http://www.w3.org/2000/svg'
  const dropped = new Set(['width', 'height', 'xmlns', 'class', 'aria-hidden'])
  const sprite = document.createElementNS(SVG_NS, 'svg')
  sprite.setAttribute('aria-hidden', 'true')
  sprite.setAttribute('data-dsh-icon-sprite', '')
  sprite.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
  for (const [id, markup] of Object.entries(ICON_SYMBOLS)) {
    const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
    const symbol = document.createElementNS(SVG_NS, 'symbol')
    for (const { name, value } of [...root.attributes]) {
      if (!dropped.has(name)) symbol.setAttribute(name, value)
    }
    symbol.id = id
    symbol.append(...[...root.childNodes].map(node => document.importNode(node, true)))
    sprite.append(symbol)
  }
  document.body.prepend(sprite)
}
installIconSprite()

/** Read scenario parameters from the query string and the hash (hash wins). */
function readParams(): Record<string, string> {
  const merged = new URLSearchParams(window.location.search)
  for (const [key, value] of new URLSearchParams(window.location.hash.replace(/^#/u, ''))) {
    merged.set(key, value)
  }
  return Object.fromEntries(merged.entries())
}

/**
 * Resolve the requested scenario, defaulting to `queue`.
 * @param params - merged URL parameters.
 * @returns a known scenario name.
 */
function scenarioOf(params: Record<string, string>): Scenario {
  const requested = params.scenario
  return (SCENARIOS as readonly string[]).includes(requested ?? '')
    ? requested as Scenario
    : 'queue'
}

/** A tiny harness label above one demo block (dev chrome, not product copy). */
function Label({ children }: { readonly children: ReactNode }): ReactNode {
  return <p className="pv-label">{children}</p>
}

/** Wrap one demo block in harness chrome. */
function Card({ label, children }: { readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <div className="pv-card">
      <Label>{label}</Label>
      {children}
    </div>
  )
}

/** One full page header + filter band, shared by the queue-derived scenarios. */
function QueueChrome(): ReactNode {
  const [filters, setFilters] = useState<FilterBarValue>({ search: '', workspace: ALL_WORKSPACES })
  const [groupBy, setGroupBy] = useState<GroupBy>('session')
  const [sort, setSort] = useState<InboxSort>('urgency')
  const scope: ShowingFacts = { shown: 15, total: 15, filters: [], narrowed: false }
  return (
    <>
      <QueueHeader
        t={t}
        counts={{ needsYou: 9, review: 2 }}
        newSinceCount={4}
        onRefresh={noop}
        secondary={(
          <Button size="sm" variant="ghost" onClick={noop}>
            {t('contract.section.history')}
          </Button>
        )}
      />
      <FilterBar
        t={t}
        value={filters}
        onChange={patch => { setFilters(current => ({ ...current, ...patch })) }}
        workspaceOptions={WORKSPACE_OPTIONS}
        sessionOptions={SESSION_OPTIONS}
        groupBy={groupBy}
        onGroupBy={setGroupBy}
        sort={sort}
        onSort={setSort}
        scope={scope}
        wholePopulationSearch
        onClear={() => { setFilters({ search: '', workspace: ALL_WORKSPACES }) }}
      />
    </>
  )
}

/** One row's quiet actions (the approval fixtures expose Allow once / Deny). */
function rowActionsFor(itemId: string, kind: string): ReactNode {
  if (kind !== 'approval') return undefined
  return (
    <div className="pv-row" data-for={itemId}>
      <Button size="sm" variant="primary" onClick={noop}>{actionText(t, 'allowOnce')}</Button>
      <Button size="sm" variant="outline" onClick={noop}>{actionText(t, 'deny')}</Button>
    </div>
  )
}

/**
 * `queue`: page header, filter band, a section heading and Session groups of
 * scan rows from `queueFixture()` — the production list shape.
 */
function QueueScenario(): ReactNode {
  const items = queueFixture()
  const [selectedId, setSelectedId] = useState<string>(items[0]?.id ?? '')
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set(['session-fixture-docs']))
  const grouping = groupQueue(items, 'session')
  if (grouping.by !== 'session') return null
  const count = items.length
  return (
    <div className="pv-root" data-scenario="queue">
      <div className="pv-bar"><span>Open items — shared components</span></div>
      <QueueChrome />
      <div className="pv-section">
        <GroupHeader
          t={t}
          kind="section"
          label={sectionText(t, 'needsYou')}
          count={count}
          open
          onToggle={noop}
          updatedAt={NOW - 30 * 60_000}
          now={NOW}
        />
        <ul className="pv-list">
          {grouping.groups.map(group => {
            const open = !closed.has(group.sessionId)
            return (
              <li key={group.sessionId} className="pv-section">
                <GroupHeader
                  t={t}
                  kind="session"
                  label={group.title ?? t('detail.untitledSession')}
                  count={group.items.length}
                  open={open}
                  onToggle={() => {
                    setClosed(current => {
                      const next = new Set(current)
                      if (next.has(group.sessionId)) next.delete(group.sessionId)
                      else next.add(group.sessionId)
                      return next
                    })
                  }}
                  updatedAt={group.updatedAt}
                  now={NOW}
                  sessionId={group.sessionId}
                  onOpenSession={noop}
                />
                {open && (
                  <ul className="pv-list">
                    {group.items.map(item => (
                      <QueueRow
                        key={item.id}
                        item={item}
                        t={t}
                        now={NOW}
                        selected={item.id === selectedId}
                        onSelect={setSelectedId}
                        actions={rowActionsFor(item.id, item.kind)}
                      />
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/**
 * `review`: the review projection in its idle, selected, pending, refused and
 * long-title states.
 */
function ReviewScenario(): ReactNode {
  const candidate = fixtureOf('candidate')
  const second = queueFixture()[7] ?? candidate
  const long = fixtureOf('longTitle')
  return (
    <div className="pv-root" data-scenario="review">
      <div className="pv-bar"><span>Review rows</span></div>
      <div className="pv-grid">
        <Card label="idle">
          <ul className="pv-list">
            <ReviewRow
              item={candidate}
              t={t}
              now={NOW}
              kind={candidate.kind}
              onSelect={noop}
              onPromote={noop}
              onSuppress={noop}
            />
          </ul>
        </Card>
        <Card label="selected">
          <ul className="pv-list">
            <ReviewRow
              item={second}
              t={t}
              now={NOW}
              kind={second.kind}
              selected
              onSelect={noop}
              onPromote={noop}
              onSuppress={noop}
            />
          </ul>
        </Card>
        <Card label="pending">
          <ul className="pv-list">
            <ReviewRow
              item={candidate}
              t={t}
              now={NOW}
              kind={candidate.kind}
              pending
              onSelect={noop}
              onPromote={noop}
              onSuppress={noop}
            />
          </ul>
        </Card>
        <Card label="refused write + retry">
          <ul className="pv-list">
            <ReviewRow
              item={candidate}
              t={t}
              now={NOW}
              kind={candidate.kind}
              failure={{ retry: 'promote', message: 'The item register rejected the write.' }}
              onSelect={noop}
              onPromote={noop}
              onSuppress={noop}
              onRetry={noop}
            />
          </ul>
        </Card>
        <Card label="long title (two-line budget)">
          <ul className="pv-list">
            <ReviewRow
              item={long}
              t={t}
              now={NOW}
              kind={long.kind}
              onSelect={noop}
              onPromote={noop}
              onSuppress={noop}
            />
          </ul>
        </Card>
      </div>
    </div>
  )
}

/** Build the detail of one fixture with an answer-form slot. */
function detailOf(
  key: FixtureKey,
  answerForm?: ReactNode,
  extras: { readonly snoozeMenu?: ReactNode; readonly onBack?: boolean } = {},
): ReactNode {
  const item = fixtureOf(key)
  return (
    <ItemDetail
      t={t}
      item={item}
      now={NOW}
      reasons={queueReasonsOf(item, { now: NOW })}
      {...(answerForm === undefined ? {} : { answerForm })}
      {...(extras.snoozeMenu === undefined ? {} : { snoozeMenu: extras.snoozeMenu })}
      onDismiss={noop}
      onOpenSession={noop}
      {...(extras.onBack === true ? { onBack: noop } : {})}
    />
  )
}

/**
 * `detail`: ItemDetail with each AnswerForm shape, the open snooze menu and
 * both OutcomeNotice seats.
 */
function DetailScenario(): ReactNode {
  const option = fixtureOf('optionQuestion')
  const text = fixtureOf('freeTextDecision')
  const approval = fixtureOf('authoredApproval')
  const snoozed = fixtureOf('snoozed')
  const failed = fixtureOf('failedDelivery')
  return (
    <div className="pv-root" data-scenario="detail">
      <div className="pv-bar"><span>Item detail + answer form</span></div>
      <div className="pv-grid pv-grid--wide">
        <Card label="answer: options">
          {detailOf('optionQuestion', (
            <AnswerForm
              t={t}
              options={option.options ?? []}
              onAnswer={noop}
            />
          ))}
        </Card>
        <Card label="answer: free text">
          {detailOf('freeTextDecision', (
            <AnswerForm t={t} freeText onAnswer={noop} />
          ))}
        </Card>
        <Card label="answer: approval">
          {detailOf('authoredApproval', (
            <AnswerForm
              t={t}
              approval={{
                title: approval.title,
                session: approval.source.sessionTitle ?? 'Release review',
                turn: approval.source.turn,
                authored: true,
              }}
              onAnswer={noop}
              onAllow={noop}
              onDeny={noop}
            />
          ))}
        </Card>
        <Card label="snooze menu (open, change mode)">
          {detailOf('snoozed', undefined, {
            snoozeMenu: (
              <SnoozeMenu
                t={t}
                open
                onOpenChange={noop}
                now={NOW}
                snoozedUntil={snoozed.snoozedUntil}
                onSnooze={noop}
                onWakeNow={noop}
              />
            ),
          })}
        </Card>
        <Card label="outcome: inline applied">
          <OutcomeNotice t={t} claim="applied" onUndo={noop} />
          <OutcomeNotice t={t} claim="failed" reason={failed.deliveries.at(-1)?.failure?.message ?? 'not sent'} onRetry={noop} />
        </Card>
        <Card label="outcome: toast">
          <OutcomeNotice t={t} variant="toast" claim="sent" session="Release review" />
          <OutcomeNotice t={t} variant="toast" claim="acknowledged" />
        </Card>
        <Card label="answer: disabled">
          <AnswerForm
            t={t}
            freeText
            disabled
            disabledReason="The session is offline."
            onAnswer={noop}
          />
        </Card>
        <Card label="answer: inline wake confirmation">
          <AnswerForm
            t={t}
            freeText
            awaitingWake
            sessionTitle="Schema migration"
            onAnswer={noop}
            onConfirmWake={noop}
            onCancelWake={noop}
          />
        </Card>
      </div>
    </div>
  )
}

/**
 * `states`: the six StatePanel states side by side, plus the diagnostics
 * disclosure and the read-failed guard.
 */
function StatesScenario(): ReactNode {
  return (
    <div className="pv-root" data-scenario="states">
      <div className="pv-bar"><span>State panels</span></div>
      <div className="pv-grid">
        <Card label="loading"><StatePanel t={t} variant={{ kind: 'loading' }} /></Card>
        <Card label="empty (needs you)">
          <StatePanel t={t} variant={{ kind: 'empty', section: 'needsYou' }} />
        </Card>
        <Card label="filtered empty">
          <StatePanel
            t={t}
            variant={{ kind: 'filtered-empty' }}
            onClearFilters={noop}
          />
        </Card>
        <Card label="offline">
          <StatePanel
            t={t}
            variant={{ kind: 'offline', snapshotTime: '5m ago' }}
            onRetry={noop}
          />
        </Card>
        <Card label="error + diagnostics">
          <StatePanel
            t={t}
            variant={{ kind: 'error', message: 'The register could not be read.' }}
            onRetry={noop}
            diagnostics={{
              label: 'Diagnostics',
              content: <span>protocol 3 · domain 2 · scanned 0/1</span>,
            }}
          />
        </Card>
        <Card label="skew">
          <StatePanel t={t} variant={{ kind: 'skew', protocol: 3, domain: 2 }} />
        </Card>
        <Card label="read failed overrides empty">
          <StatePanel
            t={t}
            variant={{ kind: 'empty', section: 'history' }}
            readFailed={{ message: 'The history read failed.' }}
            onRetry={noop}
          />
        </Card>
        <Card label="empty (history)">
          <StatePanel t={t} variant={{ kind: 'empty', section: 'history' }} />
        </Card>
      </div>
    </div>
  )
}

/**
 * `bulk`: the sticky bulk bar in its idle, pending and undoable states.
 */
function BulkScenario(): ReactNode {
  return (
    <div className="pv-root" data-scenario="bulk">
      <div className="pv-bar"><span>Bulk selection bar</span></div>
      <div className="pv-stack">
        <Card label="selected — Needs you verbs">
          <SelectionToolbar
            t={t}
            selected={3}
            loaded={15}
            visible={12}
            onSelectAll={noop}
            onSelectVisible={noop}
            onClear={noop}
          />
          <BulkBar
            t={t}
            label="Selection"
            onClear={noop}
            verbs={(
              <>
                <Button size="sm" variant="outline" onClick={noop}>Dismiss selected</Button>
                <Button size="sm" variant="outline" onClick={noop}>Snooze selected</Button>
              </>
            )}
          />
        </Card>
        <Card label="selected — Review verbs">
          <SelectionToolbar
            t={t}
            selected={2}
            loaded={5}
            visible={5}
            onSelectAll={noop}
            onSelectVisible={noop}
            onClear={noop}
          />
          <BulkBar
            t={t}
            label="Selection"
            onClear={noop}
            verbs={(
              <>
                <Button size="sm" variant="primary" onClick={noop}>Confirm 2 as items</Button>
                <Button size="sm" variant="outline" onClick={noop}>Not an item</Button>
              </>
            )}
          />
        </Card>
        <Card label="pending">
          <SelectionToolbar
            t={t}
            selected={3}
            loaded={15}
            visible={12}
            pending
            onSelectAll={noop}
            onSelectVisible={noop}
            onClear={noop}
          />
          <BulkBar
            t={t}
            label="Selection"
            pending
            onClear={noop}
            verbs={(
              <>
                <Button size="sm" variant="outline" disabled onClick={noop}>Dismiss selected</Button>
                <Button size="sm" variant="outline" disabled onClick={noop}>Snooze selected</Button>
              </>
            )}
          />
        </Card>
        <Card label="with undo">
          <BulkBar
            t={t}
            label="Selection"
            onClear={noop}
            onUndo={noop}
            verbs={<Button size="sm" variant="outline" onClick={noop}>Dismiss selected</Button>}
          />
        </Card>
      </div>
    </div>
  )
}

/**
 * `shortcuts`: the keyboard sheet over a small queue, so the overlay's surface
 * and its relation to the page are visible.
 */
function ShortcutsScenario(): ReactNode {
  const items = queueFixture().slice(0, 4)
  return (
    <div className="pv-root" data-scenario="shortcuts">
      <div className="pv-bar"><span>Keyboard help overlay</span></div>
      <QueueChrome />
      <ul className="pv-list">
        {items.map(item => (
          <QueueRow key={item.id} item={item} t={t} now={NOW} onSelect={noop} />
        ))}
      </ul>
      <ShortcutSheet t={t} open primary="Ctrl" onClose={noop} />
    </div>
  )
}

/**
 * `settled`: the read-only ItemDetail seat of a settled record (the record
 * detail History can open). Named `settled` because `history` is the Phase 7
 * History tab itself.
 */
function SettledScenario(): ReactNode {
  const item = fixtureOf('resolved')
  return (
    <div className="pv-root" data-scenario="settled">
      <div className="pv-bar"><span>History detail (read-only)</span></div>
      <div className="pv-grid pv-grid--wide">
        <Card label="settled record">
          <ItemDetail
            t={t}
            item={item}
            now={NOW}
            readOnly
            onBack={noop}
            onOpenSession={noop}
          />
        </Card>
        <Card label="settled record: no open-session action">
          <ItemDetail
            t={t}
            item={{ ...item, resolution: { ...item.resolution!, kind: 'dismissed', actor: 'user' } }}
            now={NOW}
            readOnly
            onBack={noop}
          />
        </Card>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// `page`: the REAL Phase 4 page (`QueuePageV2`) over a hand-built injected
// face. The page, the page store, the flags, the answer signal, the diagnostics
// ring and every shared component it renders are the product's own modules; the
// fake here only supplies the app-scoped face the composition root injects.
// ---------------------------------------------------------------------------
/** Items of the page snapshot: the queue fixture plus the shapes it lacks. */
const PAGE_ITEMS: readonly OpenItemRecord[] = (() => {
  const curated = [fixtureOf('candidate'), fixtureOf('authoredApproval'), fixtureOf('awaiting')]
  const curatedKeys = new Set(curated.map(item => item.dedupeKey))
  // A real Host never merges two rows for one fingerprint, so the queue copies
  // whose dedupe key the curated fixtures repeat are dropped rather than
  // rendered twice.
  return [...queueFixture().filter(item => !curatedKeys.has(item.dedupeKey)), ...curated]
})()

/** The row the default page state opens in the detail pane (a blocking approval). */
const PAGE_SELECTED_ID = queueFixture()[0]?.id ?? ''

/**
 * The Review states' suggestions: one sibling set of three (same Session, turn
 * and detector, so the page collapses them into one group row) plus two lone
 * suggestions from other Sessions. `detectedBy: ['regex-gate']` is the
 * end-of-turn prose check, which is what makes each row's kind inferred and its
 * provenance line state the turn.
 */
const PAGE_REVIEW_ITEMS: readonly OpenItemRecord[] = [
  makeItem({
    id: fixtureId(401),
    tier: 'candidate',
    kind: 'question',
    severity: 3,
    title: 'Update the release notes before the tag',
    body: 'Suggested by the end-of-turn prose check in the foundations session.',
    quote: 'We should update the release notes before we tag the release candidate.',
    source: { sessionId: 'session-fixture-foundations', sessionTitle: 'Shared UI foundations', turn: 7 },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    detectedBy: ['regex-gate'],
    firstSeenAt: NOW - 9 * 60 * 60_000,
    lastSeenAt: NOW - 7 * 60 * 60_000,
    updatedAt: NOW - 7 * 60 * 60_000,
    dedupeKey: 'preview|review|release-notes',
  }),
  makeItem({
    id: fixtureId(402),
    tier: 'candidate',
    kind: 'decision',
    severity: 3,
    title: 'Add the migration note to the changelog',
    body: 'Suggested by the end-of-turn prose check in the foundations session.',
    quote: 'The changelog should mention the schema migration once it lands.',
    source: { sessionId: 'session-fixture-foundations', sessionTitle: 'Shared UI foundations', turn: 7 },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    detectedBy: ['regex-gate'],
    firstSeenAt: NOW - 8 * 60 * 60_000,
    lastSeenAt: NOW - 6 * 60 * 60_000,
    updatedAt: NOW - 6 * 60 * 60_000,
    dedupeKey: 'preview|review|changelog-migration',
  }),
  makeItem({
    id: fixtureId(403),
    tier: 'candidate',
    kind: 'question',
    severity: 3,
    title: 'Link the design doc from the README',
    body: 'Suggested by the end-of-turn prose check in the foundations session.',
    quote: 'It would help to link the design doc from the README.',
    source: { sessionId: 'session-fixture-foundations', sessionTitle: 'Shared UI foundations', turn: 7 },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    detectedBy: ['regex-gate'],
    firstSeenAt: NOW - 7 * 60 * 60_000,
    lastSeenAt: NOW - 5 * 60 * 60_000,
    updatedAt: NOW - 5 * 60 * 60_000,
    dedupeKey: 'preview|review|readme-design-doc',
  }),
  makeItem({
    id: fixtureId(404),
    tier: 'candidate',
    kind: 'decision',
    severity: 3,
    title: 'Archive the old palette aliases',
    body: 'Suggested by the end-of-turn prose check in the release session.',
    quote: 'We could archive the old aliases once the new palette lands.',
    source: { sessionId: 'session-fixture-release', sessionTitle: 'Release review', turn: 3 },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    detectedBy: ['regex-gate'],
    firstSeenAt: NOW - 6 * 60 * 60_000,
    lastSeenAt: NOW - 3 * 60 * 60_000,
    updatedAt: NOW - 3 * 60 * 60_000,
    dedupeKey: 'preview|review|palette-aliases',
  }),
  makeItem({
    id: fixtureId(406),
    tier: 'candidate',
    kind: 'follow-up',
    severity: 3,
    title: 'Plan left unfinished',
    body: '• Wire the rescan interval\n• Update the CHANGELOG\n\nThe session ended with plan items not completed.',
    quote: 'Wire the rescan interval',
    source: { sessionId: 'session-fixture-a11y', sessionTitle: 'Accessibility pass', turn: 2 },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    detectedBy: ['log-fold'],
    history: [{ at: NOW - 4 * 60 * 60_000, action: 'raised', detail: 'todo/write:unfinished-plan' }],
    firstSeenAt: NOW - 4 * 60 * 60_000,
    lastSeenAt: NOW - 2 * 60 * 60_000,
    updatedAt: NOW - 2 * 60 * 60_000,
    dedupeKey: 'preview|review|plan',
  }),
  makeItem({
    id: fixtureId(405),
    tier: 'candidate',
    kind: 'question',
    severity: 3,
    title: 'Document the keyboard focus order',
    body: 'Suggested by the end-of-turn prose check in the accessibility session.',
    quote: 'The focus order deserves a line in the accessibility notes.',
    source: { sessionId: 'session-fixture-a11y', sessionTitle: 'Accessibility pass', turn: 2 },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    detectedBy: ['regex-gate'],
    firstSeenAt: NOW - 5 * 60 * 60_000,
    lastSeenAt: NOW - 2 * 60 * 60_000,
    updatedAt: NOW - 2 * 60 * 60_000,
    dedupeKey: 'preview|review|focus-order',
  }),
]

/** The Host's automatic-closure aggregate (`hello.candidateExpiry`) of the Review states. */
const PAGE_REVIEW_EXPIRY: CandidateExpiryReport = {
  closed: 5,
  lastClosedAt: NOW - 40 * 60_000,
  reasons: [
    { code: 'prose-gate:expired-unreviewed', count: 3 },
    { code: 'user/message:superseded', count: 2 },
  ],
}

/** The durable last-visit marker the page captures on mount (three hours back). */
const PAGE_VISIT_MARKER = NOW - 3 * 60 * 60_000

/** One session row built from the fixture items that point at it. */
function pageSessionRowOf(items: readonly OpenItemRecord[], sessionId: string): SessionInboxRow {
  const rows = items.filter(item => item.source.sessionId === sessionId)
  const source = rows[0]?.source
  return {
    sessionId,
    ...(source?.sessionTitle === undefined ? {} : { title: source.sessionTitle }),
    ...(source?.workspace?.workspaceId === undefined ? {} : { workspaceId: source.workspace.workspaceId }),
    ...(source?.workspace?.title === undefined ? {} : { workspaceTitle: source.workspace.title }),
    updatedAt: Math.max(...rows.map(item => item.updatedAt)),
    running: false,
    archived: false,
    counts: {
      needsYou: rows.filter(item => isNeedsYouRecord(item)).length,
      awaiting: rows.filter(item => item.state === 'awaiting').length,
    },
  }
}

/** Workspace id of one fixture item, if its snapshot carries one. */
function workspaceIdOf(item: OpenItemRecord): string | undefined {
  return item.source.workspace?.workspaceId
}

/** One workspace row built from the fixture items owned by it. */
function pageWorkspaceRowOf(items: readonly OpenItemRecord[], workspaceId: string): WorkspaceInboxRow {
  const rows = items.filter(item => workspaceIdOf(item) === workspaceId)
  const workspace = rows[0]?.source.workspace
  return {
    workspaceId,
    title: workspace?.title ?? workspaceId,
    ...(workspace?.path === undefined ? {} : { path: workspace.path }),
    removed: false,
    itemCount: rows.length,
    sessionCount: new Set(rows.map(item => item.source.sessionId)).size,
  }
}

/**
 * Build the snapshot shape the page/store expects (counts match the locked
 * predicates, sessions/workspaces match the fixture ownership).
 * @param items - live records of the snapshot.
 * @returns one Host-shaped `InboxSnapshot`.
 */
function pageSnapshotOf(items: readonly OpenItemRecord[]): InboxSnapshot {
  const live = items.filter(item => item.deletedAt === undefined)
  const sessionIds = [...new Set(live.map(item => item.source.sessionId))]
  const workspaceIds = [...new Set(live.map(workspaceIdOf).filter((id): id is string => id !== undefined))]
  return {
    revision: 1,
    generatedAt: NOW,
    items: live,
    sessions: sessionIds.map(sessionId => pageSessionRowOf(live, sessionId)),
    workspaces: workspaceIds.map(workspaceId => pageWorkspaceRowOf(live, workspaceId)),
    counts: {
      needsYou: live.filter(item => isNeedsYouRecord(item)).length,
      candidates: live.filter(item => isCandidateRecord(item)).length,
      awaiting: live.filter(item => item.state === 'awaiting').length,
      snoozed: live.filter(item => item.state === 'snoozed').length,
      resolved: live.filter(item => item.state === 'resolved' || item.state === 'archived').length,
      newSinceLastVisit: live.filter(item => isNeedsYouRecord(item) && item.firstSeenAt >= PAGE_VISIT_MARKER).length,
      earlierRecordsPruned: false,
    },
    refreshing: false,
  }
}

/** The populated snapshot; the empty state reuses the same schema with no rows. */
const PAGE_SNAPSHOT = pageSnapshotOf(PAGE_ITEMS)
/** The Review states' snapshot: five live suggestions, no Needs-you rows. */
const PAGE_REVIEW_SNAPSHOT = pageSnapshotOf(PAGE_REVIEW_ITEMS)
const EMPTY_PAGE_SNAPSHOT: InboxSnapshot = {
  revision: 1,
  generatedAt: NOW,
  items: [],
  sessions: [],
  workspaces: [],
  counts: {
    needsYou: 0,
    candidates: 0,
    awaiting: 0,
    snoozed: 0,
    resolved: 0,
    newSinceLastVisit: 0,
    earlierRecordsPruned: false,
  },
  refreshing: false,
}

/**
 * A capability probe at the shipped protocol/domain versions, every capability on.
 * @param snapshot - the snapshot whose counts the probe reports.
 * @param expiry - optional automatic-closure aggregate (`hello.candidateExpiry`);
 * absent leaves the page making no expiry claim, like an older Host.
 * @returns the probe value.
 */
function pageHelloOf(snapshot: InboxSnapshot, expiry?: CandidateExpiryReport): HelloValue {
  return {
    protocol: PROTOCOL_VERSION,
    domainVersion: SUPPORTED_DOMAIN_VERSION,
    schemaVersion: STORE_SCHEMA_VERSION,
    installId: 'preview-install',
    capabilities: {
      canSettleClient: true,
      canHostSettle: true,
      canDeliver: true,
      canRegister: true,
      hasContextLine: true,
      canSearch: true,
      canSort: true,
      canSnoozeWake: true,
      canBatch: true,
      hasExpiryReport: true,
    },
    counts: {
      needsYou: snapshot.counts.needsYou,
      candidates: snapshot.counts.candidates,
      awaiting: snapshot.counts.awaiting,
    },
    earlierRecordsPruned: false,
    capture: {
      mounted: true,
      projection: true,
      live: true,
      backfill: false,
      cursors: 12,
      catalogSessions: 6,
    },
    ...(expiry === undefined ? {} : { candidateExpiry: expiry }),
  }
}

/** The page's answer seam: reports every track available and never touches a Host. */
function previewSettle(): SettleController {
  const messagePlan: AnswerPlan = {
    track: 'message', settles: false, steers: false, requiresWakeConfirmation: false,
  }
  const settlePlan: AnswerPlan = {
    track: 'client-settle', settles: true, steers: false, requiresWakeConfirmation: false,
  }
  return {
    capabilities: () => ({ clientSettle: true, hostSettle: true, message: true }),
    routeFor: item => (item.kind === 'approval' ? 'message' : 'client-settle'),
    planFor: item => (item.kind === 'approval' ? messagePlan : settlePlan),
    canAnswer: () => true,
    canDecideApproval: () => true,
    answer: async (item, _payload, options) => ({
      kind: 'sent',
      reply: {} as ReplyValue,
      deliveryId: options?.deliveryId ?? `preview-delivery-${item.id}`,
    }),
  }
}

/** Candidate seams: a static preview always accepts the (never clicked) write. */
const PREVIEW_CANDIDATES: CandidateActions = {
  promote: async () => ({ ok: true }),
  suppress: async () => ({ ok: true }),
  promoteMany: async targets => ({ confirmed: targets.length, failed: 0, failures: [] }),
}

/**
 * Assemble the injected face the composition root would give the page.
 * @param mode - the page state to open: the shipped default (flat D1 queue),
 * the session-grouped view of the same list, the empty section, or the Review
 * section with its sibling group collapsed (`review`) or expanded
 * (`review-expanded`).
 * @returns props of the real page.
 */
function createPageProps(
  mode: 'default' | 'grouped' | 'empty' | 'review' | 'review-expanded' | 'review-selected' | 'review-plan' | 'review-bulk',
): InboxPageProps {
  const empty = mode === 'empty'
  const review = mode === 'review'
    || mode === 'review-expanded'
    || mode === 'review-selected'
    || mode === 'review-plan'
    || mode === 'review-bulk'
  const snapshot = empty
    ? EMPTY_PAGE_SNAPSHOT
    : review
      ? PAGE_REVIEW_SNAPSHOT
      : PAGE_SNAPSHOT
  // A section switch re-reads the section: the section pending guard compares
  // this key with the store's tab, so it has to name the tab actually shown.
  const readKey = review ? 'candidates' : 'needs-you'
  const state: InboxState = {
    status: 'ready',
    snapshot,
    hello: pageHelloOf(snapshot, review ? PAGE_REVIEW_EXPIRY : undefined),
    error: undefined,
    offline: false,
    lastReadAt: NOW - 60_000,
    refreshing: false,
    loadingMore: false,
    loadMoreError: undefined,
    requestedKey: readKey,
    readKey,
  }
  const source: ObservableSnapshot<InboxState> = {
    getSnapshot: () => state,
    subscribe: () => () => {},
  }
  // The slot's `hooks` compartment is a snapshot selector; no zustand store is
  // involved, so the page's `useSnap(state => state)` reads the same state.
  function useSnap<S>(selector: (state: InboxState) => S): S {
    return useSyncExternalStore(source.subscribe, () => selector(source.getSnapshot()))
  }
  // The real app-scoped store. The shipped default is the flat urgency-first
  // queue; the grouped variant seeds Session grouping, which is a reader choice
  // in the product and the only state that renders the page's group headers; the
  // Review variants open the candidates tab, which is the Review section.
  const page = createPageStore(mode === 'grouped' ? { groupBy: 'session' } : review ? { tab: 'candidates' } : {})
  if (!empty && !review) page.actions.select(PAGE_SELECTED_ID)
  if (mode === 'review') {
    // The group disclosure starts expanded (a sibling set hides nothing until
    // the reader folds it), so the collapsed shot fires the same real store
    // action the group header's toggle fires, just before the first render.
    const first = PAGE_REVIEW_ITEMS[0]
    if (first !== undefined) {
      page.actions.toggleCollapsed(siblingCollapseKeyOf(candidateSiblingKeyOf(first)))
    }
  }
  // The selected variants paint the decision pane itself: one prose suggestion
  // and one plan aggregate (whose body repeats its quote as the first item).
  if (mode === 'review-selected') page.actions.select(fixtureId(404))
  if (mode === 'review-plan') page.actions.select(fixtureId(406))
  if (mode === 'review-bulk') page.actions.selectMany([fixtureId(404), fixtureId(405)])
  const sessionTitles = new Map(snapshot.sessions.map(row => [row.sessionId, row.title]))
  const injected: InboxPageInjected = {
    hooks: { snap: source },
    page,
    refresh: noop,
    answerSignal: createAnswerSignalStore(() => NOW),
    flags: createFeatureFlags(),
    diagnostics: createDiagnostics({ now: () => NOW }),
    onOpened: noop,
    lastVisit: () => PAGE_VISIT_MARKER,
    loadMore: async () => {},
    openSession: noop,
    sessionTitle: sessionId => sessionTitles.get(sessionId),
    openInbox: noop,
    dismiss: async item => ({ item }),
    snooze: async item => ({ item }),
    candidates: PREVIEW_CANDIDATES,
    settle: previewSettle(),
  }
  return { t, useSnap, ...injected } as unknown as InboxPageProps
}

const PAGE_PROPS = createPageProps('default')
const GROUPED_PAGE_PROPS = createPageProps('grouped')
const EMPTY_PAGE_PROPS = createPageProps('empty')
const REVIEW_PAGE_PROPS = createPageProps('review')
const REVIEW_EXPANDED_PAGE_PROPS = createPageProps('review-expanded')
const REVIEW_SELECTED_PAGE_PROPS = createPageProps('review-selected')
const REVIEW_PLAN_PAGE_PROPS = createPageProps('review-plan')
const REVIEW_BULK_PAGE_PROPS = createPageProps('review-bulk')

/**
 * `page`: the real Phase 4 page over the fake app face, inside the same harness
 * label/frame every other scenario uses. `state=grouped` opens the Session-
 * grouped view of the same list; `state=empty` renders the empty section;
 * `state=review` opens the Review section with the sibling set folded and the
 * automatic-closure reasons disclosed; `state=review-expanded` opens the same
 * data with the sibling set unfolded.
 */
function PageScenario({ state }: { readonly state: string | undefined }): ReactNode {
  const variant = state === 'empty'
    ? 'empty'
    : state === 'grouped'
      ? 'grouped'
      : state === 'review'
        ? 'review'
        : state === 'review-expanded'
          ? 'review-expanded'
          : state === 'review-selected'
            ? 'review-selected'
            : state === 'review-plan'
              ? 'review-plan'
              : state === 'review-bulk'
                ? 'review-bulk'
                : 'default'
  const props = variant === 'empty'
    ? EMPTY_PAGE_PROPS
    : variant === 'grouped'
      ? GROUPED_PAGE_PROPS
      : variant === 'review'
        ? REVIEW_PAGE_PROPS
        : variant === 'review-expanded'
          ? REVIEW_EXPANDED_PAGE_PROPS
          : variant === 'review-selected'
            ? REVIEW_SELECTED_PAGE_PROPS
            : variant === 'review-plan'
              ? REVIEW_PLAN_PAGE_PROPS
              : variant === 'review-bulk'
                ? REVIEW_BULK_PAGE_PROPS
                : PAGE_PROPS
  // R3's reason breakdown is a reader disclosure (closed by first render), and
  // the page owns that local state with no injected seam. The collapsed shot
  // opens it exactly as a click would, so the capture shows why the Host closed
  // the five suggestions; the expanded shot keeps the default closed disclosure.
  useEffect(() => {
    if (variant !== 'review') return
    const why = document.querySelector<HTMLButtonElement>('button[aria-controls="dsh-oi-v2-decay-reasons"]')
    why?.click()
  }, [variant])
  return (
    <div className="pv-root" data-scenario="page" data-state={variant}>
      <div className="pv-bar"><span>Open items — shared components</span></div>
      <div className="pv-pagehost">
        <QueuePageV2 {...props} />
      </div>
    </div>
  )
}

/**
 * One reply value for the fakes: a static preview never clicks Answer, so this
 * only keeps the transport's shape honest (the real write path stays the
 * component's own).
 */
function previewReplyValue(item: OpenItemRecord, request: ReplyRequest): ReplyValue {
  return {
    item: { ...item, state: 'awaiting', version: item.version + 1, updatedAt: NOW },
    delivery: {
      deliveryId: request.deliveryId,
      at: NOW,
      track: 'session-message',
      payload: request.payload,
      state: 'delivered',
    },
    outcome: 'sent',
  }
}

// ---------------------------------------------------------------------------
// `card`: the REAL Phase 5 raise card (`RaiseCard`) in a conversation-like seat.
// The card, its item bodies, the shared answer options and the write path are
// the product's modules; the fake supplies the conversation slice the seat would
// inject (the Turn's Location index and its `open_items` tool results), the route
// face, the clock, and the prose line above the Turn tail.
// ---------------------------------------------------------------------------
/** Turn the seat renders (the fake Chat target holds exactly this Turn). */
const CARD_TURN = 4
/** The Turn's closing sequence; every recorded raise result sits before it. */
const CARD_SEQ = 40
const CARD_SESSION = 'session-fixture-foundations'
/** The one raising tool call of the Turn. */
const CARD_CALL_ID = 'call-raise-1'

/** One wire card row: the host `toCardItems` shape recorded in `tool/result.meta`. */
function cardRow(overrides: Partial<CardItem> = {}): CardItem {
  return {
    id: 'raise-item-1',
    kind: 'decision',
    state: 'open',
    title: 'Which registry should the migration use?',
    detailPreview: 'The migration cannot continue until the registry is chosen.',
    options: ['Corporate registry', 'Public npm'],
    blocking: true,
    version: 1,
    sessionId: CARD_SESSION,
    callId: CARD_CALL_ID,
    reply: { controls: ['option'], options: ['Corporate registry', 'Public npm'], freeText: false, requiresConfirm: false },
    ...overrides,
  }
}

/** Substitute `{name}` the way the card locale runtime does. */
function cardText(key: OpenItemsCardKey, params?: Record<string, string | number>): string {
  const template = cardEn[key] ?? String(key)
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/gu, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

/** One settled `open_items` root Tool row of the fake Turn. */
function cardToolNode(callId: string, seq: number, meta: unknown): RaiseChatNodeLike {
  return {
    kind: 'tool-call',
    data: {
      root: {
        kind: 'tool-result',
        seq,
        callId,
        name: 'open_items',
        meta,
        isError: false,
        content: [],
        subCalls: [],
      },
    },
  }
}

/** The two-node Chat target the raise seat reads: Turn membership plus the node reader. */
function cardChatOf(turn: number, nodes: readonly RaiseChatNodeLike[]): RaiseChatSnapshotLike {
  const keys: string[] = []
  const byKey = new Map<string, RaiseChatNodeLike>()
  for (const [index, node] of nodes.entries()) {
    const key = `card-node-${String(index)}`
    keys.push(key)
    byKey.set(key, node)
  }
  return {
    locations: { getTurn: requested => (requested === turn ? keys : []) },
    nodes: { get: key => byKey.get(key) },
  }
}

/** One durable record of an item the raise card already settled. */
function cardSettledRecord(id: string, title: string, answer: string): OpenItemRecord {
  const at = NOW - 12 * 60_000
  return makeItem({
    id,
    state: 'resolved',
    version: 2,
    title,
    body: 'The migration cannot continue until the registry is chosen.',
    options: [answer],
    source: { sessionId: CARD_SESSION, sessionTitle: 'Shared UI foundations', callId: CARD_CALL_ID, turn: CARD_TURN },
    reply: { controls: ['option'], options: [answer], freeText: false, requiresConfirm: false },
    resolution: { kind: 'answered', at, actor: 'user', payload: { type: 'option', option: answer }, deliveryId: 'preview-card-delivery' },
    resolvedAt: at,
    firstSeenAt: NOW - 95 * 60_000,
    lastSeenAt: at,
    updatedAt: at,
    detectedBy: ['tool'],
    dedupeKey: `preview|card|${id}`,
  })
}

const CARD_FIRST_ITEM = cardRow()
const CARD_RAISE_ITEMS: readonly CardItem[] = [
  CARD_FIRST_ITEM,
  cardRow({
    id: 'raise-item-2',
    title: 'Ship the migration as one pull request or two?',
    detailPreview: 'One review is simpler; two keep the host and client changes separable.',
    options: ['One pull request', 'Two pull requests'],
    blocking: false,
    reply: {
      controls: ['option'],
      options: ['One pull request', 'Two pull requests'],
      freeText: false,
      requiresConfirm: false,
    },
  }),
  cardRow({
    id: 'raise-item-3',
    kind: 'question',
    title: 'Keep the palette at five colours?',
    detailPreview: 'The five colours are load-bearing for the legend.',
    options: ['Keep five colours', 'Trim to three'],
    blocking: false,
    reply: { controls: ['option'], options: ['Keep five colours', 'Trim to three'], freeText: false, requiresConfirm: false },
  }),
]

/**
 * Assemble the props the turn-tail seat would compose for one fake Turn.
 * @param items - the wire rows this Turn's `open_items` result recorded.
 * @param records - durable records a hydration read returns (settled rows).
 * @returns the real `RaiseCard` props.
 */
function cardPropsOf(items: readonly CardItem[], records: readonly OpenItemRecord[] = []): RaiseCardProps {
  const meta: CardMeta = { v: 1, items, total: items.length, truncated: false }
  const chat = cardChatOf(CARD_TURN, [cardToolNode(CARD_CALL_ID, 12, meta)])
  const transport: CardTransport = {
    list: async () => ({ snapshot: pageSnapshotOf(records) }),
    reply: async request => previewReplyValue(records[0] ?? makeItem(), request),
    delivery: async () => ({}),
    dismiss: async () => ({ item: records[0] ?? makeItem() }),
    reopen: async () => ({ item: records[0] ?? makeItem() }),
  }
  const useChat: ChatSelectorHook = selector => selector(chat)
  return {
    turn: { turn: CARD_TURN, status: 'closed', end: { seq: CARD_SEQ } },
    seq: CARD_SEQ,
    openFile: noop,
    t: cardText,
    sessionId: CARD_SESSION,
    transport,
    openInbox: noop,
    now: () => NOW,
    answerSignal: createAnswerSignalStore(() => NOW),
    revealHarnessAsk: () => true,
    isSubagent: () => false,
    peerReadOnly: () => false,
    useChat,
  } as unknown as RaiseCardProps
}

const CARD_DEFAULT_PROPS = cardPropsOf(CARD_RAISE_ITEMS)
// Opening on item 2 is the card's own rule: the first raise row was settled
// elsewhere, so the seat positions on the first row that still needs a reader.
const CARD_SECOND_PROPS = cardPropsOf(CARD_RAISE_ITEMS, [
  cardSettledRecord(CARD_FIRST_ITEM.id, CARD_FIRST_ITEM.title, 'Corporate registry'),
])
// The raise is fully settled: the card collapses to the raise receipt, and the
// item keeps its durable receipt with the record pointer.
const CARD_RECEIPT_PROPS = cardPropsOf([CARD_FIRST_ITEM], [
  cardSettledRecord(CARD_FIRST_ITEM.id, CARD_FIRST_ITEM.title, 'Corporate registry'),
])

/**
 * `card`: the real raise card at a completed Turn's tail, under one modelled
 * prose line. `state=second` opens the pager on item 2 (item 1 settled
 * elsewhere); `state=receipt` renders the collapsed raise receipt.
 */
function CardScenario({ state }: { readonly state: string | undefined }): ReactNode {
  const variant = state === 'second' ? 'second' : state === 'receipt' ? 'receipt' : 'default'
  const props = variant === 'second'
    ? CARD_SECOND_PROPS
    : variant === 'receipt'
      ? CARD_RECEIPT_PROPS
      : CARD_DEFAULT_PROPS
  return (
    <div className="pv-root" data-scenario="card" data-state={variant}>
      <div className="pv-bar"><span>Open items — raise card</span></div>
      <div className="pv-chat">
        <p className="pv-prose">
          I reviewed the migration plan and need a few decisions before I continue.
          <span className="pv-proseMeta">Completed Turn 4 · preview</span>
        </p>
        <RaiseCard {...props} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// `panel`: the REAL Phase 5 session digest (`OpenItemsPanel`) in a
// right-sidebar-sized host box. The panel body, its store, its derive rules and
// the shared rows it renders are the product's modules; the fake supplies the
// route transport, the tab seat, the clock and the reveal/hand-off seams.
// ---------------------------------------------------------------------------
const PANEL_SESSION = 'session-fixture-foundations'

/** The tab seat the right sidebar would hand the body. */
const PANEL_TAB = {
  id: 'tab-open-items',
  kind: 'open-items',
  contentId: 'sidebar://open-items',
  title: 'Open items',
  visible: true,
  navigation: { address: 'sidebar://open-items', revision: 0 },
}

/** One panel fixture record in this session. */
function panelItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    source: { sessionId: PANEL_SESSION, sessionTitle: 'Shared UI foundations' },
    ...overrides,
  })
}

/** The three answerable/hand-off rows this session still owes the reader. */
const PANEL_NEEDS_YOU: readonly OpenItemRecord[] = [
  panelItem({
    id: fixtureId(201),
    kind: 'decision',
    severity: 1,
    blocking: true,
    title: 'Which registry should the migration use?',
    body: 'The migration cannot continue until the registry is chosen.',
    source: { sessionId: PANEL_SESSION, sessionTitle: 'Shared UI foundations', callId: 'call-panel-1' },
    options: ['Corporate registry', 'Public npm'],
    reply: { controls: ['option'], options: ['Corporate registry', 'Public npm'], freeText: false, requiresConfirm: false },
    detectedBy: ['tool'],
    firstSeenAt: NOW - 50 * 60_000,
    lastSeenAt: NOW - 20 * 60_000,
    updatedAt: NOW - 20 * 60_000,
    dedupeKey: 'preview|panel|registry',
  }),
  panelItem({
    id: fixtureId(202),
    severity: 2,
    title: 'Keep the palette at five colours or trim to three for the dark theme?',
    body: 'Five colours are load-bearing for the legend; three are safer in the dark theme.',
    source: { sessionId: PANEL_SESSION, sessionTitle: 'Shared UI foundations', callId: 'call-panel-2' },
    reply: { controls: ['text'], freeText: true, requiresConfirm: false },
    detectedBy: ['tool'],
    firstSeenAt: NOW - 2 * 60 * 60_000,
    lastSeenAt: NOW - 45 * 60_000,
    updatedAt: NOW - 45 * 60_000,
    dedupeKey: 'preview|panel|palette',
  }),
  panelItem({
    id: fixtureId(203),
    kind: 'question',
    severity: 2,
    blocking: true,
    title: 'Allow the dependency bump before the release?',
    body: 'The shipped question card is waiting in this conversation.',
    source: { sessionId: PANEL_SESSION, sessionTitle: 'Shared UI foundations', callId: 'call-panel-3' },
    reply: { controls: [], freeText: false, requiresConfirm: false },
    detectedBy: ['projection'],
    firstSeenAt: NOW - 3 * 60 * 60_000,
    lastSeenAt: NOW - 3 * 60 * 60_000,
    updatedAt: NOW - 3 * 60 * 60_000,
    dedupeKey: 'preview|panel|approval',
  }),
]

/** The answered-but-not-acknowledged row of the second band. */
const PANEL_WAITING = panelItem({
  id: fixtureId(204),
  state: 'awaiting',
  severity: 2,
  title: 'Registry choice sent — waiting on the agent',
  body: 'The answer was written; the session has not acted on it yet.',
  source: { sessionId: PANEL_SESSION, sessionTitle: 'Shared UI foundations', callId: 'call-panel-4' },
  reply: { controls: ['text'], freeText: true, requiresConfirm: false },
  detectedBy: ['tool'],
  acknowledgement: { state: 'pending' },
  firstSeenAt: NOW - 4 * 60 * 60_000,
  lastSeenAt: NOW - 25 * 60_000,
  updatedAt: NOW - 25 * 60_000,
  dedupeKey: 'preview|panel|waiting',
})

/** Two inferred candidates: counted for the Review hand-off, never rows. */
const PANEL_CANDIDATES: readonly OpenItemRecord[] = [
  panelItem({
    id: fixtureId(205),
    tier: 'candidate',
    kind: 'question',
    severity: 3,
    title: 'Consolidate the token aliases behind one palette',
    quote: 'We could consolidate the aliases and keep the five names as deprecated.',
    detectedBy: ['llm'],
    firstSeenAt: NOW - 6 * 60 * 60_000,
    lastSeenAt: NOW - 6 * 60 * 60_000,
    updatedAt: NOW - 6 * 60 * 60_000,
    dedupeKey: 'preview|panel|candidate-1',
  }),
  panelItem({
    id: fixtureId(206),
    tier: 'candidate',
    kind: 'decision',
    severity: 3,
    title: 'Add a feature flag around the compact panel header',
    quote: 'We could add a feature flag and remove it after the release.',
    detectedBy: ['regex-gate'],
    firstSeenAt: NOW - 8 * 60 * 60_000,
    lastSeenAt: NOW - 8 * 60 * 60_000,
    updatedAt: NOW - 8 * 60 * 60_000,
    dedupeKey: 'preview|panel|candidate-2',
  }),
]

/** The register page behind the collapsed History disclosure. */
const PANEL_RESOLVED: readonly OpenItemRecord[] = [
  panelItem({
    id: fixtureId(301),
    state: 'resolved',
    title: 'Keep the palette at five colours',
    resolvedAt: NOW - 2 * 60 * 60_000,
    resolution: { kind: 'answered', at: NOW - 2 * 60 * 60_000, actor: 'user', payload: { type: 'option', option: 'Keep five' } },
    firstSeenAt: NOW - 5 * 60 * 60_000,
    lastSeenAt: NOW - 2 * 60 * 60_000,
    updatedAt: NOW - 2 * 60 * 60_000,
    dedupeKey: 'preview|panel|resolved-1',
  }),
  panelItem({
    id: fixtureId(302),
    state: 'resolved',
    title: 'Approve the fixture registry migration',
    resolvedAt: NOW - 5 * 60 * 60_000,
    resolution: { kind: 'answered', at: NOW - 5 * 60 * 60_000, actor: 'user', payload: { type: 'approval', outcome: 'allow-once' } },
    firstSeenAt: NOW - 9 * 60 * 60_000,
    lastSeenAt: NOW - 5 * 60 * 60_000,
    updatedAt: NOW - 5 * 60 * 60_000,
    dedupeKey: 'preview|panel|resolved-2',
  }),
  panelItem({
    id: fixtureId(303),
    state: 'resolved',
    title: 'Ship the compact queue header',
    resolvedAt: NOW - 26 * 60 * 60_000,
    resolution: { kind: 'answered', at: NOW - 26 * 60 * 60_000, actor: 'user', payload: { type: 'option', option: 'Ship it' } },
    firstSeenAt: NOW - 32 * 60 * 60_000,
    lastSeenAt: NOW - 26 * 60 * 60_000,
    updatedAt: NOW - 26 * 60 * 60_000,
    dedupeKey: 'preview|panel|resolved-3',
  }),
  panelItem({
    id: fixtureId(304),
    state: 'resolved',
    title: 'Pick the keyboard-hint wording',
    resolvedAt: NOW - 50 * 60 * 60_000,
    resolution: { kind: 'dismissed', at: NOW - 50 * 60 * 60_000, actor: 'user', payload: { type: 'dismiss' } },
    firstSeenAt: NOW - 60 * 60 * 60_000,
    lastSeenAt: NOW - 50 * 60 * 60_000,
    updatedAt: NOW - 50 * 60 * 60_000,
    dedupeKey: 'preview|panel|resolved-4',
  }),
]

/** Scripted transport data of one panel state. */
interface PanelData {
  readonly items: readonly OpenItemRecord[]
  readonly resolved: readonly OpenItemRecord[]
  readonly resolvedTotal: number
  readonly globalOpen: number
  /** The first read fails at the carrier, which is the panel's cold offline state. */
  readonly offline: boolean
}

const PANEL_DATA: PanelData = {
  items: [...PANEL_NEEDS_YOU, PANEL_WAITING, ...PANEL_CANDIDATES],
  resolved: PANEL_RESOLVED,
  resolvedTotal: 4,
  globalOpen: 7,
  offline: false,
}

const PANEL_EMPTY_DATA: PanelData = { items: [], resolved: [], resolvedTotal: 0, globalOpen: 0, offline: false }

const PANEL_OFFLINE_DATA: PanelData = { ...PANEL_DATA, offline: true }

/** The fake route face behind the real panel store. */
function panelTransportOf(data: PanelData): InboxTransport {
  const hello = pageHelloOf({
    ...EMPTY_PAGE_SNAPSHOT,
    counts: { ...EMPTY_PAGE_SNAPSHOT.counts, needsYou: data.globalOpen },
  })
  return {
    hello: async () => hello,
    list: async () => {
      if (data.offline) throw new OpenItemsRpcError('transport', 'offline')
      return { snapshot: pageSnapshotOf(data.items) }
    },
    register: async () => ({ items: data.resolved, total: data.resolvedTotal, earlierRecordsPruned: false }),
    reply: async request => previewReplyValue(data.items[0] ?? makeItem(), request),
    delivery: async () => ({}),
    dismiss: async () => ({ item: data.items[0] ?? makeItem() }),
    snooze: async () => ({ item: data.items[0] ?? makeItem() }),
    reopen: async () => ({ item: data.items[0] ?? makeItem() }),
    delete: async () => ({ item: data.items[0] ?? makeItem() }),
  }
}

/**
 * Assemble the props the right-sidebar registration would compose for the body.
 * @param data - the scripted route data of this state.
 * @returns the real `OpenItemsPanel` props.
 */
function panelPropsOf(data: PanelData): OpenItemsPanelProps {
  const injected: OpenItemsPanelInjected = {
    transport: panelTransportOf(data),
    pollMs: 0,
    openInbox: noop,
    answerSignal: createAnswerSignalStore(() => NOW),
    onConnectionReset: () => () => {},
    reveal: () => 'revealed',
    handoff: () => 'revealed',
    canRevealAsk: true,
    clock: () => NOW,
  }
  return {
    ...injected,
    t,
    useTabInfo: () => ({ tab: PANEL_TAB }),
    sessionId: PANEL_SESSION,
  } as unknown as OpenItemsPanelProps
}

const PANEL_PROPS = panelPropsOf(PANEL_DATA)
const EMPTY_PANEL_PROPS = panelPropsOf(PANEL_EMPTY_DATA)
const OFFLINE_PANEL_PROPS = panelPropsOf(PANEL_OFFLINE_DATA)

/**
 * `panel`: the real session digest in a fixed right-sidebar box.
 * `state=empty` is the never-raised session; `state=offline` is a cold read
 * that failed at the carrier (the state panel owns the body).
 */
function PanelScenario({ state }: { readonly state: string | undefined }): ReactNode {
  const variant = state === 'empty' ? 'empty' : state === 'offline' ? 'offline' : 'default'
  const props = variant === 'empty'
    ? EMPTY_PANEL_PROPS
    : variant === 'offline'
      ? OFFLINE_PANEL_PROPS
      : PANEL_PROPS
  return (
    <div className="pv-root" data-scenario="panel" data-state={variant}>
      <div className="pv-bar"><span>Open items — session panel</span></div>
      <div className="pv-panelhost">
        <OpenItemsPanel {...props} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// `history`: the REAL Phase 7 History tab (`RegisterTab`) over a fake register
// store. The tab, its rows, the derived split/day groups, the filter menus and
// the copy are the product's modules; the fake supplies the store the page
// would inject (one ready state per captured variant) and a stable clock.
// ---------------------------------------------------------------------------
/** The History tab's clock: the register fixtures' 13 Nov 2026, 15:00 local. */
const REGISTER_CLOCK = REGISTER_NOW

/**
 * One ready register state with the given rows and band.
 * @param items - rows of the current filter.
 * @param inFlight - answers waiting on the session.
 * @param patch - fields this variant overrides.
 * @returns the store state the tab renders.
 */
function registerStateOf(
  items: readonly OpenItemRecord[],
  inFlight: readonly OpenItemRecord[] = [],
  patch: Partial<RegisterState> = {},
): RegisterState {
  return {
    status: 'ready',
    filters: INITIAL_REGISTER_FILTERS,
    items,
    inFlight,
    total: items.length,
    archived: 0,
    earlierRecordsPruned: false,
    loadingMore: false,
    offline: false,
    lastReadAt: REGISTER_CLOCK,
    selectedId: null,
    exporting: false,
    ...patch,
  }
}

/**
 * The register store face the page injects, with one fixed ready state. The
 * actions publish the next state exactly like the real store's synchronous
 * actions; the write seams resolve locally because a still frame clicks none of
 * them.
 * @param initial - the state this variant starts in.
 * @returns a `RegisterStore` the real tab can subscribe to.
 */
function previewRegisterStore(initial: RegisterState): RegisterStore {
  let state = initial
  const listeners = new Set<() => void>()
  const publish = (patch: Partial<RegisterState>): void => {
    state = { ...state, ...patch }
    for (const listener of [...listeners]) listener()
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => state,
    pluginVersion: '9.9.9-preview',
    schemaVersion: 3,
    now: () => REGISTER_CLOCK,
    actions: {
      setFilters: (patch) => { publish({ filters: { ...state.filters, ...patch }, selectedId: null }) },
      setSessionScope: (sessionId) => { publish({ filters: { ...state.filters, sessionId } }) },
      clearFilters: () => { publish({ filters: INITIAL_REGISTER_FILTERS }) },
      select: (itemId) => { publish({ selectedId: itemId }) },
      refresh: async () => {},
      loadMore: async () => {},
      reopen: async () => {},
      delete: async () => false,
      previewExport: async () => ({
        ok: true as const,
        active: state.filters.period === 'archive' ? 0 : state.items.length,
        archived: state.archived,
        inFlight: state.inFlight.length,
      }),
      collectForExport: async () => ({ ok: false as const, error: 'The preview does not collect files.' }),
      downloadArchive: async () => ({ ok: false as const, error: 'The preview does not write files.' }),
      dismissNotice: () => { publish({ notice: undefined }) },
    },
  }
}

/**
 * One archived row: 400+ days old, with its transcript text already dropped
 * (the archive period's own rows).
 * @param id - record id.
 * @param title - record title.
 * @param kind - item kind.
 * @param daysAgo - whole days before the fixture clock.
 * @returns the archived record.
 */
function historyArchivedRecord(id: string, title: string, kind: OpenItemKind, daysAgo: number): OpenItemRecord {
  const resolvedAt = registerAt(-daysAgo, 10, 0)
  return makeArchived({
    id,
    title,
    kind,
    resolvedAt,
    resolution: {
      kind: 'answered',
      at: resolvedAt,
      actor: 'user',
      payload: { type: 'text', text: 'Yes — archive it.' },
    },
  })
}

/** The default period: three reader decisions and two automatic closures. */
const HISTORY_DEFAULT_ITEMS: readonly OpenItemRecord[] = [
  makeAnswered(),
  makeDismissed(),
  makeRecent(),
  makeSuperseded(),
  makeDetected(),
]
/** The default period also holds one answer still waiting on the session. */
const HISTORY_DEFAULT_IN_FLIGHT: readonly OpenItemRecord[] = [makeInFlight()]

/** Three archived rows, each on its own day, with transcript text already gone. */
const HISTORY_ARCHIVE_ITEMS: readonly OpenItemRecord[] = [
  historyArchivedRecord('reg-archive-1', 'Old decision that survives in the archive', 'question', 400),
  historyArchivedRecord('reg-archive-2', 'Approve the retired fixture registry', 'approval', 420),
  historyArchivedRecord('reg-archive-3', 'Ship the previous compact header', 'decision', 450),
]

const HISTORY_DEFAULT_STATE = registerStateOf(
  HISTORY_DEFAULT_ITEMS,
  HISTORY_DEFAULT_IN_FLIGHT,
  // The archive count is all periods, so the 30-day view still reports the
  // three rows the archive period renders.
  { archived: HISTORY_ARCHIVE_ITEMS.length, earlierRecordsPruned: true },
)

const HISTORY_ARCHIVE_STATE = registerStateOf(HISTORY_ARCHIVE_ITEMS, [], {
  filters: { ...INITIAL_REGISTER_FILTERS, period: 'archive' },
  archived: HISTORY_ARCHIVE_ITEMS.length,
  total: HISTORY_ARCHIVE_ITEMS.length,
  earlierRecordsPruned: true,
})

/** All time, nothing ever closed: the period that may claim true emptiness. */
const HISTORY_EMPTY_STATE = registerStateOf([], [], {
  filters: { ...INITIAL_REGISTER_FILTERS, period: 'all' },
})

const HISTORY_DEFAULT_STORE = previewRegisterStore(HISTORY_DEFAULT_STATE)
const HISTORY_ARCHIVE_STORE = previewRegisterStore(HISTORY_ARCHIVE_STATE)
const HISTORY_EMPTY_STORE = previewRegisterStore(HISTORY_EMPTY_STATE)

/** Subscribe the real tab to the fake store, as the page does. */
function HistorySeat({ store }: { readonly store: RegisterStore }): ReactNode {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return (
    <RegisterTab
      t={t}
      now={REGISTER_CLOCK}
      store={store}
      state={state}
      openSession={noop}
    />
  )
}

/**
 * `history`: the real History tab over the fake register store.
 * `state=archive` renders the archive period's own header and rows;
 * `state=empty` is the true All-time empty state.
 */
function RegisterHistoryScenario({ state }: { readonly state: string | undefined }): ReactNode {
  const variant = state === 'archive' ? 'archive' : state === 'empty' ? 'empty' : 'default'
  const store = variant === 'archive'
    ? HISTORY_ARCHIVE_STORE
    : variant === 'empty'
      ? HISTORY_EMPTY_STORE
      : HISTORY_DEFAULT_STORE
  return (
    <div className="pv-root" data-scenario="history" data-state={variant}>
      <div className="pv-bar"><span>History — closed journal</span></div>
      <HistorySeat store={store} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// `export`: the REAL `ExportDialog` (the shipped `Modal` + segmented format
// control + checkboxes) mounted open over a modelled History backdrop. The
// parent-owned props are exactly the ones `RegisterTab` composes; the dialog's
// own local defaults (format, archive inclusion, transcript excerpts) are the
// product's.
// ---------------------------------------------------------------------------
const EXPORT_COMMON = {
  t,
  generatedAt: REGISTER_CLOCK,
  busy: false,
  onCancel: noop,
  onSubmit: noop,
}

/** The default period: five active matches, three archived left out, one wait. */
const EXPORT_DEFAULT_PROPS: ExportDialogProps = {
  ...EXPORT_COMMON,
  filterLabel: '30 days · All sources',
  archivePeriod: false,
  earlierRecordsPruned: true,
  preview: { active: 5, archived: 3, inFlight: 1 },
}

/** The archive period: the option starts on, so all three rows are included. */
const EXPORT_ARCHIVE_PROPS: ExportDialogProps = {
  ...EXPORT_COMMON,
  filterLabel: 'Archive · All sources',
  archivePeriod: true,
  earlierRecordsPruned: true,
  preview: { active: 0, archived: 3, inFlight: 0 },
}

/** Nothing matches: the dialog disables Export and says why. */
const EXPORT_EMPTY_PROPS: ExportDialogProps = {
  ...EXPORT_COMMON,
  filterLabel: '30 days · All sources',
  archivePeriod: false,
  earlierRecordsPruned: false,
  preview: { active: 0, archived: 0, inFlight: 0 },
}

/**
 * The History list behind the modal. Deliberately material and row shapes only
 * (no fake History copy): the real dialog is the only product surface in the
 * frame, and the shipped mask dims and blurs this seat.
 */
function ExportBackdrop(): ReactNode {
  return (
    <div className="pv-exportBackdrop" aria-hidden="true">
      <span className="pv-fauxHeading" />
      <div className="pv-fauxFilters">
        <span className="pv-fauxChip" />
        <span className="pv-fauxChip" />
        <span className="pv-fauxChip pv-fauxChip--wide" />
      </div>
      {[0, 1, 2, 3].map(row => (
        <div className="pv-fauxRow" key={row}>
          <span className="pv-fauxLine" />
          <span className="pv-fauxLine pv-fauxLine--wide" />
          <span className="pv-fauxLine pv-fauxLine--mid" />
        </div>
      ))}
    </div>
  )
}

/**
 * `export`: the real export dialog open over the modelled History seat.
 * `state=archive` is the archive period with its option on; `state=empty` has
 * nothing to write, so the dialog disables Export.
 */
function ExportScenario({ state }: { readonly state: string | undefined }): ReactNode {
  const variant = state === 'archive' ? 'archive' : state === 'empty' ? 'empty' : 'default'
  const props = variant === 'archive'
    ? EXPORT_ARCHIVE_PROPS
    : variant === 'empty'
      ? EXPORT_EMPTY_PROPS
      : EXPORT_DEFAULT_PROPS
  return (
    <div className="pv-root" data-scenario="export" data-state={variant}>
      <div className="pv-bar"><span>History — export</span></div>
      <ExportBackdrop />
      <ExportDialog {...props} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// `settings`: the REAL `SettingsPage` over the real settings controller and a
// fake `SettingsTransport` (the same shape the settings specs inject). The
// page, its rows, defaults/current-value copy, egress line, unavailable hint
// and read-failure state are the product's; only Host truth is faked.
// ---------------------------------------------------------------------------
/** One Host settings record: nudge enabled, prose gate on, extraction off. */
const SETTINGS_RECORD: SettingsRecord = {
  schemaVersion: 1,
  version: 12,
  modelNudge: true,
  proseCandidates: true,
  llmExtraction: false,
}

type SettingsPreviewMode = 'configured' | 'unavailable' | 'failed'

/**
 * One fake settings transport.
 * @param mode - configured deployment, unconfigured deployment, or a failing
 * first read.
 * @returns the transport the real controller consumes.
 */
function previewSettingsTransport(mode: SettingsPreviewMode): SettingsTransport {
  return {
    settingsRead: async () => {
      if (mode === 'failed') throw new Error('The settings route is offline.')
      return {
        settings: SETTINGS_RECORD,
        extractionAvailable: mode !== 'unavailable',
      }
    },
    settingsWrite: async input => ({
      status: 'written' as const,
      settings: { ...SETTINGS_RECORD, version: input.expectedVersion + 1, ...input.patch },
    }),
  }
}

const SETTINGS_DEFAULT_CONTROLLER = createSettingsController({
  transport: previewSettingsTransport('configured'),
})
const SETTINGS_UNAVAILABLE_CONTROLLER = createSettingsController({
  transport: previewSettingsTransport('unavailable'),
})
const SETTINGS_FAILED_CONTROLLER = createSettingsController({
  transport: previewSettingsTransport('failed'),
})

/** The real settings section with the injected controller. */
function SettingsSeat({ controller }: { readonly controller: SettingsController }): ReactNode {
  return <SettingsPage {...({ t, controller } as unknown as SettingsPageProps)} />
}

/**
 * `settings`: the real Settings → Open items capture section in a narrow
 * panel-material seat. `state=unavailable` is a deployment with no extraction
 * model; `state=failed` is a first read that failed (no values are invented).
 */
function SettingsScenario({ state }: { readonly state: string | undefined }): ReactNode {
  const variant = state === 'unavailable' ? 'unavailable' : state === 'failed' ? 'failed' : 'default'
  const controller = variant === 'unavailable'
    ? SETTINGS_UNAVAILABLE_CONTROLLER
    : variant === 'failed'
      ? SETTINGS_FAILED_CONTROLLER
      : SETTINGS_DEFAULT_CONTROLLER
  return (
    <div className="pv-root" data-scenario="settings" data-state={variant}>
      <div className="pv-bar"><span>Settings — Open items capture</span></div>
      <div className="pv-settingshost">
        <SettingsSeat controller={controller} />
      </div>
    </div>
  )
}

/** Render the selected scenario. */
function App({ scenario, state }: { readonly scenario: Scenario; readonly state: string | undefined }): ReactNode {
  useEffect(() => {
    window.__ready = true
  }, [])
  switch (scenario) {
    case 'queue': return <QueueScenario />
    case 'review': return <ReviewScenario />
    case 'detail': return <DetailScenario />
    case 'states': return <StatesScenario />
    case 'bulk': return <BulkScenario />
    case 'shortcuts': return <ShortcutsScenario />
    case 'settled': return <SettledScenario />
    case 'page': return <PageScenario state={state} />
    case 'card': return <CardScenario state={state} />
    case 'panel': return <PanelScenario state={state} />
    case 'history': return <RegisterHistoryScenario state={state} />
    case 'export': return <ExportScenario state={state} />
    case 'settings': return <SettingsScenario state={state} />
  }
}

const params = readParams()
const scenario = scenarioOf(params)

// Direction and theme are host-level attributes, not scenario state: set them
// before any scenario sheet is appended or React mounts, so an RTL capture is a
// first-paint render rather than a post-mount flip. `dir` on the document
// element is the whole RTL mechanism the surfaces need: their sheets use
// logical properties, no primitive selects on `[dir]`/`:dir()`, and user text
// carries its own `dir="auto"`. The driver selects it per release capture with
// `?dir=rtl`; the preview also accepts it by hand.
if (params.dir === 'rtl' || params.dir === 'ltr') document.documentElement.dir = params.dir
if (params.theme === 'dark') document.body.setAttribute('data-ds-dark-theme', '')
if (params.theme === 'light') document.body.removeAttribute('data-ds-dark-theme')

/**
 * Inject the sheets each seat owns, exactly as the composition root will.
 * `ROW_STYLES` carries the shared option-list, kind and delivery units; the
 * History/export scenarios add the page's shared state/banner/search units and
 * `REGISTER_STYLES`, and Settings gets its own section sheet. Scoped to those
 * scenarios so the existing component shots keep their current pixels.
 * @param current - the selected scenario.
 */
function injectScenarioStyles(current: Scenario): void {
  const sheet = current === 'card'
    ? `${ROW_STYLES}\n${CARD_STYLES}`
    : current === 'panel'
      ? `${ROW_STYLES}\n${PANEL_STYLES}`
      : current === 'history' || current === 'export'
        ? `${PAGE_STYLES}\n${ROW_STYLES}\n${REGISTER_STYLES}`
        : current === 'settings'
          ? SETTINGS_STYLES
          : ''
  if (sheet === '') return
  const style = document.createElement('style')
  style.dataset.previewStyles = 'scenario'
  style.textContent = sheet
  document.head.append(style)
}
injectScenarioStyles(scenario)

// The page and the panel read their clock from `Date.now` directly (neither has
// an injected clock for relative labels). Freezing it to the fixture clock keeps
// relative labels, wake dates and the "new since" marks consistent with the
// fixture data and makes a capture independent of the wall clock. The other
// scenarios pass `now` explicitly.
if (scenario === 'page' || scenario === 'panel') Date.now = () => FIXTURE_NOW
document.title = `ui-shots: ${scenario}`
window.__preview = { scenario, params }

const container = document.getElementById('root')
if (container === null) throw new Error('preview shell is missing #root')
createRoot(container).render(<App scenario={scenario} state={params.state} />)

export { SCENARIOS }
