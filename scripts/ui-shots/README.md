# Component preview + screenshot harness

Development-only tooling for the shared components
(`src/client/ui/components/`), the Phase 4 page (`src/client/ui/page-v2.tsx`),
the Phase 5 pointer seats and current-chat panel
(`src/client/ui/card/RaiseBanner.tsx`, `src/client/ui/panel/OpenItemsPanel.tsx`)
and the Phase 7 read/consent surfaces
(the History tab `src/client/ui/register/register-tab.tsx`, its
`export-dialog.tsx`, and `src/client/ui/settings/SettingsPage.tsx`). It renders
the **real components** from the fixture catalogue in a `file://` page and
screenshots the Phase 0 state matrix in headless Chromium, plus the Phase 8
release evidence set (one representative width per scenario family at 200 % zoom
and in RTL), so visual review is
by diff instead of by unit test. Nothing here ships: `scripts/` is outside the
built `lib/`, and the output is gitignored (`.plans/`).

## Commands

Run from the repository/worktree root (no `pnpm`, no server, no network; the only
requirements are Node 24, the repo's `esbuild` dev dependency and
`/usr/bin/chromium`):

```sh
node scripts/ui-shots.mjs --list            # scenario catalogue + matrix + release set
node scripts/ui-shots.mjs                   # full run (388 screenshots)
node scripts/ui-shots.mjs --only=page       # the Phase 4 page (104 screenshots)
node scripts/ui-shots.mjs --only=card       # the raise banner (16 screenshots)
node scripts/ui-shots.mjs --only=panel      # the current-chat panel (40 screenshots)
node scripts/ui-shots.mjs --only=history    # History tab (40 screenshots)
node scripts/ui-shots.mjs --only=export     # export dialog (40 screenshots)
node scripts/ui-shots.mjs --only=settings   # Settings section (40 screenshots)
node scripts/ui-shots.mjs --only=queue,detail
node scripts/ui-shots.mjs --only=states --widths=390   # quick smoke (no release shots)
node scripts/ui-shots.mjs --only=card,panel --widths=1440   # pointer and panel at 1440
node scripts/ui-shots.mjs --only=page --widths=1440    # page states at 1440 + release triage
node scripts/ui-shots.mjs --force-css       # re-extract host CSS, then render
node scripts/ui-shots/extract-css.mjs       # regenerate host CSS only
```

- Host CSS is extracted automatically when the cache is missing. `extract-css.mjs`
  reads the installed DSH packages (`DSH_INSTALL_DIR` selects the DSH install;
  `DSH_HOST_ROOT` overrides its `node_modules/@deepseek-ai` path): the theme
  package's eight `src/styles/*.css` sources (design tokens, light + dark), the
  host web-frontend `index-*.css` and any other CSS assets (concatenated into
  `host-vendor.css`, empty when there is no separate vendor sheet), and the fonts
  those sheets reference.
- esbuild bundles `scripts/ui-shots/entry.tsx` into `preview.js` + `preview.css`.
  The primitive components' `.module.css` files are part of that bundle, so the
  class names and values match the components exactly. Because the primitives
  package root is an empty Host entry in `0.4.0-rc.2`, the harness aliases that
  specifier to the installed package's client source entry.
- The page scenario additionally injects the real `PAGE_V2_STYLES` (the page's
  own frame and container queries), because the composition root owns that
  stylesheet's injection just like the component sheets.
- The `card` and `panel` scenarios additionally inject the real `CARD_STYLES` /
  `PANEL_STYLES` plus the shared `ROW_STYLES` units they compose with (the kind
  mark, the answer form and the detail units). Those sheets are scoped to those
  scenarios so the existing component shots keep their current pixels.
- The `history` and `export` scenarios inject `PAGE_STYLES + ROW_STYLES +
  REGISTER_STYLES` (the page's shared state/banner/search units, the kind and
  detail units, and the History section sheet); `settings` injects the real
  `SETTINGS_STYLES`. Both are scoped to their scenarios.
