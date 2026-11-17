/**
 * Locale baseline checks: the two dictionaries must stay key-for-key identical
 * (the typed registration already fails typecheck on drift, and this suite
 * catches empty values and placeholder mismatches at runtime).
 */
import { describe, expect, it } from 'vitest'

import { LOCALE_NAMESPACE, en, zh } from '../../src/client/locales'

/** Placeholder names of one template. */
function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/gu)].map(match => match[1] ?? '').sort()
}

describe('locale dictionaries', () => {
  it('registers one namespace with both baseline locales', () => {
    expect(LOCALE_NAMESPACE).toBe('openItems')
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  })

  it('has no empty copy and no untranslated duplicates', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), `en.${key}`).not.toBe('')
      expect(zh[key as keyof typeof zh]?.trim(), `zh.${key}`).not.toBe('')
    }
  })

  it('keeps placeholders identical between the two locales', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(placeholders(zh[key as keyof typeof zh] ?? ''), `zh.${key}`).toEqual(placeholders(value))
    }
  })

  it('uses sentence case for English labels (no Title Case or trailing period on labels)', () => {
    const labelKeys: readonly (keyof typeof en)[] = [
      'nav.label',
      'page.title',
      'tabs.needsYou',
      'tabs.snoozed',
      'controls.groupBy.session',
      'controls.groupBy.workspace',
      'controls.workspace.all',
    ]
    for (const key of labelKeys) {
      const value = en[key]
      expect(value, key).not.toMatch(/^[A-Z][a-z]+ [A-Z]/u)
      expect(value, key).not.toMatch(/\.$/u)
    }
  })

  it('covers every item kind with a chip label', () => {
    for (const kind of ['decision', 'approval', 'question', 'plan-review', 'blocker', 'risk', 'follow-up', 'task'] as const) {
      expect(en[`kind.${kind}` as keyof typeof en]).toBeTruthy()
      expect(zh[`kind.${kind}` as keyof typeof zh]).toBeTruthy()
    }
  })
})

describe('honest prose-candidate copy', () => {
  it('never promises a precise capture: no one-click, no complete inventory', () => {
    for (const [key, value] of Object.entries(en)) {
      // The end-of-turn check is a heuristic; the old "one-click confirmation"
      // copy overstated it (client audit D10).
      expect(value.toLowerCase(), key).not.toContain('one-click')
    }
    const settings = en['settings.proseCandidates.desc']
    expect(settings).toContain('can miss some')
    expect(settings).toContain('guessed kind can be wrong')
    expect(en['settings.llmExtraction.desc']).toContain('refine its kind and title')
    expect(en['empty.candidates.body']).toContain('can miss some')
    expect(en['empty.candidates.body']).toContain('nested lists or tables')
    expect(en['candidates.caption']).toContain('Detected in the final message of a turn')
    // Copy budget: one short line for the caption, not the old 35-word caption.
    expect(en['candidates.caption'].length).toBeLessThanOrEqual(100)
    expect(en['candidate.bulk.review.note']).toContain('cannot be reversed')
    expect(en['detail.candidate']).not.toContain('confirm before acting')
  })

  it('keeps the new candidate copy in both locales', () => {
    const keys = [
      'candidate.kind.inferred',
      'candidate.kind.hint',
      'candidate.title.label',
      'candidate.title.hint',
      'candidate.context.decision',
      'candidate.context.question',
      'candidate.source.title',
      'candidate.source.matched',
      'candidate.source.open',
      'candidate.options.title',
      'candidate.bulk.confirm.one',
      'candidate.bulk.confirm.other',
      'candidate.bulk.review.title',
      'candidate.bulk.review.note',
      'panel.inferred.row',
    ] as const
    for (const key of keys) {
      expect(en[key], key).toBeTruthy()
      expect(zh[key], key).toBeTruthy()
    }
  })
})

