## [0.1.0-rc.4] — 2026-12-29

**DSH 0.4.0-rc.2 compatibility release.** This version ships the in-session pointer
seats and current-chat panel, and moves the plugin to DSH 0.4.0-rc.2, Node.js
`^24.22.3 || >=26.13.1` and React 19. Both sections below are the release record;
`VERIFY.md` §12 carries the compatibility evidence.

### DSH 0.4.0-rc.2, Node 24.22.3 and React 19 compatibility

- **Runtime target.** `engines.dsh` is now `^0.4.0-rc.2` and `engines.node` is
  `^24.22.3 || >=26.13.1`. All 27 DSH peer and development pins are `0.4.0-rc.2`,
  Cordis and Schemastery move to `~4.3.0` / `~3.21.0`, and the browser half moves
  to React 19.
- **Workspace identity.** Current workspace records expose `id` and
  `defaultEnvironmentId` instead of `workspaceId` and `path`. The resolver reads
  the directory through the registry's `environments.mainDirectory()` and keeps
  the legacy record shape readable.
- **Subagent roll-up.** Side and rewind conversations are treated as their own
  roots rather than subagents. Subagent lineage falls back to the durable
  `parentSession` when the runtime exposes no ownership test, and the ownership
  test is still used when present.
- **Session status carrier.** The settle controller reads the associated
  `uiSession:sessionStatus` service key first and keeps the older
  `uiSession.sessionStatus` property fallback.
- **Tool host.** `open_items` declares `host: 'independent'`, so a Session on an
  execution host can still use the inbox.
- **Shortcut input.** Fixed-input observation ignores sequence resets and
  terminal-region keys.
- **Tooling.** Package checks validate the target engines and peer/development
  pins. The screenshot harness reads the current theme stylesheets, allows a host
  build without a separate vendor stylesheet, and resolves the primitives client
  source for real-component previews.
- **Known limitation.** The built-in Chat preset in `0.4.0-rc.2` does not include
  `open_items` in its tool allowlist. The page, panel, pointer seats and capture
  still work.
- **Unchanged contracts.** The wire protocol, storage domain format, record
  schema and fold/projection versions are unchanged.

### In-session pointer seats and the current-chat panel

- **Turn-tail raise banner.** The completed Turn's tail now shows one line — the raised count and
  **Review** — instead of an answer card. It reads only that Turn's `raise` results and carries no
  item rows, pager, options, receipt or answer controls.
- **Tool-row pointer.** The `open_items` tool row is the same counted pointer for a raise and a quiet
  summary for any other result. `list`, `resolve` and `dismiss` results never render item rows or a
  raise count. The older card payload still parses, scoped to its session and call.
- **Current-chat panel.** The right-panel tab now shows this chat's Needs-you cards with their
  title, detail, quote and answer controls, plus one compact Waiting-on-the-agent line. Harness-owned
  asks are hand-off cards. The panel has no Review, History, global counts, register read or hello
  probe; the page keeps the cross-session triage, Review and History.
- **Session-header entry.** An always-present icon-only **Open items** action opens the current
  chat's panel (or the session-scoped page when the right sidebar is unavailable). There is no guide
  entry and no auto-open.
- **Card actions.** Cards carry Answer/send, Dismiss, Snooze, Open in Open items and Open in new
  chat. Open in new chat starts a new chat in the item's workspace with an unsent draft quoting the
  item; nothing is sent and the original item stays in its chat.
- **Shared answer path and wake consent.** The page and the panel use one answer plan and settle
  controller. An idle or cold send asks for explicit wake confirmation, and the Host now refuses an
  unconfirmed explicit send with `confirmation-required` before any write; the surface repeats the
  wake step with the same delivery id. The approval confirmation dialog is the explicit wake consent
  for an approval decision. The page no longer offers a post-record "Send & resume now" action.
- **Record honesty.** A pure record appends no delivery attempt: the item is awaiting with its
  answered resolution and a pending acknowledgement, is not eligible for next-turn acknowledgement,
  and resolves through its 24-hour window. An answer the model recorded from the session is
  acknowledgement-eligible. A reply's delivery record is absent for a pure record.
- **Docs.** A new surfaces ADR records the pointer, panel and answer decision and supersedes the
  live-answer half of the earlier Turn-tail raise-seat ADR. The intent specs, architecture,
  vocabulary, operator docs and manual accessibility checklist describe the pointer seats, the
  current-chat panel and the record/acknowledgement rules.

## [0.1.0-rc.3] — 2026-11-16

**UX-remediation release.** Phases 0–8 of the UX remediation plan ship here (triage page, in-session
raise card and panel digest, Review/deferral, History and export, consent page). The four sections
below are the release record; `VERIFY.md` §11 carries the release-gate evidence.

### UX remediation — Phase 8: validation, docs and release (2026-11-16)

The final remediation phase: every automated release gate is green, the corpus matches shipped
behaviour, D9 is resolved, and the remaining human gates are listed as outstanding rather than
claimed.

#### Release gate (evidence in `VERIFY.md` §11)

- Typecheck clean · **101 test files / 1,607 passed**, 3 skipped · style-audit strict 0 ·
  a11y-audit static 0 · build OK with client **394.3 KiB / 400 KiB** and host 327.0 KiB · builds
  **byte-identical** across two runs · `package-check` OK (59 payload files, 29 pinned peers) ·
  `smoke` OK (0 session-log writes) · hermetic perf gate PASS · acceptance suites 14 passed ·
  `check-docs` **0 problems** (now part of the `verify` chain) · screenshot matrix **376/376**
  (348 state + 28 release-set 200 % zoom/RTL shots) with no errors, overflow or clipping.

#### Release fixes

- **Feature flags now ship default-on.** They had defaulted off, which would have shipped
  whole-population search/sort disabled; `ALL_FLAGS_OFF` remains for a rollback build and tests, and
  explicit local overrides can still turn a surface off. Flag removal remains scheduled for the next
  release.
- **Vocabulary finished:** the deferral action ships the ratified **"Not now"**; user copy uses
  **Suggestion(s)** instead of "candidate" and **History/Closed** instead of "register/resolved"
  (en+zh); the dead legacy copy keys were pruned.
- **RTL fixes the matrix found:** logical `padding-inline-end` on Settings rows, `text-align: start`
  on History rows, and a mirrored Review disclosure chevron.

#### Documentation and D9

- D9 resolved by **retiring** the missing design-packet references (12 broken links across six
  context maps, plus remaining prose mentions) and pointing each statement at its in-repo authority;
  `check-docs` passes with 0 problems.
- `README.md` usage/limitations, the context maps, 18 spec preambles, the ubiquitous language and the
  manual a11y checklist were reconciled against the shipped code; `docs/release.md` now documents the
  gate definitions the retired operator documents used to hold.

#### Not claimed / pending reviewer action

- **Usability study (V1) and assistive-technology pass (V2) are outstanding**: they need consenting
  participants and a human reviewer, so no usability threshold or screen-reader claim is made.
- **Dev-profile live GUI check was attempted but could not run here**: the isolated profile composed
  correctly and `--dump-config` confirmed the `open-items` row loads from this build, but this
  sandbox cannot retain a second server process/listening socket, and the running web profile is not
  touched. Reviewer commands are recorded in `VERIFY.md` §11.6.
- Version/tag left unchanged (`0.1.0-rc.2`, unreleased) for the owner to decide; rollback is a store
  with no migration plus reinstalling the previous release (or a flags-off build).

### UX remediation — Phase 7: History, export and settings (2026-11-16)

Phase 7 of the UX remediation plan: History became the honest two-half journal, export became a
preview of exactly what it writes, and Settings became three plain-language consent questions.

#### History

- User-facing surface is **History** everywhere (title, ARIA, errors, empty/selection copy); the word
  "register" remains internal and no user-visible string, ARIA label or export HTML uses it.
- The journal splits into **You decided** and **Closed automatically** with the in-flight band first
  and day groups inside each half. The honest header states records/archived/waiting, whether earlier
  records were pruned, transcript-text records and refresh time.
- **One filter model:** period (Today / 7 days / 30 days / All time / Archive), source (By you /
  Automatic / All), kind and search in one band with the session chip. The archive period reads real
  archive totals and labels rows "archived", never "resolved" and never "0 archived" beside rows. The
  default-window empty state names its window and offers all-time/archive; true empty exists only for
  All time; a failed refresh is a visible alert with Retry.
- Refresh preserves loaded pages and a still-present selection; page-level Refresh now refreshes
  History too. Reopen/Delete feedback is tab-level, "Take it back" explains its cost on a waiting row,
  and a raw detector/audit code is always shown beside its plain-language phrase.
- History's decision headline no longer repeats the closure: the source word states "closed
  automatically" and the headline states *why* ("session moved on", "goal changed", "expired before
  you reviewed it").

#### Export

- The dialog previews exactly the population it writes (preview and collector share the filter
  union); Export is disabled for an empty selection and states included/excluded archived rows and
  in-flight holds.
- "Include archived records" is a **real union** of active and archived matches for the same
  source/kind/session/search in every period (the archive period itself is archive-only). The fixed
  365-day claim is gone; "re-importable" is gone while no importer ships.
- One plain-language line per format (CSV one row per closure with limited fields; JSONL full records
  for tooling; HTML self-contained). Excerpts default **off** for CSV/HTML and are stated next to the
  summary; JSONL keeps its full-record purpose with an explicit excerpt choice.
- Determinism is stated exactly ("same records, options and export time"): byte-determinism kept,
  schema 2 adds a plain-language summary to every file, and the versioned header remains.

#### Settings

