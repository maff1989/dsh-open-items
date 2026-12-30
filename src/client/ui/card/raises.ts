/**
 * Which `open_items` results belong to one completed Turn, read from the live
 * Chat target rather than guessed from sequence numbers.
 *
 * The turn-tail seat hands the banner the owning Turn (`TurnLocation`) and the
 * Turn's closing sequence. Turn membership itself is owned by the Conversation
 * engine and exposed by the Chat snapshot's Location index
 * (`locations.getTurn(turn)`), which is the same index the host uses for every
 * Turn-scoped projection. The banner therefore:
 *
 * 1. asks the Location index for this Turn's Chat Node keys (never another
 *    Turn's, and never a neighbouring Turn's rows);
 * 2. narrows to root Tool nodes (`kind === 'tool-call'`) and walks their nested
 *    sub-calls with a small depth bound;
 * 3. keeps a settled `tool-result` whose wire name is `open_items` and whose
 *    `seq` is at or before the Turn's closing sequence — the same bound the
 *    shipped `schedule` turn-tail card applies to its Turn data;
 * 4. parses each result's recorded `meta` with the existing defensive reader,
 *    keeps only the rows that may render as raises (a recorded non-raise action
 *    contributes none; a legacy payload must match this Session and call), and
 *    merges the rows by item id (the newest raise snapshot wins per item).
 *
 * Why this is safe: step 1 is an engine-owned association, not a heuristic, so a
 * `seq <= bound` check can only *narrow* the Turn's own rows (a still-open Turn's
 * later settlements are excluded); it can never pull another Turn's raise in.
 * Reading `seq` alone is deliberately not used as the association.
 *
 * @module dsh-open-items/client/ui/card/raises
 */
import type { CardItemView } from './meta'
import { parseCardMeta, raiseRowsOf } from './meta'
import { OPEN_ITEMS_TOOL_NAME } from './slot-contracts'

/** Structural slice of the host's `TurnLocation` the raise banner reads. */
export interface RaiseTurnLike {
  /** Owning Turn number (the host's `TurnLocation.turn`). */
  readonly turn: number
  /** Turn closure, when the loaded window carries it. */
  readonly end?: { readonly seq: number } | undefined
}

/** Structural slice of one Chat node (`ChatConversationViewNode`). */
export interface RaiseChatNodeLike {
  /** Chat renderer kind; root Tool rows are `tool-call`. */
  readonly kind?: string
  /** Root Tool lifecycle payload (`ToolChatData`), unvalidated. */
  readonly data?: unknown
}

/** Structural slice of the Chat snapshot the raise banner reads. */
export interface RaiseChatSnapshotLike {
  /** Engine-owned Turn membership index. */
  readonly locations?: {
    getTurn(turn: number): readonly string[]
  } | undefined
  /** Live per-key Chat node reader. */
  readonly nodes?: {
    get(key: string): RaiseChatNodeLike | undefined
  } | undefined
}

/** One settled `open_items` result of the Turn. */
export interface RaiseCall {
  /** The raising tool call's id. */
  readonly callId: string
  /** Session-log sequence the result settled at. */
  readonly seq: number
  /** The recorded `tool/result.meta` payload (unvalidated). */
  readonly meta: unknown
}

/** Rows one Turn's raise calls produced. */
export interface RaisedItems {
  /** Distinct items, first-seen order, each at its newest raise snapshot. */
  readonly items: readonly CardItemView[]
  /** Items plus rows the tool reported but could not print. */
  readonly total: number
  /** Rows the tool reported but the pointer does not step through. */
  readonly hidden: number
}

/** Deepest nested sub-call walk (a PTC dispatch chain, not an arbitrary tree). */
const MAX_SUBCALL_DEPTH = 4

/** Empty read, identity-stable so a null selector result never re-renders. */
export const NO_RAISES: readonly RaiseCall[] = []

/** Whether an unknown value is a plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Read a non-blank string. */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

/**
 * The sequence a Turn's raise set may not exceed.
 *
 * The Turn's own recorded end is authoritative; a Turn without one (a window cut
 * on replay) falls back to the closing sequence the seat passed, and finally to
 * "no bound" rather than dropping every row.
 * @param turn - owning Turn.
 * @param seq - the owner's closing sequence.
 * @returns the inclusive upper bound.
 */
