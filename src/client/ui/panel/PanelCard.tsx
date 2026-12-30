/**
 * One current-chat card of the right panel.
 *
 * A card shows the item's full context (kind, title, detail, quote when one
 * exists), the answer form for a tool-raised item, and the secondary actions:
 * dismiss, snooze, open in Open items and open in new chat. A live harness ask
 * renders as a hand-off card instead — its action reveals the shipped card in
 * the chat when this build has that seam, or opens the page path otherwise. It
 * never gets a second answer control.
 *
 * Answering uses the shared settle controller and plan, so the click says what
 * it will spend (steer a running turn, or ask for the explicit wake
 * confirmation before resuming an idle session). A Host refusal that names the
 * missing wake confirmation becomes the same wake step, keeps the refused
 * attempt's delivery id, and shows no failure claim. A failure stays in the
 * card with the contract's claim wording and its retry; a recorded outcome is
 * terminal and never offers a send action afterwards.
 *
 * Dismiss and snooze call the composition root's own seams; a refusal keeps the
 * card and states the reason, and a success re-reads the panel. The shared
 * notice store carries the undo a successful write returns.
 *
 * @module dsh-open-items/client/ui/panel/PanelCard
 */
import { useId, useRef, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import type { OpenItemRecord, ReplyPayload } from '../../../shared/schema'
import { isAuthoredApproval } from '../../../shared/item-origin'
import { claimText } from '../../data/copy-contract'
import {
  isWakeConfirmationRefusal,
  type AnswerPlan,
  type SettleController,
  type SettleResult,
} from '../../data/settle'
import type { PageTranslate } from '../../format'
import { elapsedLabel } from '../../format'
import { KIND_META } from '../kind'
import { toPlainText, renderProseOf } from '../prose-text'
import { AnswerForm, OutcomeNotice, SnoozeMenu } from '../components'
import { answerNotices } from '../answer/notices'
import {
  attemptOf,
  refusalTextOf,
  sendingAttempt,
  type AnswerAttempt,
} from '../answer/feedback'
import type { ItemWriteResult } from '../page-contract'
import type { PanelChoice, PanelControl } from './derive'

/** The fallback plan when a controller cannot report one. */
const WARNED_MESSAGE_PLAN: AnswerPlan = {
  track: 'message',
  settles: false,
  steers: false,
  requiresWakeConfirmation: true,
}

/** The one action a hand-off card offers. */
export interface PanelCardHandoff {
  readonly label: string
  readonly note: string
  readonly run: () => void
}

/** The fixed gloss a card may show for an observed answer outcome. */
type OutcomeClaim =
  | { readonly claim: 'applied' }
  | { readonly claim: 'sent' | 'recorded'; readonly session: string }
  | { readonly claim: 'failed'; readonly reason: string }

/** A send that would resume an idle Session and waits for the explicit confirm. */
interface PendingWake {
  readonly payload: ReplyPayload
  readonly plan: AnswerPlan
  /** The refused attempt's idempotency key, reused by the confirmed retry. */
  readonly deliveryId?: string
}

/** A refused dismiss/snooze, kept beside the card with its Retry. */
interface WriteFailure {
  readonly message: string
  readonly retry: () => void
}

/** Everything one card renders from and reports to. */
export interface PanelCardProps {
  readonly item: OpenItemRecord
  readonly t: PageTranslate
  readonly now: number
  readonly control: PanelControl
  readonly choice: PanelChoice
  readonly flash: boolean
  readonly answeredElsewhere: boolean
  readonly offline: boolean
  readonly settle?: SettleController
  readonly sessionTitle: string
  readonly handoff?: PanelCardHandoff
  readonly dismiss?: () => Promise<ItemWriteResult>
  readonly snooze?: (until: number) => Promise<ItemWriteResult>
  readonly openInbox?: () => void
  readonly openNewChat?: () => void
  readonly onRefresh: () => void
  readonly onWritten: (item: OpenItemRecord) => void
  readonly announce: (message: string, failure?: boolean) => void
}

/** The claim one settle result supports; never upgraded beyond the result itself. */
function claimOfResult(t: PageTranslate, result: SettleResult, sessionTitle: string): OutcomeClaim {
  switch (result.kind) {
    case 'settled':
    case 'host-settled':
      return { claim: 'applied' }
    case 'sent':
      return { claim: 'sent', session: sessionTitle }
    case 'recorded':
      return { claim: 'recorded', session: sessionTitle }
    case 'unavailable':
    case 'not-applied':
      return { claim: 'failed', reason: refusalTextOf(t, result.reason) }
    case 'unrecorded':
      return { claim: 'failed', reason: t('answer.result.unrecorded') }
    case 'refused':
      return { claim: 'failed', reason: refusalTextOf(t, result.code) }
  }
}

/** The fixed sentence of one observed claim, matching the outcome notice. */
function claimLineOf(t: PageTranslate, claim: OutcomeClaim): string {
  switch (claim.claim) {
    case 'failed':
      return claimText(t, 'failed', { reason: claim.reason })
    case 'sent':
    case 'recorded':
      return claimText(t, claim.claim, { session: claim.session })
    case 'applied':
      return claimText(t, 'applied')
  }
}

/**
 * Render one current-chat card.
 * @param props - record, copy, clock, derived control and action callbacks.
 * @returns the list item, or nothing once a dismiss/snooze landed.
 */
export function PanelCard(props: PanelCardProps): ReactNode {
  const {
    item,
    t,
    now,
    control,
    choice,
    flash,
    answeredElsewhere,
    offline,
    settle,
    sessionTitle,
    handoff,
    dismiss,
    snooze,
    openInbox,
    openNewChat,
    onRefresh,
    onWritten,
    announce,
  } = props
  const [attempt, setAttempt] = useState<AnswerAttempt | undefined>(undefined)
  const [outcome, setOutcome] = useState<OutcomeClaim | undefined>(undefined)
  const [wake, setWake] = useState<PendingWake | null>(null)
  const [writeFailure, setWriteFailure] = useState<WriteFailure | undefined>(undefined)
  const [writing, setWriting] = useState(false)
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  const [removed, setRemoved] = useState(false)
  const answering = useRef(false)
  const writingRef = useRef(false)
  const titleId = useId()

  const displayTitle = toPlainText(item.title)
  const meta = KIND_META[item.kind]
  const pending = attempt?.status === 'sending'
  const answeredHere = attempt?.status === 'done'
  const elsewhere = answeredElsewhere && attempt?.status !== 'done'
  const writesLocked = offline || pending || answeredHere || elsewhere || writing

  const options = choice.kind === 'options' ? choice.options : undefined
  const freeText = choice.kind === 'text'
    ? true
    : choice.kind === 'options'
      ? item.reply.freeText
      : false
  const approval = choice.kind === 'approval'
    ? {
        title: displayTitle,
        session: sessionTitle,
        ...(item.source.turn === undefined ? {} : { turn: item.source.turn }),
        authored: isAuthoredApproval(item),
      }
    : undefined

  const representative: ReplyPayload = choice.kind === 'approval'
    ? { type: 'approval', outcome: 'allow-once' }
    : options !== undefined && options.length > 0
      ? { type: 'option', option: options[0] ?? '' }
      : { type: 'text', text: ' ' }
  const plan = wake?.plan
    ?? settle?.planFor?.(item, representative)
    ?? WARNED_MESSAGE_PLAN
  const canAnswer = settle !== undefined && settle.canAnswer(item)
  const showAnswerForm = control === 'answerable'
    && settle !== undefined
    && !answeredHere
    && !elsewhere
  const answerDisabled = offline || !canAnswer || writing
  const disabledReason = offline
    ? t('detail.offline')
    : !canAnswer
      ? item.state === 'stale' ? t('detail.stale') : t('detail.pending')
      : writing
        ? t('detail.pending')
        : undefined

  const submit = (payload: ReplyPayload): void => {
    if (offline || elsewhere || answeredHere || writing) return
    void runAnswer(payload, {})
  }

  const runAnswer = async (
    payload: ReplyPayload,
    options: { readonly confirmedWake?: boolean; readonly deliveryId?: string },
  ): Promise<void> => {
    if (settle === undefined || offline || elsewhere || answeredHere) return
    if (answering.current) return
    const planOfClick = settle.planFor?.(item, payload) ?? WARNED_MESSAGE_PLAN
    const confirmedWake = options.confirmedWake === true
    if (!confirmedWake && planOfClick.requiresWakeConfirmation) {
      setAttempt(undefined)
      setOutcome(undefined)
      setWake({ payload, plan: planOfClick })
      return
    }
    answering.current = true
    setWake(null)
    setOutcome(undefined)
    const attemptInput = {
      itemId: item.id,
      plan: planOfClick,
      payload,
      confirmedWake,
      ...(options.deliveryId === undefined ? {} : { deliveryId: options.deliveryId }),
    }
    setAttempt(sendingAttempt(t, attemptInput))
    let result: SettleResult
    try {
      result = await settle.answer(item, payload, {
        confirmedWake,
        ...(options.deliveryId === undefined ? {} : { deliveryId: options.deliveryId }),
      })
    } finally {
      answering.current = false
    }
    if (isWakeConfirmationRefusal(result)) {
      setAttempt(undefined)
      setOutcome(undefined)
      setWake({ payload, plan: WARNED_MESSAGE_PLAN, deliveryId: result.deliveryId })
      return
    }
    const observed = attemptOf(t, { ...attemptInput, sessionTitle, result })
    setAttempt(observed)
    const claim = claimOfResult(t, result, sessionTitle)
    setOutcome(claim)
    const claimLine = claimLineOf(t, claim)
    const retry = observed.retryable
      ? () => {
          void runAnswer(payload, {
            ...(observed.deliveryId === undefined ? {} : { deliveryId: observed.deliveryId }),
          })
        }
      : undefined
    answerNotices.show({
      tone: claim.claim === 'failed' ? 'error' : claim.claim === 'recorded' ? 'notice' : 'ok',
      text: claimLine,
      ...(retry === undefined ? {} : { action: { label: t('answer.retry'), run: retry } }),
    })
    if (observed.status === 'failed') {
      announce(claimLine, true)
      return
    }
    announce(claimLine)
    onWritten(item)
  }

  const confirmWake = (): void => {
    if (wake === null) return
    const pendingWake = wake
    setWake(null)
    void runAnswer(pendingWake.payload, {
      confirmedWake: true,
      ...(pendingWake.deliveryId === undefined ? {} : { deliveryId: pendingWake.deliveryId }),
    })
  }

  const retryAnswer = (): void => {
    if (attempt === undefined) return
    void runAnswer(attempt.payload, {
      ...(attempt.deliveryId === undefined ? {} : { deliveryId: attempt.deliveryId }),
    })
  }

  const runWrite = (
    intent: 'dismiss' | 'snooze',
    action: () => Promise<ItemWriteResult>,
  ): void => {
    if (offline || elsewhere || answeredHere || writingRef.current) return
    writingRef.current = true
    setWriteFailure(undefined)
    setWriting(true)
    void action().then((result) => {
      onWritten(item)
      const text = intent === 'dismiss'
        ? t('inbox.dismissed', { title: displayTitle })
        : t('inbox.snoozed', { title: displayTitle })
      const undo = result.undo
      answerNotices.show({
        tone: 'ok',
        text,
        ...(undo === undefined
          ? {}
          : {
              action: {
                label: t('inbox.undo'),
                run: () => {
                  void undo().then(() => {
                    onRefresh()
                  }).catch((error: unknown) => {
                    answerNotices.show({
                      tone: 'error',
                      text: t('write.failed', { reason: error instanceof Error ? error.message : String(error) }),
                    })
                  })
                },
              },
            }),
      })
      announce(text)
      setRemoved(true)
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      setWriteFailure({
        message,
        retry: () => { runWrite(intent, action) },
      })
      announce(t('write.failed', { reason: message }), true)
    }).finally(() => {
      writingRef.current = false
      setWriting(false)
    })
  }

  if (removed) return null

  const answerForm = showAnswerForm
    ? (
      <div
        className="dsh-oi-panelAnswer"
        role="group"
        aria-label={t('panel.answer.aria', { title: displayTitle })}
      >
        <AnswerForm
          t={t}
          {...(options === undefined ? {} : { options })}
          freeText={freeText}
          {...(approval === undefined ? {} : { approval })}
          plan={plan}
          pending={pending}
          disabled={answerDisabled}
          {...(disabledReason === undefined ? {} : { disabledReason })}
          awaitingWake={wake !== null}
          sessionTitle={sessionTitle}
          onAnswer={submit}
          // The shipped approval dialog names the session and states that
          // sending may resume it and spend a turn, so its confirmation is the
          // explicit wake consent for this decision.
          onAllow={() => {
            void runAnswer({ type: 'approval', outcome: 'allow-once' }, { confirmedWake: true })
          }}
          onDeny={(note) => {
            void runAnswer({
              type: 'approval',
              outcome: 'deny',
              ...(note === undefined ? {} : { note }),
            }, { confirmedWake: true })
          }}

          onConfirmWake={confirmWake}
          onCancelWake={() => { setWake(null) }}
        />
      </div>
    )
    : null

  const showDismiss = dismiss !== undefined && !answeredHere && !elsewhere
  const showSnooze = snooze !== undefined && !answeredHere && !elsewhere
  const showOpenInbox = openInbox !== undefined
  const showNewChat = openNewChat !== undefined
  const showHandoff = control === 'handoff' && handoff !== undefined && !elsewhere
  const hasActions = showHandoff || showDismiss || showSnooze || showOpenInbox || showNewChat
  const writeDisabledReason = offline ? t('detail.offline') : undefined

  return (
    <li
      className="dsh-oi-panelCard"
      data-item-id={item.id}
      data-control={control}
      data-pending={pending ? 'true' : undefined}
      data-flash={flash ? 'true' : undefined}
      data-state={item.state}
      aria-labelledby={titleId}
      aria-busy={pending || writing || undefined}
    >
      <div className="dsh-oi-panelCardMeta">
        <span className="dsh-oi-kindMark">
          <span className="dsh-oi-kindGlyph" aria-hidden="true">{meta.render(12)}</span>
          <span>{t(meta.label)}</span>
        </span>
        <span>{t('row.waiting', { time: elapsedLabel(t, item.firstSeenAt, now) })}</span>
      </div>
      <h3 className="dsh-oi-panelCardTitle" id={titleId} dir="auto">{displayTitle}</h3>
      {item.body !== '' && (
        <div className="dsh-oi-ux-detailBody" dir="auto">{renderProseOf(item.body)}</div>
      )}
      {item.quote !== undefined && item.quote !== '' && (
        <blockquote className="dsh-oi-ux-detailQuote" dir="auto">{renderProseOf(item.quote)}</blockquote>
      )}
      {elsewhere && (
        <p className="dsh-oi-panelCardNote" role="status">{t('panel.answeredElsewhere')}</p>
      )}
      {showHandoff && handoff !== undefined && (
        <p className="dsh-oi-panelCardNote">{handoff.note}</p>
      )}
      {answerForm}
      {outcome !== undefined && (
        <OutcomeNotice
          t={t}
          {...outcome}
          {...(outcome.claim === 'failed' && attempt?.retryable === true
            ? { onRetry: retryAnswer }
            : {})}
        />
      )}
      {writeFailure !== undefined && (
        <p className="dsh-oi-panelWriteFailure" role="alert">
          <span>{t('write.failed', { reason: writeFailure.message })}</span>
          <Button size="sm" variant="outline" onClick={writeFailure.retry}>
            {t('answer.retry')}
          </Button>
        </p>
      )}
      {hasActions && (
        <div className="dsh-oi-panelCardActions">
          {showHandoff && handoff !== undefined && (
            <Button size="sm" variant="outline" onClick={handoff.run}>
              {handoff.label}
            </Button>
          )}
          {showDismiss && dismiss !== undefined && (
            <Button
              size="sm"
              variant="ghost"
              disabled={writesLocked}
              title={writeDisabledReason}
              onClick={() => { runWrite('dismiss', dismiss) }}
            >
              {t('detail.dismiss')}
            </Button>
          )}
          {showSnooze && snooze !== undefined && (
            <SnoozeMenu
              t={t}
              open={snoozeOpen}
              onOpenChange={setSnoozeOpen}
              now={now}
              disabled={writesLocked}
              {...(writeDisabledReason === undefined ? {} : { disabledReason: writeDisabledReason })}
              onSnooze={(until) => {
                setSnoozeOpen(false)
                runWrite('snooze', () => snooze(until))
              }}
            />
          )}
          {showOpenInbox && openInbox !== undefined && (
            <Button size="sm" variant="ghost" onClick={openInbox}>
              {t('panel.action.openInbox')}
            </Button>
          )}
          {showNewChat && openNewChat !== undefined && (
            <Button size="sm" variant="ghost" onClick={openNewChat}>
              {t('panel.action.newChat')}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
