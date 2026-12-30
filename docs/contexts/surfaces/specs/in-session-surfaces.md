# In-session surfaces — capability spec

**Context(s):** Surfaces · **Date:** 2026-11-15

> Intent spec. It states what the capability is for and what it must do; it does not describe
> files, functions or snippets. The code and the operator documents own the mechanics.

## Definitions

Canonical meanings are in [UBIQUITOUS_LANGUAGE.md](../../../UBIQUITOUS_LANGUAGE.md). Every term
this spec relies on:

- **Raise banner** — the one-line Turn-tail pointer. It shows a completed Turn's raised count and
  one Review action. It never renders item rows, a pager, options, a receipt or an answer control.
  It reads only the `open_items` results whose recorded action is `raise` and that belong to its
  Turn, and it hydrates no record.
- **Tool-row pointer / quiet summary** — the durable per-call transcript row for `open_items`. A
  raise result renders the same counted pointer the banner uses (its tool label, count and
  Review). A result for any other action, an error result or unreadable card metadata renders a
  quiet line from the recorded result material. It never renders item rows or answer controls.
- **Card metadata** — the bounded, versioned description of the result's items carried by the tool
  result. The current shape records the tool action, so `list`, `resolve` and `dismiss` results
  contribute no rows. The older shape has no action; its rows are kept only when they belong to
  the rendering session and, where a row names one, the rendering call. The metadata is what a
  pointer can count; it is not the truth.
- **Review / pointer action** — the one action a pointer offers. It opens the current chat's panel
  at the first raised item. When the right sidebar is unavailable, it opens the session-scoped page
  at the item and, when the item's containing section is known, on that section.
- **Session-header action** — the always-present, icon-only entry in the session header, labeled
  "Open items". It opens the current chat's panel, or its session-scoped page fallback. It has no
  count, no guide entry and no auto-open.
- **Current-chat panel** — the right-panel tab body for one chat. It renders this chat's Needs-you
  cards and one compact Waiting-on-the-agent line. It has no Review, History, global counts,
  search, filter row, register read or capability probe. Its session scope is structural: the
  sidebar hands it one session and it can list no other.
- **Panel card** — one Needs-you record in the panel: kind, waiting time, readable title, detail,
  quote when present, the answer control for a tool-raised item, and its secondary actions. A
  tool-raised answerable card carries Answer/send, Dismiss, Snooze, Open in Open items and Open in
  new chat. A harness-owned ask is a hand-off card with one action and no second answer control.
- **Needs you / Waiting on the agent (panel)** — Needs you uses the published predicate. Waiting on
  the agent is the `awaiting` state: the user has answered and the work has not yet shown it acted.
  Suggestions, snoozed records, FYI notes and resolved history are page surfaces, not panel rows.
- **Waiting-on-the-agent line** — one counted line in the panel. It is a count, not a list of rows
  and not a history disclosure.
- **Answer/send** — the card's primary action. It uses the same answer plan, answer state and
  settle controller as the page. A running turn is steered; an idle or cold session requires the
  explicit wake confirmation first. A recorded outcome is terminal.
- **Dismiss / Snooze** — the register actions on the card, using the same write seams as the page.
  The deferral control reads **Not now** in UI copy. A failure keeps the card with its reason and
  Retry; a success removes it and offers Undo.
- **Open in Open items** — a handoff to the page at the item's session and containing section.
- **Open in new chat** — a handoff that starts a new chat in the item's workspace with an unsent
  draft quoting the item as context. It never sends, and the original item stays in its chat. The
  action is absent when the workspace seam cannot start a session.
- **Handoff** — leaving the panel for the surface that owns the answer or the history. For a
  harness-owned ask, the panel's one action reveals the harness's own card when that seam exists,
  or opens the page's detail when it does not.
- **Deep link** — a navigation parameter naming an item. The panel scrolls the card into view and
  flashes it once per navigation; a repeat navigation acts again.
- **Tab visibility** — whether the panel's tab is on screen. A hidden panel must not read or poll;
  a visible one may.
- **Confirmed wake** — the user's explicit consent to resume an idle or cold session and spend a
  turn, given only after the surface has stated that cost. The page and the panel share one plan:
  a reply that would wake the session asks before the click, and the Host refuses an unconfirmed
  explicit send with `confirmation-required` before any write or session action. The surface
  repeats the same wake step and retries with the same delivery id. The approval confirmation
  dialog is the explicit wake consent for an approval decision.
