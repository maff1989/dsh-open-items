/**
 * Digest derivations of the session panel.
 *
 * Pure functions only: no DOM, no transport. These are the rules the digest
 * renders, and every DOM assertion in `panel.spec.tsx` leans on them.
 */
import { describe, expect, it } from 'vitest'

import {
  PANEL_RESOLVED_LIMIT,
  PANEL_ROW_LIMIT,
  choiceModelOf,
  compareNeedsYou,
  derivePanelDigest,
  handoffActionKeyOf,
  isHandoffOnly,
  isToolRaised,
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

describe('panel digest derivation', () => {
  it('splits needs-you and waiting, and leaves snoozed to the page', () => {
    const digest = derivePanelDigest(
      [toolItem({ id: 'a' }), waitingItem({ id: 'b' }), makeItem({ id: 'c', state: 'snoozed' }), resolvedItem({ id: 'd' })],
      [],
      0,
    )
    expect(digest.needsYou.map(item => item.id)).toEqual(['a'])
    expect(digest.waiting.map(item => item.id)).toEqual(['b'])
    expect(digest.counts).toEqual({ needsYou: 1, waiting: 1, candidates: 0 })
  })

  it('keeps one meaning of Needs you: severity 1|2 structural only, by severity then oldest', () => {
    const lowSeverityOld = toolItem({ id: 'old-3', severity: 3, firstSeenAt: 1 })
    const urgent = toolItem({ id: 'urgent-1', severity: 1, firstSeenAt: 9 })
    const candidate = candidateItem({ id: 'candidate', firstSeenAt: 0 })
    const digest = derivePanelDigest([lowSeverityOld, candidate, urgent], [], 0)
    // Severity-3 FYI and candidates are not the panel's "Needs you" — the page
    // owns the FYI group and the Review section. The candidate is still counted
    // for the Review hand-off row.
    expect(digest.needsYou.map(item => item.id)).toEqual(['urgent-1'])
    expect(digest.counts).toEqual({ needsYou: 1, waiting: 0, candidates: 1 })
    expect(digest.candidateCount).toBe(1)
  })

  it('orders the waiting band newest-updated first', () => {
    const older = waitingItem({ id: 'older', updatedAt: 1_000 })
    const newer = waitingItem({ id: 'newer', updatedAt: 3_000 })
    const digest = derivePanelDigest([older, newer], [], 0)
    expect(digest.waiting.map(item => item.id)).toEqual(['newer', 'older'])
  })

  it('keeps the needs-you comparator stable for equal rows', () => {
    const left = toolItem({ id: 'a' })
    const right = toolItem({ id: 'b' })
    expect(compareNeedsYou(left, right)).toBeLessThan(0)
    expect(compareNeedsYou(right, left)).toBeGreaterThan(0)
  })

  it('caps each band, never its count, and reports truncation', () => {
    const many = Array.from({ length: PANEL_ROW_LIMIT + 2 }, (_, index) => toolItem({ id: `i-${String(index)}` }))
    const capped = derivePanelDigest(many, [], 0)
    expect(capped.needsYou).toHaveLength(PANEL_ROW_LIMIT)
    expect(capped.counts.needsYou).toBe(PANEL_ROW_LIMIT + 2)
    expect(capped.truncated).toBe(true)
    const explicit = derivePanelDigest(many, [], 0, 2)
    expect(explicit.needsYou).toHaveLength(2)
    expect(explicit.counts.needsYou).toBe(PANEL_ROW_LIMIT + 2)
  })

  it('joins the register page, capping the disclosure at its limit', () => {
    const resolved = Array.from({ length: PANEL_RESOLVED_LIMIT + 2 }, (_, index) => resolvedItem({ id: `r-${String(index)}` }))
    const digest = derivePanelDigest([toolItem()], resolved, 7)
    expect(digest.resolvedTotal).toBe(7)
    expect(digest.resolved).toHaveLength(PANEL_RESOLVED_LIMIT)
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

  it('keeps candidates and waiting rows read-only', () => {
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
