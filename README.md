# dsh-open-items

**One place for the decisions waiting on you.** A DeepSeek Harness plugin that keeps a durable register of the decisions, approvals, questions and blockers an agent session leaves open — so you can answer them from one place, days later, without reopening the chat.

> **Status:** `0.1.0-rc.3` — release candidate, pre-1.0 · DeepSeek Harness `^0.4.0-rc.2` · Node.js `^24.22.3 || >=26.13.1` · MIT.
> Local-first: items live under your `DSH_HOME`, never in the Session log, and nothing leaves the machine unless you configure and opt in to model-assisted extraction.
>
> **Unreleased updates:** the pointer seats, session-header entry and current-chat panel described below, plus the DSH `0.4.0-rc.2` / Node 24.22.3 / React 19 compatibility update, are recorded under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md). The package version stays `0.1.0-rc.3`; no new release or tag has been cut.

## Why this exists

A long agent session ends with work still waiting on you: a question, an approval, a choice between options, a plan that needs a sign-off. Then the chat scrolls away, the tab closes, and the decision is stranded in a transcript you will not reread.

The transcript is a stream, but decisions are not. This plugin turns session evidence — committed events, the agent's own declarations and the final prose of a turn — into a durable register of attention, and carries your answer back into the work with evidence of what actually happened. It is not a task manager and not a second transcript.

A few principles shape it:

- **Evidence first, guesses behind a gate.** Facts from the session log come first. An inferred prose decision only becomes a *suggestion* you confirm or suppress, and nothing inferred counts as "Needs you" until you say it does.
- **The register outlives the chat.** Items are durable and install-wide, not session-scoped: a session may be archived or deleted and the register still answers "what did I decide, and when?".
- **Answers carry evidence.** Applied, sent, recorded and failed are distinct claims with distinct evidence. A reply is never "answered" because it was queued, and an approval is never "granted" because a message said so.
- **The model is a guest.** The agent may declare items and read open items through one tool, but capture never depends on a model call, and the only egress path is opt-in and bounded.
- **Never corrupt the harness.** The plugin never writes plugin-defined events to the Session log, keeps its harness contact to public and duck-typed seams, and reports version skew instead of guessing.

## What it does