- **Record** — an answer kept on the item with no delivery attempt. The item becomes awaiting with
  an answered resolution carrying the delivery id and a pending acknowledgement. It is not
  eligible for next-turn acknowledgement, so the 24-hour window is its honest negative. An answer
  the model records from the session is acknowledgement-eligible because the session produced it.
- **Claim** — the strongest true statement a surface may make about a reply: applied, sent,
  recorded, or not applied with its reason. A claim comes from the returned outcome, never from the
  click. A recorded outcome is never presented as applied or sent, and a later render states only
  what the record proves.
- **Conflict** — a compare-and-set mismatch: another writer changed the item after the card read
  it. The write is refused with a named conflict, the card re-reads the item, and the next attempt
  acts on the version actually shown.
- **Live ask / mirrored approval** — a harness question or approval pending in a session, whose
  answer surface is the harness's own card. In the panel it is hand-off-only.
- **Authored approval** — an approval declared through `open_items`, with no live request behind
  it. Its decision travels as a message after the approval confirmation dialog states the send
  cost; it is never recorded and never retroactive.
- **Candidate** — an inferred item of the candidate tier. In-session it is review-only: the panel
  does not list it and a pointer never counts it; the page's Review section owns it.
- **Refused write** — a browser or session the Host does not admit as a writer (for example a
  non-owner peer). The surface shows the named refusal and keeps the item; it never invents a
  successful outcome.
- **Reveal** — focusing the transcript card that belongs to an item. It is best effort: the card
  may be folded, windowed out or gone, and the surface never promises a scroll position.
- **Outdated control** — an item that has moved on since the card rendered. The card shows the
  moved state and no working answer control, rather than an optimistic answer.

## Constraints

- **The pointer seats never answer.** The raise banner and the tool-row pointer render at most one
  counted line and one Review action. They render no item title, detail, option, pager, receipt or
  answer control. Only a result whose recorded action is `raise` contributes rows; a `list`,
  `resolve` or `dismiss` result contributes none and no total. A legacy payload's rows are dropped
  unless their session and call match; a legacy total is never trusted.
- **The pointer seats make no resolution claim.** They hydrate no record and keep no live state.
  A replayed tool row renders the same pointer or quiet summary; the panel and the page are where
  the record is read.
- **The pointer seats never throw.** Unreadable, absent or older card metadata degrades to a quiet
  line with a clear note; an error result renders as an error line; nothing disappears silently.
- **The panel is session-scoped by construction.** Every read is narrowed to the session the
  sidebar handed it, and any row naming another session is dropped. It has no cross-session list,
  no Review, no History, no global counts, no search, no filter row and no never-answered
  placeholder. The page remains the cross-session triage surface.
- **The panel is current-chat only.** It shows Needs-you cards (structural, severity 1 or 2, open
  or stale) and one count of awaiting records. Suggestions, snoozed items, FYI notes and resolved
  history are not listed there.
- **One answer path is shared with the page.** A card uses the page's answer plan and settle
  controller: running steers; idle or cold asks for the explicit wake confirmation first; the Host
  refuses an unconfirmed explicit send with `confirmation-required` before any write; the surface
  repeats the wake step with the same delivery id. The approval confirmation dialog is the explicit
  wake consent for an approval decision. There is no post-record send action.
- **A record is not a delivery attempt.** A pure record appends no delivery attempt and carries no
  delivery evidence. It leaves the item awaiting with its answered resolution and pending
  acknowledgement, is not eligible for next-turn acknowledgement, and the 24-hour window is its
  honest negative. A model-recorded answer from the session is acknowledgement-eligible. A
  recorded outcome is terminal in the card: no send, resume or retry action follows it.
- **No second answer control for a live ask.** A harness-owned ask renders as a hand-off card with
  one action; the panel never offers Allow, Deny or an answer form for it. An authored approval is
  decided as a message; a mirrored approval only through its live card. An expired live ask is
  never answered from the panel: its card hands off to the page, where the row offers Approve &
  retry or reports waiting for a client
  ([approval parity](../../answering/specs/approval-parity.md),
  [inline answering](../../answering/specs/inline-answering.md)).
- **No silent loss.** A failed answer keeps the card with its named reason and Retry; a failed
  dismiss or snooze keeps the card with the reason and Retry. A conflict says the item changed
  elsewhere and re-reads it. A success removes the card and offers Undo where the Host returns it.
