/**
 * Delivery presentation shared by the panel row and the Resolved detail.
 *
 * One classification of a record's last delivery, with the honest claim per
 * track: only a client settle is proof the live card applied the answer, a Host
 * settle is "Recorded", a session-message settle is still "Waiting on the
 * agent", and a queue write is "Sent". This helper used to live in the legacy
 * page row module; it moved here so the legacy row can be deleted without the
 * panel or the Resolved detail changing their mapping.
 *
 * @module dsh-open-items/client/ui/delivery-view
 */
import type { OpenItemRecord } from '../../shared/schema'
import type { PageTranslate } from '../format'

/** Delivery presentation of one row. */
export interface DeliveryView {
  readonly text: string
  readonly tone: 'ok' | 'pending' | 'failed'
}

/** Failure-code copy key for a delivery failure. */
function failureKey(code: NonNullable<OpenItemRecord['deliveries'][number]['failure']>['code']) {
  return `failure.${code}` as const
}

/**
 * Delivery label of one record, when it has left the open list.
 * @param item - the durable record.
 * @param t - translator.
 * @returns the label and tone, or undefined for an untouched item.
 */
export function deliveryViewOf(item: OpenItemRecord, t: PageTranslate): DeliveryView | undefined {
  const last = item.deliveries.at(-1)
  if (last === undefined) return undefined
  switch (last.state) {
    case 'sending':
      return { text: t('delivery.sending'), tone: 'pending' }
    case 'settled':
      // Only a client settle is *proof* the live card applied the answer. The
      // Host records both an applied and a recorded host settle as `settled`,
      // so after a reload those two are indistinguishable: claim the weaker
      // fact, never "Applied" (Phase 0 D6 / claim matrix).
      if (last.track === 'client-settle') return { text: t('delivery.settled'), tone: 'ok' }
      if (last.track === 'session-message') return { text: t('delivery.recorded'), tone: 'pending' }
      return { text: t('delivery.waitingOnAgent'), tone: 'pending' }
    case 'queued':
    case 'delivered':
      // The Host's queue write is the evidenced accepted point: the session
      // will pick the answer up, so "Sent" is the claim it supports.
      return { text: t('delivery.delivered'), tone: 'ok' }
    case 'acknowledged':
      return { text: t('delivery.acknowledged'), tone: 'ok' }
    case 'failed':
      return {
        text: t('delivery.failed', { reason: t(failureKey(last.failure?.code ?? 'unknown-outcome')) }),
        tone: 'failed',
      }
  }
}
