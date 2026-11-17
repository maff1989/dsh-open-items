/**
 * `ctx.openItems` on a real Cordis context (the service extension point).
 */
import { describe, expect, it } from 'vitest'

import { Context } from '@deepseek-ai/cordis'

import type { DerivedItemDraft } from '../src/host/capture-contract'
import {
  CANDIDATE_EXPIRED_UNREVIEWED_CODE,
  DEFAULT_CANDIDATE_DECAY_DAYS,
} from '../src/host/candidate-decay'
import { OpenItemsService } from '../src/host/service'
import { OpenItemsStore } from '../src/host/store'
import { createFakeDomain, type FakeDomain } from './fake-domain'

/** Open a store over a fake storage-domain facility mounted on a real context. */
async function mount(options: {
  maxLiveItems?: number
  now?: () => number
  candidateDecayDays?: number
} = {}): Promise<{ ctx: Context; service: OpenItemsService; store: OpenItemsStore; domain: FakeDomain }> {
  const domain = createFakeDomain()
  const ctx = new Context()
  ctx.provide('storageDomain', { open: async () => domain })
  const store = await OpenItemsStore.open(ctx, {
    now: options.now ?? (() => 5_000),
    ...(options.maxLiveItems === undefined ? {} : { maxLiveItems: options.maxLiveItems }),
    ...(options.candidateDecayDays === undefined ? {} : { candidateDecayDays: options.candidateDecayDays }),
  })
  const service = new OpenItemsService(ctx, store)
  return { ctx, service, store, domain }
}

describe('ctx.openItems', () => {
  it('publishes the service and exposes the v3 read surface', async () => {
    const { ctx, service, store } = await mount()
    expect(ctx.openItems).toBeDefined()
    expect(ctx.openItems.installId).toBe(store.installId)
    expect(ctx.openItems.schemaVersion).toBe(3)
    expect(ctx.openItems.protocolVersion).toBe(1)
    expect(ctx.openItems.counts()).toMatchObject({ needsYou: 0, resolved: 0 })
    expect(ctx.openItems.list().items).toEqual([])
    expect(ctx.openItems.register().total).toBe(0)
  })

  it('creates, answers and acknowledges through the published surface', async () => {
    const { ctx } = await mount()
    const { item, deduped } = await ctx.openItems.create({
      kind: 'question',
      title: 'Which workspace should this run in?',
      sessionId: 'session-7',
      workspace: { workspaceId: 'w1', title: 'api' },
    })
    expect(deduped).toBe(false)
    expect(ctx.openItems.counts().needsYou).toBe(1)
    expect(ctx.openItems.list().items.map(row => row.id)).toEqual([item.id])
    expect(ctx.openItems.list().workspaces[0]).toMatchObject({ workspaceId: 'w1', itemCount: 1 })

    await ctx.openItems.answer(item.id, item.version, { type: 'text', text: 'the default one' })
    expect(ctx.openItems.counts()).toMatchObject({ needsYou: 0, awaiting: 1 })
    expect(ctx.openItems.list({ status: 'awaiting' }).items.map(row => row.id)).toEqual([item.id])
    expect(ctx.openItems.register().items.map(row => row.id)).toEqual([item.id])

    const acknowledged = await ctx.openItems.acknowledge(item.id, { kind: 'turn-continued', seq: 3 })
    expect(acknowledged?.state).toBe('resolved')
    expect(ctx.openItems.register().items[0]?.acknowledgement).toEqual({
      state: 'observed',
      at: 5_000,
      evidence: { kind: 'turn-continued', seq: 3 },
    })
    expect(ctx.openItems.counts().resolved).toBe(1)
    await ctx.openItems.flush()
    await ctx.openItems.close()
  })
})

