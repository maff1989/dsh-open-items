/**
 * The one state panel: loading, empty, filtered-empty, offline, error and skew.
 *
 * Every surface (page, panel, History, Settings) renders the same six states in
 * the same shape, subject to the Phase 0 copy budget: at most a status line, one
 * sentence of why, and one action. Diagnostics — scan progress, versions,
 * capabilities — never enter the primary copy; they sit behind a disclosure the
 * caller supplies.
 *
 * Honesty rule: a read that failed is never rendered as an empty section. The
 * `readFailed` guard overrides any empty variant with the error state, so a
 * surface cannot claim "nothing is waiting" when it simply could not look.
 * Loading is always a skeleton plus one line, never an empty state.
 *
 * Copy budget note: the empty copy is chosen by section name from the existing
 * dictionary (the per-section keys the page already owns), and the diagnostics
 * label is caller-localized because no contract key exists for it yet (reported
 * as `state.diagnostics`).
 *
 * @module dsh-open-items/client/ui/components/StatePanel
 */
import { useState, type ReactNode } from 'react'
import {
  Button,
  DisclosureRow,
  IconSearchOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'
import { stateText } from '../../data/copy-contract'
import type { OpenItemsKey } from '../../locales'

/** Sections whose own empty copy the panel can render. */
export type StatePanelSection = 'needsYou' | 'candidates' | 'snoozed' | 'panel' | 'history'

/** Empty copy pair of one section. */
interface EmptyCopy {
  readonly title: OpenItemsKey
  readonly body: OpenItemsKey
}

/** The dictionary's per-section empty copy (no new strings). */
const EMPTY_COPY: Readonly<Record<StatePanelSection, EmptyCopy>> = {
  needsYou: { title: 'empty.needsYou.title', body: 'empty.needsYou.body' },
  candidates: { title: 'empty.candidates.title', body: 'empty.candidates.body' },
  snoozed: { title: 'empty.snoozed.title', body: 'empty.snoozed.body' },
  panel: { title: 'panel.empty.title', body: 'panel.empty.body' },
  history: { title: 'register.empty.title', body: 'register.empty.body' },
}

/**
 * The state one panel is in.
 *
 * A discriminated union, so a variant cannot be rendered without the copy its
 * claim needs (the error message, the offline snapshot time, the section).
 */
export type StatePanelVariant =
  | { readonly kind: 'loading' }
  | { readonly kind: 'empty'; readonly section: StatePanelSection }
  | { readonly kind: 'filtered-empty' }
  | { readonly kind: 'offline'; readonly snapshotTime?: string }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'skew'; readonly protocol?: string | number; readonly domain?: string | number }

/** Diagnostics behind the disclosure; the caller supplies the content and its label. */
export interface StatePanelDiagnostics {
  /** Localized disclosure title (no contract key exists yet; reported). */
  readonly label: string
  readonly content: ReactNode
}

/** Props of one state panel. */
export interface StatePanelProps {
  /** Namespace-bound translator. */
  readonly t: PageTranslate
  /** Which state this section is in. */
  readonly variant: StatePanelVariant
  /** Retry the read; rendered by the offline and error states. */
  readonly onRetry?: () => void
  /** A retry is in flight: the action stays visible but disabled. */
  readonly retryBusy?: boolean
  /** Clear the active filters; the filtered-empty state's one action. */
  readonly onClearFilters?: () => void
  /** Optional diagnostics disclosure (collapsed by default). */
  readonly diagnostics?: StatePanelDiagnostics
  /**
   * A read failed for this section. Overrides any empty variant with the error
   * state so the surface never claims the section is empty.
   */
  readonly readFailed?: { readonly message: string }
}

/** One action row, when a state has an action. */
function actionRow(label: string, busy: boolean, run: () => void): ReactNode {
  return (
    <div className="dsh-oi-ux-stateActions">
      <Button size="sm" variant="outline" disabled={busy} onClick={run}>{label}</Button>
    </div>
  )
}

/** The diagnostics disclosure, shared by every state. */
function diagnosticsRow(
  diagnostics: StatePanelDiagnostics,
  open: boolean,
  onToggle: () => void,
): ReactNode {
  return (
    <div className="dsh-oi-ux-stateDiagnostics">
      <DisclosureRow
        icon={<IconSearchOutlineRegular size={14} />}
        title={diagnostics.label}
        open={open}
        expandable
        onToggle={onToggle}
      >
        <div className="dsh-oi-ux-stateDiagnosticsBody">{diagnostics.content}</div>
      </DisclosureRow>
    </div>
  )
}

