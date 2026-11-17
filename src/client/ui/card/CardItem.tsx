/**
 * One raised item as the card surfaces render it: kind, title, one line of
 * reason, then exactly one body — answer controls, a receipt, a conflict
 * disclosure, a harness-ask pointer, or an explanation.
 *
 * The body order is the invariant, not a layout choice:
 *
 * 1. a candidate is review-only (never a reply control);
 * 2. a settled record always wins over a raise snapshot — the receipt renders
 *    even while the snapshot still says `open`;
 * 3. another surface's write on this version is a receipt too (H10), and claims
 *    nothing about what happened to the answer;
 * 4. a harness-owned ask hands off (`./ask.ts`) with one action that reveals the
 *    native card or opens the record — never a second Allow/Deny/form;
 * 5. only then may a live answer control appear, and only for a plugin-owned,
 *    answerable item that this surface may write.
 *
 * `PointerItem` is the demoted tool-row body: title plus "Open in Open items",
 * or the record's receipt once it settled. It never answers, so a transcript row
 * and the turn-tail raise card can never both own the live control.
 *
 * @module dsh-open-items/client/ui/card/CardItem
 */
import { useState, type ReactNode } from 'react'
import { Button, InlineEditor, Tag } from '@deepseek-ai/dsh-client-ui-primitives'

import type { ReplyPayload } from '../../../shared/schema'
import type { PageTranslate } from '../../format'
import { AnswerOptions } from '../answer/AnswerOptions'
import { KindChip } from '../kind'
import { ASK_POINTER_COPY, harnessAskOf, isAuthoredApprovalPointer, type AskHandoff, type HarnessAskKind } from './ask'
import type { OpenItemsCardKey } from './card-locales'
import {
  clockLabel,
  isAnswerableState,
  resolutionAnswerText,
  resolvedElsewhere,
  type EffectiveItem,
} from './items'
import { CARD_KIND_LABEL } from './meta'
import { FAILURE_COPY, outcomeCopyKey } from './requests'
import type { ItemUi } from './answering'

/** Props shared by every item body. */
export interface RowContext {
  readonly t: (key: OpenItemsCardKey, params?: Record<string, string | number>) => string
  /** The call this surface renders (`meta.callId` vs the row's `callId`). */
  readonly callId: string
  readonly readOnly: boolean
  readonly subagent: boolean
  /** True when the injected transport can route the dismiss action. */
  readonly canDismiss: boolean
  readonly openInbox: (itemId?: string) => void
  /** True when another surface already settled the version this card renders. */
  readonly answeredElsewhere: (itemId: string, version: number) => boolean
  /** The one action a harness-owned ask offers (reveal the native card). */
  readonly askHandoff?: (item: EffectiveItem) => AskHandoff | undefined
  readonly onAnswer: (
    item: EffectiveItem,
    payload: ReplyPayload,
    options?: { readonly confirmedWake?: boolean },
  ) => void
  readonly onDismiss: (item: EffectiveItem) => void
  readonly onRetry: (item: EffectiveItem) => void
  readonly onToggleConflict: (item: EffectiveItem) => void
}

/** Counted "N items raised" line. */
export function raisedLabel(t: RowContext['t'], count: number): string {
  return t(count === 1 ? 'card.raised.one' : 'card.raised.other', { count })
}

/** The shared answer control's lookup keys, mapped onto the card dictionary. */
const SHARED_ANSWER_COPY: Readonly<Record<string, OpenItemsCardKey>> = {
  'answer.options.aria': 'card.optionsAria',
  'answer.options.recommended': 'card.options.recommended',
}

/**
 * Adapter from the card dictionary to the shared native-radio control.
 *
 * `AnswerOptions` is typed against the inbox namespace because the page and the
 * panel bind it directly and it is the one owner of the answer-choice control.
 * The card owns its own dictionary, so only the two keys the control resolves
 * are mapped here rather than registering a second translator for the surface.
 * @param t - the card's translator.
 * @returns the translator shape the shared control expects.
 */
function answerOptionsT(t: RowContext['t']): PageTranslate {
  const translate = (key: string, params?: Record<string, string | number>): string =>
    t(SHARED_ANSWER_COPY[key] ?? (key as OpenItemsCardKey), params)
  return translate as unknown as PageTranslate
}

