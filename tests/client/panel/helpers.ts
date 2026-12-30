/**
 * Shared fixtures for the session-panel suite: item factories, a scriptable
 * route transport, a settle-controller double and the framework-seat props the
 * panel body reads.
 *
 * The panel is exercised through its real store and a fake transport, so the
 * tests pin both the DOM and the exact route calls (scope, status, payload).
 */
import type {
  InboxSnapshot,
  OpenItemRecord,
  ReplyDescriptor,
} from '../../../src/shared/schema'
import type {
  HelloValue,
  ListRequest,
  ListValue,
  RegisterRequest,
  RegisterValue,
  ReplyRequest,
  ReplyValue,
} from '../../../src/shared/protocol'
import { makeItem, makeSnapshot, t } from '../fixtures'
import type { OpenInboxOptions } from '../../../src/client/ui/handoff'
import type { SettleController, AnswerPlan } from '../../../src/client/data/settle'
import type { ReplyPayload } from '../../../src/shared/schema'
import type { InboxTransport } from '../../../src/client/data/transport'
import type { OpenItemsPanelProps, OpenItemsPanelInjected } from '../../../src/client/ui/panel/OpenItemsPanel'

/** Session every fixture record belongs to unless a test states otherwise. */
export const SESSION = 'session-1'

/** One answerable descriptor with options. */
export function optionReply(options: readonly string[]): ReplyDescriptor {
  return { controls: ['option'], options, freeText: false, requiresConfirm: false }
}

/** One free-text descriptor. */
export function textReply(requiresConfirm = false): ReplyDescriptor {
  return { controls: ['text'], freeText: true, requiresConfirm }
}

/** An item raised by the `open_items` tool (has its own transcript card). */
export function toolItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    detectedBy: ['tool'],
    source: { sessionId: SESSION, sessionTitle: 'Mock query builder', callId: 'call-1' },
    reply: optionReply(['Corporate registry', 'Public registry']),
    ...overrides,
  })
}

/** A live shipped ask captured from the harness (composer card owns it). */
export function liveAsk(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    kind: 'question',
    blocking: true,
    detectedBy: ['projection'],
    source: { sessionId: SESSION, sessionTitle: 'Mock query builder', callId: 'ask-1' },
    reply: { controls: [], freeText: false, requiresConfirm: false },
    ...overrides,
  })
}

/** A prose-inferred candidate. */
export function candidateItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    tier: 'candidate',
    severity: 3,
    detectedBy: ['projection'],
    source: { sessionId: SESSION, sessionTitle: 'Mock query builder' },
    ...overrides,
  })
}

/** An answered item the session has not acknowledged. */
export function waitingItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    id: 'item-waiting',
    state: 'awaiting',
    tier: 'structural',
    title: 'Registry choice sent',
    source: { sessionId: SESSION, sessionTitle: 'Mock query builder' },
    reply: textReply(),
    ...overrides,
  })
}

/** One resolved row of the register. */
export function resolvedItem(overrides: Partial<OpenItemRecord> = {}): OpenItemRecord {
  return makeItem({
    id: 'item-resolved',
    state: 'resolved',
    title: 'Keep the palette',
    resolvedAt: 4_000,
    resolution: { kind: 'answered', at: 4_000, actor: 'user', payload: { type: 'option', option: 'Keep' } },
    ...overrides,
  })
}

/** One inbox snapshot over the supplied records (counts are cross-session). */
export function snapshotOf(items: readonly OpenItemRecord[], overrides: Partial<InboxSnapshot> = {}): InboxSnapshot {
  return makeSnapshot(items, overrides)
}

