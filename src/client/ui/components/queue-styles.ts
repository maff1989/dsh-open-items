/**
 * Stylesheet layer for the shared queue components (Phase 3, U2).
 *
 * One token-only sheet for `QueueRow`, `GroupHeader`, `ReviewRow`,
 * `QueueHeader` and `FilterBar`, so the page, the panel and the Review section
 * cannot drift apart again. The classes are a dedicated block under the plugin
 * prefix — `dsh-oi-q` followed by the part's name (`qrow`, `qgroup`, `qreview`,
 * `qheader`, `qfilters`) — and they deliberately do not reuse the legacy
 * `dsh-oi-row`/`dsh-oi-group` names those components will supersede.
 *
 * Rules encoded here (Phase 0 appendices and D12):
 * - the 76 px card rhythm, and a two-line clamped title with no single-line
 *   ellipsis;
 * - hover styling only under `(hover: hover)`; focus-visible rings from the
 *   host's ring tokens; a `prefers-reduced-motion` opt-out;
 * - logical properties only (`margin-inline-start`, `border-inline-start`,
 *   `text-align: start`), so an RTL host mirrors without a second sheet;
 * - container queries instead of viewport queries: every band states its own
 *   inline size, so the 300 px-first rule holds inside a narrow panel too;
 * - semantic host tokens only, `font-weight` at or below 500, and role radii.
 *
 * @module dsh-open-items/client/ui/components/queue-styles
 */