describe('snooze wake on read', () => {
  it('wakes a due snooze on a fresh list read and moves the counts in the same snapshot', async () => {
    const { service } = await mount()
    const { item } = await service.create({
      kind: 'decision',
      title: 'Pick the rollout window?',
      sessionId: 'session-1',
    })
    // Due at the mounted clock (5_000). The item was snoozed after the boot
    // sweep, so no sweep has run since: this read is what must wake it.
    await service.snooze(item.id, item.version, 5_000)
    const snapshot = service.list({ status: 'all', states: ['open', 'stale', 'snoozed'] })
    expect(snapshot.items.find(row => row.id === item.id)).toMatchObject({ state: 'open' })
    // The snapshot's own counts were computed after the wake: same read, moved.
    expect(snapshot.counts).toMatchObject({ needsYou: 1, snoozed: 0 })

    // The durable record is open at its new version, so the item is answerable
    // again (the reply path requires `open`).
    await service.flush()
    const woken = service.get(item.id)!
    expect(woken).toMatchObject({ state: 'open', version: item.version + 2 })
    expect(woken.history.at(-1)).toMatchObject({ action: 'woken' })
    await service.answer(item.id, woken.version, { type: 'text', text: 'Friday morning' })
    expect(service.counts()).toMatchObject({ needsYou: 0, awaiting: 1, snoozed: 0 })
    await service.close()
  })

  it('leaves a future snooze in the Snoozed band', async () => {
    const { service } = await mount()
    const { item } = await service.create({
      kind: 'question',
      title: 'Ask again next week?',
      sessionId: 'session-2',
    })
    await service.snooze(item.id, item.version, 5_001)
    const snapshot = service.list({ status: 'all', states: ['snoozed'] })
    expect(snapshot.items.map(row => row.id)).toEqual([item.id])
    expect(snapshot.counts).toMatchObject({ needsYou: 0, snoozed: 1 })
    await service.close()
  })
})

describe('settings surface', () => {
  it('reads defaults, writes through CAS and notifies listeners on written records only', async () => {
    const { ctx, service } = await mount()
    const seen: { version: number; modelNudge: boolean }[] = []
    const unsubscribe = service.onSettingsChange(settings => {
      seen.push({ version: settings.version, modelNudge: settings.modelNudge })
    })

    expect(service.settings()).toMatchObject({ version: 0, modelNudge: false, proseCandidates: true })
    const written = await service.setSettings(0, { modelNudge: true })
    expect(written).toEqual({
      status: 'written',
      settings: { schemaVersion: 1, version: 1, modelNudge: true, proseCandidates: true, llmExtraction: false },
    })
    expect(service.settings().modelNudge).toBe(true)
    expect(seen).toEqual([{ version: 1, modelNudge: true }])

    // A conflict is not a change: listeners must not fire.
    const conflict = await service.setSettings(0, { modelNudge: false })
    expect(conflict.status).toBe('conflict')
    expect(seen).toHaveLength(1)

    unsubscribe()
    await service.setSettings(1, { proseCandidates: false })
    expect(seen).toHaveLength(1)
    await service.close()
  })

  it('passes a promote correction patch and the migration/reconciliation hooks through', async () => {
    const { service, store } = await mount()
    await service.upsertDerived([{
      artifactId: 'prose:t2:abcdef123456',
      kind: 'question',
      tier: 'candidate',
      severity: 2,
      title: 'Inferred question?',
      body: 'Question 1 of 1 from the turn that ended.',
      sessionId: 'session-1',
      turn: 2,
      detectorCode: 'prose-gate:decision-request',
      detectedBy: ['regex-gate'],
      blocking: false,
      reply: { requiresConfirm: true },
    }])
    const candidate = store.all()[0]!

    const promoted = await service.promote(candidate.id, candidate.version, {
      kind: 'decision',
      title: 'Corrected decision?',
    })
    expect(promoted).toMatchObject({
      kind: 'decision',
      tier: 'structural',
      title: 'Corrected decision?',
      dedupeKey: 'derived|decision|session-1|prose:t2:abcdef123456',
    })
    // Migration hooks are exposed on the published service and are no-ops on an
    // already-migrated store.
    expect(await service.retireLegacyProseCandidates()).toBe(0)
    expect(await service.migrateLegacyProseSuppressors()).toBe(0)
    expect(await service.reconcileProseCandidates()).toBe(0)

    const prefix = 'derived|question|session-9|'
    await service.putSuppressor({ dedupePrefix: prefix, kindFamily: 'question', createdAt: 5_000 })
    expect(service.getSuppressor(prefix)).toBeDefined()
    expect(await service.deleteSuppressor(prefix)).toBe(true)
    expect(service.getSuppressor(prefix)).toBeUndefined()
    expect(await service.deleteSuppressor(prefix)).toBe(false)
    await service.close()
  })

  it('passes promote/suppress and the team-task retirement through to the store', async () => {
    const { ctx, service } = await mount()
    const { item } = await service.create({
      kind: 'decision',
      title: 'Confirm me?',
      sessionId: 'session-1',
      tier: 'candidate',
    })
    const promoted = await service.promote(item.id, item.version)
    expect(promoted.tier).toBe('structural')
    // Structural items are not promotable again: the typed transition surfaces.
    await expect(service.promote(item.id, promoted.version)).rejects.toThrow(/promote/u)
    expect(await service.retireTeamTaskItems()).toBe(0)
    await service.close()
    expect(ctx.openItems).toBeDefined()
  })
})

