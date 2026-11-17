/**
 * Stylesheet of the session digest tab body.
 *
 * The tab is a narrow seat first (~300 px): every rule here is single-column,
 * wraps, and owns rhythm rather than surfaces. The row itself is the shared
 * `QueueRow` (its own stylesheet supplies the card, the two-line title and the
 * action-slot container query), so this sheet only supplies the digest chrome:
 * the count line, band headings, the row's kind/state line, the inline answer
 * region, the Review hand-off, the History disclosure and the footer.
 *
 * Materials, radii and colours belong to the host tokens and the shared
 * components; this sheet owns token-only colour, weights <= 500, the 0.5 px
 * hairline and reduced motion. Status is always a word (the state label and the
 * delivery claim), never colour alone.
 *
 * @module dsh-open-items/client/ui/panel/panelStyles
 */
export const PANEL_STYLES = `
.dsh-oi-panel {
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  display: flex;
  flex-direction: column;
  font: var(--dsw-font-xs-13);
  height: 100%;
  min-height: 0;
}
.dsh-oi-panelHeader {
  display: flex;
  flex-direction: column;
  flex: none;
  gap: 6px;
  padding: 12px 12px 8px;
}
.dsh-oi-panelTitleRow {
  align-items: center;
  display: flex;
  gap: 8px;
  min-width: 0;
}
.dsh-oi-panelTitle {
  flex: 1 1 auto;
  font: var(--dsw-font-s-14);
  font-weight: 500;
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-oi-panelRefresh {
  flex: none;
}
.dsh-oi-panelCounts {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-panelCountsSkeleton {
  background: var(--dsw-alias-bg-skeleton);
  border-radius: var(--dsw-radius-sm);
  display: block;
  height: 12px;
  width: 72%;
}
.dsh-oi-panelBody {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 0 8px 12px;
}
.dsh-oi-panelSections {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 4px;
}
.dsh-oi-panelNotice {
  margin: 0 4px;
  padding-top: 4px;
}
.dsh-oi-panelEmptyLine {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0 4px;
  overflow-wrap: anywhere;
}
.dsh-oi-panelSection {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-oi-panelSectionTitle {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  font-weight: 500;
  margin: 0;
  padding: 0 4px 4px;
}
.dsh-oi-panelList {
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
  margin: 0;
  padding: 0;
}
/* The digest row wraps the shared QueueRow; it adds no card of its own. */
.dsh-oi-panelRow {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
/* The session is the seat, so the row never repeats its own chat label. */
.dsh-oi-panel .dsh-oi-qrowSession {
  display: none;
}
/* An observed outcome (or the honest "we can't tell") speaks on its own line;
   the scan chip must not rephrase the same fact beside it. */
.dsh-oi-panelRow[data-observed='true'] .dsh-oi-qrowChip,
.dsh-oi-panelRow[data-unknown='true'] .dsh-oi-qrowChip {
  display: none;
}
.dsh-oi-panelRow[data-flash='true'] .dsh-oi-qrow {
  animation: dsh-oi-panel-flash 1.2s ease-out;
}
@keyframes dsh-oi-panel-flash {
  0% { border-color: var(--dsw-alias-state-business-primary); }
  100% { border-color: var(--dsw-alias-settings-card-stroke); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-oi-panelRow[data-flash='true'] .dsh-oi-qrow {
    animation: none;
    border-color: var(--dsw-alias-state-business-primary);
  }
}
.dsh-oi-panelRowMeta {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 2px 8px;
  margin: 0;
  min-width: 0;
  padding-inline-start: 12px;
}
.dsh-oi-panelKindGlyph {
  display: inline-flex;
  line-height: 0;
}
.dsh-oi-panelRowNote {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
  padding-inline-start: 12px;
}
.dsh-oi-panelAnswer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 12px;
}
.dsh-oi-panelReviewRow {
  justify-content: flex-start;
  text-align: start;
  width: 100%;
}
.dsh-oi-panelHistory {
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  padding-top: 8px;
}
.dsh-oi-panelHistoryAll {
  flex: none;
  white-space: nowrap;
}
.dsh-oi-panelHistoryList {
  display: flex;
  flex-direction: column;
  gap: 2px;
  list-style: none;
  margin: 0;
  padding: 4px 0 0;
}
.dsh-oi-panelHistoryRow {
  border-radius: var(--dsw-radius-md);
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 6px 8px;
}
@media (hover: hover) {
  .dsh-oi-panelHistoryRow:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-oi-panelHistoryTitle {
  background: none;
  border: 0;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: var(--dsw-font-xs-13);
  font-weight: 500;
  line-height: 20px;
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  padding: 0;
  text-align: start;
}
.dsh-oi-panelHistoryTitle:focus-visible {
  border-radius: var(--dsw-radius-sm);
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.dsh-oi-panelHistoryMeta {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 2px 8px;
  margin: 0;
  min-width: 0;
}
.dsh-oi-panelLimit {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  justify-content: space-between;
  padding: 4px;
}
.dsh-oi-panelFooter {
  align-items: center;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 6px 8px;
  padding: 8px 12px 12px;
}
/* At the 296px seat the count and CTA cannot share a line: the CTA takes the
   next line at full width instead of shrinking until its label overflows the
   button's border. */
.dsh-oi-panelFooter > button {
  flex: 1 1 auto;
  justify-content: center;
  min-width: 0;
  white-space: nowrap;
}
.dsh-oi-panelFooterCount {
  color: var(--dsw-alias-label-tertiary);
  flex: 1 1 120px;
  font: var(--dsw-font-xxs-12);
  margin-inline-end: auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
@media (pointer: coarse) {
  .dsh-oi-panelAnswer .dsh-oi-ux-formNote {
    font-size: 16px;
  }
}
`
