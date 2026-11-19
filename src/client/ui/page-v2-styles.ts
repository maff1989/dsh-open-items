/**
 * Page shell, columns and detail-region geometry for the Phase 4 queue page.
 *
 * This sheet owns only what the shared component styles do not: the page's
 * vertical frame, the section heading/chip band, the list/detail split at
 * 880 px, the medium inline detail, the pushed narrow detail, the bulk result
 * seat and the load-more/hint footer. Everything below is token-only and uses
 * container queries on the page's own inline size, so the same DOM works in the
 * main seat and in a narrower host column.
 *
 * The classes are the `dsh-oi-v2` block and deliberately do not reuse the legacy
 * `dsh-oi-page`/`dsh-oi-columns` names, which Phase 7 deletes with the old page.
 *
 * @module dsh-open-items/client/ui/page-v2-styles
 */

/** Token-only stylesheet of the Phase 4 page shell. */
/*
 * Design notes, kept beside the sheet but out of the injected CSS string so
 * the shipped bundle carries no prose comments:
 *
 * The section strip: the page's navigation, under the page bar. Its width is the list column's, so the strip reads as the switch for the list below it; the strip itself scrolls nothing and wraps no control.
 * Chips that narrow the list (Snoozed, session scope, new-since) sit together in the one filter band's first row.
 * Visually hidden, still announced: a re-read is a live-region fact, never a line of chrome that changes on every poll.
 * The shipped Checkbox renders its accessible label as text content. The wrapper keeps that label for assistive tech but collapses its text box: without this the long "Select …" sentence reserves its full width and crushes the row body (measured rowBody 0px at 1080px).
 * The primitive label owns its own font size, so the collapse must target it: the accessible name stays in the DOM (not display:none) but occupies no visual space and cannot wrap into a tall invisible block.
 * Phase 6: review sibling groups, the decay notice and the snooze hint.
 * RTL: the chevron sits at the start edge, so collapsed points to the start (mirrored right-chevron) and expanded still points down.
 */