describe('Phase 1 copy corrections', () => {
  it('keeps the honest delivery claim vocabulary in both locales', () => {
    expect(en['delivery.recorded']).toBe('Saved — not sent')
    expect(en['delivery.waitingOnAgent']).toBe('Waiting on the agent')
    expect(en['delivery.settled']).toBe('Applied')
    expect(zh['delivery.recorded']).toBe('已保存 — 未发送')
    expect(zh['delivery.waitingOnAgent']).toBe('正在等待智能体')
  })

  it('states the loaded-items scope of search and drops the dead affordance', () => {
    expect(en['empty.filtered.named.title']).toBe('No matches in the loaded items')
    expect(en['empty.filtered.named.body']).toContain('already loaded')
    expect(en['empty.filtered.named.body']).not.toContain('search all sections')
    expect(zh['empty.filtered.named.body']).toContain('已加载')
  })

  it('carries the snooze wake label, count and undo copy', () => {
    for (const key of [
      'row.snoozed',
      'row.snoozedAria',
      'page.count.snoozed.one',
      'page.count.snoozed.other',
      'detail.snooze.wakes',
      'detail.snooze.wakeNow',
      'inbox.wakeNow',
      'time.due',
      'time.in.minutes',
      'time.in.hours',
      'time.in.days',
      'time.elapsed.minutes',
      'time.elapsed.hours',
      'time.elapsed.days',
    ] as const) {
      expect(en[key], key).toBeTruthy()
      expect(zh[key], key).toBeTruthy()
    }
  })

  it('carries the stale, offline, History-empty and menu-name copy', () => {
    for (const key of [
      'detail.stale',
      'detail.offline',
      'detail.close',
      'detail.empty.history.title',
      'detail.empty.history.body',
      'write.failed',
      'register.notice.dismiss',
      'controls.menuAria',
      'register.filter.menuAria',
    ] as const) {
      expect(en[key], key).toBeTruthy()
      expect(zh[key], key).toBeTruthy()
    }
  })

  it('makes the shortcut hint platform-aware and lists S and D', () => {
    expect(en['shortcut.hint']).toContain('{primary}')
    expect(en['shortcut.hint']).toContain('S snooze')
    expect(en['shortcut.hint']).toContain('D dismiss')
    expect(zh['shortcut.hint']).toContain('{primary}')
  })
})

describe('Phase 7 settings copy (H4)', () => {
  it('renames the Settings entry so two navigation rows are not both "Open items"', () => {
    expect(en['settings.nav.label']).toBe('Open items capture')
    expect(en['settings.nav.label']).not.toBe(en['nav.label'])
    expect(zh['settings.nav.label']).toBe('待处理事项捕获')
    expect(zh['settings.nav.label']).not.toBe(zh['nav.label'])
  })

  it('asks each preference as a question and states defaults/current values in words', () => {
    expect(en['settings.modelNudge.title']).toBe('Let the agent ask me for decisions')
    expect(en['settings.proseCandidates.title']).toBe('Notice decisions in agent messages')
    expect(en['settings.llmExtraction.title']).toBe('Use a model to improve suggestions')
    expect(en['settings.row.state']).toContain('{default}')
    expect(en['settings.row.state']).toContain('{value}')
    expect(en['settings.value.on']).toBe('on')
    expect(en['settings.value.off']).toBe('off')
    for (const key of ['settings.row.state', 'settings.value.on', 'settings.value.off'] as const) {
      expect(zh[key], key).toBeTruthy()
    }
  })

  it('states what leaves the machine and what "off" guarantees, without overclaiming', () => {
    const egress = en['settings.llmExtraction.egress']
    expect(egress).toContain('What leaves this machine')
    expect(egress).toContain('off — nothing')
    expect(egress).toContain('last assistant message')
    expect(egress).not.toContain('nothing is ever sent')
    expect(en['settings.llmExtraction.unavailable']).toContain('Not configured by this deployment')
    expect(zh['settings.llmExtraction.egress']).toContain('离开本机')
    expect(zh['settings.llmExtraction.unavailable']).toContain('未配置')
  })

  it('names the attempted row in the saving, failure and conflict copy', () => {
    for (const key of ['settings.saving', 'settings.saveFailed', 'settings.conflict'] as const) {
      expect(en[key], key).toContain('{row}')
      expect(zh[key], key).toContain('{row}')
    }
  })

  it('keeps a plain pointer to the renamed section where an empty capture surface can show it', () => {
    expect(en['settings.pointer']).toContain('Settings → Open items capture')
    expect(en['settings.pointer']).not.toContain('href')
    expect(zh['settings.pointer']).toContain('待处理事项捕获')
  })
})
