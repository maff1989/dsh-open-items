/**
 * Candidate read helpers: the projection rules the row and the pane share.
 *
 * The plan aggregate repeats its first pending item as the quote and lists it
 * in the body; the pane must not print the same sentence twice, and it must
 * state the check that actually found the suggestion.
 */
import { describe, expect, it } from 'vitest'

import { t } from './components/test-translate'
import {
  candidateContextText,
  candidateProvenanceLines,
  supplementalBodyOf,
} from '../../src/client/ui/candidate'

describe('supplementalBodyOf', () => {
  const plan = {
    title: 'Plan left unfinished',
    quote: 'Wire the rescan interval',
    body: '• Wire the rescan interval\n• Update the CHANGELOG\n\nThe session ended with plan items not completed.',
  }

  it('drops the body line the quote already states and keeps the rest', () => {
    expect(supplementalBodyOf(plan)).toBe(
      '• Update the CHANGELOG\n\nThe session ended with plan items not completed.',
    )
  })

  it('drops a body line that only repeats the title', () => {
    expect(supplementalBodyOf({
      title: 'Update the docs',
      quote: 'Maybe we should also update the docs?',
      body: 'Update the docs',
    })).toBe('')
  })

  it('keeps a body that shares no line with the quote or the title', () => {
    expect(supplementalBodyOf({
      title: 'Choose the palette',
      quote: 'Five colours or three?',
      body: 'The legend needs a final width.',
    })).toBe('The legend needs a final width.')
  })
})

describe('candidateProvenanceLines', () => {
  it('names the prose check for a prose artifact', () => {
    const lines = candidateProvenanceLines(t, {
      detectedBy: ['regex-gate'],
      history: [{ at: 1, action: 'raised', detail: 'prose-gate:decision-request' }],
      source: { sessionId: 'session-1', turn: 4 },
    })
    expect(lines[0]).toBe(t('candidate.evidence.gateTurn', { turn: 4 }))
    expect(lines[1]).toBe(t('candidate.evidence.detail'))
  })

  it('names a neutral automatic check for every other detector', () => {
    const lines = candidateProvenanceLines(t, {
      detectedBy: ['log-fold'],
      history: [{ at: 1, action: 'raised', detail: 'todo/write:unfinished-plan' }],
      source: { sessionId: 'session-1' },
    })
    expect(lines[0]).toBe(t('candidate.evidence.gate'))
    expect(lines[1]).toBe(t('candidate.evidence.auto'))
  })
})

describe('candidateContextText', () => {
  it('states what the suggestion is asking of the reader', () => {
    expect(candidateContextText(t, 'decision')).toBe(t('candidate.context.decision'))
    expect(candidateContextText(t, 'question')).toBe(t('candidate.context.question'))
    expect(candidateContextText(t, 'follow-up')).toBe(t('candidate.context.other'))
    expect(candidateContextText(t, 'approval')).toBe(t('candidate.context.other'))
  })
})
