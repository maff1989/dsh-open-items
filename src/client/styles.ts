/**
 * Plugin-owned shared stylesheets: the state/banner and Resolved-tab shell
 * units every surface still renders, the kind/answer-option/detail units, the
 * nav row and the register sheet. The Phase 4 page owns its own chrome in
 * `page-v2-styles.ts`; the legacy page/row CSS was deleted with that page.
 *
 * rc2 style pass (WP-08): DSH tokens only, feature font-weight <= 500, the
 * 13px detail scale through the theme's typography roles, hover under
 * `(hover: hover)`, coarse-pointer field floor, and the role radii/material
 * system: register rows are content cards (R20 + settings-card fill/stroke),
 * grouped content is R16, controls stay at their primitive sizes.
 *
 * @module dsh-open-items/client/styles
 */

/** Shared state, banner and Resolved-tab shell rules. */
export const PAGE_STYLES = `
.dsh-oi-visually-hidden {
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}
.dsh-oi-search {
  box-sizing: border-box;
  flex: 1 1 auto;
  min-width: 0;
  padding-inline-end: 28px;
  width: 240px;
}
.dsh-oi-controlLabel {
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.dsh-oi-controlButton {
  gap: 6px;
  justify-content: flex-start;
  max-width: 260px;
}
.dsh-oi-controlButton .dsh-oi-controlLabel {
  color: var(--dsw-alias-label-tertiary);
}
.dsh-oi-controlValue {
  color: var(--dsw-alias-label-primary);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-oi-banner {
  align-items: center;
  border-radius: var(--dsw-radius-sm);
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  margin: 0 auto 8px;
  max-width: 960px;
  padding: 8px 10px;
  width: calc(100% - 2 * var(--oi-page-inset, 24px));
}
.dsh-oi-banner--offline {
  background: var(--dsw-alias-state-warn-tertiary, var(--dsw-alias-bg-layer-2));
  border: 1px solid var(--dsw-alias-state-warn-primary);
}
.dsh-oi-banner--error {
  border: 1px solid var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-label-secondary);
}
.dsh-oi-inlineDetail {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  display: none;
  list-style: none;
  margin: 4px 0 0;
  padding: 0 4px 8px;
}
.dsh-oi-inlineTools {
  align-items: center;
  display: flex;
  justify-content: flex-end;
  min-height: 0;
}
/* The explicit collapse control exists for the medium band, where the row is
   the toggle and the detail's Back control is hidden; wide/narrow keep Back. */
.dsh-oi-inlineClose {
  display: none;
}
.dsh-oi-back {
  align-self: flex-start;
  margin: 0 0 4px;
}
.dsh-oi-state {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 48px auto;
  max-width: 420px;
  padding: 0 16px;
  text-align: center;
}
.dsh-oi-stateTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-s-14);
  font-weight: 500;
  margin: 0;
}
.dsh-oi-stateBody {
  margin: 0;
}
.dsh-oi-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 16px;
}
.dsh-oi-skeletonRow {
  background: var(--dsw-alias-bg-skeleton);
  border-radius: var(--dsw-radius-xl);
  height: 64px;
  animation: dsh-oi-skeleton 2s cubic-bezier(0.36, 0, 0.64, 1) infinite;
}
@keyframes dsh-oi-skeleton {
  0% { opacity: 1; }
  40% { opacity: 0.6; }
  80%, 100% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-oi-skeletonRow { animation: none; }
}
@media (pointer: coarse) {
  .dsh-oi-search input { font-size: 16px; }
}
`

