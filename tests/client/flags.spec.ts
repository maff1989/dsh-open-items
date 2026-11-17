/**
 * Local feature flags: every Phase 2 read path starts off, each flag names its
 * removal phase, and no flag can be turned on by a remote/config guess.
 */
import { describe, expect, it } from 'vitest'

import {
  ALL_FLAGS_OFF,
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAGS,
  FEATURE_FLAG_NAMES,
  createFeatureFlags,
} from '../../src/client/data/flags'

describe('feature flags', () => {
  it('ships every documented flag, default on', () => {
    expect(FEATURE_FLAG_NAMES).toEqual([
      'search.sort',
      'snooze.wake',
      'batch',
      'expiry.report',
      'insession.v2',
      'review.v2',
      'deferral.v2',
    ])
    for (const name of FEATURE_FLAG_NAMES) {
      expect(DEFAULT_FEATURE_FLAGS[name], name).toBe(true)
      expect(createFeatureFlags().isEnabled(name), name).toBe(true)
      // The all-off set stays available for a rollback build and for tests.
      expect(ALL_FLAGS_OFF.isEnabled(name), name).toBe(false)
    }
  })

  it('documents a removal phase and a default-flip checklist for every flag', () => {
    for (const name of FEATURE_FLAG_NAMES) {
      const definition = FEATURE_FLAGS[name]
      expect(definition.name, name).toBe(name)
      expect(definition.summary.trim(), name).not.toBe('')
      expect(definition.enablesInPhase, name).toMatch(/^Phase \d$/u)
      expect(definition.removeInPhase, name).toMatch(/^Phase \d$/u)
      expect(definition.defaultFlipChecklist.length, name).toBeGreaterThanOrEqual(2)
      for (const check of definition.defaultFlipChecklist) expect(check.trim(), name).not.toBe('')
      expect(createFeatureFlags().definitionOf(name)).toBe(definition)
    }
  })

  it('turns off only the flags explicitly overridden locally', () => {
    const flags = createFeatureFlags({ 'search.sort': false, batch: false })
    expect(flags.isEnabled('search.sort')).toBe(false)
    expect(flags.isEnabled('batch')).toBe(false)
    expect(flags.isEnabled('insession.v2')).toBe(true)
    expect(flags.all()).toEqual({
      ...DEFAULT_FEATURE_FLAGS,
      'search.sort': false,
      batch: false,
    })
  })

  it('ignores a non-boolean override instead of coercing it', () => {
    // Local config can be hand-edited or parsed from JSON; a string value is a
    // mistake, not a switch. The shipped default stands.
    const flags = createFeatureFlags({ 'snooze.wake': 'yes' } as unknown as { 'snooze.wake': boolean })
    expect(flags.isEnabled('snooze.wake')).toBe(true)
  })

  it('keeps the flag map immutable', () => {
    const flags = createFeatureFlags()
    expect(Object.isFrozen(flags.all())).toBe(true)
  })
})
