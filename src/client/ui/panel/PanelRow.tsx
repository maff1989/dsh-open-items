/**
 * One row of the session digest.
 *
 * The row is the shared `QueueRow` — the same scan line the page renders — plus
 * the two things a session digest must add: the item's kind, and the honest
 * state label of the record/attempt. It is never a second answer surface:
 *
 * - `answerable` — raised by the `open_items` tool, so its answer belongs here.
 *   The action slot holds one **Answer** control that opens the shared
 *   `AnswerForm` below the row; while the form is open that same control becomes
 *   **Close**, so the panel never offers two answer controls for one record. A
 *   send the record marks as waking a session waits for the form's inline
 *   "Send & resume now" step; only that explicit confirmation births
 *   `confirmedWake`. An approved/denied authored approval is decided through the
 *   form's shipped confirmation dialogs, which are the explicit consent.
 * - `handoff` — a live harness ask the chat's own card owns. The row renders
 *   **no** answer control: one action reveals that card when this build has a
 *   seam for it, else the page's own path; a line of words explains which.
 * - `readonly` — waiting on the agent: reveal in context or open the page,
 *   never a write.
 * - `answeredElsewhere` — another mounted surface settled the version this row
 *   renders (H10): no answer control, no delivery claim, one way out.
 *
 * Claim discipline: a delivery label is derived from the outcome this row
 * actually received, never from the record alone. A `settled` delivery with no
 * observed outcome renders "Waiting on the agent" (the Host stamps applied and
 * recorded identically, so "Applied" is not evidenced). A failed delivery with
 * `unknown-outcome` renders the contract's "we can't tell" wording, never
 * "not sent".
 *
 * @module dsh-open-items/client/ui/panel/PanelRow
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemRecord, ReplyPayload } from '../../../shared/schema'
import { isAuthoredApproval } from '../../../shared/item-origin'
import { claimText } from '../../data/copy-contract'
import type { PageTranslate } from '../../format'
import { sessionLabelOf } from '../../format'
import { KIND_META } from '../kind'
import { toPlainText } from '../prose-text'
import { AnswerForm, OutcomeNotice, QueueRow } from '../components'
import { refusalTextOf } from '../answer/feedback'
import type { PanelOutcome } from './panel-store'
import {
  handoffActionKeyOf,
  type PanelChoice,
  type PanelControl,
} from './derive'

/** Everything one row renders from and reports to. */
export interface PanelRowProps {
  readonly item: OpenItemRecord
  readonly t: PageTranslate
  readonly now: number
  readonly control: PanelControl
  readonly choice: PanelChoice
  /** True while this item's reply is in flight. */
  readonly pending: boolean
  /** True while the navigation target flash is on this row. */
  readonly flash: boolean
  /** The most recent reply outcome, when it belongs to this item. */
  readonly outcome: PanelOutcome | undefined
  /** True when another mounted surface settled the version this row renders. */
  readonly answeredElsewhere: boolean
  /** Whether the shipped question card's reveal seam exists in this build. */
  readonly canRevealAsk: boolean
  /** The last read failed at the carrier: writing is disabled with a reason. */
  readonly offline: boolean
  readonly onReply: (payload: ReplyPayload, options?: { readonly confirmedWake?: boolean }) => void
  /** Focus the item's transcript row; the panel falls back to the page. */
  readonly onReveal: () => void
  /** Hand a live shipped ask back to its own surface; falls back to the page. */
  readonly onHandoff: () => void
  /** Open the page on the detail that can contain this record. */
  readonly onOpenInbox: () => void
  /** Announce one observed outcome in the surface's single live region. */
  readonly announce: (message: string, failure?: boolean) => void
}

/** One fixed claim of the Phase 0 claim matrix. */
type ObservedClaim =
  | { readonly claim: 'sending' | 'applied' | 'awaiting' | 'acknowledged' }
  | { readonly claim: 'sent' | 'recorded' | 'unknown'; readonly session: string }
  | { readonly claim: 'failed'; readonly reason: string }

