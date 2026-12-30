/**
 * Plugin-owned stylesheet for the session-header entry.
 *
 * The action is always the compact icon-only control: a 28px square matching
 * the shipped header actions, with the same quiet label color and focus
 * treatment. Colors are semantic tokens so light and dark follow the host, and
 * the button itself comes from the published primitive.
 *
 * @module dsh-open-items/client/ui/header/header-styles
 */

/** Compact header-action button geometry and focus color. */
export const HEADER_STYLES = `
button.dsh-oi-headerAction {
  box-sizing: border-box;
  color: var(--dsw-alias-label-secondary);
  height: 28px;
  padding: 0;
  width: 28px;
}
button.dsh-oi-headerAction:focus-visible {
  color: var(--dsw-alias-label-secondary);
}
`
