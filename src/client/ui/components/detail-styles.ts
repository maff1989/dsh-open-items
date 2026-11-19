/**
 * Token-only stylesheet for the Phase 3 detail component set.
 *
 * Scope: `ItemDetail`, `AnswerForm`, `SnoozeMenu`, `OutcomeNotice`, `StatePanel`,
 * `BulkBar` and `ShortcutSheet`. Every selector is `dsh-oi-ux-` prefixed so the
 * new components can ship beside the surfaces they will replace without
 * inheriting the old rows'/detail's rules; the phase that migrates a surface
 * deletes the superseded CSS, not this file.
 *
 * Rules encoded here (Phase 0 visual decisions + DSH style register):
 * - 300 px-first: every base rule works in a 300 px seat; widening is an
 *   enhancement in a container query, never a requirement.
 * - logical properties only (`padding-inline`, `border-inline-start`, `margin-inline`),
 *   so RTL needs no mirror stylesheet.
 * - host tokens only: semantic `--dsw-alias-*` colours, `--dsw-radius-*` roles,
 *   `--dsw-font-*` typography roles; no literal colour, off-scale radius or
 *   feature font weight above 500.
 * - hover is a pointer-only enhancement (`@media (hover: hover)`); the radio
 *   option shows a keyboard focus ring with `:focus-visible`; reduced motion
 *   turns the skeleton pulse and the notice transition off.
 * - neutral borders are the 0.5 px hairline; the one 2 px rule is the
 *   blockquote precedent for quoted evidence.
 *
 * @module dsh-open-items/client/ui/components/detail-styles
 */