- **Captures open loops from sessions** — blocked approvals, unanswered questions and plan reviews, interrupted turns, blocked goals, unsettled background jobs, and — inferred and confirm-first — prose decisions from the end of a turn and plans left unfinished.
- **One page for triage** — a flat urgency-first **Needs you** queue (blocking first, then severity, then longest waiting), **Review** for inferred suggestions, and **History** for the journal. Snoozed is a filter inside Needs you; grouping by session or workspace, a sort control, one filter band, whole-population search where the host supports it, a "new since last visit" chip, cursor paging, bulk dismiss/snooze and a shortcut sheet sit alongside it.
- **Confirms, never guesses** — inferred items wait in **Review** as suggestions with their quote and turn. "It's an item" promotes one (correcting the guessed kind or title first, if you like); "Not an item" suppresses it for good; siblings from one turn can be decided as a group with per-item results.
- **Answer in place** — choose an option, write a reply, allow once or deny. The answer travels on the strongest delivery track this harness supports, with applied / sent / recorded / failed outcomes and Retry; the next row is selected automatically so triage keeps moving.
- **A deferral you can find again** — **Not now** (snooze) sets a stated return time; the row shows when it wakes, the filter carries a count, and a deferral can be changed, woken now or undone.
- **Pointer seats and the current-chat panel** — the Turn-tail raise banner is one line with the raised count and **Review**; the `open_items` tool row is the same counted pointer for a raise and a quiet summary for any other result. Neither shows item rows, a pager, options or answer controls. The session-header **Open items** action opens the current chat's panel, which lists that chat's Needs-you cards (with title, detail, quote and answer controls) plus one Waiting-on-the-agent line; a harness-owned ask is a hand-off card. Cards also carry Dismiss, Snooze (the **Not now** control), Open in Open items and Open in new chat (an unsent draft in the item's workspace). The page keeps the cross-session triage, Review and History.
- **History and export** — a two-half journal (**You decided** / **Closed automatically**) with the Waiting-on-the-agent band first, one filter band, an archive period, Reopen and Delete forever; each closure carries its outcome, delivery track and evidence where it travelled. Export previews exactly the population it writes and produces deterministic CSV, JSONL or self-contained HTML.
- **Agent-facing tool** — `open_items` raise / list / resolve / dismiss, with subagent roll-up to the root conversation and a deliberately terse, bounded result.
- **Settings → Open items capture** — three plain-language consent questions: model nudge (off by default), prose candidates (on), and model-assisted extraction (off, with the exact egress statement and whether this deployment configures it).

## Requirements

- **DeepSeek Harness** `0.4.0-rc.2` with the web GUI — the tested target. The plugin's `engines.dsh` range is `^0.4.0-rc.2`, and it composes that release's published seams. It is not dual-supported on the 0.2.2 line.
- **Node.js** `^24.22.3 || >=26.13.1` and **pnpm** on `PATH` (pnpm 11 is the tested version).
- **One DSH process per `DSH_HOME`**: the store assumes a single owning Host process and does not lock across processes.
- The package is **private and not published to npm** — install it from a checkout.

## Install

`lib/` is gitignored, so a fresh checkout must be built before it can load:

```sh
git clone https://github.com/maff1989/dsh-open-items.git
cd dsh-open-items
pnpm install
pnpm build

dsh plugin --profile web add "$PWD"
```

Then **restart the process that serves the GUI** (for example `dsh --profile web`, or the DSH app). The Host half opens its store, route and capture wiring at startup, so a first install needs a process restart rather than a browser refresh. Confirm the bundle row is present:

```sh
dsh --profile web --dump-config | grep -A8 open-items
```

The durable store lives at `$DSH_HOME/storages/open_items/` (with `$DSH_HOME` defaulting to `~/.dsh`) and is created at activation. On startup the plugin scans recent sessions once, so the page may fill in over the first few moments.

To remove the plugin, run `dsh plugin --profile web remove dsh-open-items` and restart. Your items are not deleted: they stay under `$DSH_HOME/storages/open_items/` and come back if you reinstall. Back up or reset the store with DSH stopped:

```sh
cp -a "${DSH_HOME:-$HOME/.dsh}/storages/open_items" ~/open-items-backup-$(date +%F)   # backup
mv  "${DSH_HOME:-$HOME/.dsh}/storages/open_items"   "${DSH_HOME:-$HOME/.dsh}/storages/open_items.old"   # reset
```

## Using it

1. **Items appear from work you already did.** The plugin folds committed session events (a bounded startup backfill plus a periodic re-scan), reads declarations the agent makes through `open_items`, and — when enabled — infers suggestions from the final message of a turn. An empty page explains what it scanned instead of looking broken.
2. **Triage in Needs you.** Open **Open items** in the left navigation. The default queue is flat and urgency-first: blocking items first, then severity, then the longest wait; an explicit sort (urgency / longest waiting / newest) and grouping by session or workspace are reader choices. Low-priority FYI items sit in their own collapsed group. Filters and search sit in one band, a "new since last visit" chip shows only the newest items, and Snoozed is a filter inside Needs you with its own count.
3. **Clear several at once.** Needs you supports selection, select-visible/all, batch dismiss or snooze with per-item results, one Undo and a count announced as one sentence. The keyboard covers J/K, Enter, Esc, primary+Enter, S, D and ? (the shortcut sheet); after an answer, dismissal or snooze the next row is selected and focused.
4. **Review suggestions.** **Review** lists inferred suggestions with the quote and turn that produced them. "It's an item" promotes one — correct the guessed kind or title first if the check was wrong — and "Not an item" suppresses it for good. Suggestions from the same turn collapse into one group you can decide together, with per-item results. Unreviewed suggestions expire after the deployment's window (14 days by default) and Review says how many closed automatically and why, with a link into History; expiry writes no suppressor, so a later raise can bring the item back.
5. **Answer or defer.** Select an item and use its controls: an option, a sentence, **Allow once** / **Deny** for approvals (both behind a confirmation, because this is a permission decision, not a click). If the session is idle, the plugin asks before sending, because **sending resumes the session and spends a turn**; a running turn is steered instead. The approval confirmation dialog is the explicit wake consent for an approval decision. A Host `confirmation-required` refusal (the session went idle after the plan) reopens that wake step and retries with the same delivery id. **Not now** (snooze) sets a return time, **Wake now** brings it back early, and dismiss or snooze can be undone.
6. **Check what happened.** The row reports applied, sent, recorded ("saved, not sent") or a named failure with Retry. A settled record moves to **History**, where it shows the delivery track, the evidence and whether the session acknowledged it; an unacknowledged answer waits in the **Waiting on the agent** band.
7. **In the session.** The Turn-tail raise banner is one line — the raised count and **Review** — and the `open_items` tool row is the same counted pointer for a raise or a quiet summary for anything else; neither carries item rows, a pager or answer controls. Both open the current chat's panel at the item, or the session-scoped page when the right sidebar is unavailable. The session-header **Open items** action is always there and never opens on its own. The right-panel **Open items** tab shows this chat's Needs-you cards and one Waiting-on-the-agent line; it has no Review, History or cross-session counts. A harness-owned ask is a hand-off card to its own card, never a second answer control. A recorded answer is terminal: there is no post-record send.
8. **Look back, export, adjust capture.** History splits into **You decided** and **Closed automatically**, with the Waiting-on-the-agent band first, one filter band (period, source, kind, search, session), an archive period, Reopen and Delete forever. **Export History…** previews exactly the population it will write (including whether archived records and transcript text are in it) and produces deterministic CSV, JSONL or self-contained HTML. **Settings → Open items capture** holds the three consent questions below.

Settings → **Open items capture** has three plain-language questions, saved immediately with no Save button:

| Setting | Default | What it does |
|---|---|---|
| Model nudge | **off** | Tells the agent, while ending a turn on a decision, to declare it with `open_items` and resolve it after you answer. |
| Prose candidates | **on** | Allows the end-of-turn check that proposes suggestions from the agent's final message; a match appears in Review and never counts as "Needs you" until confirmed. |
| Model-assisted extraction | **off** | Only functions when the deployment also configures an extraction provider and model; the row says whether it does and states exactly what leaves the machine. See [Data and privacy](#data-and-privacy). |

Each row shows its default and its current value in words. An unconfigured extraction deployment says "Not configured by this deployment" and disables the switch unless it is already on, so consent can always be withdrawn.

## Agent access

`open_items` is the only synchronous model-facing seam. A tool call can never grant an approval, promote or suppress a candidate, or read a recorded decision.

| Action | What it does |
|---|---|
| `raise` | Declares a decision, question, approval, plan review, blocker, risk, follow-up or task, with optional options, severity, blocking flag and a supporting quote. One item per real decision is the contract's guidance. |
| `list` | Reads the open items in triage order (severity, then longest waiting), with a status filter; at most five rows and a bounded preview per row. |
| `resolve` | Records the answer the user gave in conversation. It records, it does not deliver anything to the session. |
| `dismiss` | Drops an item that is no longer needed. |

Subagents and teammates may raise items; they roll up to the parent conversation, labelled with the asking session. They cannot resolve or dismiss. A re-raise of a still-live item with the same kind and title in the same conversation returns the existing item instead of creating a duplicate.

Two optional model-adjacent surfaces are **off by default**: the model nudge (a short system-prompt section, registered only while its setting is on) and model-assisted extraction. The tool's returned text is explicitly framed as untrusted display content, not instructions.

## Data and privacy

```text
<DSH_HOME>/storages/open_items/     # the durable register: one JSON document per record,
                                    # plus an install identity and the settings/backfill metadata
<DSH_HOME>/open-items/store.json    # legacy P0 document, imported once and renamed .migrated
```

- **No plugin-defined Session-log events.** The Session log is read-only evidence to this plugin, and the item's own history is its audit trail. When you answer, the answer is delivered as an ordinary user message carrying an attribution notice — written by the harness, not as a custom event type.
- **No telemetry and no sync.** The browser half talks only to the same-origin `/api/open-items` route, and exports are generated locally.
- **One opt-in egress path.** Model-assisted extraction can send the bounded final assistant text of a *new live prose-candidate turn* to the model your deployment configures. It requires both a deployment config (`extractionProvider` **and** `extractionModel`) and the Settings toggle; with either missing, nothing leaves the machine. It never runs over historical candidates, any failure or timeout leaves the candidate unchanged, and it was not exercised against a live provider in this work.
- **Local trust.** Records are unencrypted JSON under your profile: anyone who can read `$DSH_HOME` can read them, and the plugin adds no encryption or access control beyond filesystem permissions and the local owner-peer route fence.
- **The tool can expose item titles across sessions.** `open_items list` is profile-wide: a session that calls it can see stored item titles and bounded previews raised elsewhere. It never returns recorded decision text.
- **Answers are kept by default.** Answers and dismissals stay in the register; after 365 days the active register archives them (body and quote dropped, the decision kept). A 5,000-record safety cap prunes the oldest archived rows with a visible "earlier records pruned" flag, and the 500-live-item cap archives the oldest lower-priority items rather than deleting them. Apart from that cap pruning, only an explicit, confirmed delete removes a record everywhere, as a tombstone.

## Configuration

Deployment knobs live in the plugin's Loader row (`cordis.patch.yml`; validated by the plugin schema). The defaults are the shared limits:

| Key | Default | Meaning |
|---|---|---|
| `storePath` | `''` | Legacy P0 document to import once; empty means `<DSH_HOME>/open-items/store.json`. Not the live store. |
| `maxLiveItems` | `500` | Cap on live items (10–10,000); a breach archives the lowest-priority items, never deletes. |
| `listLimit` | `20` | Default page size of the `open_items` list action (1–200). |
| `activeResolveDays` | `365` | Days a resolution stays in the active register before archiving (1–3,650). |
| `maxResolvedRecords` | `5000` | Resolution safety cap (100–100,000); oldest archived rows prune first, visibly. |
| `acknowledgementWindowHours` | `24` | Hours to wait for session acknowledgement before recording "no acknowledgement observed" (1–720). |
| `rescanIntervalMinutes` | `15` | Minutes between bounded periodic re-scans of session logs (1–1,440); schema default fills it. |
| `candidateDecayDays` | `14` | Days an unreviewed suggestion stays open before the sweep closes it as *expired — not reviewed* (0 disables, 0–3,650). |
| `extractionProvider` / `extractionModel` | `''` / `''` | Opt-in model-assisted extraction route and model; either empty disables extraction entirely. |
| `extractionDailyBudget` | `20` | Extraction calls per UTC day, per process (0–500; `0` disables calls). |
| `extractionTimeoutMs` | `8000` | End-to-end deadline per extraction call (1,000–60,000 ms). |
| `extractionMaxInputBytes` | `8192` | Byte cap on the assistant text sent in one extraction prompt (1,024–65,536). |

User preferences are the three settings questions described in [Using it](#using-it); they are stored as a versioned record in the same domain and served over the same route.

## Under the hood

- **Two halves, one route.** The Host owns truth and action: the `open_items` storage domain, the capture fold, the model tool, the reply/delivery engine and retention. The browser owns presentation and intent: the page, pointer seats, session-header entry, current-chat panel, History, settings and the deterministic export, generated locally from shared record types. They talk through one versioned JSON route, `POST /api/open-items`, with capability flags so a surface can degrade instead of guessing.
- **An evidence ladder.** Detection is a pure, replay-safe fold over committed session events: the same log yields the same artifacts, and every family names what closes it. Authored state — raises, answers, dismissals, snoozes, suppressors, settings — is durable and compare-and-set; it is never recomputed from a log. The view merges both into one snapshot, so no surface can contradict the count that sent you there.
- **Capture is bounded and resumable.** A startup backfill covers recent root sessions (200 sessions / 90 days), a periodic re-scan catches closures that happened outside the live process, and a live fold handles each session as it commits. All detection state is checkpointed beside a per-session cursor.
- **Delivery is evidenced, not optimistic.** Three tracks — settle the shipped live card, ask the Host to settle a continued question, or send a session message (steer a running turn, or wake an idle one only with explicit confirmation). An unconfirmed explicit send that would wake an idle or cold session is refused with `confirmation-required` before any write; the surface repeats the wake step with the same delivery id. Each attempt records its track, state, evidence and failure reason; "unknown" is never reported as success. A pure record appends no delivery attempt and is not next-turn acknowledgement-eligible unless the model recorded the answer from the session.
- **Three independent versions.** The wire protocol (`1`), the durable domain format (`1`) and the record schema (`3`) version separately and are reported by the identity probe; a skew is surfaced as a truthful restart banner rather than a silently stale list. Migrations are idempotent and never fatal, and corrupt records are quarantined instead of failing the store.
- **TypeScript ESM, React 19 browser half, Cordis services, esbuild bundles.** The host bundle and the client bundle are built locally; the client stays under a 400 KiB contract, and the built host bundle is smoke-tested on fake services inside `pnpm verify`.

## Current limitations

- **Release candidate.** This is `0.1.0-rc.3`, pre-1.0: the version and the durable formats may change, and the package is installed from a checkout rather than npm.
- **Prose capture is a heuristic.** It reads only the agent's final message of a turn (a trailing ask section, or a strict single-ask fallback). It can miss decisions — asks inside nested lists, tables or other structure are not parsed — and its guessed kind can be wrong, which is why it produces suggestions you confirm rather than items. It is bounded to a few suggestions per turn and a small open set per session.
- **The unfinished-plan aggregate is coarse:** one suggestion per session, not per task, and it closes only when the whole plan is completed.
- **Team-task capture is disabled:** no task items are detected from session events until its liveness gate is redesigned (an agent can still declare one explicitly).
- **Open items are not archived by age.** The live-item cap can move the lowest-priority items out of Needs you, and resolved records archive after the active window; candidate suggestions alone expire on a time window. Snoozed rows do show their wake time and can be changed or woken.
- **The archived live-item state has no lens yet.** The read model can request cap-archived items, but the page exposes no control for that lens; History's Archive period shows the archived retention class instead.
- **Approvals are one-shot.** A mirrored approval is decidable only through the shipped live card while it exists; an authored approval is sent to the session as a message and may resume it and spend a turn. The approval confirmation dialog is the explicit wake consent. Nothing is grantable retroactively.
- **Acknowledgement is only what the log proves.** After the 24-hour window an unproven answer reads "no acknowledgement observed". A recorded (not sent) answer is reported as recorded rather than sent, and it offers no post-record send. A browser record without a delivery attempt is not eligible for next-turn acknowledgement; a model-recorded answer from the session is.
- **Live-ask settling is deployment-dependent.** Track 1 depends on the shipped client's pending-interaction carrier (one interaction per session, fail-closed), and track 2 needs a continued timed question. Where a track is unavailable, the surface says so instead of offering a control that cannot work.
- **Search scope depends on the host.** Whole-population search and host-side sort are used only when the host advertises them; otherwise the page searches the loaded items and says so.
- **Pull-only surfaces.** There is no push channel: the page re-reads on open, focus, visibility return, connection reset and a 60-second poll while visible; the current-chat panel re-reads on its visible edge and after writes; the pointer seats read the recorded card metadata and hydrate no record.
- **The panel is current-chat only.** It lists this chat's Needs-you cards and its waiting count; Review, History and cross-session counts live on the page. It does not read the register or a global capability probe.
- **One Host process per store.** There is no cross-process locking, so do not share a `DSH_HOME` store between concurrent DSH processes.
- **Settings has no programmatic doorway.** The host owns the Settings shell, so the pointer from Review is copy, not a control that opens the section.
- **The built-in Chat preset does not offer the tool.** In DSH `0.4.0-rc.2` the built-in Chat mode's tool allowlist excludes `open_items`, so agents there cannot raise or settle items through the model tool. Capture, the page, the panel and the pointer seats still work; use an agent preset that includes the tool when you need the model-facing actions.
- **Part of the keyboard map is deferred:** option keys, open-session and focus-filter are not bound; movement, opening, clearing, sending, snooze, dismiss and the shortcut sheet are.
- **Extraction is unverified against a live provider.** The opt-in model-assisted extraction path is wired and bounded but was not exercised against a live provider in this work.

## Development

```sh
pnpm install
pnpm verify   # typecheck + static style audit + tests + host/client build + fake-domain smoke
```

`pnpm verify` is the definition of green. The individual gates are also runnable: `pnpm run typecheck`, `pnpm run test` (Vitest: unit, capture, delivery, client, export and end-to-end composition suites), `pnpm run build`, `pnpm run smoke`, `pnpm run style`, `pnpm run a11y`, `pnpm run package:check`. Two heavier gates are opt-in and non-hermetic: `OI_PERF=1 ./node_modules/.bin/vitest run tests/perf` for performance budgets, and `node scripts/acceptance.mjs` for a real-corpus acceptance pass (it needs `zstdcat` and a readable `$DSH_HOME`, and writes a gitignored report). A fresh checkout must be built before installing, because `lib/` is not committed.

| Path | Contents |
|---|---|
| `src/host/` | Host half: storage domain, capture folds/projection/backfill, route, model tool, reply/delivery engine, retention, extraction, config |
| `src/shared/` | Record schema, wire protocol, validation, export generator |
| `src/client/` | Browser half: transport and stores, the page, pointer seats, session-header entry, current-chat panel, History, settings, export, locales |
| `tests/` | Unit, capture, delivery, client, export, e2e, perf and acceptance suites |
| `scripts/` | Build, smoke, package, style, accessibility and acceptance commands |
| `docs/` | Maintainer design and context documentation (architecture, bounded contexts, specs, ADRs) |

Contributions are welcome: run `pnpm verify` before opening a pull request, add tests for behaviour changes, keep the client bundle inside its budget, and update both locale dictionaries when copy changes. There is no CI workflow yet, so `pnpm verify` is the gate. Release evidence and history live in [`VERIFY.md`](VERIFY.md) and [`CHANGELOG.md`](CHANGELOG.md).

## License

MIT — see [LICENSE](LICENSE). This is an out-of-tree, third-party plugin, not part of the DeepSeek Harness distribution.
