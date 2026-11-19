// @vitest-environment jsdom
/**
 * QueueHeader and FilterBar: the header band and the filter band.
 *
 * Proves the page bar's title and refresh with its busy state (section
 * navigation and the actionable counts live on the section strip; narrowing
 * lives in the filter band), and the filter band's scope copy, its search, the
 * facet/group/sort menus whose triggers state their current value, and the
 * clear action.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import {
  FilterBar,
  type FilterBarProps,
  type FilterBarValue,
} from '../../../src/client/ui/components/FilterBar'
import { QueueHeader } from '../../../src/client/ui/components/QueueHeader'
import { QUEUE_COMPONENT_STYLES } from '../../../src/client/ui/components/queue-styles'
import { ALL_WORKSPACES } from '../../../src/client/data/page-store'
import type { ShowingFacts } from '../../../src/client/derive/queue'

afterEach(cleanup)

/** Substitute `{name}` placeholders the way the locale runtime does. */

/** The filter state of a clean band. */
const CLEAN_FILTERS: FilterBarValue = { search: '', workspace: ALL_WORKSPACES }

/** The facets the page would offer from host data. */
const WORKSPACE_OPTIONS = [{ value: 'w1', label: 'Hookshot' }]
const SESSION_OPTIONS = [{ value: 'session-1', label: 'dsh-highlights review' }]

/** Render one filter band and hand back its change spy. */
function renderFilters(
  value: Partial<FilterBarValue> = {},
  props: Partial<FilterBarProps> = {},
): { onChange: ReturnType<typeof vi.fn> } {
  const onChange = vi.fn()
  render(
    <FilterBar
      t={t}
      value={{ ...CLEAN_FILTERS, ...value }}
      onChange={onChange}
      workspaceOptions={WORKSPACE_OPTIONS}
      sessionOptions={SESSION_OPTIONS}
      groupBy="none"
      onGroupBy={vi.fn()}
      sort="urgency"
      onSort={vi.fn()}
      wholePopulationSearch={false}
      onClear={vi.fn()}
      {...props}
    />,
  )
  return { onChange }
}