- **No false deletion of "no session title".** A missing title renders as an untitled label; the
  card and panel resolve it from the live session catalogue when they can.
- **The panel is cheap when closed.** No read and no poll while the tab is hidden; a read on the
  visible edge; focus and carrier-reset reads are gated on visibility; a write causes a re-read.
  An optional poll runs only while visible.
- **A restored panel is cold.** Identity and expanded state survive a reload; data does not. First
  paint is a skeleton, never a false "nothing open" empty state. A failed first read is an error
  with Retry, never an empty chat.
- **No auto-open and no guide entry.** The panel never opens itself; only the reader's activation
  of the banner, the tool row or the session-header action opens it. A raise does not reflow the
  conversation or steal focus.
- **Open in new chat never sends.** The draft quotes the item's title, detail and options under a
  context-not-instructions preamble in the item's workspace. The original item is unchanged. The
  action is hidden when the workspace seam cannot start a session.
- **Claims never merge.** Applied, sent, recorded and not-applied are distinct claims derived from
  the returned outcome; a later rendering states only what the durable record proves. Pending work
  is never presented as success. Answering elsewhere disarms another mounted surface for the same
  item version.
- **Behaviour and copy stay shared with the page.** The panel does not re-derive the answer
  matrix, the wake cost or claim wording; the shared plan and controller own them. Dismiss, snooze
  and undo use the same register seams as the page.
- **Accessibility and locale.** Pointer actions, the session-header action and panel cards are
  keyboard reachable; the icon-only header action has an accessible name and tooltip; async
  results are announced; focus is not stolen by a replayed pointer or an automatic refresh; all
  copy is locale-owned with complete dictionaries.
- **Determinism for non-deterministic presentation.** Relative labels and times come from one
  injected clock; the same durable record and navigation state render the same card, order and
  disabled reasons.

## Problem

The moment a decision is raised, the user is usually looking at the conversation that raised it —
and the message immediately scrolls away. Making the user leave for a cross-session page at that
moment is friction at exactly the point where the work is blocked. But a full answer card inside
the transcript is worse: it duplicates the panel and the page, carries a second copy of the
delivery rules, and turns reading back into acting.

There is a second, quieter problem: the transcript is durable and replayable, so a row rendered
from last week's log must not offer to answer something that was answered long ago — and a `list`
or `resolve` result must not look like a fresh raise. Meanwhile, while the user works inside one
conversation, they need the answer to a different question — *what does this chat still owe me?* —
without the page's cross-session triage filling the panel.

## Solution

Three session-scoped surfaces, each with a different job and no duplicated control.

The **raise banner** appears at the completed Turn's tail, beneath the closing prose and outside
the collapsible Tool group. It renders one counted line and Review for the turns that raised
something, and nothing otherwise. The **tool-row pointer** is the durable per-call seat: the same
counted pointer for a raise, a quiet summary for every other result. Both are pointers only.

The **current-chat panel** is the answer surface for this conversation. It lists this chat's
Needs-you cards with their context and answer controls, plus one Waiting-on-the-agent line,
through the same plan and controller as the page, and hands harness-owned asks back to the card
that owns them. One link leaves for the session-filtered page, which owns cross-session triage,
Review and History. The session-header action is the always-present way in for this chat.

When the model and the user race — the model resolving from the conversation while the user clicks
in a surface — compare-and-set decides, and the loser is told honestly what happened and which
answer won.

## User Stories

1. As a user reading a conversation, I want the raise to be visible without turning the transcript
   into a form, so that I can see that work is waiting and open the answer surface when I choose.
2. As a user returning to an old conversation, I want a replayed pointer to stay a pointer, so that
   the transcript never offers to answer something that was answered long ago.
3. As a user whose item was settled, sent, saved or changed elsewhere, I want each outcome stated
   for what it is, so that I do not believe a stale click took effect.
4. As a user working in one chat, I want this chat's cards and its waiting count, so that I can
   answer without leaving the conversation.
5. As a user, I want live approvals and questions answered where they were raised, so that two
   surfaces never race to answer the same request.
6. As a user, I want a failed write or a stale control explained, so that I never see a working
   control for something that cannot be answered.
7. As a user, I want the header entry always present and the panel never to open on its own, so that
   the conversation is not reflowed or interrupted.
8. As a user, I want to carry an item into a fresh chat as an unsent draft, so that I can ask about
   it without losing the original item.

## Acceptance Criteria

