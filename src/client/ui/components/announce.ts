/**
 * One polite live region per surface, plus a separate assertive channel for
 * failures.
 *
 * The Phase 0 announcement rules are deliberately small: a routine outcome is
 * announced once, politely, and a failure or interruption is the only thing that
 * interrupts the reader. Each surface calls {@link useAnnouncer} once and renders
 * the returned {@link Announcer.live} state through {@link LiveStatus}; there is
 * no global singleton, so unmounting a surface removes its regions and pending
 * announcements.
 *
 * One action produces one announcement: a call updates exactly one channel
 * (clearing the other), and an identical consecutive message is not written to
 * the DOM again, so a re-rendered outcome cannot double-speak. Messages are
 * caller-supplied copy (from the copy module); this module has no literals.
 *
 * @module dsh-open-items/client/ui/components/announce
 */
import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react'

/** The two region texts a surface renders. */
export interface LiveStatusState {
  /** Routine outcome text; rendered in the polite region. */
  readonly polite: string
  /** Failure/interruption text; rendered in the assertive region. */
  readonly assertive: string
}

/** Props of {@link LiveStatus}. */
export type LiveStatusProps = LiveStatusState

/** What one surface's announcer exposes. */
export interface Announcer {
  /**
   * Announce a routine outcome politely. Calling again with the same text while
   * it is still current is a no-op; a different text replaces it.
   */
  announce(message: string): void
  /** Announce a failure or interruption assertively. */
  announceFailure(message: string): void
  /** Pass to `<LiveStatus {...announcer.live} />`; one region pair per surface. */
  readonly live: LiveStatusState
}

/**
 * Render the one polite and one assertive live region of a surface.
 *
 * Both regions exist from the first render (screen readers must observe the
 * live region before its content changes) and are visually hidden: the visible
 * outcome belongs to the outcome notice, not to the duplicate announcement.
 * @param props - the two texts from {@link useAnnouncer}'s `live` state.
 * @returns the live-region wrapper.
 */
export function LiveStatus({ polite, assertive }: LiveStatusProps): ReactElement {
  return createElement(
    'div',
    { className: 'dsh-oi-announcer dsh-oi-visually-hidden' },
    createElement(
      'div',
      {
        role: 'status',
        'aria-live': 'polite',
        'aria-atomic': 'true',
      },
      polite,
    ),
    createElement(
      'div',
      {
        role: 'alert',
        'aria-live': 'assertive',
        'aria-atomic': 'true',
      },
      assertive,
    ),
  )
}

/**
 * Create the announcer of one surface.
 *
 * Mount a surface's `LiveStatus` once and call these functions from the action's
 * completion path. The returned functions are stable across renders.
 * @returns the announce functions plus their render state.
 */
export function useAnnouncer(): Announcer {
  const [polite, setPolite] = useState('')
  const [assertive, setAssertive] = useState('')
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const announce = useCallback((message: string) => {
    const text = message.trim()
    if (text === '' || !mounted.current) return
    // One call, one channel: a routine outcome never leaves an old failure
    // behind to be re-read, and the polite text is written once.
    setAssertive('')
    setPolite(previous => (previous === text ? previous : text))
  }, [])

  const announceFailure = useCallback((message: string) => {
    const text = message.trim()
    if (text === '' || !mounted.current) return
    setPolite('')
    setAssertive(previous => (previous === text ? previous : text))
  }, [])

  return { announce, announceFailure, live: { polite, assertive } }
}
