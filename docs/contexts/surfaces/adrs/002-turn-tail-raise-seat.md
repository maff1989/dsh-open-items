# ADR 002 — the raise card renders at turn tail, the tool row replays

**Date:** 2026-11-16 · **Context(s):** Surfaces

> **Status (2026-12-29):** The live-answer half of this decision is superseded by
> [ADR 003](003-pointer-banner-and-panel-cards.md). The Turn-tail seat is now a one-line raise
> banner, the tool row remains the durable pointer, and the current-chat right panel is the
> in-session answer surface. This record is kept for the reasoning that placed the entry at the
> Turn tail.

## Context

Phase 5 moves the in-session answer moment to where the decision is fresh. The first design put the
only card at the `open_items` tool row. That seat has two problems:

1. **Visibility.** A tool row inside a Turn is part of the collapsible Tool group. A user reading the
   conversation sees the closing prose, not the tool detail, so the card that exists to answer the
   raise is hidden behind a disclosure at exactly the moment it matters.
2. **Duplication.** The panel and the page also answer plugin-owned records. A live card in the tool
   row plus the panel plus the page gives one record up to three visible answer surfaces; the first
   design's "no second answer surface" rule was written for harness-owned asks, but the practical
   result for the reader was still three places to act.

The host already ships a better seat: the session-scoped list slot `conversation.chat.turnTail`
renders contributions beneath a completed Turn's closing prose, outside the collapsible Tool group.
The host's own attention surfaces use it — `dsh-client-ui-action-cards`, `dsh-client-ui-schedule`
(whose task card documents "beneath the closing prose, outside the collapsible Tool group") and
`dsh-client-ui-deliverables`. Its owner props are the Turn number, the closing sequence and the file
opener, and the chat package exposes a `useChat` standard hook to session-scoped slots, so a
contribution can read the Turn's own tool results (including the durable `open_items` payload in
`meta`) without a second event stream or any write to the Session log.

## Decision

The **live raise card** renders at `conversation.chat.turnTail`: one compact card per Turn that
raised items, with a pager and one decision at a time, reading only the `open_items` results that
belong to that Turn. The **tool-row card** stays registered at `tool.call.toolview` as the durable
replay and pointer: a settled record renders its receipt, an open record renders a compact pointer,
and it never offers a second live answer control. The per-session panel remains a digest and hands
live harness-owned asks to their native cards.

Both seats read the same durable record and the same answer-state store. The raise card is a view of
the record hydrated by id/version; a settled record always wins over the raise snapshot.

## Why

- The moment of the ask is the moment of the decision. Putting the answer surface where the user is
  already reading costs nothing and removes the page trip at exactly the point the work is blocked.
- The host provides the seat, the ownership model and the Turn association; the plugin only adds a
  list contribution. That is the same composition pattern the host's own cards use, and it keeps the
  plugin out of the collapsed Tool group without inventing a pending-interaction kind (ADR 001 stays
  in force).
- Keeping the tool row as replay preserves the product's strongest in-session claim: a replayed
  transcript shows what was decided, not an offer to decide it again.
- One live answer surface per record at a time is enforceable by construction: the raise card is
  scoped to its Turn, the tool row is replay-only, and the panel/page share the answer signal.

## Alternatives considered

- **Keep the tool row as the only seat.** Rejected: the raise is invisible where the user reads, and
  the card competes with the panel/page for the same record.
- **Render the same live card at both seats.** Rejected: two controls over one record is the race the
  non-duplication rule exists to prevent; replay must be read-only.
- **A bespoke chat-node or composer seat.** Rejected: the harness owns those seats, a plugin
  contribution there would need to write the Session log or depend on private internals, and the
  turn-tail seat already expresses "after this Turn's closing prose".
- **A transient toast instead of a card.** Considered as a complement only: a toast can announce, but
  it cannot hold the options, the pager or the honest outcome; the card is the answer surface, the
  toast (if any) is the cue.

## Consequences

- The raise card's visibility depends on the host publishing `conversation.chat.turnTail`. The client
  detects the seat at composition time: absent, it falls back to the tool-row pointer plus the
  panel/page — never to a vanished raise. This is a capability of the host build, not a version
  guess.
- The Turn association is derived from the conversation snapshot the seat already provides; the card
  renders only results whose owning Turn matches the seat's Turn, so a raise from an older Turn
  cannot appear under a newer closing prose. A truncated window may hide an older raise in-session;
  the record remains in the page/panel (absence from the screen is not absence from the system).
- The tool-row component loses its answer form. Its tests change from "answers in place" to "replays
  and points", and the answer-in-place coverage moves to the raise card.
- A harness-owned ask is never answered from either seat; the card/panel point at the native card.
  ADR 001's language is amended to say "one canonical write path per plugin record; one owner per
  harness ask" rather than implying plugin records have no in-session answer surface.
- If a future host removes the turn-tail seat, this ADR is revisited with the fallback measured; the
  durable tool row and the page keep the product usable meanwhile.
