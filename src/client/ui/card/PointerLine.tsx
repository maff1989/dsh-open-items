/**
 * The shared one-line pointer both transcript seats render for a raise.
 *
 * It carries the counted line and the one Review action; it never carries a
 * record's title, options, pager or answer control. Both seats therefore agree
 * on the words and the action, and the reader lands on the same live surface
 * (the current chat's panel, or its session-scoped page).
 *
 * @module dsh-open-items/client/ui/card/PointerLine
 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemsCardKey } from './card-locales'

/** Translator shape the card namespace components receive. */
export type CardText = (key: OpenItemsCardKey, params?: Record<string, string | number>) => string

/**
 * Counted "N items raised" line.
 * @param t - the card's translator.
 * @param count - raised rows reported by the call or turn.
 * @returns the localized counted line.
 */
export function raisedLabel(t: CardText, count: number): string {
  return t(count === 1 ? 'card.raised.one' : 'card.raised.other', { count })
}

/**
 * Render the count and its Review action.
 * @param props - translator, optional tool title, raised count and opener.
 * @returns the inline cells for one pointer bar.
 */
export function PointerLine(props: {
  readonly t: CardText
  readonly title?: string
  readonly count: number
  readonly onReview: () => void
}): ReactNode {
  return (
    <>
      {props.title !== undefined && <span className="dsh-oi-pointerTitle" dir="auto">{props.title}</span>}
      <span className="dsh-oi-pointerCount" dir="auto">{raisedLabel(props.t, props.count)}</span>
      <Button
        size="sm"
        variant="ghost"
        className="dsh-oi-pointerAction"
        onClick={props.onReview}
      >
        {props.t('card.review')}
      </Button>
    </>
  )
}
