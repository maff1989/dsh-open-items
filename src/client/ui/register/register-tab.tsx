/**
 * The History tab: the journal of what closed, split by who closed it.
 *
 * Layout, top to bottom: the honest header line, one filter row, the in-flight
 * band (answers sent but not acknowledged, always first), then **You decided**
 * and **Closed automatically** — each with its day groups and per-day counts —
 * and the read-only record detail under the selected row (the page's wide
 * detail column renders the same component; CSS decides which is visible).
 *
 * The split is by resolution actor, not by a second filter: a detector closure
 * and a decision are different facts about the reader's work, and mixing them
 * hid the 60-odd automatic closures inside real decisions (PHASE-7 H1). The
 * period / source / kind / search filter still applies to both sides, and the
 * session chip narrows both in step with the page.
 *
 * The tab applies the *current* filter to everything it shows and to the export
 * dialog's preview. Filters live in the register store so navigating away and
 * back keeps them, as the page spec requires. A refresh re-reads the pages the
 * reader already loaded and never drops a still-present selection; a failed
 * read is visible instead of leaving silently stale rows (H2).
 *
 * Filters are shipped `Menu` selectors (S-02): the trigger names the current
 * value and the primitive owns Escape / outside-click / viewport fit. The tab
 * re-reads on window focus, on a visibility return and on a carrier reconnect
 * while it is mounted (ACCEPTANCE §5.2), and after every write.
 *
 * @module dsh-open-items/client/ui/register/register-tab
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AnimatedRows,
  Button,
  IconChevronDownOutlineRegular,
  IconSearchOutlineRegular,
  Input,
  Menu,
  Pill,
  Tooltip,
  type MenuItem,
} from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemRecord } from '../../../shared/schema'
import type { ExportOptions, ExportFormat } from '../../../shared/export'
import type { RegisterDownloadResult, RegisterState, RegisterStore } from '../../data/register-store'
import { pageGroups } from '../../data/register-store'
import {
  REGISTER_KINDS,
  REGISTER_PERIODS,
  REGISTER_SOURCES,
  compactedCount,
  filterLabelOf,
  isFiltered,
  isNarrowed,
  periodKey,
  sourceKey,
  splitRegisterItems,
} from '../../derive/register-view'
import { relativeLabel, type PageTranslate, type SessionTitleResolver } from '../../format'
import { ExportDialog } from './export-dialog'
import { RegisterRow } from './register-row'
import { ResolvedDetail, type ResolvedDetailProps } from './resolved-detail'
import { acknowledgementPhraseOf, noticeTextOf } from './present'

/** Props of the History tab. */
export interface RegisterTabProps {
  readonly t: PageTranslate
  readonly now: number
  /** History store; absent when the page was composed without the seam. */
  readonly store?: RegisterStore
  readonly state?: RegisterState
  /** Inbox refresh after a reopen (the item is back in Needs you). */
  readonly onReopened?: () => void
  readonly openSession?: (sessionId: string) => void
  /** Live catalogue lookup for a Session label the records' snapshots lack. */
  readonly sessionTitle?: SessionTitleResolver
  /** Render the read-only detail inline (medium layout); wide/narrow use the page column. */
  readonly inlineDetail?: boolean
  /** Carrier reconnect seam; the page supplies its `connection/reset` subscription. */
  readonly onConnectionReset?: (listener: () => void) => () => void
  /**
   * Set the reader's session scope. The page/panel owns the chip, so History
   * writes through here and the whole page stays on one scope (H1).
   */
  readonly onSessionScope?: (sessionId: string | undefined) => void
}

/** Search debounce: typing must not fire one route read per keystroke. */
const SEARCH_DEBOUNCE_MS = 250

/** Kind label key per kind (typed translator keys). */
const KIND_LABEL = {
  decision: 'kind.decision',
  approval: 'kind.approval',
  question: 'kind.question',
  'plan-review': 'kind.plan-review',
  blocker: 'kind.blocker',
  risk: 'kind.risk',
  'follow-up': 'kind.follow-up',
  task: 'kind.task',
} as const

/** The period-specific empty state: each names the window it is empty in. */
const EMPTY_PERIOD_KEY = {
  today: 'register.empty.period.today',
  '7d': 'register.empty.period.7d',
  '30d': 'register.empty.period.30d',
} as const

/**
 * One filter selector as a shipped `Menu` (S-02): the trigger names the current
 * value, the primitive owns Escape / outside-click / fit, and the selection maps
 * straight to the store filter.
 * @param props - localized label, current value, options and the change handler.
 * @returns the anchored menu.
 */