/** Token-only stylesheet of the shared queue components. */
export const QUEUE_COMPONENT_STYLES = `
/* One scan row: decorative urgency mark, two-line title, one quiet meta line
   and a quiet action slot on the 76 px rhythm (D12). */
.dsh-oi-qrow {
  background: var(--dsw-alias-settings-card-fill);
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  box-sizing: border-box;
  container-name: dsh-oi-qrow;
  container-type: inline-size;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  min-height: 76px;
  padding: 10px 14px;
  transition: border-color 120ms ease, background-color 120ms ease;
}
@media (hover: hover) {
  .dsh-oi-qrow:not([data-selected='true']):not([data-variant='review']):hover {
    border-color: var(--dsw-alias-border-l3);
  }
}
.dsh-oi-qrow[data-selected='true'] {
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-state-business-primary);
}
/* The review card owns its surface; its scan line is a borderless header. */
.dsh-oi-qrow[data-variant='review'] {
  background: none;
  border-color: transparent;
  min-height: 0;
  padding: 0;
}
.dsh-oi-qrowMark {
  align-items: flex-start;
  display: flex;
  flex: none;
  justify-content: center;
  padding-top: 4px;
  width: 10px;
}
.dsh-oi-qrowBody {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-oi-qrowSelect {
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
  display: block;
  font: inherit;
  padding: 0;
  text-align: start;
  width: 100%;
}
.dsh-oi-qrowSelect:focus-visible {
  border-radius: var(--dsw-radius-sm);
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-oi-qrowTitle {
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--dsw-alias-label-primary);
  display: -webkit-box;
  font: var(--dsw-font-xs-13);
  font-weight: 500;
  overflow: hidden;
  overflow-wrap: anywhere;
  white-space: normal;
}
.dsh-oi-qrowMeta {
  align-items: baseline;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 2px 8px;
  min-width: 0;
}
.dsh-oi-qrowWhy {
  color: var(--dsw-alias-label-secondary);
  flex: none;
  font-weight: 500;
  white-space: nowrap;
}
.dsh-oi-qrowSession {
  color: var(--dsw-alias-label-secondary);
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-oi-qrowChip {
  flex: none;
  font-variant-numeric: tabular-nums;
  margin-inline-start: auto;
  white-space: nowrap;
}
.dsh-oi-qrowChip[data-tone='awaiting'] {
  color: var(--dsw-alias-state-warn-primary);
}
.dsh-oi-qrowChip[data-tone='failed'] {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-oi-qrowChip[data-tone='new'] {
  color: var(--dsw-alias-state-business-primary);
  font-weight: 500;
}
.dsh-oi-qrowChip[data-tone='snoozed'] {
  color: var(--dsw-alias-label-secondary);
}
.dsh-oi-qrowActions {
  align-items: center;
  align-self: center;
  display: flex;
  flex: none;
  gap: 6px;
}
@container dsh-oi-qrow (max-width: 380px) {
  /* The quiet action slot takes its own line rather than squeezing the
     body below a readable width (measured 79px at 320px without this). */
  .dsh-oi-qrowActions {
    flex-basis: 100%;
    justify-content: flex-end;
  }
}
@container dsh-oi-qrow (max-width: 380px) {
  .dsh-oi-qrowWhy {
    white-space: normal;
  }
  .dsh-oi-qrowChip {
    margin-inline-start: 0;
  }
}

/* One group heading: the disclosure title, its counts, the new-activity time
   and the "Open session" affordance. */
.dsh-oi-qgroup {
  container-name: dsh-oi-qgroup;
  container-type: inline-size;
  min-width: 0;
}
.dsh-oi-qgroupAccessory {
  align-items: center;
  column-gap: 8px;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  min-width: 0;
  row-gap: 2px;
}
.dsh-oi-qgroupCount {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dsh-oi-qgroupActivity {
  color: var(--dsw-alias-label-tertiary);
  flex: 0 1 auto;
  font: var(--dsw-font-xxs-12);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-oi-qgroupOpen {
  flex: none;
}
.dsh-oi-qgroupOpenLabel {
  white-space: nowrap;
}
/* The label and the activity time are the first things a narrow group header
   gives up: the count and the icon action stay reachable. */
@container dsh-oi-qgroup (max-width: 480px) {
  .dsh-oi-qgroupOpenLabel {
    display: none;
  }
}
@container dsh-oi-qgroup (max-width: 380px) {
  .dsh-oi-qgroupActivity {
    display: none;
  }
}

/* One review card: the scan line, the evidence quote, the why-suggested lines,
   the inferred kind with its picker, and the two confirm actions. */
.dsh-oi-qreview {
  background: var(--dsw-alias-settings-card-fill);
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px;
  transition: border-color 120ms ease;
}
@media (hover: hover) {
  .dsh-oi-qreview:not([data-selected='true']):hover {
    border-color: var(--dsw-alias-border-l3);
  }
}
.dsh-oi-qreview[data-selected='true'] {
  border-color: var(--dsw-alias-state-business-primary);
}
.dsh-oi-qreviewQuote {
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  border-inline-start: 2px solid var(--dsw-alias-label-caption);
  color: var(--dsw-alias-label-secondary);
  display: -webkit-box;
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow: hidden;
  overflow-wrap: anywhere;
  padding-inline-start: 8px;
}
.dsh-oi-qreviewWhy {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-qreviewKind {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-oi-qreviewActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-oi-qreviewPending {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-qreviewFailure {
  align-items: center;
  color: var(--dsw-alias-state-error-primary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  margin: 0;
}

/* One page header band: title, the actionable counts, the new-since chip, the
   refresh action and a slot for History/Settings. */
.dsh-oi-qheader {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  min-width: 0;
}
.dsh-oi-qheaderHeading {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 10px;
  min-width: 0;
}
.dsh-oi-qheaderTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-l-20);
  font-weight: 500;
  margin: 0;
}
.dsh-oi-qheaderCounts {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-oi-qheaderChip {
  flex: none;
}
.dsh-oi-qheaderTools {
  align-items: center;
  display: flex;
  gap: 8px;
  margin-inline-start: auto;
}
.dsh-oi-qheaderSecondary {
  align-items: center;
  display: flex;
  gap: 8px;
}

/* One filter band: search with its scope copy, the facet menu, group by, sort
   and clear. It wraps at any width and states no viewport assumption. */
.dsh-oi-qfilters {
  container-name: dsh-oi-qfilters;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.dsh-oi-qfiltersControls {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.dsh-oi-qfiltersSearchWrap {
  align-items: center;
  display: flex;
  flex: 1 1 180px;
  gap: 4px;
  min-width: 0;
}
.dsh-oi-qfiltersSearch {
  min-width: 0;
  width: 100%;
}
.dsh-oi-qfiltersSearchWrap input {
  min-width: 0;
  width: 100%;
}
.dsh-oi-qfiltersSearchClear {
  flex: none;
}
.dsh-oi-qfiltersTrigger {
  flex: none;
}
.dsh-oi-qfiltersClear {
  flex: none;
  margin-inline-start: auto;
}
.dsh-oi-qfiltersScope {
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 2px 12px;
  margin: 0;
  min-width: 0;
  padding-inline: 2px;
}
.dsh-oi-qfiltersScopeText {
  min-width: 0;
}
.dsh-oi-qfiltersSearchScope {
  min-width: 0;
}
@container dsh-oi-qfilters (max-width: 380px) {
  .dsh-oi-qfiltersSearchWrap {
    flex-basis: 100%;
  }
  .dsh-oi-qfiltersClear {
    margin-inline-start: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dsh-oi-qrow,
  .dsh-oi-qreview {
    transition: none;
  }
}
`