- Chromium runs with `--headless=new --remote-debugging-port=0 --no-sandbox`
  and a private profile. CDP drives `Emulation.setDeviceMetricsOverride` (exact
  CSS width, dpr 1, scrollbars painted) and `Page.captureScreenshot`.
- The release evidence set is part of every run: one representative width per
  scenario family, captured at 200 % zoom and in RTL in both themes. `--list`
  prints the families, modes and total; `--only`/`--widths` filter it the same
  way they filter the matrix — a family runs only when its scenario is selected
  and its width is one of the requested widths.
- 200 % zoom is emulated with the device metrics: the CSS viewport is half the
  family width at `devicePixelRatio: 2`, so the screenshot keeps the matrix
  width in device pixels while layout, media queries, container queries and
  clipping see the halved CSS viewport — the reflow a browser zoom produces. A
  CSS `zoom: 2` on the page root was rejected because it leaves media queries at
  the unzoomed width (measured: Settings rows stay side-by-side instead of
  stacking below 479 px).
- RTL captures load the preview with `?dir=rtl`, so the direction is set before
  React mounts (a first-paint render), not toggled on the loaded page. The
  harness reads the direction from the document element, which is the whole
  RTL mechanism these surfaces need: their sheets use logical properties, no
  primitive selects on `[dir]`/`:dir()`, and user text carries `dir="auto"`.

## Scenarios and matrix

| scenario | components rendered |
| --- | --- |
| `queue` | `QueueHeader`, `FilterBar`, section + Session `GroupHeader`s (one collapsed), `QueueRow` list from `queueFixture()` |
| `review` | `ReviewRow` idle / selected / pending / refused+retry / long title |
| `detail` | `ItemDetail` with option, free-text, approval, disabled and inline-wake `AnswerForm`s; open `SnoozeMenu`; inline and toast `OutcomeNotice`s |
| `states` | `StatePanel` loading, empty, filtered-empty, offline, error, skew, diagnostics and read-failed guard |
| `bulk` | `BulkBar` selected / pending / with-undo |
| `shortcuts` | `ShortcutSheet` open over a small queue |
| `settled` | read-only `ItemDetail` for a settled record (the History record detail) |
| `page` | real `QueuePageV2` over a fake injected face: shipped flat urgency queue + one selected detail; `state=grouped` (Session-grouped list), `state=empty` (empty section), `state=review` (Review section: folded 3-suggestion sibling group, two lone suggestions, automatic-closure notice with its reason disclosure open), `state=review-expanded` (same review data, sibling group unfolded) |
| `card` | real `RaiseBanner` in a conversation seat: one counted line ("3 items raised") and its Review action, from a recorded `open_items` result with card metadata version 2 |
| `panel` | real `OpenItemsPanel` current-chat panel in a right-sidebar box: three Needs-you cards (two tool-raised with answer forms, one harness-owned hand-off), one Waiting-on-the-agent line and the footer; `state=empty`, `state=offline` (cold failed read) |
| `history` | real `RegisterTab` over a fake `RegisterStore`: honest header, one filter row, waiting band, **You decided** and **Closed automatically** day groups; `state=archive` (archive period with archived rows), `state=empty` (All-time empty state) |
| `export` | real `ExportDialog` open over a modelled History backdrop: format tabs, archive option, per-format/privacy lines, exact preview count, determinism sentence, Export action; `state=archive` (archive period, archive included), `state=empty` (nothing to export → Export disabled) |
| `settings` | real `SettingsPage` over the real settings controller and a fake `SettingsTransport`: three consent rows with defaults/current values, the extraction egress statement; `state=unavailable` (deployment configures no extraction model), `state=failed` (first read fails) |

### State matrix

Matrix: scenario state families × widths `1440, 1080, 880, 640, 390, 320` ×
themes `light, dark`, plus RTL light/dark for `queue` and `detail` —
`page` has eight states (default, grouped, empty and five Review states), `card`
one, `panel`, `history`, `export` and `settings` three each and the other seven
one, so (7 + 18) × 6 × 2 + 2 × 6 × 2 = **360 PNGs**. The pre-Phase-7 `history`
component shot (the read-only `ItemDetail`) is named `settled` from Phase 7 on,
so that `history` names the tab; its rendering is unchanged.