export const PAGE_V2_STYLES = `
.dsh-oi-v2page {
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  container-name: dsh-oi-v2page;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  font: var(--dsw-font-xs-13);
  gap: 8px;
  height: 100%;
  min-height: 0;
  padding: calc(var(--dsh-frame-top-clearance, 0px) + 20px) clamp(16px, 3vw, 32px) 0;
  width: 100%;
}

.dsh-oi-v2sectionStrip {
  margin-block-start: 2px;
  max-width: 520px;
  min-width: 0;
}
.dsh-oi-v2tabCount {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin-inline-start: 6px;
}
.dsh-oi-v2caption {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}

.dsh-oi-v2scopeChips {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.dsh-oi-v2chip {
  flex: none;
}

.dsh-oi-v2srOnly {
  border: 0;
  clip: rect(0 0 0 0);
  height: 1px;
  margin: -1px;
  overflow: hidden;
  padding: 0;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}
.dsh-oi-v2viewMeta {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  min-width: 0;
}
.dsh-oi-v2filters {
  flex: none;
  min-width: 0;
}
.dsh-oi-v2extraScope {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  padding-inline: 2px;
}
.dsh-oi-v2status,
.dsh-oi-v2notice {
  flex: none;
  min-width: 0;
}
.dsh-oi-v2body {
  display: grid;
  flex: 1 1 auto;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
  min-height: 0;
  min-width: 0;
}
.dsh-oi-v2listColumn {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}
.dsh-oi-v2listScroll {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-block-end: 24px;
  scrollbar-gutter: stable;
}
.dsh-oi-v2detailColumn {
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
}
.dsh-oi-v2awaiting {
  align-items: center;
  color: var(--dsw-alias-label-secondary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  margin: 0 0 8px;
}
.dsh-oi-v2groups {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.dsh-oi-v2group {
  min-width: 0;
}
.dsh-oi-v2group[data-nested='true'] {
  border-inline-start: 0.5px solid var(--dsw-alias-border-l1);
  padding-inline-start: 8px;
}
.dsh-oi-v2groupRows {
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
  margin: 0;
  min-width: 0;
  padding: 4px 0 0;
}
.dsh-oi-v2row {
  align-items: flex-start;
  display: flex;
  gap: 8px;
  min-width: 0;
}
.dsh-oi-v2rowCheck {
  align-items: center;
  align-self: stretch;
  display: flex;
  flex: none;
  gap: 0;
  justify-content: center;
  min-inline-size: 24px;
  overflow: hidden;
}

.dsh-oi-v2rowCheck > label {
  font-size: 0;
  line-height: 0;
  white-space: nowrap;
}
.dsh-oi-v2rowCheck > label span {
  font-size: 0;
  line-height: 0;
}
.dsh-oi-v2rowBody > .dsh-oi-qrow {
  min-width: 0;
}
.dsh-oi-v2rowBody {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.dsh-oi-v2writeFailure {
  align-items: center;
  color: var(--dsw-alias-state-error-primary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  margin: 4px 0 0;
  padding-inline-start: 12px;
}
.dsh-oi-v2inlineDetail {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  margin-block-start: 8px;
  padding: 12px 14px;
}
.dsh-oi-v2detail {
  min-width: 0;
  padding-block-end: 32px;
}
.dsh-oi-v2detail:focus-visible {
  border-radius: var(--dsw-radius-md);
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-oi-v2detailEmpty {
  color: var(--dsw-alias-label-tertiary);
  padding: 16px 0;
}
.dsh-oi-v2detailEmptyTitle {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-s-14);
  font-weight: 500;
  margin: 0 0 4px;
}
.dsh-oi-v2detailEmptyBody {
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-v2bulkResults {
  background: var(--dsw-alias-bg-layer-1);
  border-block-start: 0.5px solid var(--dsw-alias-border-l1);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px;
}
.dsh-oi-v2bulkResultLine {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-v2bulkFailure {
  color: var(--dsw-alias-state-error-primary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-v2horizons {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 12px 8px;
}
.dsh-oi-v2loadMore {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  padding: 10px 0 0;
}
.dsh-oi-v2loadMoreNote {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-v2loadMoreError {
  color: var(--dsw-alias-state-error-primary);
  font: var(--dsw-font-xxs-12);
  margin: 8px 0 0;
  padding-inline: 2px;
}
.dsh-oi-v2shortcutHint {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxxs-11);
  margin: 0;
  padding: 12px 2px 0;
  text-align: center;
}
@container dsh-oi-v2page (min-width: 880px) {
  .dsh-oi-v2body {
    grid-template-columns: minmax(320px, 420px) minmax(0, 1fr);
  }
  .dsh-oi-v2listColumn {
    border-inline-end: 0.5px solid var(--dsw-alias-border-l1);
    padding-inline-end: 16px;
  }
  .dsh-oi-v2detailColumn {
    padding-inline-start: 4px;
  }
}
@container dsh-oi-v2page (min-width: 1200px) {
  .dsh-oi-v2body {
    grid-template-columns: minmax(420px, 520px) minmax(0, 1fr);
  }
}
@container dsh-oi-v2page (max-width: 640px) {
}
@container dsh-oi-v2page (max-width: 420px) {
  .dsh-oi-v2tabCount {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-oi-v2reviewGroupToggle > svg {
    transition: none;
  }
}

.dsh-oi-v2reviewGroup {
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  list-style: none;
  min-width: 0;
  padding: 10px 12px;
}
.dsh-oi-v2reviewGroupToggle > svg {
  flex: none;
  transition: transform 120ms ease;
}
.dsh-oi-v2reviewGroupToggle[aria-expanded='true'] > svg {
  transform: rotate(90deg);
}

[dir='rtl'] .dsh-oi-v2reviewGroupToggle > svg {
  transform: scaleX(-1);
}
[dir='rtl'] .dsh-oi-v2reviewGroupToggle[aria-expanded='true'] > svg {
  transform: rotate(90deg);
}
.dsh-oi-v2reviewGroupHeader {
  align-items: flex-start;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  justify-content: space-between;
  min-width: 0;
}
.dsh-oi-v2reviewGroupToggle {
  align-items: baseline;
  background: none;
  border: 0;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-s-14);
  gap: 4px 8px;
  margin: 0;
  min-width: 0;
  padding: 0;
  text-align: start;
}
.dsh-oi-v2reviewGroupToggle:focus-visible {
  border-radius: var(--dsw-radius-md);
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-oi-v2reviewGroupTitle {
  overflow-wrap: anywhere;
}
.dsh-oi-v2reviewGroupCount {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
}
.dsh-oi-v2reviewGroupActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-oi-v2reviewGroupWhy {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-v2reviewGroupPending {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-v2reviewGroupResult {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-oi-v2reviewGroupResultLine {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-v2reviewGroupFailure {
  color: var(--dsw-alias-state-error-primary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-v2reviewGroupRows {
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
  margin: 0;
  min-width: 0;
  padding: 4px 0 0;
}
.dsh-oi-v2reviewGroupRows[hidden] {
  display: none;
}
.dsh-oi-v2snoozeHint {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  padding-inline-start: 12px;
}
.dsh-oi-v2decay {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  flex: none;
  gap: 4px;
  min-width: 0;
  padding: 10px 14px;
}
.dsh-oi-v2decayLine {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xs-13);
  margin: 0;
}
.dsh-oi-v2decayActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-oi-v2decayReasons {
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-direction: column;
  font: var(--dsw-font-xxs-12);
  gap: 2px;
  list-style: none;
  margin: 0;
  padding: 2px 0 0;
}
.dsh-oi-v2decayReasons[hidden] {
  display: none;
}
`