- Three plain-language consent questions with one-sentence what-it-does, **default** and **current
  value in words**, and a first-class **"What leaves this machine"** statement for model-assisted
  extraction (off → nothing; on → only the last assistant message of the turn that raised a
  suggestion — never prompts, files or the session name).
- The settings read now carries an additive optional `extractionAvailable` fact, so an unconfigured
  deployment shows "Not configured by this deployment" with the switch disabled — while a preference
  already on stays operable so consent can be withdrawn. An older Host renders neutrally with no
  configured/not-configured claim.
- Write feedback names the row ("Saving "…"", "Could not save "…"", "… changed elsewhere"); a failed
  refresh keeps the last values it read and offers Retry; the page re-reads on every mount and never
  reads at boot. Only the changing row is disabled; the controller guards one write in flight.
- The Settings nav entry is renamed **"Open items capture"**, and Review's empty state carries a plain
  pointer to it. There is no public client seam to open a Settings section programmatically (the host
  owns the shell), so the pointer is copy, never a dead button — recorded as a known limit.

#### Bundle and verification

- History/export shipped with **58 orphaned locale keys pruned** (after checking dynamically built key
  families) — client went 399.0 → 392.5 KiB; the settings wave ended at **394.9 KiB / 400 KiB**,
  host 327.0 KiB.
- Typecheck clean; 101 test files / **1,607 passed**, 3 skipped · style-audit strict 0 · a11y-audit
  static 0 findings · docs corpus at its 12 known D9 links.
- Screenshot harness gained real-component `history` (default/archive/empty), `export`
  (default/archive/empty) and `settings` (default/unavailable/failed) scenarios; the pre-existing
  component-level `history` seat was renamed `settled`; the matrix is now **348 shots**, green. The
  shots caught three real defects fixed before this commit: a wrapped filter bar orphaning Export on
  its own row, a clipped search placeholder, and automatic rows repeating "closed automatically" in
  both the source word and the headline.

#### Known limits

- No programmatic doorway from the plugin to a Settings section (host seam); the nav rename plus the
  Review pointer are the honest discoverability.
- Only the changing row is disabled while a write is in flight; a click on another row during that
  save is ignored by the controller guard (no queueing).
- The page-level Refresh → History integration is covered by the page's own test additions only
  partially; Phase 8's usability pass exercises the flow end to end.
- The archive retention window remains a deployment setting; History states what it can prove.
### UX remediation — Phase 6: review and deferral (2026-11-16)

Phase 6 of the UX remediation plan: the Review queue became cheap to clear, unreviewed suggestions
now expire with a visible record, and deferral became a promise with visible history.

#### Host — candidate decay

- New Host config `candidateDecayDays` (default **14**, `0` disables; documented in the bundle patch):
  a candidate-tier item in `open`/`stale` older than the window is closed by the Host's existing
  sweep (activation + the hourly sweep; never on a read) as an automatic resolution with the reason
  **expired — not reviewed**. The policy lives in the pure `src/host/candidate-decay.ts`; each pass is
  bounded (200 closures) and leaves the tail for the next sweep.
- The closure is an ordinary detector closure: a History record carries the reason, the bounded
  `hello.candidateExpiry` report counts it (per-process, absent at zero), and **no suppressor is
  written**, so a later raise or a user reopen can bring the row back. Structural items, tombstones
  and young candidates are untouched; the migration reason still applies where it is the truth.
- New `sweep()` report slice `candidateDecay { eligible, closed, deferred, durationMs }`.

#### Page — Review queue

- **Sibling collapse.** Suggestions from the same session, turn and detector set (2+ live members)
  render as one group with a chevron disclosure, count and the shared why-suggested; singles stay
  individual. Groups never form across sessions. Group actions: "It's an item" promotes the set in
  one re-read with per-member kind corrections; "Not an item" is acknowledgement-gated and applies
  per member (no batch-suppress seam exists). Results are always per item — a partial pass names how
  many stayed and which rows failed, and refused rows keep their own Retry. Expanded members keep
  their own quote/kind/actions but not the repeated generic provenance (the header states it once).
- **Automatic closures are visible.** Review states "N suggestions closed automatically — not
  reviewed" with a bounded "why they closed" disclosure (expired-before-review, superseded, limit,
  duplicate, and an honest generic for unknown codes) and a History doorway. It never appears when
  the Host has no report or nothing closed, and it is never counted as Needs you.
- **Deferral.** Snoozed rows keep their wake label; the Snoozed filter carries a count; wake-now now
  prefers the Host's explicit `mode:'wake'` when `canSnoozeWake` is advertised (the re-snooze fallback
  remains for an older half); change/Undo and the `S` horizons stay; and a row states its proven
  repeated-snooze count when its own history proves it (never invented).
- **Counters.** The page records `review.promoted`/`review.suppressed` and observed answer outcomes;
  the composition root keeps the deferral-write counters, so a decision is counted exactly once. All
  local-only.

#### Verification

- Typecheck clean; 101 test files / **1,560 passed**, 3 skipped (host decay, review grouping, decay
  notice, deferral and diagnostics covered) · style-audit strict 0 · a11y-audit static 0 findings ·
  build OK with the client at **381.3 KiB / 400 KiB** · docs corpus at its 12 known D9 links.
- Screenshot harness gained `page` Review variants (collapsed sibling group + individual suggestions
  + automatic-closure notice; expanded group), matrix now **240 shots**, green. The shots caught
  three real defects fixed before this commit: no disclosure affordance on the group header, the
  group's generic provenance repeated on every member, and the decay window falling into the generic
  reason sentence instead of "expired before review".

#### Known limits

- **Cross-session duplicate summarisation remains deferred.** Measured on the live store: 24 open
  candidates in 20 same-session groups; the five-ask turn collapses to one row, but the nine
  `Plan left unfinished` aggregates live in different sessions and therefore stay individual. All
  were ~2 days old at review, so the 14-day decay does not clear this backlog today — collapse and
  bulk review are the levers, decay is the safety net (and the spec deliberately keeps the aggregate
  emission rules unchanged).
- Group suppress performs one write per member (the candidate action seam has no batch suppress);
  group promote is batched.
- The Review empty state has no Settings doorway yet (the page injected face has no settings-nav
  seam); Phase 7 owns Settings discoverability.
- No live dev-profile dogfood of the "clear the backlog under 2 minutes" target yet; Phase 8 owns the
  usability measurement.
### UX remediation — Phase 5: in-session answer loop (2026-11-16)

Phase 5 of the UX remediation plan: the answer moment moved out of the collapsed Tool group, the
tool row became durable replay, and the per-session panel became a digest. The seat decision and
its alternatives are recorded in the new ADR 002; ADR 001 and surfaces invariant 7 are clarified so
"one live request, one answer surface" no longer implies a durable record has no in-session answer.

#### Raise card at the Turn tail

- A live **raise card** registers at the host's session-scoped `conversation.chat.turnTail` list
  seat, beneath a Completed Turn's closing prose and outside the collapsible Tool group. It reads
  that Turn's `open_items` results through the chat package's `useChat` standard hook (the Turn's own
  location plus the closing-sequence bound; seq is a narrowing bound, never the association), merges
  the raise payload with the hydrated durable record, and renders one decision at a time with a
  pager ("1 of N") and a receipt on completion.
- The **tool row** stays registered as the durable replay and pointer: a settled record renders its
  receipt, an open one a compact pointer, and it keeps live controls only when the host build does
  not publish the raise seat (probed at render), so two seats can never own a live control for one
  record.
- `answering.ts` is one shared write path for both seats: per-item delivery id, inline wake
  confirmation that alone produces `confirmedWake`, conflict re-read, failure + Retry, dismiss with
  Undo, and answer-signal publication on every accepted write. `raises.ts` holds the pure Turn
  association/merge, `ask.ts` classifies harness-owned asks, `session.ts` the subagent/read-only
  facts.
- **Harness-owned asks are pointers only.** A live approval/question/plan renders with one action:
  the question-panel reveal seam is tried first, then the transcript row is scrolled to and
  flashed, then the pointer falls back to the page's expired path — and the copy says the harness
  owns the request. The composition root now wires that reveal seam.

#### Panel digest

- The panel is now the session's digest: "N open in this chat · M open across all sessions" (local
  needs-you predicate; awaiting is its own band), Needs-you and **Waiting on the agent** bands, a
  **Review** hand-off row, a collapsed **History here** disclosure, and a footer that hands off to
  the page **carrying the session scope**. The All/Needs-you/Waiting pill row and the header overflow
  menu are removed; there is no search.
- Rows use the shared queue row (urgency mark **and** words, title, kind, age) with honest delivery
  labels from observed evidence — a recorded or unknown answer reads saved/waiting, never applied —
  and an answered-elsewhere record disarms. Plugin-owned items answer inline through the shared write
  path; live harness asks render as pointers. History rows stay read-only (their own compact row, not
  the live queue row). Reads are visibility-gated; one live region; StatePanel states.
- No transient raise toast was added: the raise card is the in-conversation signal, so there is no
  second claim and no focus change.

#### Verification

- Typecheck clean; 101 test files / **1,527 passed**, 3 skipped · style-audit strict 0 · a11y-audit
  static 0 findings · build OK with the client at **363.9 KiB / 400 KiB** · docs corpus at its 12
  known D9 links.
- The screenshot harness gained real-component `card` (pager/second/receipt) and `panel`
  (default/empty/offline) scenarios; the matrix is now **216 shots** and green. The scenarios caught
  three real panel defects that were fixed before this commit: a cold-offline counts skeleton
  alongside the error state, a footer CTA that wrapped out of its button at the 296px seat, and an
  age chip that lost its separation from the why-word at narrow widths.

#### Known limits

