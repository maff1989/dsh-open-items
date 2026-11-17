/**
 * The session facts both card surfaces read at render time.
 *
 * These are read from the framework standard props rather than from an
 * apply-time `ctx.get`: the access probe is the honest "may this Peer write?"
 * answer, and the catalogue is the lazy subagent check (a cold boot cannot skip
 * it). The inject face keeps fallback probes for a composition (or a component
 * test) without the standard seats: no catalogue means "not a subagent", no
 * access hook means "may write" — the Host still refuses anything it disagrees
 * with, and every refusal is rendered as an explanation rather than a dead
 * control.
 *
 * @module dsh-open-items/client/ui/card/session
 */
import type { OpenItemsCardStandardHooks, SessionCatalogue } from './slot-contracts'

/** An empty catalogue for a composition (or a test) without the session hook. */
const EMPTY_CATALOGUE: SessionCatalogue = { byId: {} }

/** Fallback selector for a composition without the session catalogue hook. */
function fallbackSessions<Selected>(selector: (state: SessionCatalogue) => Selected): Selected {
  return selector(EMPTY_CATALOGUE)
}

/** Fallback access probe: a composition without it may write. */
function allowAllAccess(): boolean {
  return true
}

/** The session facts one card render needs. */
export interface SessionScope {
  /** True when this Session is a subagent conversation. */
  readonly subagent: boolean
  /** True when this surface must not write (no prompt access, or refused). */
  readonly readOnly: boolean
}

/** Inputs the scope hook reads. */
export interface SessionScopeInput extends OpenItemsCardStandardHooks {
  /** Session the surface belongs to. */
  readonly sessionId: string
  /** Injected fallback subagent probe. */
  readonly isSubagent: () => boolean
  /** Injected fallback read-only probe. */
  readonly peerReadOnly: () => boolean
  /** True once a write was refused for lack of ownership. */
  readonly refused: boolean
}

/**
 * Read one session's subagent/read-only facts.
 * @param input - session id, standard hooks, injected probes and the refusal flag.
 * @returns the facts every item body switches on.
 */
export function useSessionScope(input: SessionScopeInput): SessionScope {
  // The live standard hook is typed by the session package; normalise to the
  // structural catalogue this surface reads.
  const byId = (input.useSessions ?? fallbackSessions)(state => state.byId) as
    Readonly<Record<string, { readonly origin?: string; readonly parentId?: string } | undefined>>
  const summary = byId[String(input.sessionId)]
  const subagent = input.isSubagent()
    || summary?.origin === 'subagent'
    || summary?.parentId !== undefined
  const canPrompt = (input.useAccess ?? allowAllAccess)('session/prompt')
  return {
    subagent,
    readOnly: input.refused || !canPrompt || input.peerReadOnly(),
  }
}