/**
 * Render the state of one section.
 * @param props - translator, state variant, retry/clear actions and diagnostics.
 * @returns the state panel.
 */
export function StatePanel(props: StatePanelProps): ReactNode {
  const { t, variant, onRetry, retryBusy, onClearFilters, diagnostics, readFailed } = props
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const busy = retryBusy === true
  const toggleDiagnostics = (): void => { setDiagnosticsOpen(previous => !previous) }
  const diagnosticsNode = diagnostics === undefined
    ? null
    : diagnosticsRow(diagnostics, diagnosticsOpen, toggleDiagnostics)

  // A failed read wins over every empty claim (Phase 0 invariant: never claim a
  // section is empty when a read failed).
  const failure = readFailed ?? (variant.kind === 'error' ? { message: variant.message } : undefined)
  if (failure !== undefined) {
    return (
      <div className="dsh-oi-ux-state dsh-oi-ux-state--failed" role="alert">
        <p className="dsh-oi-ux-stateTitle">{stateText(t, 'error', { message: failure.message })}</p>
        {onRetry !== undefined && actionRow(t('banner.offline.retry'), busy, onRetry)}
        {diagnosticsNode}
      </div>
    )
  }

  // Explicit narrowing for the remaining branches: the guard above returned for
  // every failure, including the `error` variant, so this branch is unreachable
  // but keeps the union narrowed to the empty-bearing variants below.
  if (variant.kind === 'error') return null

  if (variant.kind === 'loading') {
    return (
      <div
        className="dsh-oi-ux-state"
        role="status"
        aria-label={t('state.loadingAria')}
        aria-busy="true"
      >
        <p className="dsh-oi-ux-stateTitle">{stateText(t, 'loading')}</p>
        <div className="dsh-oi-ux-skeleton" aria-hidden="true">
          <span className="dsh-oi-ux-skeletonLine" />
          <span className="dsh-oi-ux-skeletonLine" />
          <span className="dsh-oi-ux-skeletonLine" />
        </div>
        {diagnosticsNode}
      </div>
    )
  }

  if (variant.kind === 'offline') {
    const line = variant.snapshotTime === undefined
      ? t('banner.offline.pending')
      : stateText(t, 'offline', { time: variant.snapshotTime })
    return (
      <div className="dsh-oi-ux-state" role="status">
        <p className="dsh-oi-ux-stateTitle">{line}</p>
        {onRetry !== undefined && actionRow(t('banner.offline.retry'), busy, onRetry)}
        {diagnosticsNode}
      </div>
    )
  }

  if (variant.kind === 'skew') {
    const lines: string[] = []
    if (variant.protocol !== undefined) lines.push(stateText(t, 'skewProtocol', { protocol: variant.protocol }))
    if (variant.domain !== undefined) lines.push(stateText(t, 'skewDomain', { domain: variant.domain }))
    if (lines.length === 0) lines.push(stateText(t, 'unavailable'))
    return (
      <div className="dsh-oi-ux-state" role="status">
        <p className="dsh-oi-ux-stateTitle">{lines[0] ?? ''}</p>
        {lines.length > 1 && <p className="dsh-oi-ux-stateBody">{lines.slice(1).join(' ')}</p>}
        {diagnosticsNode}
      </div>
    )
  }

  if (variant.kind === 'filtered-empty') {
    return (
      <div className="dsh-oi-ux-state" role="status">
        <p className="dsh-oi-ux-stateTitle">{t('empty.filtered.title')}</p>
        <p className="dsh-oi-ux-stateBody">{t('empty.filtered.body')}</p>
        {onClearFilters !== undefined && actionRow(t('empty.filtered.clear'), busy, onClearFilters)}
        {diagnosticsNode}
      </div>
    )
  }

  const empty = EMPTY_COPY[variant.section]
  return (
    <div className="dsh-oi-ux-state" role="status">
      <p className="dsh-oi-ux-stateTitle">{t(empty.title)}</p>
      <p className="dsh-oi-ux-stateBody">{t(empty.body)}</p>
      {diagnosticsNode}
    </div>
  )
}
