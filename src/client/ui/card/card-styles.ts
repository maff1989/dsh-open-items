/**
 * Plugin-owned stylesheet for the two inline pointer seats.
 *
 * A raise is one compact hairline bar; every other result is a quiet unframed
 * line. Geometry follows the shipped tool-row rhythm, colors are semantic
 * tokens (light and dark follow the host), and all spacing uses logical
 * properties so RTL mirrors without a second rule.
 *
 * @module dsh-open-items/client/ui/card/card-styles
 */

/** Pointer bar, quiet summary and their text cells. */
export const CARD_STYLES = `
.dsh-oi-pointer {
  align-items: center;
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  display: flex;
  font: var(--dsw-font-xxs-12);
  gap: 8px;
  margin-block: 4px;
  margin-inline: 4px 0;
  min-height: 36px;
  min-width: 0;
  padding-block: 4px;
  padding-inline: 12px;
}
.dsh-oi-pointerTitle {
  color: var(--dsw-alias-label-tertiary);
  flex: none;
  font: var(--dsw-font-xxxs-11);
  font-weight: 500;
  letter-spacing: 0.01em;
}
.dsh-oi-pointerCount {
  color: var(--dsw-alias-label-secondary);
  font: var(--dsw-font-xxs-12);
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-oi-pointerAction {
  flex: none;
  margin-inline-start: auto;
}
.dsh-oi-quiet {
  align-items: baseline;
  color: var(--dsw-alias-label-secondary);
  display: flex;
  flex-wrap: wrap;
  font: var(--dsw-font-xxs-12);
  gap: 4px 8px;
  margin-block: 4px;
  margin-inline: 4px 0;
  min-width: 0;
}
.dsh-oi-quietTitle {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxxs-11);
  font-weight: 500;
  letter-spacing: 0.01em;
}
.dsh-oi-quietText {
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-oi-quietNote {
  color: var(--dsw-alias-label-tertiary);
  font: var(--dsw-font-xxxs-11);
  overflow-wrap: anywhere;
}
`
