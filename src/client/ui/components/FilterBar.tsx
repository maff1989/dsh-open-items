/**
 * One filter band: search with its scope copy, the facet menu, group by, sort
 * and clear — a single band above the list.
 *
 * The band is deliberately not a second toolbar: it wraps at any width (a
 * 300 px container puts the search on its own line), and every control states
 * its current value in its accessible name and on the trigger, so a narrowed
 * list is audible and the view state is readable without opening a menu. The scope line under the controls comes from the copy
 * contract (`scopeText`, `searchScopeText`), which is also where the honest
 * search-scope claim lives: a client that cannot search the whole population
 * says so instead of implying it.
 *
 * Facets are one menu (workspace, session, kind, urgency) because they narrow
 * one list; grouping and sorting are separate controls because they are not
 * filters. Selecting a facet only reports the change — the owner owns the
 * filter state and the re-read.
 *
 * Locale gaps this component works around (reported, not patched here): the
 * contract's copy deck has no standalone "Filters" trigger label (the shipped
 * `controls.filter.placeholder` "Filter list" is reused) and no severity words
 * besides Urgent (`detail.urgent`), so the urgency facet offers only All/Urgent
 * until `severity.normal` / `severity.fyi` exist.
 *
 * @module dsh-open-items/client/ui/components/FilterBar
 */
import { useState, type ReactNode } from 'react'
import {
  Button,
  IconChevronDownOutlineRegular,
  IconCloseOutlineRegular,
  IconSearchOutlineRegular,
  Input,
  Menu,
  type MenuEntry,
} from '@deepseek-ai/dsh-client-ui-primitives'

import type { InboxSort, OpenItemKind } from '../../../shared/schema'
import {
  actionText,
  searchScopeText,
  scopeText,
  sortLabelText,
  sortText,
} from '../../data/copy-contract'
import { ALL_WORKSPACES, type GroupBy } from '../../data/page-store'
import type { ShowingFacts } from '../../derive/queue'
import type { PageTranslate } from '../../format'
import type { OpenItemsKey } from '../../locales'
import { KIND_META, KIND_ORDER } from '../kind'

/** One selectable value of a facet (its label is data or already localized). */
export interface FilterOption {
  /** Stable value the owner's filter state stores. */
  readonly value: string
  /** Display label (a workspace/Session title, or a localized word). */
  readonly label: string
}

/** The filter state the band renders and reports changes for. */
export interface FilterBarValue {
  /** Search text as typed; the owner trims and applies it. */
  readonly search: string
  /** `ALL_WORKSPACES` or a workspace id. */
  readonly workspace: string
  /** Session narrowing, absent when no Session is pinned. */
  readonly sessionId?: string
  /** Kind narrowing, absent for every kind. */
  readonly kind?: OpenItemKind
  /** Urgency narrowing (severity 1), absent when every severity is shown. */
  readonly severity?: 1
}

/** Props of the filter band. */
export interface FilterBarProps {
  /** Translator of the page/inbox dictionary. */
  readonly t: PageTranslate
  /** Current filter state. */
  readonly value: FilterBarValue
  /** Report one changed field; the owner applies it and re-reads. */
  readonly onChange: (patch: Partial<FilterBarValue>) => void
  /** Workspace choices, titled by the caller from host data. */
  readonly workspaceOptions: readonly FilterOption[]
  /** Session choices, titled by the caller from host data. */
  readonly sessionOptions: readonly FilterOption[]
  /** Current grouping axis. */
  readonly groupBy: GroupBy
  /** Report a grouping change. */
  readonly onGroupBy: (groupBy: GroupBy) => void
  /** Current explicit sort. */
  readonly sort: InboxSort
  /** Report a sort change. */
  readonly onSort: (sort: InboxSort) => void
  /** Derived scope facts; renders the "showing X of Y — filtered by …" line. */
  readonly scope?: ShowingFacts
  /** Whether the Host can search beyond the loaded page. */
  readonly wholePopulationSearch: boolean
  /** Clear every narrowing. */
  readonly onClear: () => void
}

/** One facet of the facet menu. */
type Facet = 'workspace' | 'session' | 'kind' | 'urgency'

/** Localized label key of each facet heading. */
const FACET_KEYS = {
  workspace: 'controls.workspace',
  session: 'controls.groupBy.session',
  kind: 'register.filter.kind',
  urgency: 'contract.sort.urgency',
} as const satisfies Record<Facet, OpenItemsKey>

/** Menu item id prefixes, so one flat menu can dispatch four facets. */
const WORKSPACE_PREFIX = 'w:'
const SESSION_PREFIX = 's:'
const KIND_PREFIX = 'k:'
const SEVERITY_PREFIX = 'v:'

/** Item id of one workspace choice. */
function workspaceItemId(workspace: string): string {
  return `${WORKSPACE_PREFIX}${workspace}`
}