/** One reply value for a settled card answer. */
export function replyValueOf(
  item: OpenItemRecord,
  payload: ReplyPayload,
  deliveryId: string,
  outcome: ReplyValue['outcome'] = 'sent',
): ReplyValue {
  return {
    item: {
      ...item,
      state: 'awaiting',
      version: item.version + 1,
      deliveries: outcome === 'recorded'
        ? item.deliveries
        : [{
            deliveryId,
            at: 9_000,
            track: 'session-message',
            payload,
            state: 'delivered',
          }],
    },
    ...(outcome === 'recorded'
      ? {}
      : {
          delivery: {
            deliveryId,
            at: 9_000,
            track: 'session-message' as const,
            payload,
            state: 'delivered' as const,
          },
        }),
    outcome,
  }
}

/** Scripted behaviour of the fake transport. */
export interface TransportScript {
  readonly items?: readonly OpenItemRecord[]
  readonly listError?: Error
}

/** One recorded route call. */
export interface RecordedCalls {
  readonly list: ListRequest[]
  readonly register: RegisterRequest[]
  readonly reply: ReplyRequest[]
  readonly hello: unknown[]
  readonly dismiss: readonly unknown[]
  readonly snooze: readonly unknown[]
  readonly all: string[]
}

/** A transport whose reads are scripted and whose call log is observable. */
export function fakeTransport(script: TransportScript = {}): InboxTransport & { readonly calls: RecordedCalls } {
  const calls: {
    list: ListRequest[]
    register: RegisterRequest[]
    reply: ReplyRequest[]
    hello: unknown[]
    dismiss: unknown[]
    snooze: unknown[]
    all: string[]
  } = {
    list: [],
    register: [],
    reply: [],
    hello: [],
    dismiss: [],
    snooze: [],
    all: [],
  }
  const listValue = (): ListValue => ({ snapshot: snapshotOf(script.items ?? []) })
  const helloValue: HelloValue = {
    protocol: 1,
    domainVersion: 3,
    schemaVersion: 3,
    installId: 'install-1',
    capabilities: { canSettleClient: true, canHostSettle: true, canDeliver: true, canRegister: true, hasContextLine: false },
    counts: { needsYou: 0, candidates: 0, awaiting: 0 },
    earlierRecordsPruned: false,
  }
  const transport: InboxTransport = {
    hello: async () => {
      calls.hello.push(true)
      calls.all.push('hello')
      return helloValue
    },
    list: async (request = {}) => {
      calls.list.push(request)
      calls.all.push('list')
      if (script.listError !== undefined) throw script.listError
      return listValue()
    },
    register: async (request = {}) => {
      calls.register.push(request)
      calls.all.push('register')
      const value: RegisterValue = { items: [], total: 0, earlierRecordsPruned: false }
      return value
    },
    reply: async request => {
      calls.reply.push(request)
      calls.all.push('reply')
      throw new Error('unused')
    },
    delivery: async () => ({ delivery: undefined, item: undefined }),
    dismiss: async () => {
      calls.dismiss.push(true)
      calls.all.push('dismiss')
      throw new Error('unused')
    },
    snooze: async () => {
      calls.snooze.push(true)
      calls.all.push('snooze')
      throw new Error('unused')
    },
    reopen: async () => {
      throw new Error('unused')
    },
    delete: async () => {
      throw new Error('unused')
    },
  }
  return Object.assign(transport, { calls })
}

/** A settle plan: the action answers in place and costs no turn. */
export const settlePlan: AnswerPlan = { track: 'client-settle', settles: true, steers: false, requiresWakeConfirmation: false }

/** A message plan: the action sends and would resume an idle session. */
export const messagePlan: AnswerPlan = { track: 'message', settles: false, steers: false, requiresWakeConfirmation: true }

/** A steer plan: the action joins the running turn without a wake warning. */
export const steerPlan: AnswerPlan = { track: 'message', settles: false, steers: true, requiresWakeConfirmation: false }

/** One recorded controller call. */
export interface AnswerCall {
  readonly itemId: string
  readonly payload: ReplyPayload
  readonly options: { readonly confirmedWake?: boolean; readonly deliveryId?: string } | undefined
}

/** Settlement hooks a test may override. */
export interface SettleScript {
  readonly planFor?: SettleController['planFor']
  readonly canAnswer?: SettleController['canAnswer']
  readonly canDecideApproval?: SettleController['canDecideApproval']
  readonly answer?: SettleController['answer']
}

