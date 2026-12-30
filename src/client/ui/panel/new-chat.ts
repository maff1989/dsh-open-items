/**
 * The "Open in new chat" seam of the current-chat panel.
 *
 * A card can carry its item into a fresh chat as an unsent draft: the item's
 * title, detail and options are quoted under a preamble that says the quoted
 * material is context, not instructions. Nothing is submitted; the reader
 * reviews, edits or discards the draft. The original item stays in its own
 * chat.
 *
 * The workspace navigation service is optional and feature-detected per call.
 * When it has no `startSession`, the panel renders no action at all rather than
 * a button that cannot work.
 *
 * @module dsh-open-items/client/ui/panel/new-chat
 */
import type { OpenItemRecord } from '../../../shared/schema'
import type { PageTranslate } from '../../format'
import { toPlainText } from '../prose-text'

/** Structural slice of the workspace service this seam calls. */
export interface NewChatWorkspace {
  /** Open a new chat with an optional unsent draft. */
  startSession?: (
    workspaceId?: string,
    options?: {
      readonly prompt?: string
      readonly whenDraftExists?: 'replace' | 'append' | 'keep'
    },
  ) => void
}

/** Whether the seam exists, and the one action it performs. */
export interface NewChatOpener {
  /** True when the workspace service currently exposes `startSession`. */
  available(): boolean
  /**
   * Open a fresh chat with the item quoted into the draft.
   * @param item - the record the reader carried over.
   * @returns whether a new chat was opened.
   */
  open(item: OpenItemRecord): boolean
}

/** Dependencies of the seam. */
export interface NewChatOpenerDeps {
  /** Resolve the workspace navigation service on demand. */
  readonly workspace: () => NewChatWorkspace | undefined
  /** Dictionary-bound translator for the draft preamble and labels. */
  readonly translate: PageTranslate
}

/**
 * Build the unsent draft prompt for one item.
 *
 * The preamble precedes the quoted item so neither the composer nor the agent
 * mistakes the item for an instruction. Options are quoted when the record
 * carries them; an empty detail adds no empty section.
 * @param item - the record to quote.
 * @param t - dictionary-bound translator.
 * @returns the draft text.
 */
export function newChatPromptOf(
  item: Pick<OpenItemRecord, 'title' | 'body' | 'options' | 'reply'>,
  t: PageTranslate,
): string {
  const lines = [t('panel.newChat.preamble'), '']
  lines.push(t('panel.newChat.title', { title: toPlainText(item.title) }))
  const detail = toPlainText(item.body)
  if (detail !== '') lines.push(t('panel.newChat.detail', { detail }))
  const options = item.reply.options ?? item.options ?? []
  if (options.length > 0) {
    lines.push(t('panel.newChat.options'))
    for (const option of options) lines.push(`- ${toPlainText(option)}`)
  }
  return lines.join('\n')
}

/**
 * Build the new-chat seam over a lazy workspace lookup.
 * @param deps - workspace resolver and translator.
 * @returns the opener.
 */
export function createNewChatOpener(deps: NewChatOpenerDeps): NewChatOpener {
  const startable = (): NewChatWorkspace | undefined => {
    let workspace: NewChatWorkspace | undefined
    try {
      workspace = deps.workspace()
    } catch {
      return undefined
    }
    return typeof workspace?.startSession === 'function' ? workspace : undefined
  }
  return {
    available: () => startable() !== undefined,
    open(item) {
      const workspace = startable()
      if (workspace?.startSession === undefined) return false
      try {
        workspace.startSession(item.source.workspace?.workspaceId, {
          prompt: newChatPromptOf(item, deps.translate),
          whenDraftExists: 'append',
        })
        return true
      } catch {
        return false
      }
    },
  }
}