/** Item id of one Session choice (empty string = no Session narrowing). */
function sessionItemId(sessionId: string): string {
  return `${SESSION_PREFIX}${sessionId}`
}

/** Item id of one kind choice (empty string = every kind). */
function kindItemId(kind: OpenItemKind | ''): string {
  return `${KIND_PREFIX}${kind}`
}

/** Item id of the urgency choice. */
function severityItemId(severity: 1 | undefined): string {
  return severity === undefined ? `${SEVERITY_PREFIX}all` : `${SEVERITY_PREFIX}1`
}

/** The three grouping choices, in menu order (D1: None is the default). */
const GROUP_BY_ORDER: readonly GroupBy[] = ['none', 'session', 'workspace']

/**
 * Localized label of one grouping axis.
 *
 * `none` names the D1 default — the flat urgency queue — without claiming an
 * order: the sort control beside it states the active order, and an explicit
 * sort still overrides the default urgency order.
 * @param t - namespace-bound translator.
 * @param groupBy - current grouping axis.
 * @returns the localized label.
 */
export function groupByLabel(t: PageTranslate, groupBy: GroupBy): string {
  switch (groupBy) {
    case 'none':
      return t('controls.groupBy.none')
    case 'session':
      return t('controls.groupBy.session')
    case 'workspace':
      return t('controls.groupBy.workspace')
  }
}

/** The three explicit sorts, in menu order. */
const SORT_ORDER: readonly InboxSort[] = ['urgency', 'oldest', 'newest']

/**
 * Render one filter band.
 * @param props - current state, the change seam, facet options and scope facts.
 * @returns the band element.
 */