export function raiseBoundOf(turn: RaiseTurnLike | undefined, seq: number): number {
  const end = turn?.end?.seq
  if (typeof end === 'number' && Number.isFinite(end)) return end
  return typeof seq === 'number' && Number.isFinite(seq) ? seq : Number.POSITIVE_INFINITY
}

/**
 * The owning Turn number, when the seat supplied one.
 * @param turn - owning Turn (or nothing before the seat is bound).
 * @returns the Turn number, or undefined.
 */
export function raiseTurnOf(turn: RaiseTurnLike | undefined): number | undefined {
  return typeof turn?.turn === 'number' && Number.isFinite(turn.turn) ? turn.turn : undefined
}

/** Collect one Tool lifecycle's settled `open_items` results into `out`. */
function collectResults(
  value: unknown,
  bound: number,
  out: RaiseCall[],
  seen: Set<string>,
  depth: number,
): void {
  if (depth > MAX_SUBCALL_DEPTH || !isRecord(value)) return
  if (value['kind'] === 'tool-result') {
    const callId = textOf(value['callId'])
    const seq = value['seq']
    if (
      callId !== undefined
      && value['name'] === OPEN_ITEMS_TOOL_NAME
      && typeof seq === 'number'
      && Number.isFinite(seq)
      && seq <= bound
      && !seen.has(callId)
    ) {
      seen.add(callId)
      out.push({ callId, seq, meta: value['meta'] })
    }
  }
  const subCalls = value['subCalls']
  if (!Array.isArray(subCalls)) return
  for (const subCall of subCalls) collectResults(subCall, bound, out, seen, depth + 1)
}

/**
 * The `open_items` results one Turn settled, in settlement order.
 * @param snapshot - live Chat target slice (absent before the seat is bound).
 * @param turn - owning Turn number.
 * @param bound - inclusive sequence bound (see {@link raiseBoundOf}).
 * @returns the Turn's raise calls; empty when it raised none.
 */
export function raisesOfTurn(
  snapshot: RaiseChatSnapshotLike | undefined,
  turn: number,
  bound: number,
): readonly RaiseCall[] {
  const locations = snapshot?.locations
  const nodes = snapshot?.nodes
  if (locations === undefined || nodes === undefined) return NO_RAISES
  const calls: RaiseCall[] = []
  const seen = new Set<string>()
  for (const key of locations.getTurn(turn)) {
    const node = nodes.get(key)
    if (node === undefined || node.kind !== 'tool-call') continue
    const data = node.data
    collectResults(isRecord(data) ? data['root'] : undefined, bound, calls, seen, 0)
  }
  if (calls.length <= 1) return calls
  return calls.sort((left, right) => left.seq - right.seq)
}

/**
 * Whether two raise reads are the same (the Chat selector's equality guard).
 * @param left - previous read.
 * @param right - next read.
 * @returns true when nothing the banner renders changed.
 */
export function sameRaises(left: readonly RaiseCall[], right: readonly RaiseCall[]): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index]
    const b = right[index]
    if (a === undefined || b === undefined) return false
    if (a.callId !== b.callId || a.seq !== b.seq || a.meta !== b.meta) return false
  }
  return true
}

/**
 * Merge the rows of one Turn's raise calls.
 *
 * A later call in the same Turn can re-raise an item (with a newer version); the
 * row keeps its first position with its newest snapshot, so the pager is stable
 * while the CAS token the answer carries is the newest one. Only rows that may
 * render as raises survive: non-raise actions are dropped, and a legacy payload
 * must match the rendering Session and its call.
 * @param calls - the Turn's raise calls, in settlement order.
 * @param sessionId - the Session rendering the banner.
 * @returns the distinct rows plus the reported/hidden counts.
 */
export function raisedItemsOf(calls: readonly RaiseCall[], sessionId: string): RaisedItems {
  const order: string[] = []
  const latest = new Map<string, CardItemView>()
  let hidden = 0
  for (const call of calls) {
    const rows = raiseRowsOf(parseCardMeta(call.meta), { sessionId, callId: call.callId })
    hidden += rows.hidden
    for (const item of rows.items) {
      if (!latest.has(item.id)) order.push(item.id)
      latest.set(item.id, item)
    }
  }
  const items: CardItemView[] = []
  for (const id of order) {
    const item = latest.get(id)
    if (item !== undefined) items.push(item)
  }
  return { items, total: items.length + hidden, hidden }
}