### Phase 8 release evidence set

Layered on top of that matrix, and unchanged by it: one representative width per
release family, captured in both themes at 200 % zoom (`-zoom200`) and in RTL
(`-rtl`) — 7 families × 2 modes × 2 themes = **28 PNGs**, for **388** in a full
run.

| release family | scenario state | width | why this seat |
| --- | --- | --- | --- |
| page triage | `page` (default) | 1440 | shipped flat urgency queue; at 200 % the 720 CSS px viewport is its narrow single-pane layout |
| page review | `page state=review` | 880 | Review section with the folded sibling group and the automatic-closure notice |
| card | `card` (default) | 1440 | raise banner in its chat column (760 px max), narrowed to 680 px by the zoomed viewport |
| panel | `panel` (default) | 1440 | the 390 px right-sidebar box with the current-chat cards, inside a 720 CSS px host viewport |
| history | `history` (default) | 1080 | History journal and filter row at 540 CSS px |
| export | `export` (default) | 1440 | export modal over its backdrop in a 720 CSS px viewport |
| settings | `settings` (default) | 880 | consent rows below the 479 px stacking rule (440 CSS px at 200 %) |

File names: the state matrix is
`<scenario>[-<state>]-<width>-<theme>.png`, the legacy RTL entries are
`<scenario>[-<state>]-<width>-<theme>-rtl.png` (`queue`/`detail` at every width),
and the release entries are
`<scenario>[-<state>]-zoom200-<width>-<theme>.png` /
`<scenario>[-<state>]-rtl-<width>-<theme>.png`, all in
`.plans/ux-remediation/shots/`. Each state-matrix capture is viewport-sized at
dpr 1 (the release `-zoom200` captures run at dpr 2, see above); the viewport
height is the rendered content height (capped at 3200 CSS px, with a warning
when clipped). A `-zoom200` capture keeps the family width in device pixels, so
its PNG height is twice the CSS layout height it measured (900 CSS px → an
1800 px PNG), and the file lines up with its LTR and RTL siblings at the same
width (e.g. `page-zoom200-1440-light.png` is a 1440×1800 px PNG of a 720×900 CSS
px layout). The command prints a summary table with every file, its pixel size
and the `200 % zoom` marker.

The run exits non-zero on a page JS error, a console error, a missing or
zero-dimension screenshot, a size mismatch, or a browser/navigation failure.
Horizontal overflow is reported as a warning (with the scenario/width and, for
the release set, the mode), not a failure.

The page, card, panel and Phase 7 scenarios are also openable by hand:
`preview.html#scenario=page`, `#scenario=page&state=grouped`,
`#scenario=page&state=empty`, `#scenario=page&state=review`,
`#scenario=page&state=review-expanded`, `#scenario=card`,
`#scenario=panel`, `#scenario=panel&state=empty`,
`#scenario=panel&state=offline`, `#scenario=history`,
`#scenario=history&state=archive`, `#scenario=history&state=empty`,
`#scenario=export`, `#scenario=export&state=archive`,
`#scenario=export&state=empty`, `#scenario=settings`,
`#scenario=settings&state=unavailable`,
`#scenario=settings&state=failed`. The release modes are reproducible by hand
too: append `&dir=rtl` (e.g. `#scenario=settings&dir=rtl`) for the RTL render,
and use the browser's own zoom (Ctrl/Cmd +) for 200 % — the driver's zoom
evidence comes from device-metric emulation, so it is not a URL parameter.

## Real vs modelled

**Real (rendered by the real code):**

- component DOM, ARIA, class names and copy: `entry.tsx` imports the shared
  barrel, the card dictionary (`card-locales.ts`), `fixtures.ts`, the real
  English dictionary (`tests/client/components/test-translate.ts`) and the copy
  contract;