- No SnoozeMenu in the panel: the panel store has no deferral write path; Phase 6 owns deferral.
- The harness-ask reveal seam is best-effort; where no seam exists the pointer opens the page.
- No live dev-profile install/visual pass yet (Phase 8); the scenario harness and suites are the
  visual gate for now.
### UX remediation — Phase 4: page triage (2026-11-16)

Phase 4 of the UX remediation plan: the global page is now a flat, urgency-first triage queue built
from the Phase 3 components, and the legacy page it replaces is removed. No other surface changed.

#### The new page

- **Flat urgency-first default.** Needs you opens as one queue — blocking first, then severity, then
  longest waiting — with a row stating why it is where it is. Session and Workspace grouping are
  optional views; the explicit sort (urgency / longest waiting / newest) still overrides. The
  grouping axis defaults to none (2026-11-16 D1).
- **Three sections that match the work.** Needs you / Review / History, with **Snoozed** as a focused
  filter inside Needs you and the archived lens beside History; FYI stays a collapsed group outside
  the counts. Review follows the same flat/grouped choice rather than silently keeping session
  grouping under a "None" label.
- **One filter band.** Search (scope stated; whole-population wording only when the Host advertises
  and the local `search.sort` flag is on), filters, grouping and sort live above the list; a
  "showing X of Y — filtered by …" line appears whenever the list is narrowed.
- **One closing action after a decision.** A successful answer/dismiss/snooze selects, focuses and
  scrolls the next row in the current order; the outcome is stated once; a failed write keeps the
  row, selection and focus with the reason and Retry; the form disarms after success; pending intent
  is distinct from success.
- **Bulk triage on Needs you** — selection (hover/focus checkbox), select visible/all, batch
  dismiss/snooze through the injected seams with per-item outcomes, one aggregated Undo, atomic
  count announcement. The client transport has no batch method yet, so this is sequential per-item
  writes rather than the Host's batch endpoint.
- **States, place, keyboard.** Loading/section-loading/refreshing/offline/error/skew/empty/
  filtered-empty/paging states through `StatePanel`; page state (section, filters, sort, grouping,
  selection, scroll) restored across leaving for a session; the Phase 0 keyboard map with the shortcut
  sheet; one live region; outcome announcements.
- **History** keeps the register view (Phase 7 renames/splits it); new v2 wording replaces legacy
  "Show in Resolved" and "nav pill" copy.

#### Removal and framework

- The legacy page (`page.tsx`, `row.tsx`, `detail.tsx`, `page-router.tsx`) and its four suites are
  removed; the page's injected face and slot props now live in a neutral `page-contract.ts`, and the
  one shared helper (`deliveryViewOf`) moved to `delivery-view.ts` for the panel and register.
- The `page.v2` local flag retired with its fallback (the triage page is the only page); 59 dead
  legacy page/row/detail CSS rules removed from the plugin stylesheet. Locale keys used only by the
  old page remain temporarily (Phase 7 cleanup).
- The screenshot harness gains a `page` scenario (default flat, `grouped`, `empty` variants) that
  renders the real page over a fixture snapshot and page store: 36 page shots in a **144-shot**
  matrix, all green with no overflow warnings after fixes (the scenario caught a real bulk-checkbox
  label bug that crushed the list column, now fixed).

#### Verification

- Typecheck clean; 98 test files / **1,478 passed**, 3 skipped · style-audit strict 0 · a11y-audit
  static 0 findings · build OK with the client under budget at **357.0 KiB / 400 KiB** (was 420.6
  once both pages were briefly bundled) · docs corpus at its 12 known D9 links · full screenshot
  matrix 144/144.

#### Known limits

- The candidate projection suite was deleted with the legacy modules; Phase 3 `ReviewRow` tests keep
  the row anatomy covered and Phase 6 owns the deeper review-queue coverage.
- Medium/narrow inline detail in the History register tab is inert under the new page (pre-existing);
  Phase 7 owns the History layout.
- No live dev-profile pass yet; the screenshot harness and suite are the visual gate until Phase 8.

### UX remediation — Phase 3: shared UI foundations (2026-11-16)

Phase 3 of the UX remediation plan: one render-only component set, style layer, copy bindings and
verification harness for every idea the page, card and panel share. No surface is migrated to the
components yet (the composition root keeps the Phase 1/2 paths behind local flags), so the shipped
bundle behaves exactly as before.

#### Components (`src/client/ui/components/`)

- `QueueRow` (scan projection: mark **and** words for blocking/urgency, two-line title, one
  age/status chip, `aria-expanded`/`aria-controls`), `GroupHeader` (real disclosure with counts and
  the session hand-off), `QueueHeader`, `FilterBar`, `ReviewRow` (quote/why-suggested/kind picker/
  promote-suppress), `ItemDetail`, `AnswerForm` (one submit path, one pending state, inline wake
  confirmation; only the explicit confirm produces `confirmedWake`), `SnoozeMenu`, `OutcomeNotice`
  (one claim per action, status vs alert), `StatePanel` (loading/empty/filtered/offline/error/skew
  with a read-failed guard), `BulkBar` (atomic count), `ShortcutSheet`.
- Two token-only stylesheet modules exported as strings (`queue-styles.ts`, `detail-styles.ts`);
  narrow-width behaviour: the action slot wraps under the row body instead of squeezing it, and a
  group header gives up its button label/activity time before it can overflow the viewport.
- Foundations: deterministic fixture catalogue (every record shape + a 15-row/6-session queue set),
  focus helpers (neighbour, restore, never on replay), the Phase 0 keyboard map with
  typing/IME/consumed/repeat/modal guards and platform keycaps, and one polite/assertive
  announcement channel.

#### Verification

- `scripts/ui-shots.mjs` — preview + screenshot harness: esbuild bundles a React preview that renders
  the **real** components with the host's real theme tokens and primitive CSS, drives headless
  Chromium over CDP, and writes the scenario × width × theme matrix (7 scenarios, 108 screenshots,
  light/dark, RTL for queue and detail). Fails on page/console errors, missing/zero-size shots and
  names horizontal-overflow culprits.
- `scripts/a11y-audit.mjs` gains disclosure/radio-group/outcome-live-region rules; `docs/a11y.md`
  gains a dated Phase 3 manual checklist. The extended audit also caught a pre-existing legacy card
  disclosure missing `aria-controls`, now fixed (the answer region stays in the DOM, hidden while
  collapsed).
- Typecheck clean; 102 test files / **1,572 passed**, 3 skipped (134 component tests); style-audit
  strict 0; a11y-audit static 0 findings; build OK (client 310.5 KiB / 400 KiB).

#### Known limits

- The preview harness models the page frame/insets rather than mounting the DSH shell; menu/dialog
  overlay geometry and fixtures are modelled. Container geometry for the future page column belongs
  to Phase 4.
- New copy keys still needed by later phases (standalone "Filters" label, Normal/FYI severity words,
  bulk-bar labels) are recorded in the phase notes rather than added inline.

### UX remediation — Phase 2: contracts and data foundations (2026-11-16)

Phase 2 of the UX remediation plan: the wire, store and client data layer can now express the
target UX, behind local flags that are all off. No visible surface behaviour changes until Phase 3/4
consume the primitives.

#### Wire contract (additive, optional, protocol version unchanged)

- `InboxQuery.text` — whole-population search over title, body, session title, workspace title and
  quoted evidence, applied **before** sort and paging; counts unaffected. The legacy `search` field
  keeps its documented meaning.
- `InboxQuery.sort` — `urgency` / `oldest` / `newest`, each a documented total order ending in item
  id; the register's `urgency`/`newest` are its shipped newest-settlement order.
- `SnoozeRequest.mode` — `'set'` (default; `until` required) or `'wake'` (returns the item to open
  immediately; idempotent for a live item; stale token = conflict; `until` ignored).
- `batch` endpoint — bounded to 50 operations, positional per-item outcomes (`written` + item /
  `conflict` / `failed` + code/message); a malformed or over-cap request is a top-level
  `bad-request`, per-item failures never abort the batch and no aggregate success claim exists.
- `hello.candidateExpiry` — a bounded, in-memory "since this Host started" report of suggestions the
  Host closed without the user asking (count, last time, reason buckets; absent when nothing closed).
- Five capability flags — `canSearch`, `canSort`, `canSnoozeWake`, `canBatch`, `hasExpiryReport`.
  `PROTOCOL_VERSION` deliberately stays 1: every addition is optional with a shipped default, which
  the durability ADR's bump rule exempts.

#### Client data foundations (no surface consumes them yet)

- One app-scoped answer-state store (version/state per record, pending attempts, last observed
  outcome, answered-elsewhere) replacing the Phase 1 signal behind the same compatibility alias.
- Pure queue derivations: urgency-first order with reasons, grouping projection and count
  invariant, showing-X-of-Y facts, candidate sibling grouping, new-since helpers.
- One handoff contract; one copy-contract module mapping the ratified vocabulary/claims/actions/
  states to locale keys; local-only feature flags (all off, each with its flip/removal phase and
  checklist); a bounded local diagnostics ring.
- The list read sends `text`/`sort` only when the local flag is on **and** the Host advertises the
  capability; otherwise the shipped request is unchanged and search stays loaded-page-only.

#### Verification

- Typecheck; 92 test files / 1,438 tests passed, 3 skipped (68 new tests across host, contract and
  client data); style/a11y audit strict green; build OK (host 319.6 KiB, client 310.5 KiB / 400 KiB).

#### Known limits

- The expiry report is per-Host-process by design; a durable report would need a store `meta` row and
  a contract change.
- Flags are off, so the shipped UI still uses the Phase 1 read and search behaviour until Phase 4.

### UX remediation — Phase 1: correctness hotfixes (2026-11-16)