/** A row's own state label, before any reply outcome exists. */
type RecordStatus =
  | { readonly kind: 'label'; readonly text: string; readonly tone: 'ok' | 'pending' | 'failed' }
  | { readonly kind: 'unknown'; readonly text: string }

/**
 * The state label a record alone can support (no observed reply outcome), for
 * the states the shared row's own chip does not already state.
 *
 * A settled delivery is deliberately rendered as "Waiting on the agent": the
 * Host records both applied and recorded answers as settled, and claiming
 * "Applied" from the record would be a lie after a reload. `awaiting` and a
 * known failed delivery are omitted here because the `QueueRow` chip already
 * carries those exact words (and its own accessible name).
 * @param item - the durable record.
 * @param t - translator.
 * @returns the label and tone, an unknown-outcome sentence, or undefined.
 */
function recordStatusOf(item: OpenItemRecord, t: PageTranslate): RecordStatus | undefined {
  const last = item.deliveries.at(-1)
  if (last?.state === 'failed') {
    const code = last.failure?.code ?? 'unknown-outcome'
    if (code === 'unknown-outcome') {
      return {
        kind: 'unknown',
        text: claimText(t, 'unknown', { session: sessionLabelOf(t, item) }),
      }
    }
    // The row chip states the failed claim; a second label would repeat it.
    return undefined
  }
  if (item.state === 'awaiting') {
    // The row chip states "Waiting on the agent"; no second label.
    return undefined
  }
  if (last === undefined) return undefined
  switch (last.state) {
    case 'sending':
      return { kind: 'label', text: t('delivery.sending'), tone: 'pending' }
    case 'settled':
      return { kind: 'label', text: t('delivery.waitingOnAgent'), tone: 'pending' }
    case 'queued':
    case 'delivered':
      return { kind: 'label', text: t('delivery.delivered'), tone: 'ok' }
    case 'acknowledged':
      return { kind: 'label', text: t('delivery.acknowledged'), tone: 'ok' }
  }
}

/**
 * The claim an observed outcome actually supports.
 *
 * `unknown-outcome` is its own fact: it must not be folded into "not sent",
 * because the surface never learned that the write failed.
 * @param outcome - the outcome this surface received.
 * @param t - translator.
 * @param session - the Session label the claim names.
 * @returns the claim, or undefined for a conflict (which has its own line).
 */
function claimOf(
  outcome: Exclude<PanelOutcome, { readonly kind: 'conflict' }>,
  t: PageTranslate,
  session: string,
): ObservedClaim {
  if (outcome.kind === 'failed') {
    return outcome.code === 'unknown-outcome'
      ? { claim: 'unknown', session }
      : { claim: 'failed', reason: refusalTextOf(t, outcome.code) }
  }
  switch (outcome.outcome) {
    case 'applied':
      return { claim: 'applied' }
    case 'sent':
      return { claim: 'sent', session }
    case 'recorded':
      return { claim: 'recorded', session }
  }
}

/**
 * The localized claim line of one observed outcome (used for the live region, so
 * the announcement and the visible notice cannot drift).
 * @param t - translator.
 * @param claim - the claim the outcome supports.
 * @returns the contract's wording.
 */
function claimLineOf(t: PageTranslate, claim: ObservedClaim): string {
  switch (claim.claim) {
    case 'failed':
      return claimText(t, 'failed', { reason: claim.reason })
    case 'sent':
    case 'recorded':
    case 'unknown':
      return claimText(t, claim.claim, { session: claim.session })
    case 'sending':
    case 'applied':
    case 'awaiting':
    case 'acknowledged':
      return claimText(t, claim.claim)
  }
}

