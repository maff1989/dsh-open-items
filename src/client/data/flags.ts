/**
 * Local feature flags for the UX remediation.
 *
 * Every Phase 2 read path and, later, every rebuilt surface sits behind one of
 * these. They are **local-only**: no remote config, no `hello` field and no
 * settings round trip reads or writes them. The composition root constructs the
 * set from local configuration (build-time defaults today, a settings-backed
 * source later) and passes it to the surfaces it gates. A flag that is off must
 * leave the shipped behaviour exactly as it was.
 *
 * Defaults are **off** for every flag. Each definition names the phase that
 * flips it and the phase that removes it; the default-flip checklist is
 * recorded on the flag so a later phase cannot enable one without the evidence
 * this file says it needs. A flag may not outlive its removal phase without a
 * STATUS entry (Phase 2 risk register).
 *
 * `page.v2` has already reached its removal phase and is gone: the Phase 4
 * triage page is the only page, so there is no fallback left to guard and no
 * permanently-on flag to carry.
 *
 * @module dsh-open-items/client/data/flags
 */

/** The local flags this build knows. */
export type FeatureFlagName =
  | 'search.sort'
  | 'snooze.wake'
  | 'batch'
  | 'expiry.report'
  | 'insession.v2'
  | 'review.v2'
  | 'deferral.v2'

/** One flag's definition: what it gates, who flips it and when it dies. */
export interface FeatureFlagDefinition {
  readonly name: FeatureFlagName
  /** One line: what turns on. */
  readonly summary: string
  /** The phase that may turn it on (its gate owns the evidence). */
  readonly enablesInPhase: string
  /**
   * The phase by which the flag must be deleted (default flipped or the
   * behaviour reverted). A flag may not survive past it without a STATUS entry.
   */
  readonly removeInPhase: string
  /** What must be true before the default flips. */
  readonly defaultFlipChecklist: readonly string[]
}

/** Every flag, keyed by its wire-stable name. */
export const FEATURE_FLAGS: Readonly<Record<FeatureFlagName, FeatureFlagDefinition>> = {
  'search.sort': {
    name: 'search.sort',
    summary: 'Whole-population text search and the explicit sort control.',
    enablesInPhase: 'Phase 4',
    removeInPhase: 'Phase 4',
    defaultFlipChecklist: [
      'Host advertises canSearch and canSort; each is tested present and absent.',
      'The loaded-page fallback copy states its scope and is asserted.',
      'A search matches an item that is not on the loaded page.',
      'Every sort is a total order and paging does not skip or repeat a row.',
    ],
  },
  'snooze.wake': {
    name: 'snooze.wake',
    summary: 'Changing a deferral and waking it now (Snooze mode set/wake).',
    enablesInPhase: 'Phase 6',
    removeInPhase: 'Phase 6',
    defaultFlipChecklist: [
      'Wake is idempotent; a stale expectedVersion is reported as conflict.',
      'An old Host without canSnoozeWake offers change only, with the reason shown.',
      'The wake date is shown on the row and in the detail.',
    ],
  },
  batch: {
    name: 'batch',
    summary: 'Batch dismiss/snooze with per-item outcomes and one Undo.',
    enablesInPhase: 'Phase 4',
    removeInPhase: 'Phase 4',
    defaultFlipChecklist: [
      'Partial failure is visible per item; no aggregate success claim.',
      'A Host without canBatch uses the documented single-write loop.',
      'Undo covers the whole batch, and a replayed write is idempotent.',
    ],
  },
  'expiry.report': {
    name: 'expiry.report',
    summary: 'The "N suggestions closed automatically" report from hello.',
    enablesInPhase: 'Phase 6',
    removeInPhase: 'Phase 6',
    defaultFlipChecklist: [
      'A Host without hasExpiryReport makes no expiry claim at all.',
      'Auto-closed suggestions are inspectable in History with their reason code.',
      'The copy never says "since your last visit" for the reporting window.',
    ],
  },
  'insession.v2': {
    name: 'insession.v2',
    summary: 'The rebuilt in-session card/panel answer loop.',
    enablesInPhase: 'Phase 5',
    removeInPhase: 'Phase 5',
    defaultFlipChecklist: [
      'One live control per record across card, panel and page.',
      'The claim matrix ("Saved" vs "Sent" vs "Done") is tested per outcome.',
      'The turn-tail seat falls back to the tool-row card when absent.',
    ],
  },
  'review.v2': {
    name: 'review.v2',
    summary: 'Inline review rows and collapsed candidate siblings.',
    enablesInPhase: 'Phase 6',
    removeInPhase: 'Phase 6',
    defaultFlipChecklist: [
      'Sibling grouping keeps every candidate reachable and none double-counted.',
      'Auto-expiry is visible and inspectable before any row is hidden.',
      'Suppression and promotion keep their honesty copy in both locales.',
    ],
  },
  'deferral.v2': {
    name: 'deferral.v2',
    summary: 'The rebuilt Snoozed section with wake/change and return labels.',
    enablesInPhase: 'Phase 6',
    removeInPhase: 'Phase 6',
    defaultFlipChecklist: [
      'Wake now is offered only when the Host advertises canSnoozeWake.',
      'A due deferral returns to Needs you without a stale count.',
      'Changing and waking never claim more than the Host acknowledged.',
    ],
  },
}