Phase 1 of the UX remediation plan: stop the product claiming, showing or doing something it cannot
back up, before the surface redesign. No layout redesign; behaviour, honesty, focus and copy only.
The affected specs were amended with the change (answering, in-session surfaces, inbox page,
resolved register).

#### In-session card and panel

- **Dismiss is the dismiss action.** The card's Dismiss no longer travels as a reply payload (the
  reply route always refuses one); it calls the Host's dismiss action, shows a dismissed receipt and
  offers Undo through the app-scoped toast. When a composition has no dismiss route the control is
  omitted rather than rendered broken.
- **Wake honesty.** Card and panel warn before a send that would resume an idle session and send
  `confirmedWake` only after the explicit confirmation; the Host's "saved, not sent" note is rendered
  instead of discarded; a recorded or unknown outcome is never labelled "Applied".
- **Replay never steals focus.** A text editor mounts only after the reader asks for it, so reopening
  an old conversation no longer moves focus/scroll into a card.
- **Panel labels come from observed outcomes**: client-settle applied → "Applied"; session-message
  settled → "Saved — not sent"; settled without an observed outcome → "Waiting on the agent";
  queued/delivered → "Sent"; failures keep their named reason.

#### Page, rows and register

- **A failed dismiss/snooze keeps the row.** The row, selection and focus stay; the named reason with
  Retry replaces the success toast. Only a resolved write advances the list.
- **Auto-advance and focus follow the selection** after an answer; the acted-on row's outcome is
  stated once (row/detail state + one toast), and the form disarms after success so a double click
  cannot re-answer.
- **Snooze states its return**: snoozed rows show "wakes in …", the Snoozed scope carries a count,
  `S` opens the horizons, and change / wake-now are available (wake-now is expressed as a re-snooze
  to the next instant until the Host publishes an unsnooze endpoint). Snooze and dismiss both offer
  Undo.
- **Stale items are no longer a dead end.** The page explains that the item has gone quiet and offers
  the session hand-off (in-place answering waits for Host route support; see Known limits).
- **Delete forever is wired in every layout**, its success/failure notice survives the record
  leaving the detail, and Reopen/Delete select the neighbouring History row.
- **Cross-surface invalidation.** One app-scoped answer signal marks the version a write acted on;
  a card or panel holding that record renders "Answered elsewhere — this item changed." with no
  answer controls, and the page re-reads once per external write. It carries no delivery claim.
- **Search honesty.** The filtered-empty copy states that search covers the loaded items; the dead
  "search all sections" affordance is gone.

#### Accessibility and copy

- Rows expose `aria-expanded`/`aria-controls`; the medium inline detail has an explicit close
  control; filter-menu accessible names carry the current value; the bulk bar is sticky and
  announces atomically; routine outcomes use `role=status`, failures `role=alert`; offline disables
  answer controls with a visible reason; the shortcut hint is platform-aware and lists S/D.
- Copy corrections: unnatural "waiting … ago" phrasing, the five-sentence candidates empty state,
  duplicate outcome notices, and dead strings.

#### Verification

- `typecheck`, 86 test files / 1,352 tests, `style-audit --strict` (one pre-existing justified
  deviation), `a11y-audit --strict` (0 findings), build (client bundle 299.9 KiB / 400 KiB).
- New negative-first coverage: no recorded-as-applied, no reply-route dismiss, failed write keeps
  the row, no live control for a settled record, replay mounts no focused editor, wake confirmation
  is explicit.

#### Known limits (tracked for later phases)

- In-place answering of `stale` items needs the Host reply guard relaxed (Phase 2); until then the
  page offers the explanation + session hand-off.
- Wake-now has no dedicated unsnooze endpoint yet (Phase 2); it re-snoozes to the soonest instant.
- The card derives the wake warning from the record's `reply.requiresConfirm` until the shared plan
  seam lands (Phases 2/5).

### Prose-candidate remediation — additive per-item detection (2026-11-14)

Implements the approved remediation in
[`../research/prose-audit/IMPLEMENTATION-CONTRACT.md`](../research/prose-audit/IMPLEMENTATION-CONTRACT.md):
the shipped strict gate captured **one** item from a five-decision turn (four
lost, the fifth mis-kinded as a question). Same unreleased `0.1.0-rc.2` build;
**not live until the app restarts** (fold/projection replay 2 → 3 and the
one-time legacy migration). Evidence structure and pending measured values:
[`VERIFY.md`](VERIFY.md) §10.

#### Host — detection

- **Additive extraction.** A trailing-ask **section mode** (the last anchored
  heading among the trailing 80 non-empty lines — `decisions/questions/asks/
  open questions/your call/confirmations/sign-off`) turns each ask-like
  top-level list item into its own candidate, bounded to **5 per turn**
  (`truncated` counts the rest), layered over the shipped strict single-ask
  **fallback** (≥40 chars + marker in the last 300; marker list unchanged —
  except a bare `confirm`/`approve` now needs its own sentence to be a question
  or imperative, removing the measured "confirm guard" false positive at 0
  corpus recall loss).
  Fenced blocks and nested sub-bullets never become items; full-width `？`
  counts as a question mark.
- **The final-message state is raw.** The fold keeps the newline-preserving
  4000-char final-text tail (`tailBoundLines`) instead of a flattened 1200-char
  line, so list structure survives; old checkpoints still parse (newline-less
  text finds no section and falls back).
- **Semantic kinds.** `decision` when alternatives are presented or the section
  is decisions-like; `question` for information requests and go-ahead/permission
  asks (unless alternatives are named); the prose gate never emits `approval` in
  phase 1. The old `?`-in-tail rule is gone.
- **Markdown-clean per-item evidence.** Titles (`"<label> — <first sentence>"`,
  ≤120) and quotes (verbatim item, ≤300) strip bullets/emphasis/backticks/links;
  the body names the item ("Decision 3 of 5 from the turn that ended"); explicit
  labelled alternatives become reply `options` (`controls: ['option','text']`),
  and a yes/no option is never fabricated.
- **Per-item identity.** `prose:t<turn>:<12-hex sha256(markdown-clean quote + label)>`
  with `~2`/`~3` duplicate suffixes: stable across replay/restart/baseline, new
  per turn, no kind or position in the id.
- **Batch-aware bounds.** `maxItemsPerTurn: 5`, `maxOpenProse: 8` per session
  (replacing `cap: 2`); after a batch opens, the oldest rows *outside* that batch
  are superseded (`prose-gate:superseded-by-cap`), so a turn never
  self-supersedes. Text bound 4000; `minChars`/`tailChars`/`quoteChars` stay.
- **Lifecycle fixes.** `proseCandidates: false` gates raises only (closures
  always pass); the structural-turn marker uses `event.data.turn` on `turn/end`;
  a log that ends inside a turn still finalizes that turn's asks.
- **Extraction seam.** One bounded one-shot call per emitted prose item (never a
  closure), keyed to that draft's turn; the prompt's kind rules now state the
  §2.1 taxonomy. Extraction is still **off by default** and was not exercised
  against a live provider.

#### Host — persistence / API

- **`promote` correction patch.** `promote(itemId, expectedVersion, { kind?,
  title?, body?, quote?, options? })` applies in one CAS write: rekeys the
  dedupe key and any exact-key suppressor when `kind` changes, recomputes the
  structural `reply` from `(kind, options)`, appends `promoted` history (+
  `reclassified` when the kind changed), keeps occurrence/version, and resets
  tier/severity/blocking as before.
- **One-time legacy migration** at activation, before the capture mount: open
  legacy prose candidates (`prose:<16 hex>`) retire `detected-closed` with
  `prose-gate:superseded-by-scope-change`; legacy prose suppressors expand to
  both kind families under the session-scoped prefix; promoted structural rows
  are preserved; idempotent, counted and logged, never fails activation.
- **Reconciliation** after each backfill pass closes a candidate that duplicates
  a promoted structural row from the same session+turn **and the same ask
  identity** (normalised title/quote, so a partially confirmed multi-item turn
  keeps its unconfirmed siblings live, `prose-gate:duplicate-of-promoted`).
- **Versions 2 → 3 together**: `OPEN_ITEMS_FOLD_VERSION` and
  `OPEN_ITEMS_PROJECTION_VERSION`; `STORE_SCHEMA_VERSION` deliberately stays 3
  (no new required record field, no domain migration).
- **Tool/nudge copy** restates the §2.1 kind taxonomy and "one item per real
  decision, at most 5 in a turn"; `modelNudge` remains opt-in and default off.

#### Client

- Candidate rows/details render **projected plain text** (no `**`, no leading
  `- `) and suppress the duplicate title/quote block; an **"Inferred <Kind>"**
  badge, a kind picker and an editable title pre-filled with the projection;
  confirming sends `promote(item, { kind, title })`. Options render under "What
  you're deciding" before and after confirmation, and promoted items are
  answerable with option controls.
