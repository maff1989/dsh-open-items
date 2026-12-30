# Client foundation and browser-half contract

The browser half of `dsh-open-items`: the build/load contract, the current
surface composition, and the constraints the next changes build on. The screens
are specified in [`contexts/surfaces/specs/`](contexts/surfaces/specs/) and the
system's shape is in [`ARCHITECTURE.md`](ARCHITECTURE.md). This document
describes the **current browser half** (the 2026-11-16 UX-remediation surfaces)
and the remaining deferred items. The dated phase records below are history;
[`../VERIFY.md`](../VERIFY.md) is the release evidence.

## What exists

| Surface | Registration | State |
|---|---|---|
| Global **Open items** page | root `main` keyed slot, key `open-items` | the section strip (each section's actionable count on its tab), the flat urgency-first Needs-you queue, Review (suggestions with a labelled decision pane), History (two-half journal, Waiting-on-the-agent band, archive period, export dialog), Snoozed filter, new-since chip, one filter band, grouping, selection toolbar with section-aware bulk verbs (dismiss/snooze with Undo; reviewed batch confirm and acknowledgement-gated batch refusal), shortcut sheet and detail pane; page state survives navigation |
| Left-nav row | `sidebar.panellist`, id `open-items`, order `30` | dot-only new indicator; the counts live on the page's section strip |
| In-session raise banner | `conversation.chat.turnTail` (session-scoped Turn tail) | one counted line plus Review per raising Turn; pointer only — no item rows, pager, options or answer controls |
| In-session tool-row pointer | `tool.call.toolview` keyed `open_items` | the same counted pointer for a `raise` result, a quiet summary for any other result; never an answer control |
| Session-header action | `conversation.session.header.actions` | always-present icon-only entry to the current chat's panel (session-scoped page fallback); no count, no guide entry, no auto-open |
| Current-chat right panel | right-panel tab registration + keyed body | this chat's Needs-you cards (title, detail, quote, answer controls) and one Waiting-on-the-agent line; Answer/send, Dismiss, Snooze, Open in Open items, Open in new chat; harness asks as hand-off cards; no Review, History, global counts, register or hello reads |
| Review row/detail (page section) | page section, not a separate tab | a row previews the quote and keeps **It's an item** (promote) / **Not an item** (suppress); the selected suggestion's pane states the context, source, the agent's options, kind/title corrections and what each answer does, and carries the pair itself in the pushed layout; sibling-group decisions with per-item results, automatic-closure notice, CAS pending/conflict/failure states, never in Needs you |
| History + export (page section) | page section over the register store | two halves (You decided / Closed automatically), in-flight band first, one filter band, archive period, Reopen/Delete forever, preview-true deterministic export |
| **Settings → Open items capture** | `settings.section`, id `open-items`, order `40`, locale `openItems` | three plain-language question rows — `modelNudge` (off), `proseCandidates` (on), `llmExtraction` (off, with deployment availability and the egress statement); CAS via the `settings` endpoint, Host truth, no Save button, no read until mount, refresh on `connection/reset` |
| Locale namespace `openItems` | `ctx.locale.register` | `en` + `zh` baselines, key-for-key |
| Plugin stylesheet | `<style data-plugin-css="dsh-open-items">` in a `ctx.effect` | tokens only, 300px-first container queries |

Deferred (V1.1/M5): team-task actions + the liveness-gate redesign, a session-row pip, a
workspace context-menu entry, panel evidence reveal/`loadThrough`, an exposed outcome filter and
a cap-archived item lens, the rest of the keyboard map, and the runtime-context line. The local
feature
flags that gated the rebuilt surfaces now default **on** and are retained for one
release cycle as the rollback path (Phase 8 plan §7).

## The client-bundle contract

The DSH client module system is a **lazy CommonJS table**: a classic script calls
`window.__ModuleLoader__.load({ id, factory })` and the factory receives a
synchronous `require` over the shell's frozen platform module table
(`@deepseek-ai/dsh-client-modules`). The build therefore emits CommonJS, keeps
platform modules external, inlines everything else, and wraps the result.
`scripts/build.mjs` **fails the build** unless the produced `lib/client.js`:

1. registers under `id: "dsh-open-items"` through `window.__ModuleLoader__.load`;
2. is a `factory: (require) => …` that returns `module.exports`;
3. requires only specifiers from `PLATFORM_MODULES` (mirrors the browser module
   table in DSH `0.4.0-rc.2` — react, react/jsx-runtime, react-dom,
   react-dom/client, cordis, zod, @tanstack/react-virtual, dsh-client-store,
   -ui-slots, -ui-primitives, -ui-dockkit);
4. requires both `react` and `react/jsx-runtime` (JSX must not be inlined), and
   never inlines a React build;
5. imports no `node:` builtin (the browser half has none);
6. stays under the 400 KiB budget and emits `lib/client.js.map`.

The host half keeps its contract assertions unchanged (exports `apply`/`inject`,
Cordis external, **no Session-log write path** — see
[`session-log-policy.md`](session-log-policy.md)).

Determinism: two consecutive builds produce byte-identical `lib/index.js` and
`lib/client.js` (no timestamps or generated comments in either artifact).

## Styling constraint (out-of-tree)

The DSH style reference prescribes CSS Modules + `clsx` for feature packages, but
the out-of-tree build does not publish the client CSS-Modules preset, so this
package **cannot use CSS Modules** (K-10). It ships one plugin-owned namespaced
stylesheet (`.dsh-oi-*`) injected through `ctx.effect`, written for 300px-first
container queries, and it must pass the equivalent static style audit instead:
tokens only (`--dsw-*`/`--dsh-*`, no literal colours), every `:hover` under
`@media (hover: hover)`, `font-weight ≤ 500` in feature CSS, role radii from the
shared scale (R20 content cards/settings-card material, R28 dialogs/panels,
R12/R8 controls, `corner-shape: round` for full rounds), no neutral
border + elevation pairing, and no custom replacement of a catalog control. This
is enforced by `scripts/style-audit.mjs` in addition to review; the strict audit
is wired into `verify` and reports no findings. The constraint is a build
limitation, **not** a licence to custom-style controls: the
`@deepseek-ai/dsh-client-ui-primitives` package remains the first choice.

## Data and view state

- `src/client/data/transport.ts` — `POST /api/open-items` envelope client typed
  against `src/shared/protocol.ts`; business failures become typed
  `OpenItemsRpcError` values, only a broken carrier is `transport`.
- `src/client/data/inbox-store.ts` — one app-scoped snapshot (`hello` + `list`),
  single-flight reads, freshness window, last-good snapshot kept offline.
  Freshness triggers: window focus, `visibilitychange`, `connection/reset`, and
  the 60 s visible-window poll (K-03), cursor paging and the global-counts honesty note.
- `src/client/data/register-store.ts` — History: paged reads, in-flight band,
  filters, `earlierRecordsPruned`, export data and delete/reopen writes.
- `src/client/data/page-store.ts` — tab, grouping, workspace lens, search,
  selection and list scroll. App-scoped so opening a session and returning
  restores the reader's place; the `main` page unmounts on navigation. It also holds
  the session filter.
- `src/client/data/settle.ts` — the shared answer plan and write path used by the page and the
  current-chat panel: routes a reply to a track, carries `deliveryId`/`expectedVersion`, requests
  `confirmedWake` when needed, recognizes the Host's `confirmation-required` refusal, and surfaces
  the honest outcome (`applied`/`sent`/`recorded`/failed reason).
- `src/client/derive/inbox-view.ts` — pure section filtering, session and
  workspace grouping, facet counts (including empty workspaces and Ungrouped),
  and the tested counts invariant (one predicate for page/tab/facet counts).

### Phase 2 data foundations (2026-11-16)

The contract-and-data phase added the primitives the surface rewrites consume; Phases 4–7 then
migrated the surfaces onto them. The dated record:

- `src/client/data/answer-state.ts` — the app-scoped answer state: per-record written version and
  state, pending attempts, the last observed outcome and the "answered elsewhere" query. It carries
  no transport and no delivery claim; `answer-signal.ts` stays as its compatibility alias for the
  Phase 1 surfaces.
- `src/client/derive/queue.ts` — pure queue derivations: urgency-first order with reasons, grouping
  projection and its count invariant, showing-X-of-Y facts, and candidate sibling grouping.
- `src/client/data/handoff.ts` — one handoff shape (section + session/item + register period) so
  page, pointer seats, panel and History hand off through one contract.
- `src/client/data/copy-contract.ts` — semantic → locale-key bindings for the ratified UX contract;
  surfaces stop inventing their own wording as they migrate.
- `src/client/data/flags.ts` — local-only feature flags; each names the phase that may flip it, the
  phase that must remove it, and its default-flip checklist. They now default on and remain for the
  rollback window (Phase 8 plan §7).
- `src/client/data/diagnostics.ts` — bounded, local-only counters (raises, views, answers by
  outcome, acknowledgements, review, deferral). Nothing leaves the machine.
- Capability gating: the list read sends whole-population `text`/`sort` only when the local flag is
  on **and** `hello.capabilities.canSearch`/`canSort` say the Host can serve them; otherwise the
  shipped request is unchanged and search stays loaded-page-only with honest copy.
- The wire additions (search/sort, snooze `mode: 'wake'`, bounded batch with per-item outcomes,
  candidate-expiry reporting, five capability flags) are optional and do not bump the protocol
  version; an old half degrades truthfully rather than guessing.

### Phase 3 shared UI foundations (2026-11-16)

One render-only component set now exists for every idea the surfaces share, so the page, card and
panel cannot drift into three implementations again. No surface is migrated to it yet; Phases 4–5
consume it behind local flags.

- `src/client/ui/components/` — one `QueueRow` (scan projection with mark+words, two-line title,
  one status chip, `aria-expanded`/`aria-controls`), `GroupHeader`, `QueueHeader`, `FilterBar`,
  `ReviewRow`, `ItemDetail`, `AnswerForm`, `SnoozeMenu`, `OutcomeNotice`, `StatePanel`, `BulkBar`
  and `ShortcutSheet`. Components take records, `t` and callbacks only — no `ctx`, no transport.
- Two token-only stylesheet modules (`queue-styles.ts`, `detail-styles.ts`) exported as strings; the
  composition root injects them (components never inject their own CSS). Style audit applies.
- Foundations: a deterministic fixture catalogue (every record shape plus a 15-row/6-session queue
  set), focus helpers (neighbour choice, restore, no focus on replay), the Phase 0 keyboard map with
  typing/IME/consumed/repeat/modal guards and platform keycaps, and one polite/assertive
  announcement channel.
- Copy comes only from the Phase 2 copy contract through the injected translator; new copy keys are
  added deliberately in the phase that ships the wording, not inline in a component.
- Verification: component suites under `tests/client/components/`, plus a repository screenshot
  harness (`scripts/ui-shots.mjs`) that renders the real components with the host's real theme and
  primitive CSS in headless Chromium, and an extended static `a11y` audit.

### Phase 5 in-session surfaces (2026-11-16; historical since 2026-12-29)

The in-session answer moment moved out of the collapsed Tool group and the panel became a digest;
the seat decision and its alternatives are recorded in
[ADR 002](contexts/surfaces/adrs/002-turn-tail-raise-seat.md). The raise card and panel digest
described in this subsection were replaced by the pointer seats and current-chat panel in the
next section; this record is kept for the earlier design.

- `src/client/ui/card/` — the **raise card** registers at the host's session-scoped
  `conversation.chat.turnTail` list seat (beneath a Completed Turn's closing prose). It reads that
  Turn's `open_items` results through the chat package's `useChat` standard hook, associates them by
  the Turn's own location plus the closing sequence bound, and renders one decision at a time with a
  pager and a receipt on completion. The **tool row** stays at `tool.call.toolview` as durable replay
  and pointer; it keeps live controls only when the host build has no turn-tail seat (probe at
  render), so the two seats can never both own a live control for one record.
- `answering.ts` is the one write path both seats share: per-item delivery id, inline wake
  confirmation that alone produces `confirmedWake`, conflict re-read, failure + Retry, dismiss with
  Undo, and answer-signal publication on any accepted write. `raises.ts` is the pure Turn
  association/merge; `ask.ts` classifies harness-owned asks and renders the pointer (reveal seam or
  page fallback); `session.ts` holds the subagent/read-only facts.
- `src/client/ui/panel/` — the digest: this-chat count and the cross-session total, Needs-you and
  **Waiting on the agent** bands, a Review hand-off row, a collapsed History-here disclosure, no
  search and no parallel filter-pill row, a footer handoff that carries the session scope, rows on
  the shared `QueueRow`, inline answering through the honest write path, harness asks as pointers
  only, and StatePanel/one-live-region states. Reads stay visibility-gated.
- No transient raise toast was added: the raise card is the in-conversation signal, so no second
  claim and no focus change. The card capability fallback (no turn-tail seat → live tool row) is
  tested at both component and registration level.

### In-session pointer and current-chat panel (2026-12-29)

The live answer card and panel digest were replaced by pointer seats and a current-chat answer
panel. The decision is [ADR 003](contexts/surfaces/adrs/003-pointer-banner-and-panel-cards.md); the
current module map is:

- `src/client/ui/card/` — `RaiseBanner` and `OpenItemsCard` register the Turn-tail banner and the
  `open_items` tool row; both share `PointerLine` (count plus Review, or a quiet summary).
  `raises.ts` associates a Turn's results through the chat Location index and its closing sequence;
  `meta.ts` parses card metadata version 2 (with its recorded action) and the legacy version 1 with
  session/call scoping. The pointer seats have no answer form, pager, hydration or write path.
- `src/client/ui/header/` — `SessionHeaderAction` registers the icon-only session-header entry;
  `opener.ts` is the one panel-or-page fallback shared with the pointer seats. The action has no
  count and never opens on mount.
- `src/client/ui/panel/` — `OpenItemsPanel` renders the current chat's Needs-you cards and one
  Waiting-on-the-agent line; `PanelCard` owns one card's answer, Dismiss, Snooze, Open in Open items
  and Open in new chat actions; `derive.ts` holds the pure card and hand-off rules; `new-chat.ts`
  builds the unsent draft; `panel-store.ts` reads only the panel's own session; `register.ts`
  declares the tab. There is no register read, hello probe, Review handoff or History disclosure.
- `src/client/data/settle.ts` and `src/client/ui/answer/` — the shared answer plan, wake
  confirmation, `confirmation-required` handling, attempt claims and app-wide notices used by the
  page and the panel. The page no longer offers a post-record send.
- Host and shared: card metadata version 2 is produced with the tool result; a pure record appends
  no delivery attempt and is acknowledgement-ineligible unless the model recorded the answer from
  the session; an unconfirmed explicit send that would wake an idle or cold session is refused
  before any write.
- The page still owns the cross-session triage queue, Review, History and export. The pointer
  seats and the panel never list another session's records.

### Phase 6 review and deferral (2026-11-16)

- `src/client/ui/page-v2/review.ts` — pure Review projections: sibling nodes and collapse keys (one
  group per session + turn + detector set, only for 2+ live suggestions, never across sessions),
  hidden-member ids, auto-advance keys and the automatic-closure reason families. The page renders
  collapsed groups in both flat and grouped modes; group decisions report per-item results and every
  member stays individually actionable.
- **Automatic closures are visible.** `hello.candidateExpiry` (bounded, since-Host-start, absent at
  zero) renders in Review as "N suggestions closed automatically — not reviewed" with a bounded
  "why they closed" disclosure and a History doorway; it is never counted as Needs you and never
  rendered as a fabricated zero. Closures themselves stay ordinary History records with a detector
  reason; the Host's decay policy and `candidateDecayDays` knob live in `src/host/candidate-decay.ts`
  and run only inside the existing sweep (activation + hourly), never on a read.
- **Deferral polish.** Snoozed rows keep their wake label, the Snoozed filter carries a count,
  wake-now now prefers the Host's explicit `mode:'wake'` when `canSnoozeWake` is advertised (the
  re-snooze fallback remains for an older half), change/Undo and the `S` horizons stay, and a row
  states its proven repeated-snooze count when the record carries it (never invented).
- **Counters.** The page records `review.promoted`/`review.suppressed` and observed answer outcomes;
  the composition root keeps the deferral-write counters, so each decision is counted exactly once.
  All counters are local-only.

### Phase 7 History, export and settings (2026-11-16)

- **History** (`src/client/ui/register/` + `src/client/derive/register-view.ts`): the journal renders
  as **You decided** / **Closed automatically** with the in-flight band first, day groups inside each
  half, one filter band (period/source/kind/search + session chip), a truthful archive period and
  header, a visible failed-refresh alert with Retry, paging-preserving refresh, a tab-level notice
  seat that survives the row leaving, and "Take it back" explained for waiting rows. "Register" is
  now internal-only: no user-visible string, ARIA label or export HTML uses it.
- **Export** (`src/client/ui/register/export-dialog.tsx`, `src/client/export/download.ts`,
  `src/shared/export.ts`): the dialog previews exactly the population it will write (preview and
  collector read the same union; an empty selection disables Export), archive inclusion is a real
  union in every period, per-format privacy defaults are stated (excerpts off for CSV/HTML, on for
  JSONL), the determinism sentence names the export time, and schema 2 adds a plain-language summary
  to every file while keeping byte-determinism and the versioned header.
- **Settings** (`src/client/ui/settings/`): three consent questions with defaults and current values
  in words, a first-class "what leaves this machine" statement for extraction, an honest
  not-configured state from the new additive `SettingsValue.extractionAvailable` read field (absent
  on an older Host = no claim), row-attributed save/conflict/load-failure feedback, a re-read on
  every mount (never at boot), and the "Open items capture" nav name. The host owns the Settings
  shell, so discoverability is copy-only (a pointer from Review's empty state), with the missing
  programmatic doorway recorded as a known limit.
- **Bundle discipline:** the History/export rewrite shipped with 58 orphaned locale keys pruned
  (after checking dynamically built key families), which kept the client under the 400 KiB budget
  while the phase added surface.

## Layout

Container queries on the page root, base rules written for 300px:

- **narrow (<640px)**: list, or the selected item as a pushed full page (back
  control in the detail header);
- **medium (640–879px)**: one column, selected row expands in place;
- **wide (≥880px)**: list column + independently scrolling detail column.

The top inset pads by `--dsh-frame-top-clearance`; rc1 used a static 28px resting
inset and did **not** implement the Plugins-page compact header. The current shell: inline inset
`clamp(24px,4vw,48px)` (20px <768), sticky page bar compacting 28px→16px, content
max 960px, 32px section rhythm, 48px bottom padding (S-01, OD-17). Phase 1 also
ships the theme typography roles, content-card material, hover/pointer rules and
the static style audit; the remaining phase 2 (`AnimatedRows`, page
`DisclosureRow`/`StateDot`, single detail mount, shortcut hints) is pending.

## Tests

`tests/client/**` with vitest (full suite at the 0.4.0-rc.2 compatibility gate:
**103 files, 1,612 passed, 3 skipped**): page store, derivations + counts invariant,
transport envelope/error mapping, every row variant, page loading/empty/offline
states and the workspace lens, nav badge, register paging/filters/export, card
and panel suites, and the `en`/`zh` dictionary parity. Component suites are jsdom
(`// @vitest-environment jsdom`) and mock
`@deepseek-ai/dsh-client-ui-primitives` with a local stand-in
(`tests/client/primitives-mock.tsx`): in `0.4.0-rc.2` the package root is an
empty Host entry while the browser module table resolves the root specifier to
the client entry, so the mock follows the browser resolution without bundling
the real primitives into tests. The screenshot harness aliases the same
specifier to the installed package's client source entry. The suites cover
primitive-usage DOM assertions, paging/counts/keyboard/nav-since/empty-scan,
History/export/settings and single-detail behaviour.

`tsconfig.json` has `DOM`/`DOM.Iterable` lib, `jsx: "react-jsx"` and the
`src/**/*.tsx` / `tests/**/*.tsx` includes; the host half is unaffected.

## Verification

```sh
./node_modules/.bin/tsc -p tsconfig.json --noEmit
./node_modules/.bin/vitest run             # full suite
node scripts/build.mjs                     # host + client bundles, contract checks
node scripts/smoke.mjs                     # 0 session-log writes
node scripts/style-audit.mjs --strict      # 0 findings (part of `verify`)
node scripts/a11y-audit.mjs --strict       # 0 findings (part of `verify`)
node scripts/ui-shots.mjs                  # screenshot matrix
```

The rendered visual review and the manual browser pass are human sign-offs and
are not claimed by the commands. The gate record is [`../VERIFY.md`](../VERIFY.md).
