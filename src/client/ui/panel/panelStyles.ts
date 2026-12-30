/**
 * Stylesheet of the current-chat panel tab body.
 *
 * The tab is a narrow seat first (~300 px): every rule here is single-column,
 * wraps, and owns rhythm rather than surfaces. Each card uses the host's
 * material and hairline tokens, and the shared answer form, outcome notice and
 * snooze menu bring their own geometry.
 *
 * Materials, radii and colours belong to the host tokens and the shared
 * components; this sheet owns token-only colour, weights <= 500, the 0.5 px
 * hairline and reduced motion. Status is always a word, never colour alone.
 * Spacing uses logical properties so RTL mirrors without a second rule.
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
  gap: 12px;
  padding-top: 4px;
}
.dsh-oi-panelNotice {
  margin: 0 4px;
  padding-top: 4px;
}
.dsh-oi-panelCards {
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
  margin: 0;
  min-width: 0;
  padding: 0;
}
.dsh-oi-panelCard {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 10px 12px;
}
.dsh-oi-panelCard[data-flash='true'] {
  animation: dsh-oi-panel-flash 1.2s ease-out;
}
@keyframes dsh-oi-panel-flash {
  0% { border-color: var(--dsw-alias-state-business-primary); }
  100% { border-color: var(--dsw-alias-border-l1); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-oi-panelCard[data-flash='true'] {
    animation: none;
    border-color: var(--dsw-alias-state-business-primary);
  }
}
.dsh-oi-panelCardMeta {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 2px 8px;
  margin: 0;
  min-width: 0;
}
.dsh-oi-panelCardTitle {
  color: var(--dsw-alias-label-primary);
  font: var(--dsw-font-s-14);
  font-weight: 500;
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-panelCardNote {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-panelAnswer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.dsh-oi-panelWriteFailure {
  align-items: center;
  color: var(--dsw-alias-state-error-primary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 4px 8px;
  margin: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-panelCardActions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.dsh-oi-panelWaiting {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  margin: 0;
  overflow-wrap: anywhere;
  padding-inline: 4px;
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
.dsh-oi-panelFooter > button {
  flex: 1 1 auto;
  justify-content: center;
  min-width: 0;
  white-space: nowrap;
}
@media (pointer: coarse) {
  .dsh-oi-panelAnswer .dsh-oi-ux-formNote {
    font-size: 16px;
  }
}
`
