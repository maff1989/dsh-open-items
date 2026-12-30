/**
 * The session-header entry to the current chat's Open items panel.
 *
 * It is the always-present way in: one icon-only action with the same label as
 * the panel tab, no count, no guide entry and no auto-open. It reads no route
 * data; the composition root injects the one panel opener and the action calls
 * it for this Session.
 *
 * @module dsh-open-items/client/ui/header/SessionHeaderAction
 */
import type { ReactNode } from 'react'
import { Button, IconChecklistOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'

import type { OpenItemsNamespace } from '../../locales'

/** Registration-side business face for the header action. */
export interface SessionHeaderActionInjected {
  /** Open the current chat's Open items panel (or its session-scoped page). */
  readonly openPanel: () => void
}

/** Full props for the session-header Open items action. */
export type SessionHeaderActionProps =
  PropsRuntime<'conversation.session.header.actions'>
  & PropsLocale<OpenItemsNamespace>
  & InjectFace<SessionHeaderActionInjected>

/**
 * Render the icon-only Open items header action.
 * @param props - the injected opener and the main locale translator.
 * @returns the labeled, focusable icon button.
 */
export function SessionHeaderAction({ openPanel, t }: SessionHeaderActionProps): ReactNode {
  const label = t('panel.title')
  return (
    <Tooltip label={label} side="bottom">
      <Button
        size="sm"
        variant="ghost"
        className="dsh-oi-headerAction"
        aria-label={label}
        icon={<IconChecklistOutlineRegular size={14} />}
        onClick={openPanel}
      />
    </Tooltip>
  )
}