Per story, the scenarios that define done, written as behaviour, not code. One scenario = one
action; several assertions about that action are fine, a second action is a second scenario.

### Story 1 — a raise appears as a pointer

```
Given the agent calls open_items with action raise for 7 items while the user reads session "Mock
      query builder" and the tool result commits and the Turn completes
When  the transcript renders the Turn tail and the tool row
Then  the Turn-tail banner shows one line, "7 items raised", with a Review action
      it shows no item title, detail, option, pager or answer control
      the tool row shows the same counted pointer with its Open items label and Review
```

```
Given the banner's recorded raise reports 7 items but the payload prints only the first 5
When  the pointer renders
Then  the counted line still states 7 and no item row is printed
```

```
Given the raise banner or tool-row pointer in a chat whose right sidebar is unavailable
When  the user activates Review
Then  the session-scoped Open items page opens at the first raised item
      it lands on the section that can contain the item when that section is known
```

### Story 2 — a pointer never invents a raise

```
Given a list result carrying rows from another session and a reported total of 50
When  the transcript renders the tool row and the Turn tail
Then  the tool row shows a quiet summary of the recorded result and no count, item rows,
      Review action or answer control
      the Turn-tail banner renders nothing for that result
```

```
Given a resolve or dismiss result
When  the transcript renders it
Then  the tool row shows a quiet summary and the Turn-tail banner renders nothing
```

```
Given a legacy card payload whose rows are raises from this session and this call
When  the pointer renders
Then  it counts those rows and offers Review
```

```
Given a legacy card payload whose rows name another session or another call
When  the pointer renders
Then  it counts none of those rows and offers no Review action
```

```
Given an error result or unreadable card metadata
When  the tool row renders
Then  it shows a quiet line naming the recorded error or that the card cannot be shown
      nothing throws and the row stays in the transcript
```

### Story 3 — an always-present entry, no auto-open

```
Given a chat with 2 open items
When  the chat loads
Then  a session-header action labeled Open items is present with no count
      no panel opens, no guide entry appears and nothing takes focus
```

```
Given the session-header action, a Turn-tail banner or a tool-row pointer
When  the user activates it
Then  the current chat's Open items panel opens at the item
      when the right sidebar is unavailable, the session-scoped page opens at the item
```

```
Given the panel tab is closed or hidden
When  the user works in the chat
Then  the panel performs no read and no poll
```

```
Given the panel becomes visible after being restored cold
When  its read starts
Then  the first paint is a skeleton and then this chat's cards, never a false empty state
```

```
Given the panel is visible with loaded cards
When  the window regains focus, the carrier resets, the tab's Refresh runs, or a card's write
      succeeds
Then  the panel re-reads this chat's list
```

### Story 4 — this chat's cards

```
Given this chat has 2 structural items that need the user, 1 answered item awaiting the work,
      2 suggestions, 1 snoozed item and 4 resolved items, and another chat has open items
When  the user opens this chat's Open items panel
Then  the panel lists 2 Needs-you cards with readable title, detail, quote when present and
      answer controls
      the panel shows one compact "Waiting on the agent · 1" line
      no Review, History, global count, search, filter row or other chat's item appears
```

```
Given the panel's first read fails
When  the panel paints
Then  it names the failure and offers Retry, and never claims this chat has nothing open
```

```
Given the panel has no cards and no waiting answers and its read succeeded
When  the panel paints
Then  it shows the explained empty state for this chat
```

### Story 5 — answer from the panel through the shared plan

```
Given an answerable card for a tool-raised item whose session is idle
When  the user submits an answer
Then  the card asks for explicit confirmation naming the session and the turn the send spends
      no reply leaves until the user confirms
```

```
Given the user confirms the wake for that card
When  the card sends
Then  one reply leaves with the chosen payload, the item's compare-and-set version and one
      delivery id, carrying the confirmed wake
      the card states the returned sent outcome, never applied
```

```
Given the Host refuses an unconfirmed send with confirmation-required
When  the card receives the refusal
Then  no failure claim appears and the refusal made no write
      the same wake step appears and its retry reuses the refused attempt's delivery id
```

```
Given the session has a running turn
When  the user answers from the card
Then  the reply steers into the running turn with no wake confirmation
```

```
Given an authored approval whose confirmation dialog states the send may resume the session
When  the user confirms Allow once or Deny in that dialog
Then  the decision is sent with the wake confirmation and no second wake step appears
```