/** The shared kind, answer-option and detail-pane units. */
export const ROW_STYLES = `
.dsh-oi-kindMark {
  align-items: center;
  color: var(--dsw-alias-label-secondary);
  display: inline-flex;
  flex: none;
  gap: 4px;
}
.dsh-oi-kindTag {
  gap: 4px;
}
.dsh-oi-kindGlyph {
  align-items: center;
  color: inherit;
  display: inline-flex;
}
.dsh-oi-optionList {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dsh-oi-option {
  align-items: center;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  cursor: pointer;
  display: flex;
  gap: 8px;
  padding: 8px 10px;
}
@media (hover: hover) {
  .dsh-oi-option:not([data-selected='true']):hover {
    background: var(--dsw-alias-bg-layer-1);
  }
}
.dsh-oi-option[data-selected='true'] {
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-state-business-primary);
}
.dsh-oi-option[data-disabled='true'] {
  cursor: default;
  opacity: 0.6;
}
.dsh-oi-optionInput {
  height: 1px;
  opacity: 0;
  position: absolute;
  width: 1px;
}
.dsh-oi-optionDot {
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 50%;
  box-sizing: border-box;
  corner-shape: round;
  flex: none;
  height: 16px;
  width: 16px;
}
.dsh-oi-option[data-selected='true'] .dsh-oi-optionDot {
  background: var(--dsw-alias-state-business-primary);
  border-color: var(--dsw-alias-state-business-primary);
  box-shadow: inset 0 0 0 3px var(--dsw-alias-bg-base);
}
.dsh-oi-optionInput:focus-visible + .dsh-oi-optionDot {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.dsh-oi-optionText {
  color: var(--dsw-alias-label-primary);
  flex: 1 1 auto;
  font: var(--dsw-font-xs-13);
  overflow-wrap: anywhere;
}
.dsh-oi-optionRecommended {
  flex: none;
}
.dsh-oi-delivery {
  align-items: center;
  display: inline-flex;
  flex: none;
  font: var(--dsw-font-xxxs-11);
  gap: 4px;
}
.dsh-oi-delivery--ok { color: var(--dsw-alias-state-success-primary); }
.dsh-oi-delivery--pending { color: var(--dsw-alias-state-business-primary); }
.dsh-oi-delivery--failed { color: var(--dsw-alias-state-error-primary); }
.dsh-oi-detail {
  display: flex;
  flex-direction: column;
  max-width: 600px;
}
.dsh-oi-detailHead {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-oi-detailTitle {
  font: var(--dsw-font-base-strong-16);
  margin: 0;
}
.dsh-oi-detailMeta {
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 4px 10px;
  margin: 0;
}
.dsh-oi-detailBody {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13);
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.dsh-oi-detailQuote {
  border-inline-start: 2px solid var(--dsw-alias-label-caption);
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xs-13);
  margin: 0;
  overflow-wrap: anywhere;
  padding-inline-start: 12px;
  white-space: pre-wrap;
}
.dsh-oi-inlineCode {
  background: var(--dsw-alias-markdown-inline-code);
  border-radius: var(--dsw-radius-sm);
  font: var(--dsw-font-markdown-code);
  padding: 0 3px;
}
.dsh-oi-detailSection {
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 16px;
}
.dsh-oi-detailLabel {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
  margin: 0;
}
.dsh-oi-detailNote {
  min-height: 72px;
  width: 100%;
}
.dsh-oi-detailActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-oi-detailFailure {
  color: var(--dsw-alias-state-error-primary);
  font: var(--dsw-font-xxs-12);
}
`

/**
 * Settings → Open Items sheet: one section column and the two preference rows.
 * The Settings shell owns the panel, nav and content padding; this sheet follows
 * the native settings row rhythm (label/description left, control right, 0.5px
 * l1 separators) and the theme's typography roles (no literal weights above the
 * token's own).
 */
export const SETTINGS_STYLES = `
.dsh-oi-settings {
  color: var(--dsw-alias-label-primary);
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 720px;
  padding: 8px 0;
}
.dsh-oi-settings__title {
  font: var(--dsw-font-l-20);
  margin: 0;
}
.dsh-oi-settings__intro {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xs-13);
  margin: 0;
}
.dsh-oi-settings__group {
  display: flex;
  flex-direction: column;
  margin-top: 8px;
}
.dsh-oi-settings__row {
  align-items: center;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  display: flex;
  gap: 8px;
  padding: 16px 0;
}
.dsh-oi-settings__row:last-child { border-bottom: none; }
.dsh-oi-settings__rowText {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding-inline-end: 48px;
}
@media (max-width: 767px) {
  .dsh-oi-settings__rowText { padding-inline-end: 16px; }
}
.dsh-oi-settings__rowTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-s-14);
}
.dsh-oi-settings__rowDesc {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
}
.dsh-oi-settings__rowMeta {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
}
.dsh-oi-settings__egress,
.dsh-oi-settings__hint {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 2px 0 0;
}
.dsh-oi-settings__hint { color: var(--dsw-alias-state-warn-primary); }
.dsh-oi-settings__control {
  align-items: center;
  display: inline-flex;
  flex: none;
  gap: 8px;
}
/* 300px-first: below 480px the switch drops under its explanation instead of
   squeezing the text column (the text keeps its full measure). */
@media (max-width: 479px) {
  .dsh-oi-settings__row {
    align-items: flex-start;
    flex-direction: column;
    gap: 10px;
  }
  .dsh-oi-settings__rowText { padding-inline-end: 0; }
}
.dsh-oi-settings__status {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  margin: 4px 0 0;
}
.dsh-oi-settings__status--warn { color: var(--dsw-alias-state-warn-primary); }
.dsh-oi-settings__status--error { color: var(--dsw-alias-state-error-primary); }
`

