/**
 * Hand-off seam of the session panel for live harness asks.
 *
 * A live shipped ask belongs to the composer card in the chat. The panel must
 * not render a second Allow/Deny surface, so a hand-off card points at that
 * card: for a question it asks the shipped questions UI to reveal the card
 * (`ctx.get('userQuestionPanels')?.reveal(sessionId, callId)`, the same seam the
 * shipped tool row consumes); for an approval there is no reveal seam in this
 * build (approval cards are waterfall-owned), so the card degrades to the inbox
 * detail and its words say "Open in Open items". Both are best effort: a
 * `false`/absent answer is a value, never a throw.
 *
 * @module dsh-open-items/client/ui/panel/reveal
 */
import type { OpenItemRecord } from '../../../shared/schema'

/** Result of handing a live shipped ask back to its own surface. */
export type HandoffResult = 'revealed' | 'unavailable'

/** Minimal structural view of a Cordis context's optional-service lookup. */
interface ServiceLookup {
  get?: (name: string) => unknown
}

/** The shipped questions UI's reveal face (provider: ui-user-questions). */
interface QuestionPanels {
  reveal(sessionId: string, callId: string): boolean
}

/**
 * Read an optional service without making it a hard dependency.
 * @param candidate - the context (or any object) that may expose `get`.
 * @param name - service key.
 * @returns the service, or undefined when this composition does not mount it.
 */
export function optionalService<T>(candidate: unknown, name: string): T | undefined {
  const get = (candidate as ServiceLookup | undefined)?.get
  if (typeof get !== 'function') return undefined
  try {
    return (get as (key: string) => unknown).call(candidate, name) as T | undefined
  } catch {
    return undefined
  }
}

/**
 * Whether this composition can reveal a shipped question card.
 * @param context - client context, or a fake exposing `get`.
 * @returns true when the questions UI is mounted.
 */
export function canRevealShippedAsk(context: unknown): boolean {
  return optionalService<QuestionPanels>(context, 'userQuestionPanels') !== undefined
}

/**
 * Hand a live shipped ask back to the surface that owns its answer.
 * @param context - client context, or a fake exposing `get`.
 * @param item - the durable record.
 * @returns `revealed` when the shipped card was focused, `unavailable` when this
 *   build has no seam for that kind (the caller opens the inbox detail instead).
 */
export function handoffShippedAsk(context: unknown, item: OpenItemRecord): HandoffResult {
  const callId = item.source.callId
  if (callId === undefined || callId === '') return 'unavailable'
  const panels = optionalService<QuestionPanels>(context, 'userQuestionPanels')
  if (panels === undefined) return 'unavailable'
  try {
    return panels.reveal(item.source.sessionId, callId) === true ? 'revealed' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}