function FilterMenu<Value extends string>(props: {
  readonly t: PageTranslate
  readonly label: string
  readonly value: Value
  readonly options: readonly { readonly value: Value; readonly label: string }[]
  readonly onSelect: (value: Value) => void
}): ReactNode {
  const { label, value, options, onSelect } = props
  const [open, setOpen] = useState(false)
  const current = options.find(option => option.value === value)
  const currentLabel = current?.label ?? value
  const items: readonly MenuItem[] = options.map(option => ({ id: option.value, label: option.label }))
  return (
    <Menu
      open={open}
      onClose={() => { setOpen(false) }}
      selectedId={value}
      items={items}
      onSelect={(id) => {
        setOpen(false)
        onSelect(id as Value)
      }}
      anchor={(
        <Button
          size="sm"
          variant="outline"
          className="dsh-oi-controlButton"
          aria-label={props.t('register.filter.menuAria', { label, value: currentLabel })}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => { setOpen(previous => !previous) }}
        >
          <span className="dsh-oi-controlLabel">{label}</span>
          <span className="dsh-oi-controlValue">{current?.label ?? value}</span>
          <IconChevronDownOutlineRegular size={12} />
        </Button>
      )}
    />
  )
}

/**
 * The header line: what the current view contains, in plain words, plus the
 * completeness claim and the freshness cue. The archive period says "archived"
 * for its own rows and uses the archive query's real total (H2).
 * @param t - translator.
 * @param state - loaded History state.
 * @param now - current epoch milliseconds.
 * @returns one line.
 */
function summaryOf(t: PageTranslate, state: RegisterState, now: number): string {
  const parts: string[] = []
  const count = state.total
  if (state.filters.period === 'archive') {
    parts.push(t(count === 1 ? 'register.summary.archive.one' : 'register.summary.archive.other', { count }))
  } else {
    parts.push(t(count === 1 ? 'register.summary.one' : 'register.summary.other', { count }))
    if (state.archived > 0) parts.push(t('register.summary.archived', { count: state.archived }))
  }
  if (state.inFlight.length > 0) parts.push(t('register.summary.waiting', { count: state.inFlight.length }))
  parts.push(state.earlierRecordsPruned ? t('register.pruned.flagged') : t('register.pruned.none'))
  // In the archive period every row has already lost its transcript text; the
  // archive note says it once instead of repeating it per record.
  const dropped = state.filters.period === 'archive' ? 0 : compactedCount(state.items)
  if (dropped > 0) parts.push(t('register.summary.dropped', { count: dropped }))
  if (state.lastReadAt > 0 && state.status === 'ready') {
    parts.push(t('register.updated', { time: relativeLabel(t, state.lastReadAt, now) }))
  }
  return parts.join(' · ')
}

/**
 * Render the History tab.
 * @param props - copy, clock, store and the page seams.
 * @returns the tab element.
 */