describe('durable backfill report surface', () => {
  it('round-trips a pass report through the published service', async () => {
    const { service } = await mount()
    expect(service.backfillReport()).toBeUndefined()
    const report = {
      schemaVersion: 1 as const,
      at: 5_000,
      trigger: 'activation' as const,
      eligible: 3,
      folded: 2,
      skipped: 1,
      failed: 0,
      drafts: 1,
      batches: 2,
      deferred: 0,
      durationMs: 12,
    }
    await service.putBackfillReport(report)
    expect(service.backfillReport()).toEqual(report)
    await service.close()
  })
})

describe('llmExtraction setting surface', () => {
  it('writes the third toggle and reports it as a change', async () => {
    const { service } = await mount()
    const seen: boolean[] = []
    const off = service.onSettingsChange(settings => seen.push(settings.llmExtraction))
    const written = await service.setSettings(0, { llmExtraction: true })
    expect(written).toMatchObject({ status: 'written', settings: { llmExtraction: true } })
    expect(service.settings().llmExtraction).toBe(true)
    expect(seen).toEqual([true])
    off()
    await service.setSettings(1, { llmExtraction: false })
    expect(seen).toEqual([true])
    await service.close()
  })
})

/** A mutable clock for tests that need distinct first-seen/settlement times. */
function testClock(start = 5_000): { now: () => number; tick: (milliseconds?: number) => void } {
  let current = start
  return {
    now: () => current,
    tick: (milliseconds = 1) => {
      current += milliseconds
    },
  }
}

/** Item ids of one list read, in served order. */
function listIds(service: OpenItemsService, query: Parameters<OpenItemsService['list']>[0] = {}): string[] {
  return service.list(query).items.map(item => item.id)
}