export function FilterBar(props: FilterBarProps): ReactNode {
  const {
    t,
    value,
    onChange,
    workspaceOptions,
    sessionOptions,
    groupBy,
    onGroupBy,
    sort,
    onSort,
    scope,
    wholePopulationSearch,
    onClear,
  } = props
  const [openMenu, setOpenMenu] = useState<'filters' | 'group' | 'sort' | null>(null)

  const workspaceLabel = workspaceOptions.find(option => option.value === value.workspace)?.label
    ?? t('controls.workspace.all')
  const sessionLabel = value.sessionId === undefined
    ? undefined
    : sessionOptions.find(option => option.value === value.sessionId)?.label
      ?? t('controls.session.chip', { title: value.sessionId })
  const kindLabel = value.kind === undefined ? undefined : t(KIND_META[value.kind].label)
  const urgencyLabel = value.severity === undefined ? undefined : t('detail.urgent')
  const activeFacets = [
    ...(value.workspace === ALL_WORKSPACES ? [] : [workspaceLabel]),
    ...(sessionLabel === undefined ? [] : [sessionLabel]),
    ...(kindLabel === undefined ? [] : [kindLabel]),
    ...(urgencyLabel === undefined ? [] : [urgencyLabel]),
  ]
  const facetSummary = activeFacets.length === 0 ? t('panel.filter.all') : activeFacets.join(' · ')
  const filterAria = t('controls.menuAria', {
    label: t('controls.filter.placeholder'),
    value: facetSummary,
  })
  const groupValue = groupByLabel(t, groupBy)
  const groupAria = t('controls.menuAria', { label: t('controls.groupBy'), value: groupValue })
  const sortAria = t('controls.menuAria', {
    label: sortLabelText(t),
    value: sortText(t, sort),
  })
  const narrowed = value.search.trim() !== ''
    || value.workspace !== ALL_WORKSPACES
    || value.sessionId !== undefined
    || value.kind !== undefined
    || value.severity !== undefined

  const facetItems: MenuEntry[] = [
    { type: 'label', id: 'facet-workspace', text: t(FACET_KEYS.workspace) },
    { id: workspaceItemId(ALL_WORKSPACES), label: t('controls.workspace.all') },
    ...workspaceOptions.map(option => ({ id: workspaceItemId(option.value), label: option.label })),
    { type: 'separator', id: 'facet-session-separator' },
    { type: 'label', id: 'facet-session', text: t(FACET_KEYS.session) },
    { id: sessionItemId(''), label: t('panel.filter.all') },
    ...sessionOptions.map(option => ({ id: sessionItemId(option.value), label: option.label })),
    { type: 'separator', id: 'facet-kind-separator' },
    { type: 'label', id: 'facet-kind', text: t(FACET_KEYS.kind) },
    { id: kindItemId(''), label: t('register.filter.kindAll') },
    ...KIND_ORDER.map(kind => ({ id: kindItemId(kind), label: t(KIND_META[kind].label) })),
    { type: 'separator', id: 'facet-urgency-separator' },
    { type: 'label', id: 'facet-urgency', text: t(FACET_KEYS.urgency) },
    { id: severityItemId(undefined), label: t('panel.filter.all') },
    { id: severityItemId(1), label: t('detail.urgent') },
  ]
  const facetSelected = [
    workspaceItemId(value.workspace),
    sessionItemId(value.sessionId ?? ''),
    kindItemId(value.kind ?? ''),
    severityItemId(value.severity),
  ]

  /** Apply one facet row, then close the menu. */
  const selectFacet = (id: string): void => {
    setOpenMenu(null)
    if (id.startsWith(WORKSPACE_PREFIX)) {
      onChange({ workspace: id.slice(WORKSPACE_PREFIX.length) })
      return
    }
    if (id.startsWith(SESSION_PREFIX)) {
      const sessionId = id.slice(SESSION_PREFIX.length)
      onChange(sessionId === '' ? { sessionId: undefined } : { sessionId })
      return
    }
    if (id.startsWith(KIND_PREFIX)) {
      const kind = id.slice(KIND_PREFIX.length)
      onChange(kind === '' ? { kind: undefined } : { kind: kind as OpenItemKind })
      return
    }
    if (id.startsWith(SEVERITY_PREFIX)) {
      onChange({ severity: id === severityItemId(1) ? 1 : undefined })
    }
  }

  return (
    <div className="dsh-oi-qfilters">
      <div className="dsh-oi-qfiltersControls">
        <span className="dsh-oi-qfiltersSearchWrap">
          <Input
            className="dsh-oi-qfiltersSearch"
            icon={<IconSearchOutlineRegular size={14} />}
            aria-label={t('controls.filter.aria')}
            placeholder={t('register.filter.search')}
            value={value.search}
            onChange={event => {
              onChange({ search: event.target.value })
            }}
          />
          {value.search !== '' && (
            <Button
              size="sm"
              variant="ghost"
              className="dsh-oi-qfiltersSearchClear"
              aria-label={t('controls.filter.clear')}
              icon={<IconCloseOutlineRegular size={12} />}
              onClick={() => {
                onChange({ search: '' })
              }}
            />
          )}
        </span>
        <Menu
          open={openMenu === 'filters'}
          onClose={() => {
            setOpenMenu(null)
          }}
          items={facetItems}
          selectedIds={facetSelected}
          onSelect={selectFacet}
          anchor={(
            <Button
              size="sm"
              variant="outline"
              className="dsh-oi-qfiltersTrigger"
              aria-label={filterAria}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'filters'}
              onClick={() => {
                setOpenMenu(current => (current === 'filters' ? null : 'filters'))
              }}
            >
              {t('controls.filter.placeholder')}
              <span className="dsh-oi-qfiltersValue">{' · '}{facetSummary}</span>
              <IconChevronDownOutlineRegular size={12} />
            </Button>
          )}
        />
        <Menu
          open={openMenu === 'group'}
          onClose={() => {
            setOpenMenu(null)
          }}
          selectedId={groupBy}
          items={GROUP_BY_ORDER.map(axis => ({ id: axis, label: groupByLabel(t, axis) }))}
          onSelect={(id) => {
            setOpenMenu(null)
            onGroupBy(id as GroupBy)
          }}
          anchor={(
            <Button
              size="sm"
              variant="outline"
              className="dsh-oi-qfiltersTrigger"
              aria-label={groupAria}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'group'}
              onClick={() => {
                setOpenMenu(current => (current === 'group' ? null : 'group'))
              }}
            >
              {t('controls.groupBy')}
              <span className="dsh-oi-qfiltersValue">{' · '}{groupValue}</span>
              <IconChevronDownOutlineRegular size={12} />
            </Button>
          )}
        />
        <Menu
          open={openMenu === 'sort'}
          onClose={() => {
            setOpenMenu(null)
          }}
          selectedId={sort}
          items={SORT_ORDER.map(option => ({ id: option, label: sortText(t, option) }))}
          onSelect={(id) => {
            setOpenMenu(null)
            onSort(id as InboxSort)
          }}
          anchor={(
            <Button
              size="sm"
              variant="outline"
              className="dsh-oi-qfiltersTrigger"
              aria-label={sortAria}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'sort'}
              onClick={() => {
                setOpenMenu(current => (current === 'sort' ? null : 'sort'))
              }}
            >
              {sortLabelText(t)}
              <span className="dsh-oi-qfiltersValue">{' · '}{sortText(t, sort)}</span>
              <IconChevronDownOutlineRegular size={12} />
            </Button>
          )}
        />
        {narrowed && (
          <Button
            size="sm"
            variant="ghost"
            className="dsh-oi-qfiltersClear"
            onClick={onClear}
          >
            {actionText(t, 'clearFilters')}
          </Button>
        )}
      </div>
      <p className="dsh-oi-qfiltersScope">
        {scope !== undefined && (
          <span className="dsh-oi-qfiltersScopeText">{scopeText(t, scope)}</span>
        )}
        <span className="dsh-oi-qfiltersSearchScope">
          {searchScopeText(t, wholePopulationSearch)}
        </span>
      </p>
    </div>
  )
}
