/**
 * Settings → Open items capture: the capture-consent page (Phase 7 H4).
 *
 * Three rows written as user questions. Each states what the preference changes,
 * its documented default and its current value in words; the extraction row
 * carries the "what leaves this machine" statement first-class and renders
 * "not configured by this deployment" when the Host says the deployment
 * configures no extraction model. A missing `extractionAvailable` (an old Host)
 * is not a claim either way: the row stays neutral instead of inventing a
 * configured or unconfigured state.
 *
 * Writes stay immediate compare-and-set (no Save button, no optimistic state):
 * the switch shows Host truth, only the changing row is disabled while its
 * write is in flight, and the row is named in saving, save-failed and conflict
 * copy through the controller's `savingField`. A failed read keeps the
 * last-known values on screen with a Retry control, and every mount re-reads
 * Host truth (mount is still the only read trigger — nothing reads at boot).
 *
 * @module dsh-open-items/client/ui/settings/SettingsPage
 */
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

import type { SettingsPatch } from '../../../shared/protocol'
import type { OpenItemsKey, OpenItemsNamespace } from '../../locales'
import type { SettingsController } from './controller'
import './slot-contracts'

/** What the composition root injects into the page. */
export interface SettingsPageInjected {
  /** The one shared settings controller. */
  readonly controller: SettingsController
}

/** Props the renderer assembles for this registration. */
export type SettingsPageProps = PropsRuntime<'settings.section'> & PropsLocale<OpenItemsNamespace> & InjectFace<SettingsPageInjected>

/** One preference row: the user question, its explanation, its documented default. */
interface Row {
  readonly field: keyof SettingsPatch
  readonly title: OpenItemsKey
  readonly desc: OpenItemsKey
  readonly defaultOn: boolean
  /** The egress statement, rendered first-class where the preference can send. */
  readonly egress?: OpenItemsKey
}

/** The three rows, in the order the section shows them. */
const ROWS: readonly Row[] = [
  { field: 'modelNudge', title: 'settings.modelNudge.title', desc: 'settings.modelNudge.desc', defaultOn: false },
  { field: 'proseCandidates', title: 'settings.proseCandidates.title', desc: 'settings.proseCandidates.desc', defaultOn: true },
  {
    field: 'llmExtraction',
    title: 'settings.llmExtraction.title',
    desc: 'settings.llmExtraction.desc',
    defaultOn: false,
    egress: 'settings.llmExtraction.egress',
  },
]

/**
 * The one-field patch a row's switch sends: one user change, one write.
 * @param field - the preference the row owns.
 * @param next - the value the switch asks for.
 * @returns the typed patch.
 */
function patchOf(field: keyof SettingsPatch, next: boolean): SettingsPatch {
  return field === 'modelNudge'
    ? { modelNudge: next }
    : field === 'proseCandidates' ? { proseCandidates: next } : { llmExtraction: next }
}

/**
 * Render the capture settings page.
 * @param props - the injected controller and localized copy.
 * @returns the settings section.
 */
export function SettingsPage({ controller, t }: SettingsPageProps): ReactNode {
  const state = useSyncExternalStore(controller.source.subscribe, controller.getSnapshot)
  useEffect(() => {
    controller.ensure()
  }, [controller])

  const settings = state.settings
  const loading = state.status === 'idle' || state.status === 'loading'
  // The row named by save/conflict copy; without an attempted field the page
  // title is the honest fallback (the UI always sends exactly one field).
  const attempted = state.savingField === undefined
    ? undefined
    : ROWS.find(row => row.field === state.savingField)
  const attemptedRow = t(attempted?.title ?? 'settings.page.title')

  return (
    <section className="dsh-oi-settings" aria-label={t('settings.page.title')}>
      <h2 className="dsh-oi-settings__title">{t('settings.page.title')}</h2>
      <p className="dsh-oi-settings__intro">{t('settings.page.intro')}</p>

      {loading && (
        <p className="dsh-oi-settings__status" role="status">{t('settings.loading')}</p>
      )}

      {state.loadFailed && (
        <p className="dsh-oi-settings__status dsh-oi-settings__status--error" role="alert">
          <span>
            {settings === undefined ? t('settings.loadFailed') : t('settings.loadFailed.stale')}
          </span>
          <Button size="sm" variant="outline" onClick={() => { controller.refresh() }}>
            {t('settings.retry')}
          </Button>
        </p>
      )}

      {state.saving && (
        <p className="dsh-oi-settings__status" role="status" aria-busy="true">
          {t('settings.saving', { row: attemptedRow })}
        </p>
      )}
      {state.saveFailed && (
        <p className="dsh-oi-settings__status dsh-oi-settings__status--error" role="alert">
          {t('settings.saveFailed', { row: attemptedRow })}
        </p>
      )}
      {state.conflicted && (
        <p className="dsh-oi-settings__status dsh-oi-settings__status--warn" role="status">
          {t('settings.conflict', { row: attemptedRow })}
        </p>
      )}

      {settings !== undefined && (
        <div className="dsh-oi-settings__group">
          {ROWS.map((row) => {
            const unavailable = row.field === 'llmExtraction' && state.extractionAvailable === false
            const checked = settings[row.field]
            const disabled = (state.saving && state.savingField === row.field) || (unavailable && !checked)
            const titleId = `dsh-oi-settings-${row.field}-title`
            const descId = `dsh-oi-settings-${row.field}-desc`
            const stateId = `dsh-oi-settings-${row.field}-state`
            const egressId = `dsh-oi-settings-${row.field}-egress`
            const unavailableId = `dsh-oi-settings-${row.field}-unavailable`
            const describedBy = [descId, stateId]
            if (row.egress !== undefined) describedBy.push(egressId)
            if (unavailable) describedBy.push(unavailableId)
            return (
              <div
                className="dsh-oi-settings__row"
                role="group"
                aria-labelledby={titleId}
                aria-describedby={describedBy.join(' ')}
                key={row.field}
              >
                <div className="dsh-oi-settings__rowText">
                  <div className="dsh-oi-settings__rowTitle" id={titleId}>{t(row.title)}</div>
                  <div className="dsh-oi-settings__rowDesc" id={descId}>{t(row.desc)}</div>
                  <div className="dsh-oi-settings__rowMeta" id={stateId}>
                    {t('settings.row.state', {
                      default: t(row.defaultOn ? 'settings.value.on' : 'settings.value.off'),
                      value: t(checked ? 'settings.value.on' : 'settings.value.off'),
                    })}
                  </div>
                  {row.egress !== undefined && (
                    <p className="dsh-oi-settings__egress" id={egressId}>{t(row.egress)}</p>
                  )}
                  {unavailable && (
                    <p className="dsh-oi-settings__hint" id={unavailableId}>
                      {t('settings.llmExtraction.unavailable')}
                    </p>
                  )}
                </div>
                <div className="dsh-oi-settings__control">
                  <Switch
                    checked={checked}
                    label={t(row.title)}
                    disabled={disabled}
                    {...(unavailable ? { title: t('settings.llmExtraction.unavailable') } : {})}
                    onChange={(next) => { void controller.update(patchOf(row.field, next)) }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