describe('whole-population search and explicit sort (W1)', () => {
  it('searches title, body, session title, workspace title and quote before paging; counts stay global', async () => {
    const clock = testClock()
    const { service } = await mount({ now: clock.now })
    const byTitle = (await service.create({ title: 'Title needle: rotate the keys?', sessionId: 's1' })).item
    clock.tick()
    const byBody = (await service.create({
      title: 'Body item?',
      body: 'Body needle: the deploy gate is waiting',
      sessionId: 's1',
    })).item
    clock.tick()
    const bySession = (await service.create({
      title: 'Session item?',
      sessionId: 's1',
      sessionTitle: 'Session needle: staging rollout',
    })).item
    clock.tick()
    const byWorkspace = (await service.create({
      title: 'Workspace item?',
      sessionId: 's1',
      workspace: { workspaceId: 'w1', title: 'Workspace needle: infra' },
    })).item
    clock.tick()
    const byQuote = (await service.create({
      title: 'Quote item?',
      quote: 'Quote needle: verbatim evidence here',
      sessionId: 's1',
    })).item

    // The only quote match is on the last page of the shipped order, so a
    // page-local search could never find it; the Host search must.
    const firstPage = service.list({ limit: 1 })
    expect(firstPage.items.map(item => item.id)).not.toContain(byQuote.id)
    expect(firstPage.counts).toMatchObject({ needsYou: 5, candidates: 0 })

    const cases: [string, string][] = [
      ['needle: rotate', byTitle.id],
      ['needle: the deploy gate', byBody.id],
      ['needle: staging rollout', bySession.id],
      ['needle: infra', byWorkspace.id],
      ['needle: verbatim evidence', byQuote.id],
    ]
    for (const [text, expectedId] of cases) {
      const snapshot = service.list({ text, limit: 1 })
      expect(snapshot.items.map(item => item.id)).toEqual([expectedId])
      expect(snapshot.nextCursor).toBeUndefined()
      // Counts cover the store, not the filtered match set.
      expect(snapshot.counts).toMatchObject({ needsYou: 5, candidates: 0, snoozed: 0, resolved: 0 })
    }
    expect(service.list({ text: 'NO SUCH TEXT' }).items).toEqual([])
    // Blank/whitespace is the documented no-narrowing value.
    expect(service.list({ text: '   ' }).items).toHaveLength(5)
    await service.close()
  })

  it('keeps `text` distinct from the legacy resolution-inclusive `search`', async () => {
    const { service } = await mount()
    const { item } = await service.create({ title: 'Answer the rollout?', sessionId: 's1' })
    await service.answer(item.id, item.version, { type: 'text', text: 'corporate registry only' })

    expect(service.register({ status: 'all', text: 'corporate registry' }).total).toBe(0)
    expect(service.register({ status: 'all', search: 'corporate registry' }).total).toBe(1)
    await service.close()
  })

  it('implements every documented total order, ending in item id ascending', async () => {
    const clock = testClock()
    const { service } = await mount({ now: clock.now })
    const first = (await service.create({ title: 'First (needs you)', severity: 1, sessionId: 's1' })).item
    clock.tick(10)
    const second = (await service.create({ title: 'Second', severity: 2, sessionId: 's1' })).item
    clock.tick(10)
    const third = (await service.create({ title: 'Third', severity: 2, sessionId: 's1' })).item
    // Same first-seen instant as `third`: only the id tie-break can order them.
    const twinA = (await service.create({ title: 'Twin A', severity: 2, sessionId: 's1' })).item
    const twinB = (await service.create({ title: 'Twin B', severity: 2, sessionId: 's1' })).item
    const lateTie = [third.id, twinA.id, twinB.id].sort()

    expect(listIds(service, { sort: 'urgency' })).toEqual([first.id, second.id, ...lateTie])
    // Absent sort keeps the shipped default (the same urgency order).
    expect(listIds(service)).toEqual([first.id, second.id, ...lateTie])
    expect(listIds(service, { sort: 'oldest' })).toEqual([first.id, second.id, ...lateTie])
    expect(listIds(service, { sort: 'newest' })).toEqual([...lateTie, second.id, first.id])
    await service.close()
  })

  it('orders the register by settlement time (default/urgency/newest descending, oldest ascending) with id ties ascending', async () => {
    const clock = testClock()
    const { service } = await mount({ now: clock.now })
    /** Create, answer and acknowledge one item, all at the current clock instant. */
    async function settle(title: string): Promise<string> {
      const { item } = await service.create({ title, sessionId: 's1' })
      const answered = await service.answer(item.id, item.version, { type: 'text', text: 'yes' })
      const resolved = await service.acknowledge(answered.id, { kind: 'turn-continued' })
      expect(resolved?.state).toBe('resolved')
      return resolved!.id
    }
    const a = await settle('A?')
    clock.tick(5)
    const b = await settle('B?')
    const c = await settle('C?')
    const d = await settle('D?')
    const tie = [b, c, d].sort()

    const ids = (query: Parameters<OpenItemsService['register']>[0] = {}): string[] =>
      service.register(query).items.map(item => item.id)
    expect(ids()).toEqual([...tie, a])
    expect(ids({ sort: 'urgency' })).toEqual([...tie, a])
    expect(ids({ sort: 'newest' })).toEqual([...tie, a])
    expect(ids({ sort: 'oldest' })).toEqual([a, ...tie])
    await service.close()
  })
})