/** CSS of the shared detail/answer/feedback/state components. */
export const DETAIL_COMPONENT_STYLES = `
.dsh-oi-ux-detail {
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  container-name: dsh-oi-ux-detail;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  font: var(--dsw-font-xs-13);
  gap: 12px;
  min-width: 0;
}
.dsh-oi-ux-detailControls {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: space-between;
}
.dsh-oi-ux-detailControl {
  flex: none;
}
.dsh-oi-ux-detailHeader {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.dsh-oi-ux-detailMarks {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-oi-ux-detailDot {
  flex: none;
}
.dsh-oi-ux-detailTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-base-strong-16);
  font-weight: 500;
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-detailMeta {
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 4px 12px;
  margin: 0;
}
.dsh-oi-ux-detailMetaItem {
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-detailStatus {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-ux-detailStale {
  align-items: flex-start;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dsh-oi-ux-detailBody {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xs-13);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-detailQuote {
  border-inline-start: 2px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xs-13);
  margin: 0;
  padding-inline-start: 10px;
}
.dsh-oi-ux-detailDecision {
  min-width: 0;
}
/* The candidate decision pane: labelled sections that answer what is proposed,
   where it came from, what can be corrected and what each answer does. */
.dsh-oi-ux-decision {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.dsh-oi-ux-decisionSection {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.dsh-oi-ux-decisionLabel {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
  margin: 0;
}
.dsh-oi-ux-decisionContext {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-decisionNote {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-decisionChoices {
  display: flex;
  flex-direction: column;
  gap: 4px;
  list-style: none;
  margin: 0;
  padding: 0;
}
.dsh-oi-ux-decisionChoice {
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  padding: 5px 9px;
}
.dsh-oi-ux-decisionRow {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.dsh-oi-ux-decisionTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13);
  font-weight: 500;
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-decisionEditor {
  min-width: 0;
  width: 100%;
}
.dsh-oi-ux-decisionList {
  color: var(--dsw-alias-label-secondary);
  display: flex;
  flex-direction: column;
  font: var(--dsw-font-xxs-12);
  gap: 4px;
  margin: 0;
  padding-inline-start: 18px;
}
.dsh-oi-ux-decisionActions {
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 10px;
}
.dsh-oi-ux-decisionFailure {
  align-items: center;
  color: var(--dsw-alias-state-error-primary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  margin: 0;
}
.dsh-oi-ux-detailWhy {
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  padding-top: 8px;
}
.dsh-oi-ux-whyList {
  color: var(--dsw-alias-label-secondary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 4px 12px;
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
}
.dsh-oi-ux-detailAnswer {
  min-width: 0;
}
.dsh-oi-ux-detailFooter {
  background: var(--dsw-alias-bg-base);
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-block-start: 10px;
}
.dsh-oi-ux-detailQuiet {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}
.dsh-oi-ux-detailActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}
@container dsh-oi-ux-detail (min-width: 480px) {
  .dsh-oi-ux-detailFooter {
    align-items: center;
    flex-direction: row;
    justify-content: space-between;
  }
}
.dsh-oi-ux-form {
  box-sizing: border-box;
  container-name: dsh-oi-ux-form;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.dsh-oi-ux-formSection {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.dsh-oi-ux-formLabel {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
  margin: 0;
}
.dsh-oi-ux-formHint {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-ux-formReason {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-ux-formNote {
  min-width: 0;
  width: 100%;
}
.dsh-oi-ux-formActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-oi-ux-options {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.dsh-oi-ux-option {
  align-items: flex-start;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  box-sizing: border-box;
  cursor: pointer;
  display: flex;
  gap: 8px;
  min-width: 0;
  padding: 8px 10px;
}
.dsh-oi-ux-option[data-selected="true"] {
  border-color: var(--dsw-alias-state-business-primary);
}
.dsh-oi-ux-option[data-disabled="true"] {
  cursor: default;
  opacity: 0.6;
}
.dsh-oi-ux-option:has(.dsh-oi-ux-optionInput:focus-visible) {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
@media (hover: hover) {
  .dsh-oi-ux-option:hover {
    background: var(--dsw-alias-bg-layer-2);
  }
}
.dsh-oi-ux-optionInput {
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}
.dsh-oi-ux-optionDot {
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 50%;
  box-sizing: border-box;
  corner-shape: round;
  flex: none;
  height: 14px;
  margin-block-start: 1px;
  width: 14px;
}
.dsh-oi-ux-option[data-selected="true"] .dsh-oi-ux-optionDot {
  background: var(--dsw-alias-state-business-primary);
  border-color: var(--dsw-alias-state-business-primary);
}
.dsh-oi-ux-optionText {
  min-width: 0;
  overflow-wrap: anywhere;
}
@container dsh-oi-ux-form (min-width: 420px) {
  .dsh-oi-ux-option {
    padding: 9px 12px;
  }
}
.dsh-oi-ux-wake {
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
}
.dsh-oi-ux-wakeTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-xs-13);
  font-weight: 500;
  margin: 0;
}
.dsh-oi-ux-wakeBody {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-approval {
  gap: 10px;
}
.dsh-oi-ux-approvalBody {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
}
.dsh-oi-ux-approvalActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-oi-ux-snooze {
  display: inline-flex;
  min-width: 0;
}
.dsh-oi-ux-snoozeTrigger {
  max-width: 100%;
}
.dsh-oi-ux-outcome {
  align-items: center;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 4px 12px;
  justify-content: space-between;
  padding: 6px 10px;
  transition: opacity 120ms ease;
}
.dsh-oi-ux-outcome--failed {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-oi-ux-outcome--toast {
  background: var(--dsw-alias-bg-base);
}
.dsh-oi-ux-outcomeText {
  color: inherit;
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-outcomeActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dsh-oi-ux-state {
  align-items: flex-start;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 16px 0;
}
.dsh-oi-ux-state--failed .dsh-oi-ux-stateTitle {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-oi-ux-stateTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-s-14);
  font-weight: 500;
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-stateBody {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-stateActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dsh-oi-ux-skeleton {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}
.dsh-oi-ux-skeletonLine {
  animation: dsh-oi-ux-skeleton-pulse 1.4s ease-in-out infinite;
  background: var(--dsw-alias-bg-skeleton);
  border-radius: var(--dsw-radius-sm);
  display: block;
  height: 10px;
}
.dsh-oi-ux-skeletonLine:nth-child(2) {
  width: 82%;
}
.dsh-oi-ux-skeletonLine:nth-child(3) {
  width: 64%;
}
@keyframes dsh-oi-ux-skeleton-pulse {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
.dsh-oi-ux-stateDiagnostics {
  width: 100%;
}
.dsh-oi-ux-stateDiagnosticsBody {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  overflow-wrap: anywhere;
  padding-block: 4px 8px;
}
.dsh-oi-ux-bulk {
  align-items: center;
  background: var(--dsw-alias-bg-layer-1);
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  bottom: 0;
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  position: sticky;
  z-index: 3;
}
.dsh-oi-ux-bulk[data-pending="true"] {
  opacity: 0.72;
}
.dsh-oi-ux-bulkActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
/* The always-visible selection entry point above a bulk-capable list. */
.dsh-oi-ux-selection {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  padding: 0 2px 6px;
}
.dsh-oi-ux-selectionCount {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
}
.dsh-oi-ux-selectionActions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-inline-start: auto;
}
/* The Review batch-confirm sheet's rows. */
.dsh-oi-ux-batchList {
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
  margin: 0;
  min-width: 0;
  padding: 0;
}
.dsh-oi-ux-batchRow {
  align-items: center;
  display: flex;
  gap: 10px;
  min-width: 0;
}
.dsh-oi-ux-batchTitle {
  color: var(--dsw-alias-label-primary);
  flex: 1 1 auto;
  font: var(--dsw-font-xs-13);
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-ux-sheet {
  min-width: 0;
  outline: none;
}
.dsh-oi-ux-sheetList {
  display: grid;
  gap: 6px 16px;
  grid-template-columns: minmax(0, 1fr) auto;
  margin: 0;
}
.dsh-oi-ux-sheetRow {
  display: contents;
}
.dsh-oi-ux-sheetAction {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  min-width: 0;
}
.dsh-oi-ux-sheetKeys {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .dsh-oi-ux-skeletonLine {
    animation: none;
  }
  .dsh-oi-ux-outcome {
    transition: none;
  }
}
`
