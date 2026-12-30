/**
 * Copy bindings for the Phase 0 UX contract.
 *
 * The contract forbids surfaces inventing strings: these tests pin the semantic
 * names, key coverage in both locales, the claim glosses (never upgraded), the
 * honest search-scope line and the scope sentence composition.
 */
import { describe, expect, it } from 'vitest'

import {
  CONTRACT_KEYS,
  UX_CONTRACT_VERSION,
  actionText,
  claimText,
  keycapsOf,
  keyboardHintText,
  keyboardText,
  newSinceChipText,
  reasonText,
  scopeFilterText,
  scopeText,
  searchScopeText,
  sectionText,
  sortLabelText,
  sortText,
  stateText,
} from '../../src/client/data/copy-contract'
import { en, zh } from '../../src/client/locales'
import { t } from './fixtures'

/** Flatten a nested key map into its leaf keys. */
function leafKeys(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value).flatMap(entry => leafKeys(entry))
}

describe('contract key coverage', () => {
  it('maps every semantic name to a key present in both locales', () => {
    expect(UX_CONTRACT_VERSION).toBe(1)
    for (const key of leafKeys(CONTRACT_KEYS)) {
      expect(en[key as keyof typeof en], `en.${key}`).toBeTruthy()
      expect(zh[key as keyof typeof zh], `zh.${key}`).toBeTruthy()
    }
  })
})

describe('sections, actions, states and keyboard', () => {
  it('uses the ratified section words and keeps History distinct from Resolved', () => {
    expect(sectionText(t, 'needsYou')).toBe('Needs you')
    expect(sectionText(t, 'review')).toBe('Review')
    expect(sectionText(t, 'snoozed')).toBe('Snoozed')
    expect(sectionText(t, 'history')).toBe('History')
  })

  it('labels the contract actions', () => {
    expect(actionText(t, 'answer')).toBe('Answer')
    expect(actionText(t, 'sendResume')).toBe('Send & resume now')
    expect(actionText(t, 'allowOnce')).toBe('Allow once')
    expect(actionText(t, 'deny')).toBe('Deny')
    expect(actionText(t, 'wakeNow')).toBe('Wake now')
    expect(actionText(t, 'promote')).toBe("It's an item")
    expect(actionText(t, 'suppress')).toBe('Not an item')
    expect(actionText(t, 'export')).toBe('Export')
    expect(actionText(t, 'batchDismiss')).toBe('Dismiss selected')
    expect(actionText(t, 'batchSnooze')).toBe('Snooze selected')
  })

  it('labels states without inventing a delivery claim', () => {
    expect(stateText(t, 'loading')).toBe('Loading…')
    expect(stateText(t, 'empty')).toBe('Nothing here yet.')
    expect(stateText(t, 'answeredElsewhere')).toBe('Answered elsewhere — this item changed.')
    expect(stateText(t, 'conflict')).toBe('Changed elsewhere — the list was refreshed.')
    expect(stateText(t, 'offline', { time: '2m ago' })).toContain('2m ago')
    expect(stateText(t, 'error', { message: 'boom' })).toContain('boom')
    expect(stateText(t, 'skewProtocol', { protocol: 2 })).toContain('2')
  })

  it('binds keyboard labels, keycaps and the platform-aware hint', () => {
    expect(keyboardText(t, 'sheet')).toBe('Keyboard shortcuts')
    expect(keyboardText(t, 'next')).toBe('Next item')
    expect(keycapsOf('send', 'Ctrl')).toEqual(['Ctrl', '↵'])
    expect(keycapsOf('send', '⌘')).toEqual(['⌘', '↵'])
    expect(keyboardHintText(t, 'Ctrl')).toContain('Ctrl')
  })
})