- the Phase 4 page: `QueuePageV2` itself, a real `createPageStore()`, the real
  `createFeatureFlags({ 'page.v2': true })`, `createAnswerSignalStore` and
  `createDiagnostics`, and every component it renders. The default state is the
  shipped flat urgency queue; `state=grouped` seeds Session grouping through the
  real page store (a reader-reachable view, not the default); `state=empty` uses
  a zero-row snapshot through the same page; `state=review` /
  `state=review-expanded` open the store's `candidates` tab (the Review section)
  and render the real sibling-group projection, `ReviewRow`s and
  `hello.candidateExpiry` notice;
- the Phase 5 raise banner: `RaiseBanner` itself, its shared `PointerLine`, the
  real Turn→raises read (`raisesOfTurn`/`raisedItemsOf`) and the real card
  metadata reader (`parseCardMeta`/`raiseRowsOf`). The fake Chat target only
  supplies the Turn's Location keys and the recorded `open_items` tool-result
  node, which is exactly the slice the component declares;
- the Phase 5 panel: `OpenItemsPanel` itself, a real `createPanelStore` over a
  fake `InboxTransport`, the real `derivePanelView`/`panelControlOf`/
  `choiceModelOf` rules and the real `PanelCard` composition (its `AnswerForm`,
  `OutcomeNotice` and `SnoozeMenu` included); the footer is the body's own. It
  has no Review hand-off or History disclosure;
- the Phase 7 History tab: `RegisterTab` itself, the real `RegisterRow` and its
  source glyph/word, decision headline, provenance, detector code and
  acknowledgement line; the shipped `splitRegisterItems`/`pageGroups`/`summaryOf`
  rules produce the honest header, the in-flight band first, the **You decided**
  / **Closed automatically** split and the per-day groups/counts; the filter row
  is the tab's own shipped `Menu` selectors and search input, and the archive
  period uses the tab's own archive header/note and day-count copy;
- the Phase 7 export dialog: `ExportDialog` itself (the shipped `Modal` with
  title, description, close, format `SegmentedControl`, two `Checkbox`es,
  footer), its real `defaultIncludeExcerpts` defaults, its `exportPreviewOf`
  count/inclusion/exclusion rules, the per-format description, the transcript
  and archive notes, the determinism sentence with the frozen export time, and
  the disabled Export state when nothing matches;
- the Phase 7 Settings section: `SettingsPage` itself over the real
  `createSettingsController`, so the three question rows, the
  default/current-value sentences, the extraction egress statement, the
  deployment-unavailable hint and disabled switch, and the first-read-failed
  alert/Retry state all come from the page and controller;
- the Phase 7 data shapes: register records are the real test fixture factories
  for answered/dismissed/recent/superseded/detected/in-flight/archived rows; the
  settings record is the shipped `SettingsRecord` (`schemaVersion: 1`, CAS
  `version`, three booleans) and the fake transport returns the real
  `SettingsValue` shape;
- the Phase 5 data shapes: the banner's rows are the host `toCardItems` shape
  recorded in `tool/result.meta`, in a version-2 `CardMeta` with action `raise`;
  panel records are built with the components' own deterministic `makeItem`
  factory and the store's real session filtering;
- the page snapshot's shape: an `InboxSnapshot` built from the fixture catalogue
  whose sessions, workspaces and counts are derived with the shipped predicates
  (`isNeedsYouRecord`/`isCandidateRecord`), and a `hello` at the shipped
  protocol/domain versions with every capability advertised; the Review states'
  `hello` carries a `candidateExpiry` report in the shipped
  `CandidateExpiryReport` shape (`closed`, `lastClosedAt`, ordered `reasons`), so
  the notice and its reason families come from the page's own rules;
