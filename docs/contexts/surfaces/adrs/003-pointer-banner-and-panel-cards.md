# ADR 003 — pointer seats, the current-chat panel as the answer surface

**Date:** 2026-12-29 · **Context(s):** Surfaces, Answering & Delivery

## Context

[ADR 002](002-turn-tail-raise-seat.md) made the Turn-tail seat a live raise card: one plugin-owned
item at a time, with a pager, answer control and receipt, and the tool row its replay/pointer. The
right panel was a digest of this chat and the cross-session total, with bands, a Review hand-off
and a History-here disclosure. So the transcript, panel and page all answered the same record; the
transcript carried a second copy of the delivery plan, wake confirmation and claim wording; and the
panel repeated the page's triage. The raise card was also the only way into the chat's items, and
it vanished with the Turn.

## Decision

1. **The Turn-tail seat is a one-line raise banner** with the raised count and Review: no item
   rows, pager, options or answer controls. The `open_items` tool row is a one-line pointer for a
   raise and a quiet summary otherwise. Card metadata records the tool action; `list`, `resolve`
   and `dismiss` results never become raises. The older payload still parses, scoped to its session
   and call.

2. **The current-chat panel is the in-session answer surface.** It lists this chat's Needs-you
   cards with title, detail, quote and answer controls, plus one "Waiting on the agent" line; a
   harness-owned ask is a hand-off card. It has no Review, History, global counts, register read or
   hello probe. Cards carry Answer/send, Dismiss, Snooze, Open in Open items and Open in new chat;
   a hand-off card carries only its hand-off action.

3. **The entry is always present.** The banner, tool row and a session-header action in
   `conversation.session.header.actions` open the current chat's panel at the item; without the
   right sidebar, the same pointer opens the session-scoped page. There is no guide entry and no
   auto-open.

4. **Open in new chat keeps the item as context.** It opens the item's workspace with an unsent
   draft quoting title, detail and options under a context-not-instructions preamble. Nothing is
   sent and the original item stays. The action is hidden when the workspace seam cannot start a
   session.

5. **One answer path, one wake rule.** Page and panel share one plan and settle controller. A
   running turn is steered without a warning; an idle or cold send asks for the explicit wake
   confirmation, naming the session and the turn it spends. The Host refuses an unconfirmed
   explicit send with `confirmation-required` before any write or session action; the surface
   repeats the wake step and retries with the same delivery id. The approval confirmation dialog is
   the explicit wake consent for an approval decision. A recorded outcome is terminal: no
   post-record send.

6. **A record is not a delivery.** A pure record appends no delivery attempt; the item is awaiting
   with its answered resolution carrying the delivery id and a pending acknowledgement, but it is
   not eligible for next-turn acknowledgement and the 24-hour window is its honest negative. An
   answer the model recorded from the session is eligible. The reply's delivery record is absent for
   a pure record.

## Why

- A transcript is for reading; a one-line pointer makes the raise visible without a form or a
  second copy of the page.
- One current-chat answer surface on the page's plan keeps wake rules and claim wording in one
  place, so the panel cannot disagree with the page.
- The shared plan plus the Host refusal closes the idle-session race without a silent save or a
  second click.
- A record is weaker than a delivery; keeping them distinct protects the claim vocabulary.

## Alternatives considered

- **Keep the raise card with its pager and controls.** Rejected: it duplicates the panel/page and
  carries a second delivery-plan copy in the transcript.
- **Put controls on the banner or tool row.** Rejected: a replay must not offer a second live
  control, and a one-line pointer stays stable.
- **Make the panel a second inbox.** Rejected: cross-session triage, Review and History belong to
  the page.
- **Keep a post-record "Send & resume now".** Rejected: it treats a record as a pending delivery
  and adds a write path after a terminal outcome.
- **Auto-open or add a guide entry.** Rejected: opening reflows the conversation; the header
  action is available without taking over the view.
- **Pre-send the new chat.** Rejected: an unsent draft keeps the user in control; sending would
  answer or raise without consent.

## Consequences

- ADR 002's live-answer half is superseded: the Turn-tail seat is a pointer, the tool row remains
  a durable pointer, and the panel answers. ADR 001's header-seat deferral is resolved for the
  session-header action; the session-row pip remains deferred.
- Stale metadata cannot produce a raise: non-raise actions contribute no rows and legacy rows need
  session and call scope. An old raise without a call id is dropped when its session does not
  match.
- The page's plan, wake and claim wording are shared, so changing them changes both surfaces and
  their tests.
- A browser pure record stays in Waiting on the agent until its window closes; model-recorded
  answers still receive next-turn acknowledgement.
- The page keeps its cross-session triage, Review, History and export.

## References

- [ADR 001 — no custom pending-interaction kind](001-no-custom-pending-interaction-kind.md)
- [ADR 002 — the raise card renders at turn tail, the tool row replays](002-turn-tail-raise-seat.md)
- [In-session surfaces](../specs/in-session-surfaces.md)
- [Inline answering](../../answering/specs/inline-answering.md)
- [Delivery and evidence](../../answering/specs/delivery-and-evidence.md)
- [Inbox page](../specs/inbox-page.md)