- Page: honest caption ("Detected in the final message of a turn — review before
  confirming"), siblings grouped ("N from this turn"), bulk **"Confirm N as
  item(s)"** with a review dialog listing projected titles and chosen/inferred
  kinds (correctable per row) before writing; ticks are pruned on
  filter/search/session/refresh and never silently dropped.
- Panel gains an "Inferred (N) → review" row routing to the Candidates tab
  (candidates still excluded from Needs-you counts); cards never offer reply
  controls for a candidate; settings/extraction/empty-state copy (en + zh) says
  the check is a heuristic on the final message, **may miss decisions**, and the
  inferred kind **may be wrong but is correctable**.

#### Behaviour/breaking notes for existing candidates

- The first activation after upgrade **retires** the open legacy prose
  candidates; they are replaced by per-item candidates from the 2 → 3 replay.
  This is an audited `detected-closed` transition, not a silent deletion. A
  previously promoted prose item is kept, and a post-replay duplicate candidate
  is auto-closed.
- Legacy prose dismissals keep suppressing the new per-item candidates for that
  session (suppressor migration, safe direction).
- Candidate rows may now arrive **several per turn**; the Candidates tab, panel
  count, bulk bar and card copy reflect the group. Candidates still never count
  as "Needs you", never enter workspace `itemCount`, and never write the session
  log.
- **Measured (this worktree, 2026-11-14 ~18:13 local / 2026-11-15T01:13Z; live
  corpus):** real-corpus acceptance over 166 log files / 152,216 events reports 1
  structural item open at log end (target ≤20 MET) plus **27 open candidates** —
  **19 prose** (`prose-gate:decision-request`, 62 raised, 43 closed) and 8 todo
  (11 raised, 3 closed); raised 85 / closed 57 / closures 90; per-kind open
  decision=13/follow-up=8/question=6/approval=1; 0 fold errors; 0 todo-derived
  needs-you rows. Pre-change strict-gate counts (57 raised / 46 closed / 11 open
  prose) are superseded. Ladder: tsc clean; 85 files / 1274 passed / 3 skipped;
  style 0 findings (1 pre-existing justified); build host 307.2 KiB / client
  286.2 KiB; smoke 0 session-log writes; a11y 0/0/0; package-check 15 payload
  files / 29 peers. Full evidence: [`VERIFY.md`](VERIFY.md) §10.

### Owner re-tag: `v0.1.0-rc.2` now tags `main` (2026-11-14)

Owner decision (via Open Items reply on the 2026-11-14 tag/version item): the
0.2.0 version line is abandoned before any release — the plugin has never left
the 0.1.0 release-candidate series. Consequences, all by owner instruction:

- Package version (`package.json`, `src/client/version.ts` `PLUGIN_VERSION`,
  and `dsh-open-items@` strings in docs) is now **`0.1.0-rc.2`**.
- Tag **`v0.1.0-rc.2`** re-created on `main`; the old rc2-line tag location is
  gone. **`v0.2.0-rc.1` deleted**; milestone tags `design-r7`, `p0-scaffold`,
  `m1-*`, `m2-*`, `m3-contract` deleted; only main's tags remain
  (`v0.1.0-rc.1`, `v0.1.0-rc.2`). The `rc2` branch was deleted earlier the same
  day (its content is in `main` via the `fa08edb` squash).
- Decision D6 ("stay on `rc2` / no new tag") is **superseded** by this owner
  decision; historical D6 texts in PLAN-remediation/GAP-ANALYSIS/this file are
  kept as the record of how it was decided at the time.
- The stale `review/scratch-*/` evidence and the orphan worktree-like branches
  are unaffected; `review/` records the pre-re-tag world as-is.

Evidence still points at the same built bytes (`lib/` rebuilt 2026-11-14
16:06:46, before this re-tag + doc edits); `package-check` must pass with the
new version constant.

### Round-4 completion (2026-11-14)

Implements the deferred round-3 items with the user-approved decisions. Same
`0.1.0-rc.2` on `main`, tag `v0.1.0-rc.2` (2026-11-14 re-tag; D6 superseded); commits after `2c04991`.

#### Added

- **One meaning of Needs you** (OI-05 reused by the panel); awaiting status line
  at the top of Needs you (from `counts.awaiting`, links to Resolved); collapsed
  **FYI group** for severity-3 structural rows (rendered, never counted).
- **Newness markers**: leading row dot = new since last visit (visually-hidden
  label), severity 1 = plain `Urgent` tag; the durable marker advances only on
  page open and is captured per mount.
- **Candidate multi-select (confirm only)**: row checkboxes on the Candidates
  tab, bulk bar, sequential promotion with per-failure reporting; "Not an item"
  stays per-row behind the permanent-suppressor confirmation.
- **Column-aligned page head** (documented OD-17 exception): at ≥880 the tab
  strip sits over the list column behind a continuing divider hairline; search
  and the workspace lens move into a list-column header; Group by stays in the
  bar. List header search keeps the in-field clear.
- **Phone section menu** (<440 page width) and **narrow pushed-detail head**
  (single `Open items` back row; pinned footer + inner scroll in the push).
- **Inline code** for backticked commands in item bodies; filtered-empty copy
  names the term and section.
- **Paging ownership** (D-17): Host comparator is the single inbox order
  (severity asc → firstSeenAt asc → id); register journal order untouched.
- **Paging failure separation** (D-12): `loadMoreError` renders beside Load more
  with Retry and never as a page-level failure.

#### Changed / removed

- The inert **compact page bar is removed** (S-01 deviation recorded in UI.md).
- **21 dead locale keys** removed (en + zh).
- Panel tests/derive updated: candidates and severity-3 items are no longer in
  the panel's Needs-you list or count (page owns those surfaces).
- Panel/card surfaces refined for consistency with the page (visual pass), dead
  CSS classes resolved.

#### Verification

An independent read-only pass over the round-4 tree found one major — FYI rows
were selectable but the selection-cleanup containment did not include them, so
their detail was painted for a frame and then cleared — plus seven minors
(duplicate bulk-checkbox name, stale ticks, paging error during a pending
section read, dangling tabpanel label on pushed/phone, bulk-bar live region,
unstyled class, duplicated client predicate, unexercised cleanup in page
tests). All are fixed in `87782ec`; the same verifier re-ran the six gates and
returned **ship: yes**.

#### Deferred (blocked upstream / owner / pending polish)

Canonical register: [`../PLAN.md`](../PLAN.md) §7.

- **Snoozed wake-time surface** — the wake ships, but no surface shows *when*;
  add "wakes in 2h" to the Snoozed row and name the instant in the toast
  (`snoozedUntil` is stored).
- **Panel filter pills labels-only** — the pills still duplicate the section
  heading/header count.
- **Detail `max-width: 600` never binds** — cleanup only.
- **Medium (640–879) inline-detail footer stays in flow** — S-19 judgement.
- **Phone/narrow pushed detail** — offline harness only until a real-device
  S-19 pass.
- **`DisclosureRow.title` ellipsis** — upstream primitive API ask (string title,
  `flex:none`), documented in UI.md; no CSS hack.
- The server/data-source ordering beyond the inbox comparator (register keeps
  its journal order by design).


### Round-3 UI/UX refinement (2026-11-14)

The refinement pass proposed by [../review/07-ui-ux-round3-review.md](../review/07-ui-ux-round3-review.md)
(two independent audits, a measured render harness and a behaviour audit). Same
version `0.1.0-rc.2` on `main`; the unreleased remediation (re-tagged 2026-11-14; D6 superseded)
below still applies. Commits: `8c00606` (rows), `b068a3f` (head/groups),
`a89abbe` (detail/answers), `726f4a2` (truth/handoffs), `eb31a11` (host wake),
`7c101d2`+`51378f0` (polish), `531e554` (docs), `4ec3e03` (independent
verification fixes + measured after pass), `2afa09e` (register in-flight
selection).

#### Fixed

- **P0 — Snooze never woke.** `state:'snoozed'` could not return: no wake sweep,
  `reopen` rejected snoozed, the reply route required `open`. `OpenItemsStore.wakeDue(now)`
  now wakes due deferrals from the periodic sweep **and** lazily on every read;
  counts move from `snoozed` to `needsYou` in the same read. No schema/protocol
  change (v3 history actions accept a `woken` entry).
- **P0 — group headers collapsed at the 400px column.** The item count was baked
  into the disclosure title (clipped mid-word) and the text `Open session`
  button wrapped to two lines inside 28px. The header is now one 32px line:
  title only, right-aligned count (only when >1) + labelled `updated …` time,
  icon-only `Open session`; the whole row toggles, nested session headers
  offset under workspace headers.
- **Answers were invisible controls.** The `Pill` option fill (`bg-layer-2`)
  equals the page background in the light theme, and its fixed 24px height
  clipped wrapped labels. Options are now a native radio list with a checked
  dot, a quiet `Recommended` tag, and native keyboard semantics; the permanent
  `Not an item` now goes through the shipped `RiskConfirmation`.
- **False empty states on section switches.** The inbox store records the
  requested/completed section key; the page renders a loading state while they
  differ, so the previous section's rows (or its empty copy under a non-zero
  badge) can no longer pose as the new section.
- **Handoffs landed on the wrong section.** `openInbox` carries the target tab;
  panel resolved/candidate/waiting rows and the in-session card select the
  section that can contain the item instead of a blank Needs-you detail.
- **Selection and focus dead ends.** Re-selecting the open row closes it (the
  medium inline detail has no visible Back); dismiss/snooze clear the selection
  and move focus to the next row; a selection the section no longer contains is
  cleared.
- An answer-draft duplication: the row no longer owns an option picker or a
  send button, so one item has exactly one answer surface and one draft.

#### Changed

- **Page head** is one `pageHead` wrapper with two 16px bands: title + inline
  count badges (`{n} waiting`, `{n} to confirm`), then labels-only tabs + view
  controls. Search is 240×32 border-box ("Filter list", in-field clear); refresh
  is an outline `sm` button with `aria-busy`/disabled while reading. Grouping is
  a labelled `Menu` (`Group by · Session`, hidden when the workspace lens pins
  one workspace) instead of a second segmented control; the workspace lens is
  the same `Menu` shape with no count in its trigger.
- **Rows** are a uniform 76px two-line card — title + labelled wait, then one
  meta line (kind mark · turn · delivery state) + the variant's one-click
  decision. The inline options, inline primary and duplicated session provenance
  are gone; selected is an accent bar + token fill; ellipsised titles carry a
  tooltip.