```
Given a reply returns recorded
When  the card renders the outcome
Then  it states the answer was saved and not sent, as the recorded claim
      no send, resume or retry action is offered for that answer
```

### Story 6 — card actions, including the unsent new chat

```
Given an answerable card
When  the user dismisses or snoozes it
Then  the card calls the shared register action with the item's version
      success removes the card and offers Undo; failure keeps the card with the reason and Retry
```

```
Given the workspace seam can start a session and the item names a workspace
When  the user activates Open in new chat
Then  a new chat opens in that workspace with an unsent draft quoting the preamble, title,
      detail and options
      nothing is sent and the original item stays in its chat
```

```
Given the workspace seam cannot start a session
When  the card renders
Then  no Open in new chat action is offered
```

```
Given an answerable card
When  the user activates Open in Open items
Then  the page opens on the item's session and containing section
```

### Story 7 — hand off live asks, never duplicate them

```
Given a harness-owned approval or question is among this chat's Needs-you records
When  the panel renders its card
Then  the card offers one hand-off action and no Allow, Deny, answer, dismiss, snooze or
      new-chat control
      the action reveals the harness's own card when that seam exists, otherwise opens the
      page's detail
```

```
Given another surface answered the item
When  the panel re-renders
Then  the card is disarmed and says it was answered elsewhere, and offers no answer control
```

### Story 8 — honesty, refusals and deep links

```
Given the panel is opened with a deep link to one item
When  its read lands
Then  the card scrolls into view and flashes once
      navigating to the same item again acts again
```

```
Given a card's answer fails with a named refusal
When  the outcome is shown
Then  the claim names the refusal reason and offers Retry only when that attempt is retryable
      the card is not removed
```

```
Given a card's item is stale or otherwise not answerable now
When  the card renders
Then  the answer control is disabled with the reason, never shown as a working control
```

## Design Decisions

- **Two pointer seats and one current-chat panel (2026-12-29).** The raise card with its pager,
  answer controls and receipt is superseded by the Turn-tail raise banner and the tool-row pointer;
  the current-chat panel is the answer surface, and the page keeps the cross-session view. The
  session-header action is the always-present entry. The decision and its alternatives are
  [ADR 003](../adrs/003-pointer-banner-and-panel-cards.md); the live-answer half of
  [ADR 002](../adrs/002-turn-tail-raise-seat.md) is superseded, and the tool-row pointer remains.
- **The pointer is a view of a recorded result, not of a live record.** It reads only its Turn's
  `open_items` results and only rows whose recorded action is `raise`. It hydrates nothing, so it
  cannot invent a resolution claim from a stale snapshot; every completed Turn in the loaded window
  costs nothing to render. A legacy payload is scoped to the rendering session and call.
- **The panel is not a smaller page.** It is handed one session and renders that session's
  Needs-you cards and one waiting count. It has no Review handoff, no History-here disclosure, no
  cross-session total, no search and no filter row; its footer is the one way to the session-scoped
  page. Its reads stay visibility-gated.
- **The answer path is the page's.** The panel uses the shared plan and settle controller rather
  than a second answer form or a transcript write path. A running turn is steered; an idle or cold
  session requires the explicit wake confirmation; a Host `confirmation-required` refusal restarts
  the wake step with the same delivery id. The approval confirmation dialog is the explicit wake
  consent for an approval decision, so no second wake step follows it.
- **There is no post-record send.** A recorded outcome is terminal. Starting a new chat is the
  product's way to carry an item forward; it does not re-send the saved answer.
- **A record is a weaker fact than a delivery.** A pure record has no delivery attempt, leaves the
  item awaiting with an answered resolution and a pending acknowledgement, and is not eligible for
  next-turn acknowledgement; the window is its honest negative. A model-recorded answer from the
  session is eligible. This keeps the recorded claim distinct from applied and sent.
- **Open in new chat is a draft, not a send.** It carries the item's title, detail and options into
  a fresh chat in the item's workspace under a context-not-instructions preamble. The original
  item remains where it was; no reply is recorded and no session receives a message.
- **The non-duplication rule is ownership, not preference.** A harness-owned ask is hand-off only,
  because the harness card owns the request; rendering a second Allow/Deny would put two controls
  against one grant (see [ADR 001](../adrs/001-no-custom-pending-interaction-kind.md)).
- **Missing evidence degrades to an explanation.** Legacy metadata, error results and a stale
  control get words, not disabled-looking controls that appear broken. The card also contains its
  own render failure so a bug cannot look like a vanished row.