- component styles: `QUEUE_COMPONENT_STYLES + DETAIL_COMPONENT_STYLES` are
  injected by the entry, exactly as the composition root will inject them;
  `CARD_STYLES` and `PANEL_STYLES` are injected for their scenarios together
  with the `ROW_STYLES` units those sheets compose with (kind mark, answer
  form, detail units), which the composition root injects as part of
  `CLIENT_STYLES`; the Phase 7 scenarios inject the real `REGISTER_STYLES`
  (with `PAGE_STYLES`' shared state/banner/search units and `ROW_STYLES`) and
  `SETTINGS_STYLES` the same way;
- the page's own frame and container rules: `PAGE_V2_STYLES` is injected by the
  entry, as the composition root does;
- primitive component styles and their local class names: esbuild's CSS-modules
  output (`preview.css`) from the primitives package's own `.module.css` files;
- host theme tokens and base CSS, in both themes (`body[data-ds-dark-theme]` is
  the dark switch);
- the product-icon sprite: the theme plugin normally mounts
  `ICON_SYMBOLS` as `<symbol>` definitions; the preview replicates that mount
  from the same artwork (icons would otherwise be empty `<use>` references);
- the one app-level utility class a component composes with,
  `.dsh-oi-visually-hidden`, copied verbatim from `src/client/styles.ts`;
- the DPR-aware `--dsh-hairline-width` formula the theme plugin sets from JS, at
  the dpr each capture actually runs with (1 for the matrix, 2 for the 200 %
  zoom shots);
- the RTL switch: `dir="rtl"` on the document element, set before mount, which
  is the only host attribute these surfaces consume for direction. The release
  RTL shots render the real components from first paint; no mirror stylesheet,
  attribute or prop is added by the harness.

**Modelled (harness chrome, not product truth):**

- the page frame around the components: 20 px padding (12 px below 640 px
  viewport), the `pv-card` grid and the small scenario label. All `pv-` classes
  are defined in `entry.tsx`, never imported by a component. The page scenario
  puts the real page inside that label/frame (`.pv-pagehost`) and opens
  `.dsh-oi-v2page`'s `height: 100%` internal scroll frame to `height: auto`, so
  one capture shows the whole page instead of a simulated host viewport; no
  other page rule is overridden.
- the page's app face: the composition root's injected seams are modelled. A
  plain `hooks.snap` observable supplies one fixed `InboxState` (no transport,
  no refresh), `refresh`/`onOpened`/`openSession`/`openInbox`/`loadMore` are
  no-ops, the dismiss/snooze/candidate/settle seams resolve without a Host, and
  `registerUi` and `shortcuts` are absent (so History is not exercised and the
  page owns its whole keyboard map). The flags, answer signal and diagnostics
  ring are the real stores. The Review variants set the same fixed state's
  section keys to `candidates`, so the page's section-pending guard sees the
  Review read complete. The sibling group's initial state is expanded (the
  product default), so the folded shot seeds the real
  `page.actions.toggleCollapsed` before mount (the store's own group row toggle
  fires it), and R3's local "Why they closed" disclosure is opened by one
  post-mount click on the page's button (the page owns that state and injects no
  seam for it).
- the page's and panel's clock: the page reads `Date.now` directly and the panel
  receives its injected clock; both scenarios also freeze `Date.now` to
  `FIXTURE_NOW`, so relative labels, wake dates and new-since marks match the
  fixture data and never depend on the wall clock. The clock label itself is the
  browser's local time format of that instant (UTC+offset of the machine running
  the harness).
- page data: `queueFixture()` plus the `candidate`/`authoredApproval`/`awaiting`
  catalogue records, with repeated dedupe keys dropped so one dedupe key is one
  row; the real variety of host data is wider. The Review states use their own
  five-record candidate snapshot instead: three suggestions share one Session,
  turn 7 and `regex-gate` detector (so the page's sibling projection folds them
  into one group) and two lone suggestions come from different Sessions and
  turns (each therefore stays a single row). Their `hello` carries a five-close `candidateExpiry` report whose codes
  are the wire vocabulary (`prose-gate:expired-unreviewed`,
  `user/message:superseded`), so the page's own family mapping is what the shot
  shows. The snapshots are one complete page each (no next cursor), so the
  Load-more seat is not rendered. The `page` scenario still captures only its
  Needs-you and Review sections (its History seam is absent); the separate
  `history` scenario captures the real History tab and its store face.
- the raise banner's conversation seat: the real banner sits in `.pv-chat`, a
  760 px-max chat column with its own padding and one modelled prose line
  ("Completed Turn 4 · preview") above the Turn tail; the banner's own 4 px
  pointer margin is the component's. The fake Chat target is a two-node
  snapshot — `locations.getTurn(turn)` returns this Turn's keys and
  `nodes.get(key)` returns the recorded `open_items` tool-result node — which is
  exactly the slice `RaiseBanner` declares; no live conversation engine is
  involved.