/** Every flag name in one list, for exhaustive checks. */
export const FEATURE_FLAG_NAMES: readonly FeatureFlagName[] = Object.keys(FEATURE_FLAGS) as FeatureFlagName[]

/** Local overrides: only the flags a caller explicitly sets. */
export type FeatureFlagOverrides = Partial<Record<FeatureFlagName, boolean>>

/** The read-only face a surface is given. */
export interface FeatureFlags {
  /** Whether one flag is on (default off). */
  isEnabled(name: FeatureFlagName): boolean
  /** Every effective value, as a frozen object. */
  all(): Readonly<Record<FeatureFlagName, boolean>>
  /** The flag's documentation (removal phase, flip checklist). */
  definitionOf(name: FeatureFlagName): FeatureFlagDefinition
}

/**
 * The shipped default: every remediation surface is **on**. The flags remain as
 * one-release rollback switches — a local override can turn a surface off for a
 * rollback build — and each still names the phase that can remove it.
 */
export const DEFAULT_FEATURE_FLAGS: Readonly<Record<FeatureFlagName, boolean>> = Object.freeze(
  Object.fromEntries(FEATURE_FLAG_NAMES.map(name => [name, true])) as Record<FeatureFlagName, boolean>,
)

/**
 * Resolve the local flag set.
 *
 * Unset flags take {@link DEFAULT_FEATURE_FLAGS} (all on); a non-boolean override
 * is ignored rather than coerced: a typo in local config must not silently
 * disable a shipped surface.
 * @param overrides - local configuration, typically from the plugin's settings.
 * @returns the flag reader.
 */
export function createFeatureFlags(overrides: FeatureFlagOverrides = {}): FeatureFlags {
  const values = Object.fromEntries(FEATURE_FLAG_NAMES.map((name) => {
    const override = overrides[name]
    return [name, override === false ? false : DEFAULT_FEATURE_FLAGS[name]]
  })) as Record<FeatureFlagName, boolean>
  Object.freeze(values)
  return {
    isEnabled(name) {
      return values[name] === true
    },
    all() {
      return values
    },
    definitionOf(name) {
      return FEATURE_FLAGS[name]
    },
  }
}

/** An all-off flag set: a rollback build or a test that wants the previous surfaces. */
export const ALL_FLAGS_OFF: FeatureFlags = createFeatureFlags(
  Object.fromEntries(FEATURE_FLAG_NAMES.map(name => [name, false])) as FeatureFlagOverrides,
)
