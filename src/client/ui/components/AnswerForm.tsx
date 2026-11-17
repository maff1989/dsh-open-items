/**
 * The one answer form: options, free text, approval and the inline wake step.
 *
 * Every surface that can answer a record (page detail, in-session card, panel)
 * renders this component, so the contract's action matrix is implemented once:
 *
 * - options are a native radio group (arrow keys, Space, visible selection);
 * - free text is the shipped `InlineEditor` (Enter saves, Shift+Enter adds a
 *   line, Escape cancels); options and text coexist where the record allows
 *   both, and one submit path serves the button, Enter and the page's
 *   primary+Enter signal — a second click during `pending` is impossible;
 * - an approval keeps its confirmation: **Allow once** opens the shipped
 *   `RiskConfirmation` with the acknowledgement checkbox, and **Deny** opens a
 *   shipped `Modal` for an optional reason; neither is a one-click grant, and
 *   the two directions report through `onAllow` / `onDeny`;
 * - a message that would resume a cold Session shows the *inline* wake step
 *   ("Send & resume now", with the turn cost stated in the block). The form
 *   never sends `confirmedWake` itself: the explicit confirm is `onConfirmWake`,
 *   and the caller is the only place that flag is born. Routine sends need no
 *   modal.
 *
 * The component is render-only: no transport, no store, no clock. The caller
 * passes the plan, the pending/disabled state and the callbacks.
 *
 * @module dsh-open-items/client/ui/components/AnswerForm
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  Button,
  InlineEditor,
  Modal,
  RiskConfirmation,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'

import type { ReplyPayload } from '../../../shared/schema'
import type { AnswerPlan } from '../../data/settle'
import { actionText } from '../../data/copy-contract'
import type { PageTranslate } from '../../format'
import { toPlainText } from '../prose-text'

/** Consent context of one approval decision. */
export interface AnswerApprovalContext {
  /** Item title the decision belongs to (user content, not copy). */
  readonly title: string
  /** Session label the decision travels to or settles in. */
  readonly session: string
  /** Turn the approval request belongs to, when the record knows it. */
  readonly turn?: number
  /**
   * True when the approval was authored by the tool (the decision is a Session
   * message) rather than mirrored from a live request (one-run grant).
   */
  readonly authored?: boolean
}

/** Props of one answer form. */
export interface AnswerFormProps {
  /** Namespace-bound translator. */
  readonly t: PageTranslate
  /** Exclusive choices, rendered as a native radio group when non-empty. */
  readonly options?: readonly string[]
  /** Render the free-text editor; defaults to true when there are no options. */
  readonly freeText?: boolean
  /** Present when the record is an approval: the form becomes Allow/Deny. */
  readonly approval?: AnswerApprovalContext
  /** How answering would travel right now (label and wake cost). */
  readonly plan?: AnswerPlan
  /** One pending state for the whole form. */
  readonly pending?: boolean
  /** The surface cannot answer in this state (offline, read-only). */
  readonly disabled?: boolean
  /** Why the form is disabled; rendered as text, not only a tooltip. */
  readonly disabledReason?: string
  /** The surface is waiting for the explicit "Send & resume now". */
  readonly awaitingWake?: boolean
  /** Session label the wake block names as the cost bearer. */
  readonly sessionTitle?: string
  /** Bumped by the page's primary+Enter shortcut; a growing value submits once. */
  readonly submitSignal?: number
  /** One submit path: the drafted answer as the wire payload. */
  readonly onAnswer: (payload: ReplyPayload) => void
  /** Confirmed one-run approval. */
  readonly onAllow?: () => void
  /** Confirmed denial, with the optional reason from the dialog. */
  readonly onDeny?: (note?: string) => void
  /** Explicit "Send & resume now"; the only source of `confirmedWake`. */
  readonly onConfirmWake?: () => void
  /** Dismiss the wake step without sending. */
  readonly onCancelWake?: () => void
}

/** Trailing "(Recommended)" marker, which is presentation rather than data. */
const RECOMMENDED = /\s*\(recommended\)\s*$/iu

/**
 * Split a trailing "(Recommended)" marker off one option label.
 * @param option - the option as the record carries it.
 * @returns the display label and whether the marker was present.
 */