/** One settle-controller double that records what the panel asked it to do. */
export function fakeSettle(script: SettleScript = {}): { readonly settle: SettleController; readonly answers: AnswerCall[] } {
  const answers: AnswerCall[] = []
  const settle: SettleController = {
    capabilities: () => ({ clientSettle: false, hostSettle: false, message: true }),
    routeFor: () => 'message',
    planFor: script.planFor ?? (() => settlePlan),
    canAnswer: script.canAnswer ?? (() => true),
    canDecideApproval: script.canDecideApproval ?? (() => true),
    answer: async (item, payload, options) => {
      answers.push({ itemId: item.id, payload, options })
      if (script.answer !== undefined) return script.answer(item, payload, options)
      const deliveryId = options?.deliveryId ?? 'delivery-1'
      return { kind: 'sent', reply: replyValueOf(item, payload, deliveryId), deliveryId }
    },
  }
  return { settle, answers }
}

/** The tab shape the seat hands the body (`useTabInfo`). */
export interface FakeTab {
  readonly id: string
  readonly kind: string
  readonly contentId: string
  readonly title: string
  readonly visible: boolean
  readonly navigation: { readonly address: string; readonly params?: { readonly itemId?: string }; readonly revision: number }
  readonly signal?: AbortSignal
  readonly actions?: { bindCommands?: (commands: { refresh: () => void }) => () => void }
}

/** One fake tab, visible by default (the usual on-screen case). */
export function fakeTab(overrides: Partial<FakeTab> = {}): FakeTab {
  return {
    id: 'tab-1',
    kind: 'open-items',
    contentId: 'sidebar://open-items',
    title: 'Open items',
    visible: true,
    navigation: { address: 'sidebar://open-items', revision: 0 },
    actions: { bindCommands: () => () => {} },
    ...overrides,
  }
}

/** Options one panel render accepts. */
export interface PanelOptions {
  readonly sessionId?: string
  readonly tab?: FakeTab
  readonly pollMs?: number
  readonly clock?: () => number
  readonly openInbox?: (options?: OpenInboxOptions) => void
  readonly handoff?: OpenItemsPanelInjected['handoff']
  readonly canRevealAsk?: boolean
  readonly onConnectionReset?: (listener: () => void) => () => void
  readonly settle?: SettleController
  readonly sessionTitle?: OpenItemsPanelInjected['sessionTitle']
  readonly dismiss?: OpenItemsPanelInjected['dismiss']
  readonly snooze?: OpenItemsPanelInjected['snooze']
  readonly openNewChat?: OpenItemsPanelInjected['openNewChat']
}

/** Assemble the framework seats for one panel render. */
export function panelProps(
  transport: InboxTransport,
  overrides: PanelOptions = {},
): OpenItemsPanelProps {
  const tab = overrides.tab ?? fakeTab()
  const defaultSettle = fakeSettle().settle
  const props: OpenItemsPanelInjected = {
    transport,
    pollMs: overrides.pollMs ?? 0,
    settle: overrides.settle ?? defaultSettle,
    sessionTitle: overrides.sessionTitle ?? (() => undefined),
    openInbox: overrides.openInbox ?? (() => {}),
    dismiss: overrides.dismiss ?? (async item => ({ item })),
    snooze: overrides.snooze ?? (async item => ({ item })),
    openNewChat: overrides.openNewChat ?? { available: () => true, open: () => true },
    handoff: overrides.handoff ?? (() => 'revealed'),
    canRevealAsk: overrides.canRevealAsk ?? false,
    onConnectionReset: overrides.onConnectionReset ?? (() => () => {}),
    ...(overrides.clock === undefined ? {} : { clock: overrides.clock }),
  }
  return {
    ...props,
    t,
    useTabInfo: () => ({ tab }),
    sessionId: (overrides.sessionId ?? SESSION) as never,
  } as unknown as OpenItemsPanelProps
}
