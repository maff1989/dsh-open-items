/**
 * Derivations of the current-chat panel.
 *
 * Pure functions only: no DOM, no transport. These are the rules the panel
 * renders, and every DOM assertion in `panel.spec.tsx` leans on them.
 */
import { describe, expect, it } from 'vitest'

import {
  choiceModelOf,
  compareNeedsYou,
  derivePanelView,
  handoffActionKeyOf,
  isHandoffOnly,
  isOpenItem,
  isToolRaised,
  isWaitingItem,
  panelControlOf,
} from '../../../src/client/ui/panel/derive'
import { makeItem } from '../fixtures'
import {
  candidateItem,
  liveAsk,
  optionReply,
  resolvedItem,
  textReply,
  toolItem,
  waitingItem,
} from './helpers'

describe('current-chat panel view', () => {
  it('keeps only Needs-you cards and the awaiting count', () => {
    const view = derivePanelView([
      toolItem({ id: 'a' }),
      waitingItem({ id: 'b' }),
      makeItem({ id: 'c', state: 'snoozed' }),
      candidateItem({ id: 'd' }),
      toolItem({ id: 'e', severity: 3, title: 'FYI' }),
      resolvedItem({ id: 'f' }),
    ])
    expect(view.needsYou.map(item => item.id)).toEqual(['a'])
    expect(view.waiting).toBe(1)
  })

  it('keeps one meaning of Needs you: severity 1 or 2 structural only', () => {
    const lowSeverity = toolItem({ id: 'old-3', severity: 3, firstSeenAt: 1 })
    const urgent = toolItem({ id: 'urgent-1', severity: 1, firstSeenAt: 9 })
    const candidate = candidateItem({ id: 'candidate', firstSeenAt: 0 })
    const view = derivePanelView([lowSeverity, candidate, urgent])
    expect(view.needsYou.map(item => item.id)).toEqual(['urgent-1'])
    expect(view.waiting).toBe(0)
  })

  it('uses the shared Needs-you predicate and the awaiting state', () => {
    expect(isOpenItem(toolItem())).toBe(true)
    expect(isOpenItem(candidateItem())).toBe(false)
    expect(isOpenItem(resolvedItem())).toBe(false)
    expect(isWaitingItem(waitingItem())).toBe(true)
    expect(isWaitingItem(toolItem())).toBe(false)
  })

  it('orders the Needs-you cards by the page comparator', () => {
    const waiting = waitingItem({ id: 'waiting' })
    const low = toolItem({ id: 'low', severity: 2 })
    const urgent = toolItem({ id: 'urgent', severity: 1, blocking: true })
    const view = derivePanelView([waiting, low, urgent])
    expect(view.needsYou.map(item => item.id)).toEqual(['urgent', 'low'])
    expect(compareNeedsYou(urgent, low)).toBeLessThan(0)
    expect(compareNeedsYou(low, urgent)).toBeGreaterThan(0)
  })
})

describe('panel non-duplication rule', () => {
  it('marks a tool-raised item answerable', () => {
    expect(isToolRaised(toolItem())).toBe(true)
    expect(panelControlOf(toolItem())).toEqual('answerable')
    expect(choiceModelOf(toolItem())).toEqual({ kind: 'options', options: ['Corporate registry', 'Public registry'] })
  })

  it('never renders an answer surface for a live shipped ask', () => {
    expect(isHandoffOnly(liveAsk())).toBe(true)
    expect(panelControlOf(liveAsk())).toEqual('handoff')
    expect(choiceModelOf(liveAsk())).toEqual({ kind: 'none' })
  })

  it('hands off a harness-owned ask even when it is not blocking', () => {
    const ask = liveAsk({ blocking: false })
    expect(isHandoffOnly(ask)).toBe(true)
    expect(panelControlOf(ask)).toEqual('handoff')
    expect(choiceModelOf(ask)).toEqual({ kind: 'none' })
  })

  it('treats an approval mirror as harness-owned even when a detector merged into it', () => {
    const mirror = toolItem({
      kind: 'approval',
      source: { sessionId: 'session-1', approvalId: 'approval-1' },
      reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
    })
    expect(isHandoffOnly(mirror)).toBe(true)
    expect(panelControlOf(mirror)).toEqual('handoff')
    expect(choiceModelOf(mirror)).toEqual({ kind: 'none' })
  })

  it('keeps waiting and candidate rows read-only', () => {
    expect(panelControlOf(candidateItem())).toEqual('readonly')
    expect(panelControlOf(waitingItem())).toEqual('readonly')
    const terse = makeItem({ kind: 'task', detectedBy: ['projection'], source: { sessionId: 'session-1' } })
    expect(panelControlOf(terse)).toEqual('readonly')
  })

  it('treats a tool item with no controls as read-only', () => {
    const bare = toolItem({ reply: { controls: [], freeText: false, requiresConfirm: false } })
    expect(panelControlOf(bare)).toEqual('readonly')
  })

  it('never renders a dead Answer control for a choice this panel cannot answer', () => {
    const taskAction = toolItem({ reply: { controls: ['task-action'], freeText: false, requiresConfirm: false } })
    expect(panelControlOf(taskAction)).toEqual('readonly')
    expect(choiceModelOf(taskAction)).toEqual({ kind: 'none' })
  })

  it('maps choices: approval, options, text', () => {
    const approval = toolItem({
      kind: 'approval',
      reply: { controls: ['approve', 'deny'], freeText: false, requiresConfirm: false },
    })
    expect(choiceModelOf(approval)).toEqual({ kind: 'approval' })
    expect(choiceModelOf(toolItem({ reply: textReply() }))).toEqual({ kind: 'text' })
    const many = toolItem({ reply: optionReply(['a', 'b', 'c', 'd']) })
    expect(choiceModelOf(many)).toEqual({ kind: 'options', options: ['a', 'b', 'c', 'd'] })
  })

  it('labels the hand-off action per seam availability', () => {
    expect(handoffActionKeyOf(liveAsk(), true)).toEqual('panel.action.answerInChat')
    expect(handoffActionKeyOf(liveAsk(), false)).toEqual('panel.action.openInbox')
    expect(handoffActionKeyOf(liveAsk({ source: { sessionId: 'session-1', approvalId: 'approval-1' } }), true))
      .toEqual('panel.action.openInbox')
  })
})