export function RegisterTab(props: RegisterTabProps): ReactNode {
  const { t, now, store, state } = props
  const showInlineDetail = props.inlineDetail !== false
  const [searchDraft, setSearchDraft] = useState(state?.filters.search ?? '')
  const [exportOpen, setExportOpen] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportPreview, setExportPreview] = useState<
    { readonly active: number; readonly archived: number; readonly inFlight: number } | undefined
  >(undefined)
  const [exportPreviewError, setExportPreviewError] = useState<string | undefined>(undefined)
  const [exportResult, setExportResult] = useState<RegisterDownloadResult | undefined>(undefined)
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // First open of the tab loads the journal; later opens reuse the store.
  useEffect(() => {
    if (store === undefined) return
    if (store.getSnapshot().status === 'idle') void store.actions.refresh()
  }, [store])

  // Freshness (ACCEPTANCE §5.2): the journal is live, so returning to the
  // window or tab, and a carrier reconnect, re-read the current filter while
  // this tab is mounted. The page supplies the reconnect seam; absent it, the
  // two DOM events still refresh.
  useEffect(() => {
    if (store === undefined) return
    const reread = (): void => { void store.actions.refresh() }
    const onVisibility = (): void => {
      if (!document.hidden) reread()
    }
    window.addEventListener('focus', reread)
    document.addEventListener('visibilitychange', onVisibility)
    const disposeReset = props.onConnectionReset?.(reread)
    return () => {
      window.removeEventListener('focus', reread)
      document.removeEventListener('visibilitychange', onVisibility)
      disposeReset?.()
    }
  }, [store, props.onConnectionReset])

  useEffect(() => () => {
    if (debounce.current !== undefined) clearTimeout(debounce.current)
  }, [])

  // Keep the draft in sync when the filter is cleared from elsewhere.
  useEffect(() => {
    setSearchDraft(state?.filters.search ?? '')
  }, [state?.filters.search])

  if (store === undefined || state === undefined) {
    return (
      <div className="dsh-oi-state" role="status">
        <p className="dsh-oi-stateTitle">{t('register.error.unavailable.title')}</p>
        <p className="dsh-oi-stateBody">{t('register.error.unavailable.body')}</p>
      </div>
    )
  }

  const filters = state.filters
  const sides = splitRegisterItems(state.items)
  const sessionTitle = [...state.items, ...state.inFlight]
    .find(record => record.source.sessionId === filters.sessionId)?.source.sessionTitle
    ?? (filters.sessionId === undefined ? undefined : props.sessionTitle?.(filters.sessionId))
  const label = filterLabelOf(t, filters, sessionTitle)
  const unavailable = state.error === 'register-unavailable'
  const loading = state.status === 'loading' && state.items.length === 0 && state.inFlight.length === 0
  const hardError = state.status === 'error' && state.items.length === 0 && !unavailable
  const staleError = state.error !== undefined && !hardError && !loading
  const empty = state.items.length === 0 && state.inFlight.length === 0
  const filtered = isFiltered(filters) || filters.sessionId !== undefined
  const narrowed = isNarrowed(filters)
  const archivePeriod = filters.period === 'archive'
  const defaultPeriod = EMPTY_PERIOD_KEY[filters.period as keyof typeof EMPTY_PERIOD_KEY]

  const setSessionScope = (sessionId: string | undefined): void => {
    if (props.onSessionScope !== undefined) props.onSessionScope(sessionId)
    else store.actions.setSessionScope(sessionId)
  }

  const commitSearch = (value: string): void => {
    setSearchDraft(value)
    if (debounce.current !== undefined) clearTimeout(debounce.current)
    debounce.current = setTimeout(() => {
      store.actions.setFilters({ search: value })
    }, SEARCH_DEBOUNCE_MS)
  }
  const applySearchNow = (): void => {
    if (debounce.current !== undefined) clearTimeout(debounce.current)
    store.actions.setFilters({ search: searchDraft })
  }

  const openExport = (): void => {
    setExportResult(undefined)
    setExportPreview(undefined)
    setExportPreviewError(undefined)
    setExportOpen(true)
    // The preview is counted from the same populations the file will be
    // generated from, so it cannot promise a number the download does not write.
    void store.actions.previewExport().then((result) => {
      if (result.ok) setExportPreview({ active: result.active, archived: result.archived, inFlight: result.inFlight })
      else setExportPreviewError(result.error)
    })
  }

  /** Export notices are announced once, by the dialog that owns the result. */
  const exportNotice = state.notice !== undefined
    && (state.notice.code === 'exported' || state.notice.code === 'export-failed')
  const closeExport = (): void => {
    setExportOpen(false)
    if (exportNotice) store.actions.dismissNotice()
  }

  const submitExport = async (selection: {
    readonly format: ExportFormat
    readonly includeExcerpts: boolean
    readonly includeArchive: boolean
  }): Promise<void> => {
    const current = store.getSnapshot()
    const options: ExportOptions = {
      format: selection.format,
      includeArchive: selection.includeArchive,
      includeExcerpts: selection.includeExcerpts,
      filterLabel: filterLabelOf(props.t, current.filters, sessionTitle),
      generatedAt: store.now(),
      pluginVersion: store.pluginVersion,
      schemaVersion: store.schemaVersion,
      earlierRecordsPruned: current.earlierRecordsPruned,
    }
    setExportBusy(true)
    const result = await store.actions.downloadArchive(options)
    setExportBusy(false)
    setExportResult(result)
  }

  const reopen = async (itemId: string): Promise<void> => {
    await store.actions.reopen(itemId)
    if (store.getSnapshot().notice?.tone === 'ok') props.onReopened?.()
  }

  /** Shared props of the inline detail (the page's wide column builds its own). */
  const detailProps = {
    t,
    now,
    onBack: () => store.actions.select(null),
    onReopen: (itemId: string) => { void reopen(itemId) },
    onSessionFilter: setSessionScope,
    ...(props.openSession === undefined ? {} : { openSession: props.openSession }),
    ...(props.sessionTitle === undefined ? {} : { sessionTitle: props.sessionTitle }),
    onDelete: (itemId: string, expectedVersion: number) => store.actions.delete(itemId, expectedVersion),
  }

  /** One list of rows with the filter-scoped animation key (band, section, day). */
  const filterKey = `${filters.period}:${filters.source}:${filters.kind}:${filters.outcome}:${filters.search}:${filters.sessionId ?? ''}`
  const renderRows = (
    rows: readonly OpenItemRecord[],
    label: string,
    resetSuffix: string,
  ): ReactNode => (
    <AnimatedRows
      className="dsh-oi-regRows"
      role="list"
      label={label}
      rowKeys={rows.map(record => record.id)}
      ready={state.status === 'ready'}
      resetKey={`${filterKey}:${resetSuffix}`}
    >
      {rows.map(record => (
        <RegisterRow
          key={record.id}
          record={record}
          t={t}
          now={now}
          selected={record.id === state.selectedId}
          detailId={showInlineDetail ? 'dsh-oi-reg-detail' : undefined}
          onSelect={itemId => store.actions.select(itemId)}
          onSessionFilter={setSessionScope}
          {...(props.openSession === undefined ? {} : { openSession: props.openSession })}
          {...(props.sessionTitle === undefined ? {} : { sessionTitle: props.sessionTitle })}
          {...(showInlineDetail && record.id === state.selectedId
            ? { detail: <DetailFor record={record} busy={state.busyId === record.id} {...detailProps} /> }
            : {})}
        />
      ))}
    </AnimatedRows>
  )

  /** Day heading copy: relative for today/yesterday, a local date otherwise. */
  const dayHeadingText = (heading: 'today' | 'yesterday' | 'date', start: number): string => {
    if (heading === 'today') return t('register.day.today')
    if (heading === 'yesterday') return t('register.day.yesterday')
    return new Date(start).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
  }

  /** One side of the split, with its own day grouping and counts. */
  const renderSide = (side: 'user' | 'auto', rows: readonly OpenItemRecord[]): ReactNode => {
    if (rows.length === 0) return null
    const labelText = t(side === 'user' ? 'register.section.user' : 'register.section.auto')
    const countText = t(rows.length === 1 ? 'register.day.count.one' : 'register.day.count.other', { count: rows.length })
    const aria = t('register.section.aria', { label: labelText, count: countText })
    return (
      <section className="dsh-oi-regBand" aria-label={aria} data-side={side}>
        <h2 className="dsh-oi-regBandTitle">
          {labelText}
          <span className="dsh-oi-regBandNote"> · {countText}</span>
        </h2>
        {side === 'auto' && <p className="dsh-oi-registerSummary">{t('register.section.autoNote')}</p>}
        {pageGroups(rows, now).map(({ group, heading }) => (
          <section className="dsh-oi-regDay" key={group.dayKey} data-day={group.dayKey}>
            <h3 className="dsh-oi-regDayTitle">
              {dayHeadingText(heading, group.start)}
              <span className="dsh-oi-regDayCount">
                {' · '}
                {t(archivePeriod
                  ? 'register.day.countArchived'
                  : group.items.length === 1 ? 'register.day.count.one' : 'register.day.count.other', {
                  count: group.items.length,
                })}
              </span>
            </h3>
            {renderRows(
              group.items,
              t('register.section.aria', {
                label: labelText,
                count: t(group.items.length === 1 ? 'register.day.count.one' : 'register.day.count.other', {
                  count: group.items.length,
                }),
              }),
              `${side}:${group.dayKey}`,
            )}
          </section>
        ))}
      </section>
    )
  }

  return (
    <div className="dsh-oi-register">
      <p className="dsh-oi-registerSummary" role="status">{summaryOf(t, state, now)}</p>

      {/* Reopen/delete feedback lives here, above the list: the row and the
          detail that produced it may both unmount before the user reads it
          (H6). Failure is an alert; a routine outcome is a status. Export
          results belong to the export dialog and are announced there once. */}
      {state.notice !== undefined && !(exportOpen && exportNotice) && (
        <p
          className={`dsh-oi-regNotice dsh-oi-regNotice--${state.notice.tone}`}
          role={state.notice.tone === 'ok' ? 'status' : 'alert'}
        >
          {noticeTextOf(t, state.notice)}{' '}
          <Button size="sm" variant="ghost" onClick={() => store.actions.dismissNotice()}>
            {t('register.notice.dismiss')}
          </Button>
        </p>
      )}

      <div className="dsh-oi-registerBar" role="group" aria-label={t('register.filters')}>
        <FilterMenu
          t={t}
          label={t('register.filter.period')}
          value={filters.period}
          options={REGISTER_PERIODS.map(period => ({ value: period, label: t(periodKey(period)) }))}
          onSelect={value => { store.actions.setFilters({ period: value }) }}
        />
        <FilterMenu
          t={t}
          label={t('register.filter.source')}
          value={filters.source}
          options={REGISTER_SOURCES.map(source => ({ value: source, label: t(sourceKey(source)) }))}
          onSelect={value => { store.actions.setFilters({ source: value }) }}
        />
        <FilterMenu
          t={t}
          label={t('register.filter.kind')}
          value={filters.kind}
          options={[
            { value: 'all' as const, label: t('register.filter.kindAll') },
            ...REGISTER_KINDS.map(kind => ({ value: kind, label: t(KIND_LABEL[kind]) })),
          ]}
          onSelect={value => { store.actions.setFilters({ kind: value }) }}
        />
        <Input
          className="dsh-oi-search"
          icon={<IconSearchOutlineRegular size={14} />}
          aria-label={t('register.filter.search')}
          placeholder={t('register.filter.searchPlaceholder')}
          value={searchDraft}
          onChange={event => commitSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') applySearchNow()
          }}
          onBlur={applySearchNow}
        />
        {filters.sessionId !== undefined && (
          <Pill
            active
            className="dsh-oi-registerChip"
            aria-label={`${t('register.filter.sessionValue', { title: sessionTitle ?? filters.sessionId })} ×`}
            onClick={() => { setSessionScope(undefined) }}
          >
            {t('register.filter.sessionValue', { title: sessionTitle ?? filters.sessionId })} ×
          </Pill>
        )}
        {filtered && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearchDraft('')
              store.actions.clearFilters()
            }}
          >
            {t('register.filter.clear')}
          </Button>
        )}
        <div className="dsh-oi-registerActions">
          <Button
            size="sm"
            variant="outline"
            disabled={state.status === 'loading'}
            onClick={() => { void store.actions.refresh() }}
          >
            {t('register.refresh')}
          </Button>
          <Tooltip label={t('export.open')} side="bottom">
            <Button
              size="sm"
              variant="outline"
              onClick={openExport}
              disabled={state.status === 'loading' || unavailable}
            >
              {t('export.open')}
            </Button>
          </Tooltip>
        </div>
      </div>

      {state.offline && state.items.length > 0 && (
        <div className="dsh-oi-banner dsh-oi-banner--offline" role="status">
          <span>{t('banner.offline', { time: relativeLabel(t, state.lastReadAt, now) })}</span>
          <Button size="sm" variant="outline" onClick={() => { void store.actions.refresh() }}>{t('banner.offline.retry')}</Button>
        </div>
      )}

      {/* A failed read is visible, not silently stale: the rows stay (they are
          still the last known truth) and the banner says so with a retry. */}
      {staleError && !state.offline && (
        <div className="dsh-oi-banner" role="alert" title={state.error}>
          <span>{t('register.error.stale.title')} {t('register.error.stale.body')}</span>
          <Button size="sm" variant="outline" onClick={() => { void store.actions.refresh() }}>{t('register.retry')}</Button>
        </div>
      )}

      {unavailable && (
        <div className="dsh-oi-state" role="status">
          <p className="dsh-oi-stateTitle">{t('register.error.unavailable.title')}</p>
          <p className="dsh-oi-stateBody">{t('register.error.unavailable.body')}</p>
        </div>
      )}
      {hardError && (
        <div className="dsh-oi-state" role="alert">
          <p className="dsh-oi-stateTitle">{t('register.error.title')}</p>
          <p className="dsh-oi-stateBody">{state.error ?? ''}</p>
          <Button size="sm" variant="outline" onClick={() => { void store.actions.refresh() }}>{t('register.retry')}</Button>
        </div>
      )}
      {loading && (
        <div className="dsh-oi-skeleton" role="status" aria-label={t('register.loading')}>
          <span className="dsh-oi-visually-hidden">{t('register.loading')}</span>
          <div className="dsh-oi-skeletonRow" />
          <div className="dsh-oi-skeletonRow" />
          <div className="dsh-oi-skeletonRow" />
        </div>
      )}

      {!unavailable && !hardError && !loading && (
        <>
          {state.inFlight.length > 0 && (
            <section className="dsh-oi-regBand" aria-label={t('register.band.title', { count: state.inFlight.length })}>
              <h2 className="dsh-oi-regBandTitle">
                {t('register.band.title', { count: state.inFlight.length })}
                <span className="dsh-oi-regBandNote"> · {t('register.band.note')}</span>
              </h2>
              {renderRows(
                state.inFlight,
                t('register.band.title', { count: state.inFlight.length }),
                'band',
              )}
            </section>
          )}

          {empty && narrowed && (
            <div className="dsh-oi-state">
              <p className="dsh-oi-stateTitle">{t('register.empty.filtered.title')}</p>
              <p className="dsh-oi-stateBody">{t('register.empty.filtered.body')}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearchDraft('')
                  store.actions.clearFilters()
                }}
              >
                {t('register.filter.clear')}
              </Button>
            </div>
          )}

          {/* The default period must not claim the whole history is empty: it
              names the window and offers All time and the archive (H2). */}
          {empty && !narrowed && defaultPeriod !== undefined && (
            <div className="dsh-oi-state">
              <p className="dsh-oi-stateTitle">{t(defaultPeriod)}</p>
              <p className="dsh-oi-stateBody">{t('register.empty.period.body')}</p>
              <div className="dsh-oi-registerBar">
                <Button size="sm" variant="outline" onClick={() => { store.actions.setFilters({ period: 'all' }) }}>
                  {t('register.empty.showAll')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { store.actions.setFilters({ period: 'archive' }) }}>
                  {t('register.empty.showArchive')}
                </Button>
              </div>
            </div>
          )}
          {empty && !narrowed && archivePeriod && (
            <div className="dsh-oi-state">
              <p className="dsh-oi-stateTitle">{t('register.empty.archive.title')}</p>
              <p className="dsh-oi-stateBody">{t('register.empty.archive.body')}</p>
              <Button size="sm" variant="outline" onClick={() => { store.actions.setFilters({ period: 'all' }) }}>
                {t('register.empty.showAll')}
              </Button>
            </div>
          )}
          {empty && !narrowed && filters.period === 'all' && (
            <div className="dsh-oi-state">
              <p className="dsh-oi-stateTitle">{t('register.empty.title')}</p>
              <p className="dsh-oi-stateBody">{t('register.empty.body')}</p>
            </div>
          )}

          {archivePeriod && !empty && (
            <p className="dsh-oi-registerSummary">{t('register.archive.note')}</p>
          )}
          {renderSide('user', sides.user)}
          {renderSide('auto', sides.auto)}

          {state.nextCursor !== undefined && (
            <div className="dsh-oi-regMore">
              <Button
                size="sm"
                variant="outline"
                disabled={state.loadingMore}
                onClick={() => { void store.actions.loadMore() }}
              >
                {t('register.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}

      {exportOpen && (
        <ExportDialog
          t={t}
          filterLabel={label}
          archivePeriod={archivePeriod}
          generatedAt={store.now()}
          earlierRecordsPruned={state.earlierRecordsPruned}
          busy={exportBusy}
          {...(exportPreview === undefined ? {} : { preview: exportPreview })}
          {...(exportPreviewError === undefined ? {} : { previewError: exportPreviewError })}
          {...(exportResult === undefined ? {} : { result: exportResult })}
          onCancel={closeExport}
          onSubmit={selection => { void submitExport(selection) }}
        />
      )}
    </div>
  )
}

/** The inline detail of one selected row (medium and narrow layouts). */
function DetailFor({ record, busy, ...rest }: Omit<ResolvedDetailProps, 'record' | 'busy'> & {
  readonly record: OpenItemRecord
  readonly busy: boolean
}): ReactNode {
  return (
    <div className="dsh-oi-inlineDetail">
      <div className="dsh-oi-inlineTools">
        <Button
          size="sm"
          variant="ghost"
          className="dsh-oi-inlineClose"
          aria-label={rest.t('detail.close')}
          onClick={rest.onBack}
        >
          {rest.t('detail.close')}
        </Button>
      </div>
      <ResolvedDetail record={record} busy={busy} detailId="dsh-oi-reg-detail" {...rest} />
    </div>
  )
}

/** Re-exported for the page: acknowledgement copy of one row (used by list tests). */
export { acknowledgementPhraseOf }