/** The kind line under the scan row, with room for the state label. */
function KindLine(props: {
  readonly item: OpenItemRecord
  readonly t: PageTranslate
  readonly status: RecordStatus | undefined
}): ReactNode {
  const { item, t, status } = props
  const meta = KIND_META[item.kind]
  return (
    <div className="dsh-oi-panelRowMeta">
      <span className="dsh-oi-kindMark">
        <span className="dsh-oi-panelKindGlyph" aria-hidden="true">{meta.render(12)}</span>
        <span>{t(meta.label)}</span>
      </span>
      {status?.kind === 'label' && (
        <span className={`dsh-oi-delivery dsh-oi-delivery--${status.tone}`}>{status.text}</span>
      )}
    </div>
  )
}

/**
 * Render one digest row.
 * @param props - record, copy, clock, control model and the action callbacks.
 * @returns the list item.
 */
export function PanelRow(props: PanelRowProps): ReactNode {
  const {
    item,
    t,
    now,
    control,
    choice,
    pending,
    flash,
    outcome,
    answeredElsewhere,
    canRevealAsk,
    offline,
    onReply,
    onReveal,
    onHandoff,
    onOpenInbox,
    announce,
  } = props
  const [open, setOpen] = useState(false)
  /** The held answer while the form waits for its explicit wake confirmation. */
  const [wake, setWake] = useState<ReplyPayload | null>(null)
  const lastPayload = useRef<ReplyPayload | undefined>(undefined)
  const lastWasApproval = useRef(false)
  const announced = useRef<PanelOutcome | undefined>(undefined)
  const answerId = useId()
  const displayTitle = toPlainText(item.title)
  const session = sessionLabelOf(t, item)
  const observed = outcome !== undefined && outcome.itemId === item.id ? outcome : undefined
  const claim = observed !== undefined && observed.kind !== 'conflict'
    ? claimOf(observed, t, session)
    : undefined
  const status = observed === undefined && !answeredElsewhere ? recordStatusOf(item, t) : undefined

  // One observed outcome, one announcement. The visible notice carries the same
  // sentence, so a screen reader never hears a different claim.
  useEffect(() => {
    if (observed === undefined || announced.current === observed) return
    announced.current = observed
    if (observed.kind === 'conflict') {
      announce(t('panel.delivery.conflict'))
      return
    }
    announce(claimLineOf(t, claimOf(observed, t, session)), observed.kind === 'failed')
  }, [observed, announce, t, session])

  // A settled attempt removes the answer surface: the outcome notice (with its
  // Retry for a failure) is the one place left to speak. A conflict re-reads.
  useEffect(() => {
    if (observed === undefined) return
    setOpen(false)
    setWake(null)
  }, [observed])

  /** The form's routine submit: the wake gate is the only thing between it and the route. */
  const submit = (payload: ReplyPayload): void => {
    if (pending || offline) return
    lastPayload.current = payload
    lastWasApproval.current = false
    if (item.reply.requiresConfirm) {
      setWake(payload)
      return
    }
    onReply(payload)
  }

  /** An approval decision's shipped dialog is its explicit wake consent. */
  const decide = (payload: ReplyPayload): void => {
    if (pending || offline) return
    lastPayload.current = payload
    lastWasApproval.current = true
    onReply(payload, { confirmedWake: true })
  }

  const confirmWake = (): void => {
    if (wake === null) return
    const payload = wake
    setWake(null)
    onReply(payload, { confirmedWake: true })
  }

  const retry = (): void => {
    const payload = lastPayload.current
    if (payload === undefined) return
    // An approval is re-decided through its confirmation, never silently
    // re-sent; a routine answer may retry the same payload (a wake-required one
    // still needs its inline confirmation again).
    if (lastWasApproval.current || item.reply.requiresConfirm) setOpen(true)
    if (lastWasApproval.current) return
    submit(payload)
  }

  const answerForm = (): ReactNode => {
    const options = choice.kind === 'options' ? choice.options : undefined
    const freeText = choice.kind === 'text'
      ? true
      : choice.kind === 'options'
        ? item.reply.freeText
        : false
    const approval = choice.kind === 'approval'
      ? {
          title: displayTitle,
          session,
          ...(item.source.turn === undefined ? {} : { turn: item.source.turn }),
          authored: isAuthoredApproval(item),
        }
      : undefined
    return (
      <div
        className="dsh-oi-panelAnswer"
        id={answerId}
        role="group"
        aria-label={t('panel.answer.aria', { title: displayTitle })}
      >
        <AnswerForm
          t={t}
          {...(options === undefined ? {} : { options })}
          freeText={freeText}
          {...(approval === undefined ? {} : { approval })}
          pending={pending}
          disabled={offline}
          {...(offline ? { disabledReason: t('detail.offline') } : {})}
          awaitingWake={wake !== null}
          sessionTitle={session}
          onAnswer={submit}
          onAllow={() => { decide({ type: 'approval', outcome: 'allow-once' }) }}
          onDeny={(note) => {
            decide({
              type: 'approval',
              outcome: 'deny',
              ...(note === undefined ? {} : { note }),
            })
          }}
          onConfirmWake={confirmWake}
          onCancelWake={() => { setWake(null) }}
        />
      </div>
    )
  }

  const actionSlot = answeredElsewhere
    ? undefined
    : control === 'handoff'
      ? (
        <Button
          size="sm"
          variant="outline"
          onClick={onHandoff}
        >
          {t(handoffActionKeyOf(item, canRevealAsk))}
        </Button>
      )
      : control === 'answerable'
        ? (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={open}
            {...(open ? { 'aria-controls': answerId } : {})}
            disabled={pending || offline}
            onClick={() => {
              setWake(null)
              setOpen(previous => !previous)
            }}
          >
            {open ? t('detail.close') : t('row.action.answer')}
          </Button>
        )
        : undefined

  // A title click is the row's "open/select": reveal the transcript card when
  // this item has one, otherwise open the page's detail. A hand-off row's title
  // points at the page so its one action stays the hand-off.
  const onSelect = (): void => {
    if (answeredElsewhere || control === 'handoff') {
      onOpenInbox()
      return
    }
    if (control === 'answerable' || item.source.callId !== undefined) {
      onReveal()
      return
    }
    onOpenInbox()
  }

  return (
    <li
      className="dsh-oi-panelRow"
      data-item-id={item.id}
      data-control={control}
      data-pending={pending ? 'true' : undefined}
      data-flash={flash ? 'true' : undefined}
      data-state={item.state}
      data-observed={observed === undefined ? undefined : 'true'}
      data-unknown={status?.kind === 'unknown' ? 'true' : undefined}
    >
      <QueueRow
        root="div"
        item={item}
        t={t}
        now={now}
        onSelect={onSelect}
        {...(actionSlot === undefined ? {} : { actions: actionSlot })}
      />
      <KindLine item={item} t={t} status={status} />
      {status?.kind === 'unknown' && (
        <p className="dsh-oi-panelRowNote">{status.text}</p>
      )}
      {control === 'handoff' && (
        <p className="dsh-oi-panelRowNote">
          {canRevealAsk && item.source.callId !== undefined
            ? t('panel.handoff.inChat')
            : t('panel.handoff.fallback')}
        </p>
      )}
      {answeredElsewhere && (
        <p className="dsh-oi-panelRowNote" role="status">{t('panel.answeredElsewhere')}</p>
      )}
      {control === 'answerable' && open && !answeredElsewhere && answerForm()}
      {observed !== undefined && (
        observed.kind === 'conflict'
          ? <p className="dsh-oi-panelRowNote" role="status">{t('panel.delivery.conflict')}</p>
          : claim !== undefined && (
            <OutcomeNotice
              t={t}
              {...claim}
              {...(claim.claim === 'failed' ? { onRetry: retry } : {})}
            />
          )
      )}
      {observed?.kind === 'sent' && observed.note !== undefined && (
        <p className="dsh-oi-panelRowNote">{observed.note}</p>
      )}
    </li>
  )
}