- **Detail** is four groups (header / content / answer form / sticky footer) on
  a 4–16px scale with `<p>` margins reset. The footer is a sticky 56px bar with
  the wake line above the buttons; the reply editor has a 72px floor; the
  `3 questions` count and machine `severity N` chip were removed.
- **Spacing/rhythm:** page-bar bottom 16, tabs row 16, columns top 16; the tab
  strip stays labels-only and inside the 400px list column; new 4/8/12/16/24
  scale for the page shell and detail.
- One status region by priority (skew > hard error > offline) instead of two
  stacking banners; the Candidates tab explains its triage contract; a visible
  keyboard hint line ships when the shortcut seam is present; task copy is
  user-facing ("Tasks are completed in the session.").
- Docs: `UI.md` revision-6 addendum and superseded rows; `review/07-ui-ux-round3-review.md`
  marks what shipped, with a re-runnable rendered before/after pass under
  `review/scratch-round3/harness/`.
- Independent verification (fresh context, read-only) re-ran all six gates and
  fixed four truth/state majors it found: handoff selections discarded by the
  section cleanup, one painted frame of the previous section after a tab
  switch, in-row Retry toggling the selection, and an unkeyed detail pane
  leaking drafts between items. Also measured-CSS fixes from the after-render:
  400px tab strip on the list divider, 32px group headers, the 72px editor
  floor, and a non-overlaying detail footer.

#### Deferred (documented, not claimed shipping)

- The column-aligned page head (list controls over the list column) needs a
  documented OD-17 exception; the phone section `Menu` (below ≈390px page);
  narrow pushed-detail head; removing the inert compact bar (S-01);
  per-row new-since-visit markers; host/client paging-order unification;
  candidate triage bulk affordances; the "one meaning of Needs you" surface
  split (awaiting/FYI sections + panel predicate) still awaits a product
  decision.


### Open-items remediation (decisions D1–D6)

> **Gate-contract note (2026-11-14):** the D2 strict-gate rules recorded below
> shipped first and were then superseded by the additive per-item contract
> (newest `[Unreleased]` entry above; DESIGN §4 step 5). This section stays as
> the historical record.

The founding-goal remediation: rc.1 shipped structural-artifact capture only, so
prose decisions and abandoned `todo_write` plans were never captured (measured
**0 of 19 expected-open root sessions**; live store **0 candidates**). This
section records decisions D1–D6 from
[`../PLAN-remediation.md`](../PLAN-remediation.md) and the shipped change.
**Status: shipped in the working tree as an unreleased build** — same version
`0.1.0-rc.2`, `main` tagged `v0.1.0-rc.2`, 2026-11-14 owner decision (D6 superseded). Round 2 adds the durable backfill
report and opt-in, deployment-configured model-assisted extraction. Evidence:
[`VERIFY.md`](VERIFY.md) §9 (round-2 addendum §9.5). It is **not live until the app restarts** (the
linked `web` profile loads `lib/` at boot; activation then replays fold version 2
and runs the one-time team-task retirement).

#### Decisions

- **D1 — prose/decision capture is must-ship core.** The candidate tier is no
  longer a deferred surface.
- **D2 — strict candidate gate.** Only the final assistant text of a turn, with
  a question/decision marker in its last 300 characters, one-click
  confirm/promote, never counted as "Needs you" until confirmed.
- **D3 — `todo_write` abandonment ships as one aggregate candidate per session**
  (phase-3 fold). This overturns the old `todo-derived=0` acceptance invariant:
  the invariant becomes "no todo-derived row reaches Needs you".
- **D4 — the model nudge stays opt-in**, so a conventional **Settings → Open
  Items** page with a toggle and description is required.
- **D5 — team-task item raising is disabled** until the liveness gate is
  redesigned; existing false task rows are retired on the next restart.
- **D6 — stay on the `rc2` branch / `0.1.0-rc.2` semantics**; no version or
  package rename (this is an Unreleased changelog entry, not a new tag).

#### Added

- **Prose candidate detector** (`folds/prose.ts`): a pure `proseGateOf(text)`
  gate over the final assistant text, emitting `tier: 'candidate'` rows with a
  quote, turn, `prose-gate:decision-request` code and one-click confirm;
  candidates are closed by a later user message or the per-session cap, and the
  baseline pass surfaces historical silent decisions.
- **`todo_write` abandonment fold** (`folds/todo.ts`): one aggregate candidate
  per session when the turn ends with pending plan items, closed by a later
  fully-completed plan.
- **Candidate lifecycle API**: `promote` (candidate → structural) and `suppress`
  (resolve + write a suppressor so the same fingerprint cannot re-raise), with
  CAS guards and route endpoints.
- **Settings record and page**: a versioned `settings` record
  (`modelNudge` default **off**, `proseCandidates` default **on**, stored in the
  existing `meta` table so the storage-domain version stays 1) served over the
  existing `settings` endpoint (`{op:'read'}` / `{op:'write', expectedVersion,
  patch}`; a CAS loss is a `conflict` value, invalid payloads `bad-request`),
  and a **Settings → Open Items** page (`settings.section`, id `open-items`,
  order 40) with two `Switch` rows, no Save button, Host truth on conflict, and
  no request until the page mounts.
- **Opt-in model nudge**: when `modelNudge` is on, a short `ctx.systemPrompt`
  section tells the model to declare decisions with `open_items raise` and
  resolve them after the user answers; absent `systemPrompt` degrades silently.
- **Live capture hardening**: hydrate the in-memory ledger from the log on first
  contact (restart truth), bounded periodic rescan
  (`rescanIntervalMinutes`, default 15, 1–1440), archived sessions excluded, and
  `OPEN_ITEMS_FOLD_VERSION` + `OPEN_ITEMS_PROJECTION_VERSION` moved 1 → 2
  together (one cursor replay on the next activation).
- **Truthful empty-state copy (en + zh)**: Candidates is "Nothing to confirm
  right now." with the strict end-of-turn-check explanation; the Needs-you body
  no longer claims prose questions appear there; the "review-only in this build"
  placeholder is gone.
- **Auditable retirement of false task rows**: open
  `team/task:in-progress-orphan` records are resolved `detected-closed` with
  code `team/task:alerts-disabled` once on activation.

#### Fixed (round-3 page review)

- **List/detail truth:** the inbox list is no longer filtered by the client's
  `since` new-item watermark (it hid every item older than the previous visit
  while the counts still covered it — the "Needs you (1) / Nothing is waiting on
  you." contradiction); `since` now only feeds `newSinceLastVisit` and the
  register's period filter. The list read carries the active section's `states`,
  so the Snoozed tab lists snoozed rows, Candidates lists candidate-tier rows,
  and switching sections re-reads the Host. The new-item dot clears when the
  page opens.
- **Page bar:** four labels-only `SegmentedTabs` capped to the list-column width
  (counts are `Tag` badges beside the title — needs-you/candidates, zero hidden —
  instead of `(N)` text, which widened every equal track to 452–480px); search is
  an explicit 240px toolbar field; the tabs and the group-by control point at
  rendered `role="tabpanel"` regions; the workspace filter says `All workspaces`
  instead of `Ungrouped (0)`; the Needs-you empty body covers questions; the
  detail placeholder is direction-independent.
- **Candidates:** a refused promote/suppress keeps its reason inline beside the
  row/detail with a Retry (success stays a Toast); a candidate detail offers one
  rejection path (`Not an item`, with Snooze/Dismiss hidden); focus moves to the
  neighbouring row when a candidate leaves; pending writes are announced.
- **Settings:** a `Saving…` status with `aria-busy` while a toggle write is in
  flight, and failure/conflict copy above the settings group.
- **DSH styling:** kind chips use the shipped `Tag`; the redundant chip/Menu
  wrapper CSS is deleted; only the severity-2 `StateDot` colour override
  remains; inline code uses the theme code font.

#### Changed

- `open_items raise` accepts `options`, `severity`, `blocking` and `quote`, and
  `resolve` records `actor: 'model'`; the tool description teaches the
  raise → user answers → resolve loop.
- The team-task family is removed from the fold dispatch (the fold and its unit
  tests stay exported for the future liveness-gate redesign); existing open task
  rows are retired on activation.
- **Acceptance harness accounting fixed**: the reported headline is now **items
  open at log end** (each artifact's closure subtracted) instead of raised
  drafts, and the closure invariant is a **declared per-family
  closing-detector map** (question, plan-review, interrupted,
  approval-pending, approval-blocked, goal, job, team-task-disabled, prose,
  todo) instead of a detector-code regex. Corrected rc.1 evidence: **1 open
  item** (the blocked approval `approval:call_00_04yfbkg4E0xcF44XWPZO1187`), not
  the 10 raised drafts the rc2 record quoted.
- **Docs truth pass**: CORE-GOAL STATUS blocks in the root/plugin README and
  DESIGN §0, corrected Candidates-tab copy in UI.md (the shipped empty state was
  not honest), the measured capture gap recorded in the deferred registers, and
  the VERIFY rc.1 evidence correction.

#### Verification — round-1 stage (2026-11-14, run from `dsh-open-items/`; unreleased build)

`tsc` exit 0; style audit `--strict` 0 high / 0 medium / 0 low (19/19 rules PASS,
1 pre-existing justified finding); full `vitest run` **77 files, 1047 passed, 3
skipped, 0 failed** (+122 over the 925 baseline); build host **259.3 KiB** /
client **245.4 KiB** (400 KiB budget, contracts OK, deterministic); smoke
raise/list/resolve/dismiss with **0 session-log writes**; `a11y --strict` 0
findings (54 browser files); `package-check` OK (15 payload, 29 pinned peers,
`0.1.0-rc.2`); acceptance over **142 files / 129,882 events** → **1 structural
item open at log end** (the blocked approval; target ≤20 MET) + **19 open
candidates** (question=11, follow-up=8, approval=1; prose raised 57/open
11/closures 46; todo raised 10/open 8/closures 2), raised 77 / closed 57 /
closures 88, root-only 0, todo-derived needs-you 0, unclassified 0, fold errors
0. Full record: [`VERIFY.md`](VERIFY.md) §9.

#### Round-2 addendum (goal round 2)

**Added**

- **Durable backfill report.** Every completed backfill pass (activation, periodic
  re-scan, or a manual `backfillNow()`, reported as `trigger: 'activation'`) now
  persists a counts-only `BackfillReportRecord` — `schemaVersion: 1`, `at`,
  `trigger: 'activation' | 'rescan'`, `eligible`, `folded`, `skipped`, `failed`,
  `drafts`, `batches`, `deferred`, `durationMs` — in the `open_items` storage
  domain's existing `meta` table under key `backfill` (`parseMetaRecord`
  dispatches on shape; the domain version stays 1). `hello.capture.lastBackfill`
  is seeded from it at activation and updated after each pass, so the observable
  backfill state **survives restarts**. It reports the last pass's counts (not a
  per-session guarantee); a failed pass writes no report.