describe('wake now and the candidate expiry surface (W2/W4)', () => {
  it('passes wake-now through and reports auto-closed suggestions without fabricating a zero', async () => {
    const { service } = await mount()
    expect(service.candidateExpiry()).toBeUndefined()

    const { item } = await service.create({ title: 'Defer me?', sessionId: 's1' })
    const snoozed = await service.snooze(item.id, item.version, 60_000)
    expect(snoozed.state).toBe('snoozed')
    const woken = await service.wake(item.id, snoozed.version)
    expect(woken).toMatchObject({ id: item.id, state: 'open' })
    expect(woken.snoozedUntil).toBeUndefined()
    // Idempotent: the already-open record is returned untouched.
    expect(await service.wake(item.id, woken.version)).toEqual(woken)

    const artifactId = 'prose:t7:abcdef123456'
    const candidate: DerivedItemDraft = {
      artifactId,
      kind: 'question',
      tier: 'candidate',
      severity: 2,
      title: 'Inferred question?',
      body: 'Inferred from the turn.',
      sessionId: 's1',
      detectorCode: 'prose-gate:decision-request',
      detectedBy: ['regex-gate'],
      blocking: false,
    }
    await service.upsertDerived([candidate])
    await service.upsertDerived([{
      ...candidate,
      closes: { artifactId, kind: 'detected-closed', code: 'user/message:superseded', at: 5_000 },
    }])
    expect(service.candidateExpiry()).toEqual({
      closed: 1,
      lastClosedAt: 5_000,
      reasons: [{ code: 'user/message:superseded', count: 1 }],
    })
    await service.close()
  })
})

describe('candidate decay through the sweep (R3)', () => {
  /** Milliseconds in one day. */
  const DAY = 24 * 60 * 60 * 1000
  /** One open candidate draft. */
  function decayCandidate(artifactId: string): DerivedItemDraft {
    return {
      artifactId,
      kind: 'question',
      tier: 'candidate',
      severity: 2,
      title: 'Unreviewed inferred question?',
      body: 'Inferred from the turn.',
      sessionId: 's1',
      detectorCode: 'prose-gate:decision-request',
      detectedBy: ['regex-gate'],
      blocking: false,
    }
  }

  it('closes an old candidate on service.sweep and reports it, never on a read', async () => {
    let now = 5_000
    const { service, store } = await mount({ now: () => now })
    expect(service.limits.candidateDecayDays).toBe(DEFAULT_CANDIDATE_DECAY_DAYS)
    await service.upsertDerived([decayCandidate('prose:t60:abcdef123456')])
    const id = store.all()[0]!.id

    now += DEFAULT_CANDIDATE_DECAY_DAYS * DAY
    // A read is not a decay trigger: the sweep is the only call site.
    expect(service.list({ status: 'all' }).items.map(item => item.id)).toContain(id)
    expect(service.candidateExpiry()).toBeUndefined()

    const sweep = await service.sweep()
    expect(sweep.candidateDecay).toMatchObject({ eligible: 1, closed: 1 })
    expect(service.get(id)).toMatchObject({
      state: 'resolved',
      resolution: { payload: { type: 'detector', code: CANDIDATE_EXPIRED_UNREVIEWED_CODE } },
    })
    expect(service.candidateExpiry()).toEqual({
      closed: 1,
      lastClosedAt: now,
      reasons: [{ code: CANDIDATE_EXPIRED_UNREVIEWED_CODE, count: 1 }],
    })
    await service.close()
  })

  it('honours candidateDecayDays: 0 as the kill switch', async () => {
    let now = 5_000
    const { service, store } = await mount({ now: () => now, candidateDecayDays: 0 })
    await service.upsertDerived([decayCandidate('prose:t61:abcdef123456')])
    const id = store.all()[0]!.id

    now += 60 * DAY
    const sweep = await service.sweep()
    expect(sweep.candidateDecay).toMatchObject({ eligible: 0, closed: 0, deferred: false })
    expect(service.get(id)).toMatchObject({ state: 'open', tier: 'candidate' })
    expect(service.candidateExpiry()).toBeUndefined()
    await service.close()
  })
})