function splitRecommended(option: string): { label: string; recommended: boolean } {
  const match = RECOMMENDED.exec(option)
  if (match === null) return { label: option, recommended: false }
  return { label: option.slice(0, match.index).trimEnd(), recommended: true }
}

/**
 * Render the answer form of one record.
 * @param props - copy, choices, plan, state flags and the action callbacks.
 * @returns the form.
 */
export function AnswerForm(props: AnswerFormProps): ReactNode {
  const {
    t, options: optionList, freeText, approval, plan, pending, disabled, disabledReason,
    awaitingWake, sessionTitle, submitSignal, onAnswer, onAllow, onDeny, onConfirmWake, onCancelWake,
  } = props
  const [choice, setChoice] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [confirm, setConfirm] = useState<'allow' | 'deny' | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [denyNote, setDenyNote] = useState('')
  const radioName = useId()

  const options = optionList ?? []
  const busy = pending === true
  const isDisabled = disabled === true
  const waking = awaitingWake === true
  const locked = busy || isDisabled || waking
  const showFreeText = freeText ?? options.length === 0
  const hasDraft = choice !== null || text.trim() !== ''

  // A fresh confirmation always starts unacknowledged and with no reason.
  useEffect(() => {
    if (confirm === null) return
    setAcknowledged(false)
    setDenyNote('')
  }, [confirm])

  /**
   * The single routine submit path: the footer button, the editor's Enter and
   * the primary+Enter signal all land here. `onAnswer` never carries a wake
   * flag; only `onConfirmWake` does.
   */
  const submit = (): void => {
    if (locked) return
    if (choice !== null) {
      onAnswer({ type: 'option', option: choice })
      return
    }
    const trimmed = text.trim()
    if (trimmed !== '') onAnswer({ type: 'text', text: trimmed })
  }
  const submitRef = useRef(submit)
  submitRef.current = submit
  const seenSignal = useRef(submitSignal ?? 0)
  useEffect(() => {
    const signal = submitSignal ?? 0
    if (signal > seenSignal.current) submitRef.current()
    seenSignal.current = signal
  }, [submitSignal])

  /** Confirm the denial with the optional reason (click-again friction). */
  const submitDeny = (): void => {
    if (busy) return
    const trimmed = denyNote.trim()
    setConfirm(null)
    onDeny?.(trimmed === '' ? undefined : trimmed)
  }

  const disabledHint = isDisabled ? disabledReason : undefined

  // ---- Approval path -------------------------------------------------------
  if (approval !== undefined) {
    const authored = approval.authored === true
    const target = approval.turn === undefined
      ? t('answer.approval.targetNoTurn', { session: approval.session })
      : t('answer.approval.target', { session: approval.session, turn: approval.turn })
    const allowBody = authored ? t('answer.approval.allowBodyToSession') : t('answer.approval.allowBody')
    const itemTitle = toPlainText(approval.title)
    return (
      <div className="dsh-oi-ux-form dsh-oi-ux-approval">
        <p className="dsh-oi-ux-approvalBody">{allowBody}</p>
        <div className="dsh-oi-ux-approvalActions">
          <Button
            size="sm"
            variant="primary"
            disabled={locked}
            title={disabledHint}
            onClick={() => { setConfirm('allow') }}
          >
            {actionText(t, 'allowOnce')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={locked}
            title={disabledHint}
            onClick={() => { setConfirm('deny') }}
          >
            {actionText(t, 'deny')}
          </Button>
        </div>
        {disabledHint !== undefined && <p className="dsh-oi-ux-formReason">{disabledHint}</p>}
        <RiskConfirmation
          open={confirm === 'allow'}
          title={t('answer.approval.allowTitle')}
          description={`${itemTitle} — ${target}. ${allowBody}`}
          acknowledgeLabel={authored ? t('answer.approval.acknowledgeToSession') : t('answer.approval.acknowledge')}
          cancelLabel={t('answer.approval.cancel')}
          closeLabel={t('answer.approval.close')}
          confirmLabel={t('answer.approval.allowConfirm')}
          acknowledged={acknowledged}
          disabled={busy}
          onAcknowledgedChange={setAcknowledged}
          onCancel={() => { setConfirm(null) }}
          onConfirm={() => {
            setConfirm(null)
            onAllow?.()
          }}
        />
        <Modal
          open={confirm === 'deny'}
          onClose={() => { setConfirm(null) }}
          title={t('answer.approval.denyTitle')}
          closeLabel={t('answer.approval.close')}
          description={`${itemTitle} — ${target}. ${t('answer.approval.denyBody')}`}
          footer={(
            <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { setConfirm(null) }}>
                {t('answer.approval.cancel')}
              </Button>
              <Button size="sm" variant="primary" disabled={busy} onClick={submitDeny}>
                {t('answer.approval.denyConfirm')}
              </Button>
            </>
          )}
        >
          <p className="dsh-oi-ux-formLabel">{t('answer.approval.denyReason')}</p>
          <InlineEditor
            value={denyNote}
            label={t('answer.approval.denyReason')}
            onChange={setDenyNote}
            onSave={submitDeny}
            onCancel={() => { setDenyNote('') }}
            className="dsh-oi-ux-formNote"
          />
          <p className="dsh-oi-ux-formHint">{t('answer.draft.hint')}</p>
        </Modal>
      </div>
    )
  }

  // ---- Routine answer path -------------------------------------------------
  const settles = plan?.settles ?? true
  const actionLabel = busy ? t('answer.sending') : settles ? actionText(t, 'answer') : actionText(t, 'send')
  const canSubmit = !locked && hasDraft
  const hint = isDisabled
    ? disabledReason
    : !hasDraft && !waking
      ? t('answer.draft.none')
      : undefined
  return (
    <div className="dsh-oi-ux-form">
      {options.length > 0 && (
        <div className="dsh-oi-ux-formSection">
          {showFreeText && <p className="dsh-oi-ux-formLabel">{t('detail.choose')}</p>}
          <div className="dsh-oi-ux-options" role="radiogroup" aria-label={t('answer.options.aria')}>
            {options.map((option) => {
              const { label, recommended } = splitRecommended(option)
              const selected = choice === option
              return (
                <label
                  key={option}
                  className="dsh-oi-ux-option"
                  data-selected={selected ? 'true' : 'false'}
                  data-disabled={locked ? 'true' : undefined}
                >
                  <input
                    type="radio"
                    className="dsh-oi-ux-optionInput"
                    name={radioName}
                    value={option}
                    checked={selected}
                    disabled={locked}
                    onChange={() => { setChoice(option) }}
                  />
                  <span className="dsh-oi-ux-optionDot" aria-hidden="true" />
                  <span className="dsh-oi-ux-optionText">{label}</span>
                  {recommended && <Tag tone="quiet">{t('answer.options.recommended')}</Tag>}
                </label>
              )
            })}
          </div>
        </div>
      )}

      {showFreeText && (
        <div className="dsh-oi-ux-formSection">
          {options.length > 0 && <p className="dsh-oi-ux-formLabel">{t('detail.reply')}</p>}
          <InlineEditor
            value={text}
            label={t('detail.reply')}
            onChange={setText}
            onSave={submit}
            onCancel={() => { setText('') }}
            className="dsh-oi-ux-formNote"
          />
          <p className="dsh-oi-ux-formHint">{t('answer.draft.hint')}</p>
        </div>
      )}

      {waking && onConfirmWake !== undefined && (
        <div className="dsh-oi-ux-wake" role="group" aria-label={t('answer.wake.confirmTitle')}>
          <h3 className="dsh-oi-ux-wakeTitle">{t('answer.wake.confirmTitle')}</h3>
          <p className="dsh-oi-ux-wakeBody">
            {t('answer.wake.confirmBody', { title: sessionTitle ?? t('detail.untitledSession') })}
          </p>
          <div className="dsh-oi-ux-formActions">
            <Button size="sm" variant="primary" disabled={busy} onClick={onConfirmWake}>
              {t('answer.wake.confirm')}
            </Button>
            {onCancelWake !== undefined && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={onCancelWake}>
                {t('answer.wake.cancel')}
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="dsh-oi-ux-formActions">
        <Button
          size="sm"
          variant="primary"
          disabled={!canSubmit}
          title={canSubmit ? undefined : hint}
          onClick={submit}
        >
          {actionLabel}
        </Button>
      </div>
      {hint !== undefined && <p className="dsh-oi-ux-formReason">{hint}</p>}
    </div>
  )
}