- **Opt-in model-assisted extraction.** New `src/host/extraction.ts` and a third
  Settings → Open Items row, **Model-assisted extraction** (`llmExtraction`,
  default **off**). It runs only when the toggle is on **and** the deployment
  configures `extractionProvider` + `extractionModel`; then each **new live
  prose candidate** gets one bounded one-shot call (structural `ctx.llm` seam,
  no dependency import; strict JSON `{keep, kind, title, confidence}`,
  `confidence ≥ 0.6`, `maxTokens: 200`, `temperature: 0`) that may drop the
  candidate or refine its kind/title. Failures/timeouts/malformed JSON/low
  confidence keep the gate's candidate; historical/backfill candidates are never
  extracted; an in-memory UTC-day budget (default 20) bounds volume; no session
  content reaches the plugin log; **no session-log writes**.
- **Extraction config knobs:** `extractionProvider` (`''`), `extractionModel`
  (`''` — both empty ⇒ extraction not installed, **no egress**),
  `extractionDailyBudget` (`20`, 0–500), `extractionTimeoutMs` (`8000`,
  1000–60000), `extractionMaxInputBytes` (`8192`, 1024–65536), documented in
  `cordis.patch.yml`; `rescanIntervalMinutes` is documented there too.
- **Settings record** gains `llmExtraction` (default `false`) in the same
  versioned `settings` record; a stored row that predates the field parses with
  it absent ⇒ `false`.

**Privacy / truth**

- With the toggle off, or without `extractionProvider`/`extractionModel`, the
  extractor is not installed and **nothing leaves the machine**. When enabled,
  the only egress is the bounded final assistant text of a new live
  candidate-producing turn to that configured model. It is **off by default and
  was not exercised against a live provider** in this work.

#### Round-2 verification (2026-11-14, run from `dsh-open-items/`; unreleased build)

