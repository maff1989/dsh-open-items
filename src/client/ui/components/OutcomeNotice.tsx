/**
 * The one feedback seat every surface uses for a write it observed.
 *
 * A notice makes exactly the claim the caller passes — `applied`, `sent`,
 * `recorded`, `failed`, `awaiting`, `acknowledged` or `unknown` are separate
 * facts and are never collapsed into each other. Routine outcomes are a polite
 * `role="status"`; a failure is `role="alert"`. The fixed gloss of each claim
 * comes from the Phase 0 copy contract (`claimText`), so a surface cannot
 * rephrase an outcome, and the notice never adds a second claim beside it.
 *
 * Two presentations of the same content exist: the inline line that stays in a
 * row/detail, and the toast content a transient host renders. They share the
 * markup and the claim; only the layout class differs, so the two seats cannot
 * drift. Follow-ups are deliberately narrow: Retry only for a failure (retrying
 * a success would mint a second write), Undo only after an observed write.
 *
 * @module dsh-open-items/client/ui/components/OutcomeNotice
 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { PageTranslate } from '../../format'
import { actionText, claimText, type ClaimName } from '../../data/copy-contract'

/** Fields every claim shares. */
interface OutcomeNoticeBase {
  /** Namespace-bound translator. */
  readonly t: PageTranslate
  /** Feedback seat: the inline row/detail line, or content for one toast. */
  readonly variant?: 'inline' | 'toast'
  /** Re-send the failed attempt; rendered only for the `failed` claim. */
  readonly onRetry?: () => void
  /** Reverse the write that was observed; rendered only for a written claim. */
  readonly onUndo?: () => void
}

/**
 * The exact fact the caller observed.
 *
 * The claim and its parameters are a discriminated union: a claim that needs
 * evidence (the Session, the failure reason) cannot be constructed without it,
 * so no surface can render a blank or guessed claim.
 */
export type OutcomeNoticeProps = OutcomeNoticeBase & (
  | { readonly claim: 'sending' | 'applied' | 'awaiting' | 'acknowledged' }
  | { readonly claim: 'sent' | 'recorded' | 'unknown'; readonly session: string }
  | { readonly claim: 'failed'; readonly reason: string }
)

/** Claims that mean a write did land (the only ones Undo may follow). */
const WRITTEN: ReadonlySet<ClaimName> = new Set(['applied', 'sent', 'recorded'])

/**
 * Resolve the contract's fixed gloss for one notice.
 * @param t - namespace-bound translator.
 * @param props - the observed claim and its required evidence.
 * @returns the one line the notice may show.
 */
function claimLineOf(t: PageTranslate, props: OutcomeNoticeProps): string {
  switch (props.claim) {
    case 'failed':
      return claimText(t, 'failed', { reason: props.reason })
    case 'sent':
    case 'recorded':
    case 'unknown':
      return claimText(t, props.claim, { session: props.session })
    case 'sending':
    case 'applied':
    case 'awaiting':
    case 'acknowledged':
      return claimText(t, props.claim)
  }
}

/**
 * Render one outcome notice.
 * @param props - observed claim, seat variant and the optional follow-ups.
 * @returns the notice element.
 */
export function OutcomeNotice(props: OutcomeNoticeProps): ReactNode {
  const { t, variant = 'inline', onRetry, onUndo } = props
  const failed = props.claim === 'failed'
  const showRetry = failed && onRetry !== undefined
  const showUndo = WRITTEN.has(props.claim) && onUndo !== undefined
  const className = `dsh-oi-ux-outcome${failed ? ' dsh-oi-ux-outcome--failed' : ''}${variant === 'toast' ? ' dsh-oi-ux-outcome--toast' : ''}`
  return (
    <div
      className={className}
      role={failed ? 'alert' : 'status'}
      data-outcome-claim={props.claim}
      data-outcome-variant={variant}
    >
      <p className="dsh-oi-ux-outcomeText">{claimLineOf(t, props)}</p>
      {(showRetry || showUndo) && (
        <div className="dsh-oi-ux-outcomeActions">
          {showRetry && onRetry !== undefined && (
            <Button size="sm" variant="outline" onClick={onRetry}>{actionText(t, 'retry')}</Button>
          )}
          {showUndo && onUndo !== undefined && (
            <Button size="sm" variant="ghost" onClick={onUndo}>{actionText(t, 'undo')}</Button>
          )}
        </div>
      )}
    </div>
  )
}