- **Reveal is best effort, handoff is guaranteed.** The transcript belongs to the harness; the
  panel can focus a card when the anchor exists and otherwise falls back to the page's detail, and
  never promises a scroll it cannot deliver.
- **Claims come from observed evidence.** The card's outcome is the returned outcome; the shared
  answer signal disarms another mounted surface for a settled item version. Failures name their
  reason and keep the item.

### Deferred Decisions

- **A live delta channel for session-scoped surfaces** — the panel re-reads on visible edges,
  focus, reset and its own writes. *Seam:* the read model's revision; a delta channel would change
  the trigger, not what is rendered.
- **Panel evidence reveal and scroll-through to a windowed transcript card** — a supported reveal
  seam would let the panel focus more cards than the mounted anchor exposes. *Seam:* reveal already
  returns a value the caller can branch on, so adding a stronger seam does not change the handoff
  contract.
- **A transient in-session notice for a new item** — a notice shown when an item is raised in the
  visible session is a separate opt-in decision; the banner already states the raise. *Seam:* the
  card metadata is versioned and additive.
- **Approval-question batch answers in a panel card** — a card renders one choice per ask; a batch
  control is an answer-contract decision, not a card decision. *Seam:* the reply contract's payload
  vocabulary.
- **A truthful per-session count on the session row or session header** — the header action exists
  without a count; a count badge or session-row pip needs a truthful per-session signal and an
  additive seat. *Seam:* the read model already exposes per-session counts; the surface seat is
  the open part.
- **A workspace entry point** — a workspace context-menu entry or workspace-row badge is a
  doorway decision recorded in [../CONTEXT.md](../CONTEXT.md). *Seam:* the read model already
  accepts a workspace scope.

## Testing Strategy

- **Behavioural tests through the rendered pointer seats, the session-header registration and the
  panel.** Order: pointer counting and action filtering; legacy session/call scoping; quiet
  summaries and degraded results; header registration and its opener; open-panel versus page
  fallback; panel scope and content; card actions; shared answer plan, wake confirmation and
  refusal; record terminality; handoff; deep links; visibility-gated reads; answer signal.
- **A good test** gives one recorded tool result or one session read, performs one user action, and
  asserts the rendered words and the exact request (endpoint, version, delivery id) that left.
  Copy is asserted through locale keys, never by snapshotting markup.
- **Mock only system boundaries:** the host route, the harness's session catalogue and reveal
  seams, the workspace new-chat seam and the clock. The pointer filters, panel derivations and
  answer bookkeeping run for real.
- **Non-determinism control:** injected clock for labels, fixed delivery ids and fixed record
  versions in fixtures, and one fake transport whose responses are scripted per test, so a
  refusal, a lost response and an offline failure are reproducible rather than racy.
- **Invariants pinned by tests:** a pointer never renders item rows, a pager or an answer control;
  a non-raise action never contributes a count; a legacy row from another session or call never
  renders; the panel never reads while hidden and never lists another chat's row; a hand-off card
  never renders a second answer control; a recorded outcome never offers a send; a
  `confirmation-required` refusal never produces a failure claim.
- **Locale parity** for the pointer, panel and page dictionaries is asserted key-for-key.

## Out of Scope

- The page and its sections: [inbox-page.md](inbox-page.md); History and export:
  [resolved-register-and-export.md](resolved-register-and-export.md).
- The answer matrix, delivery tracks, evidence, wake rules and refusal semantics — published by
  Answering & Delivery; this surface renders the outcome and never chooses the track
  ([inline answering](../../answering/specs/inline-answering.md),
  [delivery and evidence](../../answering/specs/delivery-and-evidence.md)).
- The harness's own question and approval cards, the composer, and the session log: outside this
  context; no surface writes the session log.
- Approval parity rules (allow once, never retroactive): Answering & Delivery.
- The cross-session navigation and layout services: harness-owned shell.

## Open Questions

- **How should the panel present a single ask with several sub-questions?** The delivery contract
  can carry one answer batch; whether a card shows the batch or hands it off to the session is an
  answer UX decision that needs the reply-descriptor owner.
- **Should a hand-off card also offer Open in new chat?** The current card offers only its
  hand-off action, because the new chat would not own the live request the ask belongs to. The
  product owner may revisit if a use case appears.
- **Should the session-header action ever carry a count?** It deliberately has none; a truthful
  per-session count needs the same signal and seat the deferred indicator discussion names.