- the banner's data: one completed Turn's chat snapshot with a recorded
  `open_items` result (`v: 2`, `action: raise`, three rows and total 3). There
  is no route face, answer signal or write seam in this scenario: the banner is
  a pointer only, with no alternative state beyond its single line.
- the panel's host box: `.pv-panelhost` is a 390 px-wide box (capped by the
  viewport), 1000 px tall (1060 px below 640 px viewport), modelling the right
  sidebar's clipped seat; the
  body's own `height: 100%` + internal-scroll contract is unchanged, so the
  header and footer stay pinned and a long list would scroll. The fake
  `InboxTransport` returns the scripted rows for its session-scoped `list` read;
  its `register` and `hello` faces exist but the panel never calls them. Nothing
  polls (`pollMs: 0`), the tab seat is static, `openInbox` is a no-op,
  `handoff` reports revealed, and the new-chat seam is available and opens
  nothing.
- the panel's offline state: `state=offline` is a first read that fails with a
  carrier fault on a cold panel (no loaded rows), so the body is the state
  panel. The other offline shape — stale rows kept with an offline notice after
  a failed refresh — is the panel's own tested path but is not captured here.
- panel data: the session's rows are curated (three Needs-you cards and one
  answered-awaiting row): two cards are tool-raised with answer forms and the
  third is a harness-owned question rendered as a hand-off card. The panel has
  no candidate, Review or History rows to count or disclose.