/** Kind badge; an unrecognized wire kind gets a plain "Item" chip. */
function KindBadge({ kind, t }: { readonly kind: EffectiveItem['kind']; readonly t: RowContext['t'] }): ReactNode {
  if (kind === 'unknown') return <Tag tone="neutral" className="dsh-oi-kindTag">{t('card.unknownKind')}</Tag>
  return <KindChip kind={kind} label={t(CARD_KIND_LABEL[kind])} />
}

/** One recorded row that cannot be rendered as a card (legacy meta or error). */
export function FallbackRow(props: {
  readonly t: RowContext['t']
  readonly title: string
  readonly summary?: string
  readonly note: string
  readonly tone?: 'warn' | 'failed'
  readonly openInbox: (itemId?: string) => void
}): ReactNode {
  const tone = props.tone === undefined ? '' : ` dsh-oi-cardNote--${props.tone}`
  return (
    <section className="dsh-oi-card dsh-oi-card--fallback" aria-label={props.title} data-tool="open_items">
      <header className="dsh-oi-cardHead">
        <span className="dsh-oi-cardTool">{props.title}</span>
      </header>
      {props.summary !== undefined && <p className="dsh-oi-cardSummary">{props.summary}</p>}
      <p className={`dsh-oi-cardNote${tone}`}>{props.note}</p>
      <div className="dsh-oi-cardActions">
        <Button size="sm" variant="outline" onClick={() => { props.openInbox() }}>{props.t('card.openInbox')}</Button>
      </div>
    </section>
  )
}

/** Receipt line shown once an item is settled, whichever read settled it. */
export function Receipt(props: {
  readonly t: RowContext['t']
  readonly text: string
  readonly answer?: string
  readonly openInbox: (itemId?: string) => void
}): ReactNode {
  return (
    <div className="dsh-oi-cardReceipt">
      <span className="dsh-oi-cardReceiptText">{props.text}</span>
      {props.answer !== undefined && <span className="dsh-oi-cardReceiptAnswer">“{props.answer}”</span>}
      <Button
        size="sm"
        variant="ghost"
        className="dsh-oi-cardReceiptOpen"
        onClick={() => { props.openInbox() }}
      >
        {props.t('card.openInbox')}
      </Button>
    </div>
  )
}

/** Receipt copy for a durable record that is no longer answerable. */
export function recordReceipt(item: EffectiveItem, t: RowContext['t']): { text: string; answer?: string } | undefined {
  if (isAnswerableState(item.state)) return undefined
  const resolution = item.resolution
  const time = clockLabel(resolution?.at ?? item.updatedAt)
  const answer = resolutionAnswerText(resolution)
  if (resolution === undefined) {
    return { text: item.state === 'awaiting' ? t('card.receipt.answered', { time }) : t('card.receipt.noLongerOpen') }
  }
  switch (resolution.kind) {
    case 'answered':
      return {
        text: answer === undefined
          ? t('card.receipt.answered', { time })
          : t(resolvedElsewhere(resolution) ? 'card.receipt.answeredInInbox' : 'card.receipt.answered', { time }),
        ...(answer === undefined ? {} : { answer }),
      }
    case 'dismissed':
      return { text: t('card.receipt.dismissed', { time }) }
    case 'superseded':
      return { text: t('card.receipt.superseded', { time }) }
    case 'detected-closed':
      return { text: t('card.receipt.closed', { time }) }
    default:
      return { text: t('card.receipt.noLongerOpen') }
  }
}

/**
 * Why this item cannot be answered by this surface, if it cannot.
 * Harness-owned asks are handled before this (see `./ask.ts`); this covers the
 * ownership, authored-approval, subagent and read-only explanations.
 * @param item - the render-ready item.
 * @param context - the surface's row context.
 * @returns the explanation, or undefined when the item is answerable here.
 */
export function disabledReasonOf(item: EffectiveItem, context: RowContext): string | undefined {
  if (item.callId !== undefined && item.callId !== context.callId) return context.t('card.notOwned')
  if (isAuthoredApprovalPointer(item)) return context.t('card.approvalNoLive')
  if (context.subagent) return context.t('card.subagent')
  if (context.readOnly) return context.t('card.readOnly')
  return undefined
}

