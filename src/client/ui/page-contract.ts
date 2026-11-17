/**
 * The page's injection contract, shared by the page component and the
 * composition root that assembles its props.
 *
 * These types used to live in the legacy page module; with the legacy page
 * removed they are the neutral contract every page implementation and every
 * caller can name without importing a component. The injected face and the
 * slot props are byte-identical to the shipped contract.
 *
 * @module dsh-open-items/client/ui/page-contract
 */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

import type { OpenItemRecord } from '../../shared/schema'
import type { CandidateActions } from '../data/candidate-actions'
import type { AnswerSignalStore } from '../data/answer-signal'
import type { Diagnostics } from '../data/diagnostics'
import type { FeatureFlags } from '../data/flags'
import type { InboxState } from '../data/inbox-store'
import type { PageStore } from '../data/page-store'
import type { SettleController } from '../data/settle'
import type { SessionTitleResolver } from '../format'
import type { OpenItemsNamespace } from '../locales'
import type { OpenInboxOptions } from './handoff'
import type { RegisterUi } from './register/contract'

/** Outcome of one item-level write, with the Undo the page may offer. */
export interface ItemWriteResult {
  /** The written record (its new version is what a retry or undo acts on). */
  readonly item: OpenItemRecord
  /** Reverses the write; absent when the Host has no honest reversal. */
  readonly undo?: () => Promise<void>
}

/** Options of one snooze write. */
export interface SnoozeOptions {
  /**
   * The user asked to wake the item immediately. The Host has no unsnooze
   * endpoint, so this is expressed as a re-snooze to the soonest instant its
   * due-wake read accepts.
   */
  readonly wakeNow?: boolean
}

/** What the registration injects into the page. */
export interface InboxPageInjected {
  /** Bare observable exposed through the slot `hooks` compartment. */
  readonly hooks: { readonly snap: ObservableSnapshot<InboxState> }
  /** App-scoped page view state and its named actions. */
  readonly page: PageStore
  /** Force a Host re-read (the page's refresh control). */
  readonly refresh: () => void
  /**
   * App-scoped answer signal (H10). The page re-reads once whenever another
   * surface writes, and publishes the version its own answers wrote. Optional so
   * a composition or a component test without the signal still renders.
   */
  readonly answerSignal?: AnswerSignalStore
  /**
   * Local remediation flags (all on in the shipped composition; a local
   * local-only diagnostics ring. Optional so a component test renders without
   * them; later phases consume them as their surfaces land.
   */
  readonly flags?: FeatureFlags
  readonly diagnostics?: Diagnostics
  /** Mark the page as visited (the new-item dot clears once it is opened). */
  readonly onOpened?: () => void
  /**
   * The durable last-visit marker as it stood when the page mounted. Items first
   * observed at/after it are "new" for this visit; it is read here before
   * `onOpened` advances the durable marker.
   */
  readonly lastVisit?: () => number
  /** Append the next inbox page (cursor paging, OD-08). */
  readonly loadMore?: () => Promise<void>
  /** Navigation seam for "Open session"; absent in a catalog-less composition. */
  readonly openSession?: (sessionId: string) => void
  /**
   * Resolve a Session display title from the client catalogue. Absent (or
   * unanswered) leaves the item's own snapshot title, then the honest untitled
   * fallback — a missing title never claims the Session was deleted.
   */
  readonly sessionTitle?: SessionTitleResolver
  /** Cross-session/session-scoped navigation into this page (panel handoff). */
  readonly openInbox?: (options?: OpenInboxOptions) => void
  /**
   * Dismiss/snooze seams (the page owns the feedback and its Undo; the root owns
   * the route). A refused write rejects, so the row is never removed on failure.
   */
  readonly dismiss?: (item: OpenItemRecord) => Promise<ItemWriteResult>
  readonly snooze?: (item: OpenItemRecord, until: number, options?: SnoozeOptions) => Promise<ItemWriteResult>
  /**
   * Candidate lifecycle seams ("It's an item" / "Not an item"). Absent in a
   * composition without the promote/suppress endpoints; the row then explains
   * instead of rendering a dead control.
   */
  readonly candidates?: CandidateActions
  /** Fixed keyboard subset (OD-09). */
  readonly shortcuts?: {
    bind(hooks: {
      onShortcut(action: 'next' | 'previous' | 'select' | 'clear' | 'send' | 'snooze' | 'dismiss'): void
      isEnabled(): boolean
    }): () => void
    keys(): Record<'next' | 'previous' | 'select' | 'clear' | 'send' | 'snooze' | 'dismiss', readonly string[]>
  }
  /** Carrier reconnect seam for the Resolved tab's freshness. */
  readonly onConnectionReset?: (listener: () => void) => () => void
  /**
   * Answer seam: track 1 settles the shipped live card, track 2 asks the Host
   * to settle, and the delivery matrix carries everything else. Absent in a
   * composition with no delivery layer, which keeps every reply control
   * disabled instead of promising a write that cannot happen.
   */
  readonly settle?: SettleController
  /**
   * Additive seam of the Resolved tab: the register store, its detail and the
   * export dialog. Absent in a composition that predates the register (the
   * other three tabs still render; the Resolved tab says it is unavailable).
   */
  readonly registerUi?: RegisterUi
}

/** Props the renderer assembles for this registration. */
export type InboxPageProps =
  PropsRuntime<'main'>
  & PropsLocale<OpenItemsNamespace>
  & InjectFace<InboxPageInjected>
