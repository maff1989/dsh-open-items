// @vitest-environment jsdom
/**
 * AnswerForm: one form, one submit path, one pending state.
 *
 * The suite pins the Phase 0 action/confirmation matrix: options are a native
 * radio group, free text saves through the same submit function, the primary
 * action disables with a stated reason, approvals keep their acknowledgement
 * (allow) / click-again (deny) confirmation, and a cold-session send shows the
 * inline "Send & resume" step — the form never sends `confirmedWake` itself.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => await import('../primitives-mock'))
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

import { t } from './test-translate'
import { AnswerForm, type AnswerFormProps } from '../../../src/client/ui/components/AnswerForm'

afterEach(cleanup)

/** Substitute `{name}` placeholders the way the locale runtime does. */

/** The spies one rendered form reports through. */
interface FormSpies {
  readonly onAnswer: ReturnType<typeof vi.fn>
  readonly onAllow: ReturnType<typeof vi.fn>
  readonly onDeny: ReturnType<typeof vi.fn>
  readonly onConfirmWake: ReturnType<typeof vi.fn>
  readonly onCancelWake: ReturnType<typeof vi.fn>
}

/** Render the form with every callback spied. */
function renderForm(overrides: Partial<AnswerFormProps> = {}): FormSpies {
  const spies: FormSpies = {
    onAnswer: vi.fn(),
    onAllow: vi.fn(),
    onDeny: vi.fn(),
    onConfirmWake: vi.fn(),
    onCancelWake: vi.fn(),
  }
  const props: AnswerFormProps = { t, ...spies, ...overrides }
  render(<AnswerForm {...props} />)
  return spies
}

/** The one primary answer button (its label comes from the route plan). */
function answerButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: t('answer.action.settle') }) as HTMLButtonElement
}

describe('answer form: options', () => {
  it('renders the choices as one native radio group', () => {
    renderForm({ options: ['Ship it', 'Hold one more day'] })
    const group = screen.getByRole('radiogroup', { name: t('answer.options.aria') })
    expect(within(group).getAllByRole('radio')).toHaveLength(2)
    expect(answerButton().disabled).toBe(true)
    // No free-text editor is added beside explicit choices unless asked for.
    expect(screen.queryByLabelText(t('detail.reply'))).toBeNull()
  })

  it('submits the selected option through the one submit path', () => {
    const spies = renderForm({ options: ['Ship it', 'Hold one more day'] })
    fireEvent.click(screen.getByRole('radio', { name: 'Ship it' }))
    expect(answerButton().disabled).toBe(false)
    fireEvent.click(answerButton())
    expect(spies.onAnswer).toHaveBeenCalledTimes(1)
    expect(spies.onAnswer).toHaveBeenCalledWith({ type: 'option', option: 'Ship it' })
  })

  it('splits the Recommended marker into presentation without changing the value', () => {
    const spies = renderForm({ options: ['Ship it (Recommended)'] })
    expect(screen.getByText('Ship it')).toBeTruthy()
    expect(screen.getByText(t('answer.options.recommended'))).toBeTruthy()
    fireEvent.click(screen.getByRole('radio'))
    fireEvent.click(answerButton())
    expect(spies.onAnswer).toHaveBeenCalledWith({ type: 'option', option: 'Ship it (Recommended)' })
  })
})

describe('answer form: free text and submit paths', () => {
  it('submits the trimmed draft from the button', () => {
    const spies = renderForm({ freeText: true })
    fireEvent.change(screen.getByLabelText(t('detail.reply')), { target: { value: '  Keep three colours  ' } })
    fireEvent.click(answerButton())
    expect(spies.onAnswer).toHaveBeenCalledTimes(1)
    expect(spies.onAnswer).toHaveBeenCalledWith({ type: 'text', text: 'Keep three colours' })
  })

  it('saves the draft from Enter through the same path', () => {
    const spies = renderForm({ freeText: true })
    const editor = screen.getByLabelText(t('detail.reply'))
    fireEvent.change(editor, { target: { value: 'Keep three' } })
    fireEvent.keyDown(editor, { key: 'Enter', shiftKey: false })
    expect(spies.onAnswer).toHaveBeenCalledTimes(1)
    expect(spies.onAnswer).toHaveBeenCalledWith({ type: 'text', text: 'Keep three' })
  })

  it('submits once for one primary+Enter signal', () => {
    const onAnswer = vi.fn()
    const props: AnswerFormProps = { t, freeText: true, onAnswer, submitSignal: 0 }
    const { rerender } = render(<AnswerForm {...props} />)
    fireEvent.change(screen.getByLabelText(t('detail.reply')), { target: { value: 'Keep three' } })
    rerender(<AnswerForm {...props} submitSignal={1} />)
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith({ type: 'text', text: 'Keep three' })
    // A re-render that does not advance the signal is not a second key press.
    rerender(<AnswerForm {...props} submitSignal={1} />)
    expect(onAnswer).toHaveBeenCalledTimes(1)
  })
})

describe('answer form: disabled and pending', () => {
  it('states why the empty draft cannot be submitted', () => {
    renderForm({ options: ['Ship it'] })
    expect(screen.getByText(t('answer.draft.none'))).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Ship it' }))
    expect(screen.queryByText(t('answer.draft.none'))).toBeNull()
    expect(answerButton().disabled).toBe(false)
  })

  it('renders the disabled reason as text and disables the controls', () => {
    renderForm({ options: ['Ship it'], disabled: true, disabledReason: t('detail.offline') })
    expect(screen.getByText(t('detail.offline'))).toBeTruthy()
    expect(answerButton().disabled).toBe(true)
    expect((screen.getByRole('radio') as HTMLInputElement).disabled).toBe(true)
  })

  it('presents pending as sending, never as success', () => {
    const spies = renderForm({ options: ['Ship it'], pending: true })
    const primary = screen.getByRole('button', { name: t('answer.sending') }) as HTMLButtonElement
    expect(primary.disabled).toBe(true)
    expect((screen.getByRole('radio') as HTMLInputElement).disabled).toBe(true)
    expect(screen.queryByText(t('answer.result.applied'))).toBeNull()
    fireEvent.click(primary)
    expect(spies.onAnswer).not.toHaveBeenCalled()
  })
})