describe('claim matrix', () => {
  it('uses a distinct fixed gloss per fact and never upgrades one', () => {
    const applied = claimText(t, 'applied')
    const sent = claimText(t, 'sent', { session: 'Design pass' })
    const recorded = claimText(t, 'recorded', { session: 'Design pass' })
    const failed = claimText(t, 'failed', { reason: 'the session is archived' })
    const awaiting = claimText(t, 'awaiting')
    const acknowledged = claimText(t, 'acknowledged')
    const unknown = claimText(t, 'unknown', { session: 'Design pass' })

    expect(applied).toBe('Done — the agent continues.')
    expect(sent).toBe('Sent to Design pass — it will pick this up next turn.')
    expect(recorded).toBe('Saved — not sent to Design pass. The agent has not received it.')
    expect(failed).toBe('Not sent — the session is archived.')
    expect(awaiting).toBe('Waiting on the agent — no confirmation yet.')
    expect(acknowledged).toBe('The agent confirmed this.')
    expect(unknown).toContain('We can’t tell whether the agent acted')

    // Negative-first: the recorded gloss must never claim delivery or completion.
    expect(recorded).not.toBe(sent)
    expect(recorded).not.toContain('Sent to')
    expect(recorded).not.toContain('Done')
    expect(recorded).not.toContain('will see')
    expect(awaiting).not.toBe(applied)
    expect(new Set([applied, sent, recorded, failed, awaiting, acknowledged, unknown]).size).toBe(7)
  })
})

describe('scope line', () => {
  it('composes "showing X of Y — filtered by …" from derived facts', () => {
    const line = scopeText(t, {
      shown: 2,
      total: 12,
      narrowed: true,
      filters: [
        { kind: 'search', value: 'migration' },
        { kind: 'workspace', key: 'w1', title: 'Hookshot' },
        { kind: 'session', sessionId: 's1', title: 'Design pass' },
        { kind: 'newSince' },
      ],
    })
    expect(line).toBe(
      'Showing 2 of 12 — filtered by search “migration” · workspace Hookshot · session Design pass · new since last visit',
    )
  })

  it('states the window even when nothing narrows', () => {
    expect(scopeText(t, { shown: 12, total: 12, narrowed: false, filters: [] })).toBe('Showing 12 of 12')
  })

  it('falls back to the stable id when a title is unknown, never to a blank', () => {
    expect(scopeFilterText(t, { kind: 'session', sessionId: 's-1' })).toBe('session s-1')
    expect(scopeFilterText(t, { kind: 'workspace', key: 'w-1' })).toBe('workspace w-1')
    expect(newSinceChipText(t)).toBe('New since last visit')
  })

  it('states the loaded scope when whole-population search is not advertised', () => {
    expect(searchScopeText(t, true)).toBe('Search covers every stored item.')
    expect(searchScopeText(t, false)).toBe('Search covers only the loaded items.')
    // The fallback must not claim a search it did not perform.
    expect(searchScopeText(t, false)).not.toContain('every stored item')
  })
})

describe('sort and reason labels', () => {
  it('names every wire sort and the control', () => {
    expect(sortLabelText(t)).toBe('Sort')
    expect(sortText(t, 'urgency')).toBe('Urgency')
    expect(sortText(t, 'oldest')).toBe('Longest waiting')
    expect(sortText(t, 'newest')).toBe('Newest')
  })

  it('phrases each queue reason, composing age from the injected elapsed helper', () => {
    const now = 10 * 60 * 60 * 1000
    const context = {
      now,
      // Mirrors `elapsedLabel`'s bucket for this fixture without importing the
      // UI-primitive boundary into a pure data test.
      elapsed: (at: number, current: number): string => `${Math.round((current - at) / (60 * 60 * 1000))}h`,
    }
    expect(reasonText(t, { kind: 'blocking' }, context)).toBe('Blocking')
    expect(reasonText(t, { kind: 'new' }, context)).toBe('New')
    expect(reasonText(t, { kind: 'severity', value: 1 }, context)).toBe('Urgent')
    expect(reasonText(t, { kind: 'severity', value: 2 }, context)).toBe('severity 2')
    expect(reasonText(t, { kind: 'age', value: now - 2 * 60 * 60 * 1000 }, context)).toBe('waiting 2h')
  })
})