/** The option/text controls of one answerable item. */
function ItemControls(props: {
  readonly item: EffectiveItem
  readonly ui: ItemUi
  readonly context: RowContext
}): ReactNode {
  const { item, ui, context } = props
  const { t } = context
  const declared = item.reply.options
  const options = declared !== undefined && declared.length > 0 ? declared : item.options
  const offersOptions = options.length > 0 && (item.reply.controls.includes('option') || item.reply.controls.length === 0)
  const offersText = item.reply.freeText || item.reply.controls.includes('text')
  const [choice, setChoice] = useState<string | null>(null)
  const [text, setText] = useState('')
  // H9: a replayed card must never steal focus. The primitive editor
  // autofocuses, so it mounts only after the reader explicitly asks for it.
  const [editorOpen, setEditorOpen] = useState(false)
  // H3: a send that would resume an idle session is warned first, and only the
  // explicit confirmation carries `confirmedWake`.
  const [wake, setWake] = useState<ReplyPayload | null>(null)
  const sending = ui.sending === true
  const textReady = text.trim() !== ''
  const requiresWake = item.reply.requiresConfirm

  /** Send one payload, or hold it behind the explicit wake confirmation. */
  const submit = (payload: ReplyPayload): void => {
    if (sending) return
    if (requiresWake) {
      setWake(payload)
      return
    }
    context.onAnswer(item, payload)
  }

  // One control line, refined order: the quiet decision on the left, the two
  // navigation/write actions right-aligned with the primary last — the same
  // order the page's answer form uses.
  return (
    <div className="dsh-oi-cardControls">
      {offersOptions && (
        <AnswerOptions
          t={answerOptionsT(t)}
          options={options}
          value={choice}
          onChange={setChoice}
          disabled={sending}
        />
      )}
      {offersText && editorOpen && (
        <InlineEditor
          value={text}
          label={t('card.text.aria')}
          onChange={setText}
          onSave={() => {
            if (!textReady) return
            submit({ type: 'text', text: text.trim() })
          }}
          onCancel={() => {
            setText('')
            setEditorOpen(false)
          }}
          className="dsh-oi-cardTextField"
        />
      )}
      {item.reply.note !== undefined && <span className="dsh-oi-cardNote">{item.reply.note}</span>}
      {wake !== null && (
        <div className="dsh-oi-cardWake" role="group" aria-label={t('card.wake.confirmTitle')}>
          <p className="dsh-oi-cardNote">{t('card.wake.confirmTitle')}</p>
          <p className="dsh-oi-cardNote">{t('card.wake.confirmBody')}</p>
          <div className="dsh-oi-cardActions">
            <Button
              size="sm"
              variant="primary"
              disabled={sending}
              onClick={() => {
                const payload = wake
                setWake(null)
                context.onAnswer(item, payload, { confirmedWake: true })
              }}
            >
              {t('card.wake.confirm')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setWake(null) }}>
              {t('card.wake.cancel')}
            </Button>
          </div>
        </div>
      )}
      <div className="dsh-oi-cardActions">
        {context.canDismiss && (
          <Button size="sm" variant="ghost" disabled={sending} onClick={() => { context.onDismiss(item) }}>
            {t('card.action.dismiss')}
          </Button>
        )}
        <div className="dsh-oi-cardActionsPrimary">
          <Button size="sm" variant="outline" onClick={() => { context.openInbox(item.id) }}>
            {t('card.openInbox')}
          </Button>
          {offersText && !editorOpen && (
            <Button size="sm" variant="outline" disabled={sending} onClick={() => { setEditorOpen(true) }}>
              {t('card.action.write')}
            </Button>
          )}
          {offersOptions && (
            <Button
              size="sm"
              variant="primary"
              disabled={sending || choice === null}
              onClick={() => {
                if (choice === null) return
                submit({ type: 'option', option: choice })
              }}
            >
              {sending ? t('card.sending') : t('card.action.answer')}
            </Button>
          )}
          {offersText && editorOpen && (
            <Button
              size="sm"
              variant="primary"
              disabled={sending || !textReady}
              onClick={() => { submit({ type: 'text', text: text.trim() }) }}
            >
              {sending ? t('card.sending') : t('card.action.send')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * The pointer body of a harness-owned ask: what it is, that the harness owns it,
 * and one action that reveals the native card (or opens the record when the live
 * request is gone). No Allow/Deny, no question form, no plan review controls.
 */
function HarnessAskPointer(props: {
  readonly item: EffectiveItem
  readonly ask: HarnessAskKind
  readonly context: RowContext
}): ReactNode {
  const { item, ask, context } = props
  const { t } = context
  const handoff = context.askHandoff?.(item)
  return (
    <div className="dsh-oi-cardDisabled" data-ask={ask}>
      <p className="dsh-oi-cardNote">{t(ASK_POINTER_COPY[ask])}</p>
      {item.blocking && <p className="dsh-oi-cardNote">{t('card.ask.blocking')}</p>}
      <div className="dsh-oi-cardActions">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (handoff === undefined) context.openInbox(item.id)
            else handoff.run()
          }}
        >
          {t(handoff?.label ?? 'card.openInbox')}
        </Button>
      </div>
    </div>
  )
}

/** One item block inside the card: receipt, conflict, disabled explanation or controls. */
export function CardItem(props: { readonly item: EffectiveItem; readonly ui: ItemUi; readonly context: RowContext }): ReactNode {
  const { item, ui, context } = props
  const { t } = context

  const settled = ui.settled
  const settledReceipt = settled === undefined
    ? undefined
    : settled.dismissed === true
      ? { text: t('card.receipt.dismissed', { time: clockLabel(settled.at) }) }
      : settled.answer === undefined
        ? { text: t('card.receipt.answered', { time: clockLabel(settled.at) }) }
        : { text: t(outcomeCopyKey(settled.outcome), { time: clockLabel(settled.at), answer: settled.answer }), answer: settled.answer }
  const receipt = settledReceipt ?? recordReceipt(item, t)

  const conflictAnswer = resolutionAnswerText(item.resolution)
  // A disclosure must name the region it controls (the extended a11y audit).
  const conflictRegionId = `dsh-oi-card-conflict-${item.id}`
  // H10: another surface settled this exact version and this card holds no local
  // receipt or conflict to describe it. The card then reports the change and
  // offers no answer control, and it claims no delivery.
  const elsewhere = receipt === undefined
    && ui.conflict === undefined
    && context.answeredElsewhere(item.id, item.version)
  const ask = receipt === undefined && ui.conflict === undefined && !elsewhere ? harnessAskOf(item) : undefined
  const reason = receipt === undefined && ui.conflict === undefined && !elsewhere && ask === undefined
    ? disabledReasonOf(item, context)
    : undefined

  let body: ReactNode
  if (item.tier === 'candidate') {
    // Candidates are review-only: the card never shows reply controls for an
    // inferred row. It names the inference and hands off to the Candidates tab,
    // where the kind/title can be corrected before confirming.
    body = (
      <div className="dsh-oi-cardDisabled">
        <p className="dsh-oi-cardNote">{t('card.inferredNote')}</p>
        <div className="dsh-oi-cardActions">
          <Button size="sm" variant="outline" onClick={() => { context.openInbox(item.id) }}>
            {t('card.openCandidates')}
          </Button>
        </div>
      </div>
    )
  } else if (ui.conflict !== undefined) {
    body = (
      <div className="dsh-oi-cardConflict">
        <p className="dsh-oi-cardNote dsh-oi-cardNote--warn">{t('card.conflict')}</p>
        {conflictAnswer !== undefined && (
          <p id={conflictRegionId} className="dsh-oi-cardReceiptAnswer" hidden={!ui.conflict.show}>
            “{conflictAnswer}”
          </p>
        )}
        <div className="dsh-oi-cardActions">
          {conflictAnswer !== undefined && (
            <Button
              size="sm"
              variant="outline"
              aria-expanded={ui.conflict.show}
              {...(conflictAnswer === undefined ? {} : { 'aria-controls': conflictRegionId })}
              onClick={() => { context.onToggleConflict(item) }}
            >
              {t(ui.conflict.show ? 'card.action.hideAnswer' : 'card.action.showAnswer')}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => { context.openInbox(item.id) }}>
            {t('card.openInbox')}
          </Button>
        </div>
      </div>
    )
  } else if (elsewhere) {
    body = (
      <Receipt
        t={t}
        text={t('card.receipt.answeredElsewhere')}
        openInbox={() => { context.openInbox(item.id) }}
      />
    )
  } else if (receipt !== undefined) {
    body = <Receipt t={t} text={receipt.text} {...(receipt.answer === undefined ? {} : { answer: receipt.answer })} openInbox={context.openInbox} />
  } else if (ask !== undefined) {
    body = <HarnessAskPointer item={item} ask={ask} context={context} />
  } else if (reason !== undefined) {
    body = (
      <div className="dsh-oi-cardDisabled">
        <p className="dsh-oi-cardNote">{reason}</p>
        <div className="dsh-oi-cardActions">
          <Button size="sm" variant="outline" onClick={() => { context.openInbox(item.id) }}>
            {t('card.openInbox')}
          </Button>
        </div>
      </div>
    )
  } else {
    body = (
      <>
        <ItemControls item={item} ui={ui} context={context} />
        {ui.failure !== undefined && (
          <p className="dsh-oi-cardNote dsh-oi-cardNote--failed">{t(FAILURE_COPY[ui.failure.kind])}</p>
        )}
        {ui.failure !== undefined && (
          <div className="dsh-oi-cardActions">
            <Button size="sm" variant="outline" onClick={() => { context.onRetry(item) }}>
              {t('card.action.retry')}
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <li className="dsh-oi-cardItem" data-item-id={item.id} data-item-state={item.state}>
      <div className="dsh-oi-cardItemHead">
        <KindBadge kind={item.kind} t={t} />
        <span className="dsh-oi-cardTitle" dir="auto">{item.title}</span>
        {item.tier === 'candidate' && <Tag tone="info">{t('card.inferred')}</Tag>}
      </div>
      {item.detailPreview !== undefined && <p className="dsh-oi-cardDetail">{item.detailPreview}</p>}
      {body}
      {settled?.note !== undefined && (
        <p className="dsh-oi-cardNote" role="status">{settled.note}</p>
      )}
    </li>
  )
}

/**
 * The demoted tool-row body: a title plus one action, or the record's receipt.
 *
 * It answers nothing, so the turn-tail raise card is the only live answer surface
 * for the same record in the same composition. A settled record keeps its exact
 * receipt (including "Answered in Open items"); an open one points at the record
 * wherever the reader prefers to settle it.
 */
export function PointerItem(props: {
  readonly item: EffectiveItem
  readonly context: RowContext
}): ReactNode {
  const { item, context } = props
  const { t } = context
  const receipt = recordReceipt(item, t)
  const elsewhere = receipt === undefined && context.answeredElsewhere(item.id, item.version)
  const ask = receipt === undefined && !elsewhere ? harnessAskOf(item) : undefined
  const reason = receipt === undefined && !elsewhere && ask === undefined ? disabledReasonOf(item, context) : undefined
  return (
    <li className="dsh-oi-cardItem" data-item-id={item.id} data-item-state={item.state} data-item-mode="pointer">
      <div className="dsh-oi-cardItemHead">
        <KindBadge kind={item.kind} t={t} />
        <span className="dsh-oi-cardTitle" dir="auto">{item.title}</span>
      </div>
      {item.tier === 'candidate'
        ? (
          <div className="dsh-oi-cardDisabled">
            <p className="dsh-oi-cardNote">{t('card.inferredNote')}</p>
            <div className="dsh-oi-cardActions">
              <Button size="sm" variant="outline" onClick={() => { context.openInbox(item.id) }}>
                {t('card.openCandidates')}
              </Button>
            </div>
          </div>
        )
        : elsewhere
          ? <Receipt t={t} text={t('card.receipt.answeredElsewhere')} openInbox={() => { context.openInbox(item.id) }} />
          : receipt !== undefined
            ? <Receipt t={t} text={receipt.text} {...(receipt.answer === undefined ? {} : { answer: receipt.answer })} openInbox={context.openInbox} />
            : ask !== undefined
              ? <HarnessAskPointer item={item} ask={ask} context={context} />
              : reason !== undefined
                ? (
                  <div className="dsh-oi-cardDisabled">
                    <p className="dsh-oi-cardNote">{reason}</p>
                    <div className="dsh-oi-cardActions">
                      <Button size="sm" variant="outline" onClick={() => { context.openInbox(item.id) }}>
                        {t('card.openInbox')}
                      </Button>
                    </div>
                  </div>
                )
                : (
                  <div className="dsh-oi-cardActions">
                    <Button size="sm" variant="outline" onClick={() => { context.openInbox(item.id) }}>
                      {t('card.openInbox')}
                    </Button>
                  </div>
                )}
    </li>
  )
}