describe('QueueHeader page bar', () => {
  it('states the page title and nothing that changes with the list', () => {
    render(<QueueHeader t={t} onRefresh={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('page.title'))
    // Counts belong to the section strip and narrowing to the filter band, so
    // the bar cannot compete with a toolbar for the same line.
    expect(screen.queryByText(t('page.count.needsYou.other', { count: 3 }))).toBeNull()
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('refreshes, and is disabled and busy while a read is in flight', () => {
    const onRefresh = vi.fn()
    const { rerender } = render(<QueueHeader t={t} onRefresh={onRefresh} />)
    fireEvent.click(screen.getByRole('button', { name: t('controls.refresh.aria') }))
    expect(onRefresh).toHaveBeenCalledTimes(1)

    rerender(<QueueHeader t={t} onRefresh={onRefresh} refreshing />)
    const busy = screen.getByRole('button', { name: t('controls.refresh.aria') })
    expect(busy.hasAttribute('disabled')).toBe(true)
    expect(busy.getAttribute('aria-busy')).toBe('true')
  })
})

describe('FilterBar search and scope copy', () => {
  it('reports typed text and states the honest search scope', () => {
    const { onChange } = renderFilters()
    const input = screen.getByRole('textbox', { name: t('controls.filter.aria') })
    fireEvent.change(input, { target: { value: 'colour' } })
    expect(onChange).toHaveBeenCalledWith({ search: 'colour' })
    expect(screen.getByText(t('contract.search.scope.loaded'))).toBeTruthy()
  })

  it('claims a whole-population search only when the host advertises it', () => {
    renderFilters({}, { wholePopulationSearch: true })
    expect(screen.getByText(t('contract.search.scope.all'))).toBeTruthy()
    expect(screen.queryByText(t('contract.search.scope.loaded'))).toBeNull()
  })

  it('states the derived showing line with the named filters', () => {
    const facts: ShowingFacts = {
      shown: 2,
      total: 5,
      filters: [{ kind: 'workspace', key: 'w1', title: 'Hookshot' }],
      narrowed: true,
    }
    renderFilters({ workspace: 'w1' }, { scope: facts })
    const filters = t('contract.scope.filter.workspace', { title: 'Hookshot' })
    expect(screen.getByText(t('contract.scope.line', { shown: 2, total: 5, filters }))).toBeTruthy()
  })

  it('clears the search text through the in-field clear', () => {
    const { onChange } = renderFilters({ search: 'colour' })
    fireEvent.click(screen.getByRole('button', { name: t('controls.filter.clear') }))
    expect(onChange).toHaveBeenCalledWith({ search: '' })
  })
})

describe('FilterBar menus', () => {
  it('names each menu trigger with its current value', () => {
    renderFilters(
      { workspace: 'w1', sessionId: 'session-1', kind: 'decision', severity: 1 },
      { groupBy: 'workspace', sort: 'newest' },
    )
    const filterValue = [
      'Hookshot',
      'dsh-highlights review',
      t('kind.decision'),
      t('detail.urgent'),
    ].join(' · ')
    expect(screen.getByRole('button', {
      name: t('controls.menuAria', { label: t('controls.filter.placeholder'), value: filterValue }),
    })).toBeTruthy()
    expect(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.groupBy'),
        value: t('controls.groupBy.workspace'),
      }),
    })).toBeTruthy()
    expect(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('contract.sort.label'),
        value: t('contract.sort.newest'),
      }),
    })).toBeTruthy()
  })

  it('states each trigger\'s current value on the trigger itself', () => {
    renderFilters(
      { workspace: 'w1', sessionId: 'session-1' },
      { groupBy: 'workspace', sort: 'newest' },
    )
    const filterText = screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.filter.placeholder'),
        value: ['Hookshot', 'dsh-highlights review'].join(' · '),
      }),
    }).textContent
    expect(filterText).toContain('Hookshot')
    expect(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.groupBy'),
        value: t('controls.groupBy.workspace'),
      }),
    }).textContent).toContain(t('controls.groupBy.workspace'))
    expect(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('contract.sort.label'),
        value: t('contract.sort.newest'),
      }),
    }).textContent).toContain(t('contract.sort.newest'))
  })

  it('names an unfiltered band with the neutral value', () => {
    renderFilters()
    expect(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.filter.placeholder'),
        value: t('panel.filter.all'),
      }),
    })).toBeTruthy()
  })

  it('reports a facet choice from the one facet menu', () => {
    const { onChange } = renderFilters()
    fireEvent.click(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.filter.placeholder'),
        value: t('panel.filter.all'),
      }),
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hookshot' }))
    expect(onChange).toHaveBeenCalledWith({ workspace: 'w1' })
  })

  it('clears a facet with its "all" row and narrows by urgency', () => {
    const all = renderFilters({ workspace: 'w1' })
    fireEvent.click(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.filter.placeholder'),
        value: 'Hookshot',
      }),
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('controls.workspace.all') }))
    expect(all.onChange).toHaveBeenCalledWith({ workspace: ALL_WORKSPACES })
    cleanup()

    const urgent = renderFilters()
    fireEvent.click(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.filter.placeholder'),
        value: t('panel.filter.all'),
      }),
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('detail.urgent') }))
    expect(urgent.onChange).toHaveBeenCalledWith({ severity: 1 })
  })

  it('offers None, Session and Workspace and names the trigger with its value', () => {
    const onGroupBy = vi.fn()
    renderFilters({}, { onGroupBy })
    // The D1 default is the flat queue: the trigger says so, not "Session".
    fireEvent.click(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.groupBy'),
        value: t('controls.groupBy.none'),
      }),
    }))
    for (const axis of ['none', 'session', 'workspace'] as const) {
      expect(screen.getByRole('menuitem', { name: t(`controls.groupBy.${axis}`) })).toBeTruthy()
    }
    fireEvent.click(screen.getByRole('menuitem', { name: t('controls.groupBy.session') }))
    expect(onGroupBy).toHaveBeenCalledWith('session')
    cleanup()

    renderFilters({}, { groupBy: 'workspace' })
    expect(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.groupBy'),
        value: t('controls.groupBy.workspace'),
      }),
    })).toBeTruthy()
  })

  it('reports grouping and sorting changes', () => {
    const onGroupBy = vi.fn()
    const onSort = vi.fn()
    renderFilters({}, { onGroupBy, onSort })
    fireEvent.click(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('controls.groupBy'),
        value: t('controls.groupBy.none'),
      }),
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('controls.groupBy.workspace') }))
    expect(onGroupBy).toHaveBeenCalledWith('workspace')

    fireEvent.click(screen.getByRole('button', {
      name: t('controls.menuAria', {
        label: t('contract.sort.label'),
        value: t('contract.sort.urgency'),
      }),
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: t('contract.sort.oldest') }))
    expect(onSort).toHaveBeenCalledWith('oldest')
  })
})

describe('FilterBar clear action', () => {
  it('is absent on a clean band and clears every narrowing otherwise', () => {
    renderFilters()
    expect(screen.queryByRole('button', { name: t('empty.filtered.clear') })).toBeNull()
    cleanup()

    const onClear = vi.fn()
    renderFilters({ search: 'colour' }, { onClear })
    fireEvent.click(screen.getByRole('button', { name: t('empty.filtered.clear') }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})

describe('layout contract', () => {
  it('keeps the band wrapping at a narrow container instead of a viewport query', () => {
    const controls = /\.dsh-oi-qfiltersControls \{([^}]*)\}/u.exec(QUEUE_COMPONENT_STYLES)?.[1] ?? ''
    expect(controls).toContain('flex-wrap: wrap')
    expect(controls).toContain('min-width: 0')
    expect(QUEUE_COMPONENT_STYLES).toContain('@container dsh-oi-qfilters (max-width: 380px)')
  })
})