describe('answer form: inline wake confirmation', () => {
  const coldPlan = { track: 'message', settles: false, steers: false, requiresWakeConfirmation: true } as const

  it('states the cost inline and never sends the wake flag before the explicit confirm', () => {
    const spies = renderForm({
      options: ['Ship it'],
      plan: coldPlan,
      awaitingWake: true,
      sessionTitle: 'Release review',
    })
    expect(spies.onConfirmWake).not.toHaveBeenCalled()
    const wake = screen.getByRole('group', { name: t('answer.wake.confirmTitle') })
    expect(within(wake).getByText(t('answer.wake.confirmBody', { title: 'Release review' }))).toBeTruthy()
    // The routine submit stays closed while the explicit step is outstanding.
    const primary = screen.getByRole('button', { name: t('answer.action.send') }) as HTMLButtonElement
    expect(primary.disabled).toBe(true)
    fireEvent.click(primary)
    expect(spies.onAnswer).not.toHaveBeenCalled()
    fireEvent.click(within(wake).getByRole('button', { name: t('answer.wake.confirm') }))
    expect(spies.onConfirmWake).toHaveBeenCalledTimes(1)
    expect(spies.onAnswer).not.toHaveBeenCalled()
  })

  it('cancels the wake step without answering', () => {
    const spies = renderForm({
      options: ['Ship it'],
      plan: coldPlan,
      awaitingWake: true,
      sessionTitle: 'Release review',
    })
    const wake = screen.getByRole('group', { name: t('answer.wake.confirmTitle') })
    fireEvent.click(within(wake).getByRole('button', { name: t('answer.wake.cancel') }))
    expect(spies.onCancelWake).toHaveBeenCalledTimes(1)
    expect(spies.onAnswer).not.toHaveBeenCalled()
  })

  it('shows no wake step when the caller has not asked for one', () => {
    renderForm({ options: ['Ship it'], plan: coldPlan })
    expect(screen.queryByRole('group', { name: t('answer.wake.confirmTitle') })).toBeNull()
    expect(screen.getByRole('button', { name: t('answer.action.send') })).toBeTruthy()
  })
})

describe('answer form: approvals', () => {
  const approval = { title: 'Allow the dependency bump?', session: 'Release review', turn: 8 }

  it('gates Allow once behind the acknowledgement and reports the decision', () => {
    const spies = renderForm({ approval })
    fireEvent.click(screen.getByRole('button', { name: t('answer.approval.allowTitle') }))
    const dialog = screen.getByRole('dialog', { name: t('answer.approval.allowTitle') })
    expect(within(dialog).getByText(/Allow the dependency bump\?/u)).toBeTruthy()
    const confirm = within(dialog).getByRole('button', { name: t('answer.approval.allowConfirm') }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.click(within(dialog).getByRole('checkbox', { name: t('answer.approval.acknowledge') }))
    expect(confirm.disabled).toBe(false)
    fireEvent.click(confirm)
    expect(spies.onAllow).toHaveBeenCalledTimes(1)
    expect(spies.onAnswer).not.toHaveBeenCalled()
    expect(spies.onDeny).not.toHaveBeenCalled()
  })

  it('names the Session consequence for an authored approval', () => {
    renderForm({ approval: { ...approval, authored: true } })
    expect(screen.getByText(t('answer.approval.allowBodyToSession'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('answer.approval.allowTitle') }))
    const dialog = screen.getByRole('dialog', { name: t('answer.approval.allowTitle') })
    expect(within(dialog).getByRole('checkbox', { name: t('answer.approval.acknowledgeToSession') })).toBeTruthy()
  })

  it('denies through the second, explicit click with an optional reason', () => {
    const spies = renderForm({ approval })
    fireEvent.click(screen.getByRole('button', { name: t('row.action.deny') }))
    const dialog = screen.getByRole('dialog', { name: t('answer.approval.denyTitle') })
    fireEvent.change(within(dialog).getByLabelText(t('answer.approval.denyReason')), { target: { value: 'Not this run' } })
    fireEvent.click(within(dialog).getByRole('button', { name: t('answer.approval.denyConfirm') }))
    expect(spies.onDeny).toHaveBeenCalledTimes(1)
    expect(spies.onDeny).toHaveBeenCalledWith('Not this run')
    expect(spies.onAllow).not.toHaveBeenCalled()
  })

  it('denies without a reason when the field is left empty', () => {
    const spies = renderForm({ approval })
    fireEvent.click(screen.getByRole('button', { name: t('row.action.deny') }))
    const dialog = screen.getByRole('dialog', { name: t('answer.approval.denyTitle') })
    fireEvent.click(within(dialog).getByRole('button', { name: t('answer.approval.denyConfirm') }))
    expect(spies.onDeny).toHaveBeenCalledWith(undefined)
  })

  it('disables both directions while the form is pending', () => {
    renderForm({ approval, pending: true })
    expect((screen.getByRole('button', { name: t('answer.approval.allowTitle') }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: t('row.action.deny') }) as HTMLButtonElement).disabled).toBe(true)
  })
})