`tsc` exit 0; style audit `--strict` 0 high / 0 medium / 0 low (19/19 rules PASS,
1 pre-existing justified finding); full `vitest run` **80 files, 1095 passed, 3
skipped, 0 failed** (+48 over round 1's 1047); build host **272.4 KiB** / client
**247.0 KiB** (400 KiB budget, contracts OK, deterministic); smoke
raise/list/resolve/dismiss with **0 session-log writes**; `a11y --strict` 0
findings (54 browser files); `package-check` OK (15 payload, 29 pinned peers,
`0.1.0-rc.2`); acceptance over **142 files / 131,690 events** → **1 structural
item open at log end** (the blocked approval; target ≤20 MET) + **18 open
candidates** (question=11, follow-up=7, approval=1; prose raised 57/open
11/closures 46; todo raised 10/open 7/closures 3), raised 77 / closed 58 /
closures 89, root-only 0, todo-derived=7 (needs-you 0), unclassified 0, fold
errors 0. Extraction is **off by default**, so the fold counts are unchanged by
it; it was **not exercised against a live provider**. Full record:
[`VERIFY.md`](VERIFY.md) §9.5.

### Post-rc2 fix (authored approvals)


The rc2 sign-off item exposed two defects on the same surface: an approval item
raised by the `open_items` tool could never be answered from the inbox, and a
missing Session title was rendered as `(deleted session)`. Both are fixed here;
the store format, protocol versions and route shapes are unchanged, so this is a
drop-in replacement build for the installed profile.

#### Fixed

- **Authored approvals are answerable.** An `approval` item raised through
  `open_items` has no shipped `approval/request` behind it (no `approvalId`, no
  live card), yet the browser only enabled Allow/Deny when a live card owned the
  ask, and the Host refused an approval payload on every track but
  `client-settle`. The documented "Approve & retry" fallback (DESIGN §6.4) had
  never shipped, so the controls were dead forever. Authored approvals now take
  the ordinary track-3 route, per item origin (`shared/item-origin.ts`): the
  decision is delivered to the session as a durable `open-items` notice
  (`Approved (one-off).` / `Denied.` plus the user's verbatim note), recorded as
  a queued `session-message` delivery, and **never** recorded without being sent
  (an unconfirmed idle send is refused with a typed `bad-request`). The right
  panel names the same track and treats the shipped RiskConfirmation as the
  explicit wake consent; the in-session card points approvals at the inbox.
- **Mirrored approvals are unchanged and still safe.** A captured
  `approval/request` mirror (`source.approvalId` present) is decided only through
  the live card: `client-settle`, `allowed-once`/deny, never a message, never
  retroactive. The Host refuses the mismatched origin/track combination before
  any session work, so an authored item cannot claim a card grant and a mirrored
  item cannot be granted by a message.
- **"(deleted session)" was a false claim.** `item.source.sessionTitle` is unset
  for every authored raise (and for untitled Sessions), and the UI rendered that
  absence as `(deleted session)` — even for the live conversation that had just
  raised the item. Session labels now resolve the item snapshot, then the live
  Session catalogue title, then an honest `(untitled session)` fallback, in the
  list row, detail, session/workspace group headings, approval confirmation and
  the register. Nothing claims a Session was deleted from a missing title.
- **Authored raises stamp `source.sessionTitle` when the Host can read it**, so
  new items carry their Session label even after the Session is gone; a missing
  or throwing title reader can never fail a raise.
- The in-session card no longer says an approval is answered at the session's
  own card (false for authored items); it says approvals are answered in Open
  Items, and plan reviews keep their own pointer copy.

#### Verification

`tsc` exit 0; style audit `--strict` 0 high/0 medium/0 low (19 rules PASS, one
written justification); full `vitest run` **70 files, 925 passed, 3 skipped, 0
failed** (baseline 888 + 37 new, including a new `tests/delivery/authored-approval.spec.ts`,
an authored-approval route composition test and a teammate roll-up routing test);
build host **229.2 KiB** / client **231.3 KiB** (400 KiB budget, contracts OK);
smoke raise/list/resolve/dismiss with **0 session-log writes**; `a11y --strict`
0 findings; `package-check` 15 payload files / 29 pinned peers. Evidence:
[`VERIFY.md`](VERIFY.md) §8.

## [0.1.0-rc.2] — 2026-11-14 (rc2)

The conformance-and-truth release: every control reachable and built from the
shipped primitives, the page chrome aligned with the Plugins conventions, and
the docs reconciled to the shipped artifact. Gates and evidence:
[`../ACCEPTANCE-rc2.md`](../ACCEPTANCE-rc2.md), [`VERIFY.md`](VERIFY.md).
Tag `v0.1.0-rc.2` (OD-07); `v0.1.0-rc.2` is never reused.

### Verification

`tsc` exit 0; style audit 0 high / 0 medium / 0 low with one written
justification (19 rules PASS); full `vitest run` **69 files, 888 passed,
3 skipped, 0 failed**; build host **227.2 KiB**, client **229.5 KiB** (400 KiB
budget, contract OK); smoke raise/list/resolve/dismiss with **0 session-log
writes**; `a11y --strict` 0 findings (49 browser files); `package-check`
`0.1.0-rc.2` (15 payload files, 29 pinned peers); perf **12,802 events/s**
(7.6 s projected for the 118-session / 97,704-event corpus); acceptance over
127 files / 115,618 events → **10 raised structural drafts → 1 item open at log
end** (target ≤20 MET; candidates 0, closures 40; the one no-closing-detector
row is the blocked approval `approval:call_00_04yfb…`, user-closable by design —
corrected in the 2026-11-14 truth pass, see Unreleased), 0 fold errors. Live
`web` profile: 49 session cursors and live-captured items. **The S-19 rendered
visual review remains a required post-release manual sign-off and is not claimed
passed here.** Full record: [`VERIFY.md`](VERIFY.md).

### Fixed

- **Live capture correctness:** the live drive now applies the same rules as the
  backfill — root-only (non-root sessions produce no drafts), workspace stamping
  on live items, and a watermark that never infers activity from `createdAt`; a
  delta re-fold no longer reopens items a detector already closed.
- **Acknowledgement evidence:** folding `user/message` with our `deliveryId`
  moves a delivery to `delivered`; closure evidence (tool result, retried call,
  resumed goal, next turn) folds to acknowledgement `observed`; the 24 h `none`
  fallback only applies when no evidence exists.
- **Live asks are actually captured** (observe-only, no host hold): a
  currently-blocked question/approval appears in the inbox while it is in flight.
- **Honest inbox answering:** cold/idle sends require explicit confirmation
  (`confirmedWake` + "Send & resume now"), a `recorded` outcome is never shown as
  sent, approvals go through the shipped `RiskConfirmation` acknowledge step,
  the note reaches the payload, and every failure carries a reason and Retry.
- **Navigation:** `openSession` is injected through `UiWorkspace`; dismiss/snooze/
  undo reach their endpoints; the session filter is applied to the panel's
  "View all"; inbox cursor paging exposes items past the first page; nav is
  dot-only with the count in the page title.
- **Delete forever** (`delete` endpoint) with a tombstone; no dead `deletedAt`.
- **Register:** `sessionRows` no longer mislabels a root session as a subagent;
  detector evidence is recorded per detector instead of a hardcoded
  `tool-result`; approval closure matches a later successful retry.

### Added

- `delete` route endpoint: `{ itemId, expectedVersion }` → `{ item }`
  (tombstone: state resolved, `deletedAt`, title `[deleted]`, empty body,
  archived retention, `version + 1`, idempotent; excluded from
  list/register/counts/session rows/exports and protected against re-raise).
- Inbox paging (cursor + "Load more items"), the global-counts honesty note, a
  session-scoped query filter (`payload.query.scope.sessionId`), and the
  Group-by `SegmentedControl` + Workspace `Menu` + session `Pill` filter set.
- Navigation/data: page-title count (`page.titleCount`, nav stays dot-only),
  dismiss with Toast Undo (reopen) and snooze via `Menu` (no Unsnooze route —
  honest no-undo limitation), `openSession` through `UiWorkspace`, a truthful
  version-skew restart banner, and empty/loading honesty from `hello.capture`.
- DSH style conformance (S-01…S-20): rc.1 theme typography roles with **no
  feature font-weight > 500**, content-card rows R20 on settings-card
  fill/stroke, in-session card R16 on `--dsw-alias-bg-base` with a 0.5px
  hairline, capsule corners paired with `corner-shape: round`, hover under
  `(hover: hover)`, 16px coarse-pointer fields, the Plugins-page shell (inset
  clamp, compact 28→16 page bar driven by either column's scroll, 960px content
  column, 32px rhythm), shipped `DisclosureRow` group headers and History,
  `AnimatedRows` list motion under reduced-motion, `StateDot` severity marks,
  and exactly one `ItemDetail` mount per layout. `scripts/style-audit.mjs`
  (token/weight/radius/material/hover/dead-CSS rules plus visible written
  justifications) is wired into `pnpm run style` / `verify` and passes 0/0.
  The visible `ShortcutKeys` hint row remains deferred (see below).
- The rc2 keyboard subset via `ctx.shortcuts` (`J`/`K`, `Enter`, `Esc`,
  `⌘/Ctrl+Enter`, `S`, `D`) with text-entry/IME/modal guards; the visible
  `ShortcutKeys` hint row is deferred.
- Register: shipped `Menu` filter selectors, export through `Modal` +
  `SegmentedControl` + `Checkbox`, delete-forever through `Menu` →
  `RiskConfirmation`, and focus/visibility/reconnect/after-write freshness.
- Docs truth pass: root README/STATUS, this changelog, DESIGN/UI/PLAN/OPEN-ITEMS
  reconciled to the shipped artifact; [`VERIFY.md`](VERIFY.md) is the rc2
  evidence record (the P0-era record retired); the canonical deferred register
  is [`../PLAN.md`](../PLAN.md) §7.

### Deferred by decision (as of `0.1.0-rc.2`; superseded by `[Unreleased]` above for the remediation)

Candidate tier, team-task actions, aging/decay, per-session caps, register
acknowledgement/outcome + fingerprint filters, panel evidence reveal/
`loadThrough`, page kind/age filters, the rest of the keyboard map, the opt-in
LLM extraction pass, the runtime-context line, the in-session nudge, settings
UI, timed-mode enablement, model access to the register, cross-session duplicate
grouping, the workspace context-menu entry, the session pip/header chip and the
workspace-row badge. See [`../PLAN.md`](../PLAN.md) §7.

## [0.1.0] — 2026-11-14

First M6 release candidate: the cross-session inbox, end to end. Tags
`v0.1.0-rc.1` and (capture hardening) `v0.1.0-rc.2`; installed in the `dev` and
`web` profiles.

### Added

- **Durable store** over the `open_items` storage domain (`layout: 'per-record'`,
  `invalidRecords: 'backup-and-skip'`): items, detection cursors, suppressors and
  the install identity; CAS writes on every lifecycle transition; schema-v3
  records with resolution/resolutionLog/acknowledgement/retention, deliveries,
  `callId`/`version`/`blocking`/`raisedBy`, workspace snapshot and store-internal
  audit history. One-time idempotent migration of the P0 document.
- **`ctx.openItems` service**: `list` snapshot (items, counts, session and
  workspace rows, cursor paging), `register` (resolutions and in-flight answers,
  `earlierRecordsPruned`), `get`, `create`, `answer`, `dismiss`, `reopen`,
  `snooze`, `recordDelivery`, `resolve`, `acknowledge`, capture-sink methods.
- **Capture engine**: projection folds for blocked approvals, unanswered
  questions, plan reviews, interrupted turns, blocked goals, orphaned team tasks
  and unsettled jobs, with bidirectional closure detectors, fork cut and
  root-only backfill; live drive over committed events; resumable bounded
  backfill (200 sessions / 90 days); workspace membership resolution (never a
  `cwd` heuristic).
- **Exact Fetch route** `POST /api/open-items`: `hello`, `list`, `register`,
  `reply`, `delivery`, `dismiss`, `snooze`, `reopen`, `settings` (read-only
  stub), JSON envelope, stable error codes, capability advertisement.
- **Reply engine + session bridge**: client-settle recording, session-message
  delivery (steer a running turn, confirmed follow-up for an idle session), CAS
  and archive guards, delivery states/evidence, idempotent `deliveryId`.
- **Model-facing `open_items` tool**: `raise | list | resolve | dismiss`,
  subagent roll-up to the root conversation, terse bounded render and versioned
  `CardMeta` v1 payload.
- **Inbox page**: needs-you list, grouping by session/workspace, workspace lens
  with Ungrouped, filters and search, resolved register tab, in-flight band.
- **In-session card** at the `open_items` tool row, hydrated by item id/version.
- **Per-session right-panel tab** with needs-you / waiting / resolved-here
  sections and handoff-only live asks.
- **Register export**: deterministic CSV, JSONL and self-contained HTML for the
  current filter.
- **Retention**: 24 h acknowledgement window (`none`), 365 d active → archive
  (body/quote dropped, decision kept), 5000-row cap and 500-live-item cap;
  caps prune/archive with a visible flag rather than deleting silently.
- **Release readiness**: MIT license, package-check script, install/release docs,
  performance budgets, end-to-end composition suite and a static accessibility
  audit.

### Fixed in 0.1.0-rc.2 (capture/backfill on a cold profile)

Three integration defects found on a live web profile (the inbox looked empty and
`$DSH_HOME/storages/open_items` held two cursors and no items):

- **Capture mounted with a load-order race.** Wiring resolved `sessionController`/`sessionQuery`
  with `ctx.get` at apply time; on a cold boot those services can register after our
  Loader row, so capture was silently skipped. It now waits for `sessionQuery` with
  `ctx.inject`, like the Fetch route waits for `connection`.
- **Wrong backfill catalog.** The scan listed sessions through `sessionController.list()`
  (the visible/resident-session view), which shrank the pass to the resident chats.
  The catalog now comes from `sessionQuery.listSessions()` (the persisted-log corpus),
  with the controller used only for liveness/enrichment.
- **One blank session aborted the pass.** An empty log folds to `lastScannedSeq = -1`,
  which the cursor validator rejects, and that throw escaped the per-session guard.
  Cursor writes are now clamped to `>= 0` and a failed cursor write is contained.

Diagnostics: `hello.capture` reports `{mounted, projection, live, backfill, cursors,
catalogSessions, lastError?, lastBackfill}` so an empty inbox is explainable, and
mount/backfill transitions log at `warn` (this app surfaces warnings, not info).

Measured on an isolated web profile over the real corpus: **49 root sessions scanned,
0 failures, 3 open items raised** (blocked approval, interrupted tool call, unsettled
job) — the backfill runs on activation. The raw-file acceptance harness reports 10
structural items (one `noClosureDetector`) because it folds physical logs, while the
runtime reads through `sessionQuery`, which closes interrupted asks during replay;
the split is documented and alignment is deferred (OD-15).

### Security and privacy

- The plugin **never writes to the Session log**: no custom `SessionEventMap`
  events, no `appendPluginRecord` (see `docs/session-log-policy.md`).
- Store data stays local under `$DSH_HOME/storages/open_items/`; the read route
  is same-origin and Connection-authenticated; no telemetry and no network calls.

### Known limitations (tracked, not defects of this release scope)

- No gated LLM extraction (opt-in, off), no plugin-owned runtime-context line,
  no workspace context-menu entry, no session pip/header chip (deferred, V1.1/M5).
- The store assumes one owning Host process (no cross-process locking).
- Track 1 settle depends on the shipped client's pending-interaction carrier
  (internal, duck-typed, fail-closed); only one interaction per Session is
  exposed, and a second simultaneous ask must be answered in the chat.
- Track 2 (`host-settle`) needs `userQuestions` and a continued/timed question;
  on the standard preset most live asks are `open` and are refused honestly.
- rc1's live capture was not root-only (fixed in rc2), live items were not
  workspace-stamped (fixed in rc2), and acknowledgement evidence was never
  recorded at runtime (fixed in rc2).
- Fixed in the same release: a queued track-3 send now moves the item to
  `awaiting` acknowledgement (so the register's in-flight band shows it), and a
  tool-raised item stamps `source.workspace` so it groups under its workspace.
  Both are asserted by `tests/e2e/composition.spec.ts`.
