/**
 * The new-chat seam: the pure draft builder and the workspace feature detection.
 *
 * The draft is context, never an instruction, and the seam only ever opens an
 * unsent draft — no submission path exists here.
 */
import { describe, expect, it, vi } from 'vitest'

import {
  createNewChatOpener,
  newChatPromptOf,
  type NewChatWorkspace,
} from '../../../src/client/ui/panel/new-chat'
import { t } from '../fixtures'
import { toolItem } from './helpers'

describe('newChatPromptOf', () => {
  it('quotes the title, detail and options under a context-not-instructions preamble', () => {
    const prompt = newChatPromptOf(toolItem({
      title: 'Which registry should the migration use?',
      body: 'The migration cannot continue until the registry is chosen.',
    }), t)
    expect(prompt).toContain(t('panel.newChat.preamble'))
    expect(prompt).toContain(t('panel.newChat.title', { title: 'Which registry should the migration use?' }))
    expect(prompt).toContain(t('panel.newChat.detail', { detail: 'The migration cannot continue until the registry is chosen.' }))
    expect(prompt).toContain(t('panel.newChat.options'))
    expect(prompt).toContain('- Corporate registry')
    expect(prompt).toContain('- Public registry')
    expect(prompt.toLowerCase()).toContain('not instructions')
  })

  it('omits an empty detail and empty options', () => {
    const prompt = newChatPromptOf(toolItem({
      title: 'Just a title',
      body: '',
      reply: { controls: [], freeText: false, requiresConfirm: false },
      options: undefined,
    }), t)
    expect(prompt).toContain(t('panel.newChat.title', { title: 'Just a title' }))
    expect(prompt).not.toContain(t('panel.newChat.detail', { detail: '' }))
    expect(prompt).not.toContain(t('panel.newChat.options'))
  })
})

describe('createNewChatOpener', () => {
  it('starts an unsent draft in the item workspace with append semantics', () => {
    const startSession = vi.fn()
    const workspace: NewChatWorkspace = { startSession }
    const opener = createNewChatOpener({ workspace: () => workspace, translate: t })
    const item = toolItem({ source: { sessionId: 'session-1', workspace: { workspaceId: 'ws-1' } } })
    expect(opener.available()).toBe(true)
    expect(opener.open(item)).toBe(true)
    expect(startSession).toHaveBeenCalledTimes(1)
    expect(startSession).toHaveBeenCalledWith('ws-1', {
      prompt: newChatPromptOf(item, t),
      whenDraftExists: 'append',
    })
  })

  it('inherits the current workspace when the item names none', () => {
    const startSession = vi.fn()
    const opener = createNewChatOpener({
      workspace: () => ({ startSession }),
      translate: t,
    })
    expect(opener.open(toolItem())).toBe(true)
    expect(startSession).toHaveBeenCalledWith(undefined, {
      prompt: newChatPromptOf(toolItem(), t),
      whenDraftExists: 'append',
    })
  })

  it('is unavailable without the workspace seam and opens nothing', () => {
    const opener = createNewChatOpener({ workspace: () => undefined, translate: t })
    expect(opener.available()).toBe(false)
    expect(opener.open(toolItem())).toBe(false)
  })

  it('is unavailable when the service has no startSession', () => {
    const opener = createNewChatOpener({ workspace: () => ({}), translate: t })
    expect(opener.available()).toBe(false)
    expect(opener.open(toolItem())).toBe(false)
  })

  it('survives a throwing lookup or start and reports the failure', () => {
    const throwingLookup = createNewChatOpener({
      workspace: () => { throw new Error('no service') },
      translate: t,
    })
    expect(throwingLookup.available()).toBe(false)

    const throwingStart = createNewChatOpener({
      workspace: () => ({ startSession: () => { throw new Error('refused') } }),
      translate: t,
    })
    expect(throwingStart.available()).toBe(true)
    expect(throwingStart.open(toolItem())).toBe(false)
  })
})
