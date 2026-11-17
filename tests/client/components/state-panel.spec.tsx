// @vitest-environment jsdom
/**
 * StatePanel: the copy budget and the no-fake-empty rule.
 *
 * Each variant renders at most a status line, one sentence of why and one
 * action; loading is a skeleton, never an empty state; a read that failed can
 * never be painted as "nothing is waiting"; diagnostics stay behind a
 * disclosure.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { t } from './test-translate'
import { StatePanel } from '../../../src/client/ui/components/StatePanel'

afterEach(cleanup)

/** Substitute `{name}` placeholders the way the locale runtime does. */

describe('state panel: loading', () => {
  it('shows one line and a decorative skeleton, never an empty state', () => {
    const { container } = render(<StatePanel t={t} variant={{ kind: 'loading' }} />)
    const status = screen.getByRole('status', { name: t('state.loadingAria') })
    expect(status.getAttribute('aria-busy')).toBe('true')
    expect(status.textContent).toContain(t('contract.state.loading'))
    expect(screen.queryByText(t('empty.needsYou.title'))).toBeNull()
    const lines = container.querySelectorAll('.dsh-oi-ux-skeletonLine')
    expect(lines).toHaveLength(3)
    expect(lines[0]?.parentElement?.getAttribute('aria-hidden')).toBe('true')
  })
})

describe('state panel: empty', () => {
  it('names the section and stops at two lines', () => {
    render(<StatePanel t={t} variant={{ kind: 'empty', section: 'needsYou' }} />)
    const status = screen.getByRole('status')
    expect(status.textContent).toBe(`${t('empty.needsYou.title')}${t('empty.needsYou.body')}`)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('uses the panel and History empty copy where those seats ask for it', () => {
    render(<StatePanel t={t} variant={{ kind: 'empty', section: 'panel' }} />)
    expect(screen.getByText(t('panel.empty.title'))).toBeTruthy()
    cleanup()
    render(<StatePanel t={t} variant={{ kind: 'empty', section: 'history' }} />)
    expect(screen.getByText(t('register.empty.title'))).toBeTruthy()
  })

  it('never claims the section is empty when the read failed', () => {
    render(
      <StatePanel
        t={t}
        variant={{ kind: 'empty', section: 'needsYou' }}
        readFailed={{ message: 'timeout' }}
      />,
    )
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain(t('banner.error', { message: 'timeout' }))
    expect(screen.queryByText(t('empty.needsYou.title'))).toBeNull()
  })
})

describe('state panel: filtered-empty', () => {
  it('names the filter and offers exactly one action', () => {
    const onClearFilters = vi.fn()
    render(<StatePanel t={t} variant={{ kind: 'filtered-empty' }} onClearFilters={onClearFilters} />)
    expect(screen.getByText(t('empty.filtered.title'))).toBeTruthy()
    expect(screen.getByText(t('empty.filtered.body'))).toBeTruthy()
    expect(screen.queryByText(t('empty.needsYou.title'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('empty.filtered.clear') }))
    expect(onClearFilters).toHaveBeenCalledTimes(1)
  })
})

describe('state panel: offline and error', () => {
  it('states what remains safe and when the snapshot is from', () => {
    const onRetry = vi.fn()
    render(
      <StatePanel
        t={t}
        variant={{ kind: 'offline', snapshotTime: '5m ago' }}
        onRetry={onRetry}
      />,
    )
    const status = screen.getByRole('status')
    // The status line is the claim; the Retry action beside it is not a second one.
    expect(status.querySelector('p')?.textContent).toBe(t('banner.offline', { time: '5m ago' }))
    expect(status.querySelectorAll('p')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: t('banner.offline.retry') }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('does not claim a snapshot it does not have', () => {
    render(<StatePanel t={t} variant={{ kind: 'offline' }} />)
    expect(screen.getByRole('status').textContent).toBe(t('banner.offline.pending'))
  })

  it('reports a hard error assertively and disables Retry while one runs', () => {
    const onRetry = vi.fn()
    render(
      <StatePanel
        t={t}
        variant={{ kind: 'error', message: 'the harness is unreachable' }}
        onRetry={onRetry}
        retryBusy
      />,
    )
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain(t('banner.error', { message: 'the harness is unreachable' }))
    const retry = screen.getByRole('button', { name: t('banner.offline.retry') }) as HTMLButtonElement
    expect(retry.disabled).toBe(true)
  })
})

describe('state panel: skew', () => {
  it('names the protocol version the halves disagree on', () => {
    render(<StatePanel t={t} variant={{ kind: 'skew', protocol: 7 }} />)
    const text = screen.getByRole('status').textContent ?? ''
    expect(text).toContain(t('banner.skew.protocol', { protocol: 7 }))
    expect(text).not.toContain('{protocol}')
  })

  it('names the newer domain format when that is the disagreement', () => {
    render(<StatePanel t={t} variant={{ kind: 'skew', domain: 'v9' }} />)
    expect(screen.getByRole('status').textContent).toContain(t('banner.skew.domain', { domain: 'v9' }))
  })
})

describe('state panel: diagnostics', () => {
  it('keeps diagnostics collapsed until asked', () => {
    render(
      <StatePanel
        t={t}
        variant={{ kind: 'empty', section: 'needsYou' }}
        diagnostics={{ label: 'Diagnostics', content: 'scan version 3' }}
      />,
    )
    expect(screen.queryByText('scan version 3')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Diagnostics' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('scan version 3')).toBeTruthy()
    // Diagnostics never become a second claim beside the state line.
    expect(screen.getByRole('status').textContent).toContain(t('empty.needsYou.title'))
  })
})