/** Sidebar nav icon rules: the icon owns its new-items dot (OD-16: dot only). */
export const NAV_STYLES = `
.dsh-oi-nav {
  align-items: center;
  display: inline-flex;
  justify-content: center;
  position: relative;
}
.dsh-oi-navDot {
  background: var(--dsw-alias-state-warn-primary);
  border-radius: 50%;
  corner-shape: round;
  height: 6px;
  position: absolute;
  right: -4px;
  top: -2px;
  width: 6px;
}
`

/** Styles of the Resolved tab (register), the resolved detail and the export dialog content. */
export const REGISTER_STYLES = `
.dsh-oi-register {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 24px;
}
.dsh-oi-register .dsh-oi-banner {
  margin-inline: 0;
  max-width: none;
  width: auto;
}
.dsh-oi-registerSummary {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  padding: 0 2px;
}
.dsh-oi-registerBar {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 2px;
}
.dsh-oi-registerBar .dsh-oi-search {
  flex: 1 1 180px;
  max-width: 260px;
  min-width: 140px;
  width: auto;
}
/* Refresh and Export travel together: a wrapped bar must not orphan one button
   on a line of its own (measured at 880 with a non-default period). */
.dsh-oi-registerActions {
  align-items: center;
  display: flex;
  flex: none;
  gap: 8px;
  margin-inline-start: auto;
}
.dsh-oi-registerChip {
  flex: none;
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-oi-regBand {
  display: flex;
  flex-direction: column;
  gap: 6px;
  position: relative;
}
.dsh-oi-regBandTitle {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
  letter-spacing: 0.04em;
  margin: 0;
  padding: 0 2px;
  text-transform: uppercase;
}
.dsh-oi-regBandNote {
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
  letter-spacing: 0;
  text-transform: none;
}
.dsh-oi-regDay {
  display: flex;
  flex-direction: column;
  gap: 6px;
  position: relative;
}
.dsh-oi-regDayTitle {
  align-items: baseline;
  color: var(--dsw-alias-label-secondary);
  display: flex;
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
  letter-spacing: 0.04em;
  margin: 12px 0 0;
  padding: 0 2px;
  text-transform: uppercase;
}
.dsh-oi-regDayCount {
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
  letter-spacing: 0;
  text-transform: none;
}
.dsh-oi-regRows {
  display: flex;
  flex-direction: column;
  gap: 6px;
  list-style: none;
  margin: 0;
  padding: 0;
}
.dsh-oi-regRow {
  background: var(--dsw-alias-settings-card-fill);
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 11px;
}
@media (hover: hover) {
  .dsh-oi-regRow:not([data-selected='true']):hover {
    border-color: var(--dsw-alias-border-l3);
  }
}
.dsh-oi-regRow[data-selected='true'] {
  border-color: var(--dsw-alias-state-business-primary);
}
.dsh-oi-regRowTop {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-oi-regGlyph {
  align-items: center;
  color: var(--dsw-alias-label-secondary);
  display: inline-flex;
}
.dsh-oi-regGlyph[data-tone='dismissed'] { opacity: 0.6; }
.dsh-oi-regGlyph[data-tone='in-flight'] { color: var(--dsw-alias-state-business-primary); }
.dsh-oi-regGlyph[data-tone='automatic'] { color: var(--dsw-alias-label-tertiary); }
.dsh-oi-regSource {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
}
.dsh-oi-regTime {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  font-variant-numeric: tabular-nums;
}
.dsh-oi-regSelect {
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 0;
  text-align: start;
  width: 100%;
}
.dsh-oi-regSelect:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-oi-regDecision {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13);
  font-weight: 500;
  overflow-wrap: anywhere;
}
.dsh-oi-regTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13);
  overflow-wrap: anywhere;
}
.dsh-oi-regMeta {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 2px 0 0;
  overflow-wrap: anywhere;
}
.dsh-oi-regSession,
.dsh-oi-regOpen {
  background: none;
  border: 0;
  color: var(--dsw-alias-state-business-primary);
  cursor: pointer;
  font: inherit;
  padding: 0;
  text-decoration: none;
}
@media (hover: hover) {
  .dsh-oi-regSession:hover,
  .dsh-oi-regOpen:hover { text-decoration: underline; }
}
.dsh-oi-regSession:focus-visible,
.dsh-oi-regOpen:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.dsh-oi-regDetector code,
.dsh-oi-regFactValue code,
.dsh-oi-regAckLine code,
.dsh-oi-detailMeta code {
  font-family: var(--ds-font-family-code);
  font-size: inherit;
}
.dsh-oi-regDetector {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 2px 0 0;
}
.dsh-oi-regAck {
  font: var(--dsw-font-xxs-12);
  margin: 2px 0 0;
}
.dsh-oi-regAck--ok { color: var(--dsw-alias-state-success-primary); }
.dsh-oi-regAck--pending { color: var(--dsw-alias-state-business-primary); }
.dsh-oi-regAck--none { color: var(--dsw-alias-label-tertiary); }
.dsh-oi-regMore {
  display: flex;
  justify-content: center;
  padding: 12px 0;
}
.dsh-oi-regDetail {
  overflow-wrap: anywhere;
}
.dsh-oi-regOutcome {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
}
.dsh-oi-regDetailSource {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
}
.dsh-oi-regBanner {
  border-radius: var(--dsw-radius-sm);
  font: var(--dsw-font-xxs-12);
  margin: 8px 0;
  padding: 8px 10px;
}
.dsh-oi-regBanner--archived {
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
}
.dsh-oi-regBanner--inFlight {
  border: 1px solid var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-label-secondary);
}
.dsh-oi-regDecisionText {
  font: var(--dsw-font-s-14);
  margin: 0;
  white-space: pre-wrap;
}
.dsh-oi-regAckLine {
  color: var(--dsw-alias-label-secondary);
  margin: 0;
}
.dsh-oi-regFact {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 0;
}
.dsh-oi-regFactLabel {
  color: var(--dsw-alias-label-tertiary);
  flex: 0 0 96px;
  font: var(--dsw-font-xxxs-11);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.dsh-oi-regFactValue {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  min-width: 0;
}
.dsh-oi-regNotice {
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
  font: var(--dsw-font-xxs-12);
  margin: 8px 0;
  padding: 8px 10px;
}
.dsh-oi-regNotice--ok {
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-state-success-primary);
}
.dsh-oi-regNotice--error {
  border: 1px solid var(--dsw-alias-state-error-primary);
}
.dsh-oi-regHistory {
  margin-top: 12px;
}
.dsh-oi-regHistoryList {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 6px 0 0;
  padding-left: 18px;
}
.dsh-oi-regHistoryDetail {
  color: var(--dsw-alias-label-tertiary);
}
.dsh-oi-dialogLegend {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxxs-11);
  font-weight: 500;
  letter-spacing: 0.04em;
  margin: 0;
  text-transform: uppercase;
}
.dsh-oi-dialogCheck {
  align-self: flex-start;
}
.dsh-oi-dialogNote {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 4px 0 0;
}
.dsh-oi-dialogNote--deterministic {
  color: var(--dsw-alias-label-secondary);
}
.dsh-oi-dialogResult {
  border-radius: var(--dsw-radius-sm);
  font: var(--dsw-font-xxs-12);
  margin: 4px 0 0;
  padding: 8px 10px;
}
.dsh-oi-dialogResult--ok {
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-state-success-primary);
}
.dsh-oi-dialogResult--error {
  border: 1px solid var(--dsw-alias-state-error-primary);
}
`

/** Every stylesheet the client half installs. */
export const CLIENT_STYLES = `${PAGE_STYLES}\n${ROW_STYLES}\n${SETTINGS_STYLES}\n${NAV_STYLES}\n${REGISTER_STYLES}`