- the History tab's store: `RegisterTab` is rendered over a hand-built
  `RegisterStore` whose initial state is the captured variant and whose actions
  only publish the next local state (the real tab's effects subscribe and its
  filter/select handlers are the tab's own, but no route is read). The three
  variants are three ready states: the default 30-day journal (three reader
  decisions, two automatic closures, one in-flight answer, `archived: 3`,
  `earlierRecordsPruned: true`), the archive period (three 400+ day-old archived
  rows, also flagged pruned) and All time with no rows. The clock is the register
  fixtures' 13 Nov 2026 15:00 local, so relative labels, day headings and the
  "updated just now" cue are fixed. Export preview/download actions on this fake
  store report a preview-only failure; the dialog scenario mounts `ExportDialog`
  directly instead of opening it from the tab.
- the History rows' source: register fixtures are the shipped test factories
  (`tests/client/register-fixtures.ts`) that the register specs render; they are
  data, not DOM — every row, group heading, band, header and filter control is
  the real component's.
- the export dialog's seat: `ExportDialog` is mounted open with exactly the
  parent-owned props `RegisterTab` composes (`filterLabel`, `archivePeriod`,
  `generatedAt`, `earlierRecordsPruned`, `preview`, `busy`, `onCancel`,
  `onSubmit`); its format/excerpts/archive local defaults are untouched. The
  dialog is the real body-portaled `Modal`, so it is not inside the `#root`
  frame and the modelled History list behind it
  (`.pv-exportBackdrop`: material fill, a heading bar, three filter chips and
  four row shapes, `aria-hidden`) is harness chrome under the shipped mask.
  Height is floored at 900 px so the centered card is never clipped by the
  measured viewport; the parent props are three realistic populations (default:
  5 active / 3 archived left out / 1 waiting; archive: 0 active / 3 archived
  with the option on; empty: 0/0/0).
- the Settings seat: the real `SettingsPage` renders inside `.pv-settingshost`,
  a 680 px-max panel-material box (layer-2 fill, hairline border, panel radius,
  padding) modelling the host Settings dialog's content column; the page's own
  720 px max-width and 480 px stacking rules are unchanged. The controller is
  the real `createSettingsController`; only the `SettingsTransport` is fake
  (`settingsRead` returns one fixed `SettingsValue` with
  `extractionAvailable: true`/`false`, or throws on the first read for
  `state=failed`; `settingsWrite` echoes the patch with the next version). No
  switch is clicked, so only the read/error states are exercised.
- component geometry: `queue`, `review`, `states` and `bulk` cards span the
  harness content width (the 1440 px shots show the *stretched* row; the real
  list/detail column is exercised by the `page` scenario instead); `detail` and
  `settled` use a 560 px-minimum card grid, so the detail container query
  (≥ 480 px) is exercised at 1440/1080 and the narrow seat at 640/390/320.
- `BulkBar` copy slots (`label`, `count`, select labels): the dictionary has no
  keys for these yet, by the component's own documented gap; the harness passes
  English strings.
- data: the shared fixture catalogue (deterministic clock `FIXTURE_NOW`), plus
  the register fixtures for History (their own 13 Nov 2026 local clock); the
  real variety of host data is wider.
- page shell: no host sidebar/topbar, no app transport, no routing, no session
  catalogue and no `ctx`; the components are render-only by design.
- overlay geometry (`Menu`, `Modal`) is measured from a static page; focus
  return/trapping is the primitive's own behaviour but is not exercised by a
  screenshot.
- reduced motion is emulated (`prefers-reduced-motion: reduce`) so captures are
  stable and the components' reduced-motion rules are the ones shown; motion
  itself is a manual row in `docs/a11y.md`.
- RTL screenshots set `dir="rtl"` on the document element while the copy is
  English, so they prove layout mirroring, logical properties and affordance
  direction, not localized RTL copy. The host GUI sets no direction attribute in
  its bundles yet, so this is a forward-looking layout check of the real
  components, not a replica of a shipped RTL locale. English sentence punctuation (".Choose …"),
  number-first templates read in the wrong order ("3 items raised" shows as
  "items raised 3") and `dir="auto"` record text (which
  stays LTR because the content is English) are bidi artifacts of that
  combination, not layout defects to fix in application code. RTL is captured
  for `queue` and `detail` at every matrix width (toggled on the loaded page, so
  those pixels are unchanged from before Phase 8) and for the seven release
  families at their representative width (rendered from first paint). The other
  scenario states stay LTR at every width; their own RTL coverage stays in the
  component tests.
- 200 % zoom screenshots are a device-metric emulation: a halved CSS viewport at
  dpr 2, captured at the family width in device pixels. They are the geometry a
  browser zoom produces (layout, media queries, container queries, viewport
  units and clipping all see the halved viewport, and `--dsh-hairline-width` is
  evaluated at dpr 2 so hairlines stay one device pixel), not the browser's zoom
  UI and not a CSS scale. Consequences worth reading into the shots: the page's
  own `ResizeObserver` switches to its narrow single-pane layout when the page
  content box drops under 640 px, so the page triage shot at 1440 (720 CSS px)
  is the narrow drill-down — the selected detail with its back control, not the
  list — while the Review family, which has no selection, shows the narrow
  list. The panel and the export backdrop keep their fixed-width geometry, so
  their zoom evidence is content scale and host viewport, not a reflow. The zoom
  PNG is twice as tall in pixels as the CSS height it measured (2× raster), not
  necessarily twice the unzoomed shot's height.
- RTL and zoom release shots are still harness chrome around the real
  components: the `pv-` page/settings/panel frames, the modelled export backdrop
  and the seats described above are the same in every mode, and the components
  themselves are not re-rendered with different props for RTL or zoom.
- fonts: the host web bundle's font files are copied into the cache; missing
  font files would otherwise show as `file://` console errors.

**Bundling note:** the installed DSH packages ship the client UI pre-bundled for
the browser, and this repository does not install their browser-only transitive
dependencies (shiki, simple-icons, markdown/micromark, katex, zustand, immer).
`ui-shots.mjs` aliases those modules to tiny virtual stubs so the real components
can be bundled; none of them is reached by the components in this matrix (the
markdown/code surfaces and the zustand store are not rendered). The page
scenario's store hook is the plain Phase 2 page store (not zustand), so it stays
clear of the stubs too. If a future scenario renders `MarkdownText`/`CodeBlock`
or a zustand-backed store hook, the stub would need replacing.

Baseline images are generated and reviewed at the phase gate, never hand-edited;
unit tests never assert pixels.
