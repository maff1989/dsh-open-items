/**
 * Session → workspace resolution for the inbox lens (DESIGN §5.10, D14).
 *
 * Ownership is **membership in `workspace.sessionIds`**, exactly as the shipped
 * sidebar resolves it (`repo:docs/subsystems/workspace.md:120`), never a `cwd`
 * comparison: a session can be moved between workspaces, a workspace can be
 * renamed or deleted, and two workspaces can share a directory spelling. The
 * item stores a snapshot so grouping history survives deletion.
 *
 * The resolver is a pure function over a structural registry list, so it is
 * testable without the Host service and the capture wiring can pass a fake.
 *
 * @module dsh-open-items/host/workspace
 */

import type { WorkspaceRef } from '../shared/schema'

/** The one workspace grouping label the UI uses for items outside every workspace. */
export const UNGROUPED_LABEL = 'Ungrouped'

/** The minimal workspace shape the resolver reads. */
export interface WorkspaceLike {
  /** Current runtime record id. */
  readonly id?: string
  /** Wire-view id carried by older records and test fixtures. */
  readonly workspaceId?: string
  /** Directory held directly by older registries. */
  readonly path?: string
  readonly title?: string
  /** Environment whose main directory is the workspace's current directory. */
  readonly defaultEnvironmentId?: string
  readonly sessionIds?: readonly string[]
}

/** The minimal workspace registry shape the resolver reads. */
export interface WorkspaceRegistryLike {
  list(): readonly WorkspaceLike[]
  /** Environment reader; current registries resolve a workspace's directory here. */
  readonly environments?: {
    mainDirectory(environmentId: string): string
  }
}

/** Resolve one session's workspace membership. */
export type WorkspaceResolver = (sessionId: string) => WorkspaceRef | undefined

/**
 * Project one workspace onto the snapshot an item stores.
 *
 * `workspaceId` is the durable grouping identity; `title` and `path` are display
 * snapshots, so a deleted workspace still renders under the name it had.
 * @param workspace - registry entity (or a structural stand-in).
 * @returns the snapshot to store on the item.
 */
export function workspaceRefOf(workspace: WorkspaceLike, registry?: WorkspaceRegistryLike): WorkspaceRef {
  const workspaceId = typeof workspace.id === 'string' && workspace.id.trim() !== ''
    ? workspace.id.trim()
    : typeof workspace.workspaceId === 'string' && workspace.workspaceId.trim() !== ''
      ? workspace.workspaceId.trim()
      : undefined
  const title = workspace.title?.trim()
  let path = workspace.path?.trim()
  if ((path === undefined || path === '') && registry?.environments !== undefined
    && typeof workspace.defaultEnvironmentId === 'string' && workspace.defaultEnvironmentId !== '') {
    try {
      const directory = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
      if (typeof directory === 'string' && directory.trim() !== '') path = directory.trim()
    } catch {
      // A workspace whose environment is gone keeps its title and id.
    }
  }
  return {
    ...workspaceId === undefined ? {} : { workspaceId },
    ...title === undefined || title === '' ? {} : { title },
    ...path === undefined || path === '' ? {} : { path },
  }
}

/**
 * Build a resolver over one registry snapshot.
 *
 * The registry's durable order decides the winner when two workspaces both list
 * a session (it cannot in practice, but the rule is explicit rather than
 * incidental): the first workspace whose `sessionIds` contains the id.
 * @param workspaces - the registry's ordered list.
 * @returns a resolver returning the membership snapshot, or undefined for
 *   Ungrouped.
 */
export function resolverFrom(
  workspaces: readonly WorkspaceLike[],
  registry?: WorkspaceRegistryLike,
): WorkspaceResolver {
  const ordered = [...workspaces]
  return (sessionId: string): WorkspaceRef | undefined => {
    if (sessionId === '') return undefined
    for (const workspace of ordered) {
      if (workspace.sessionIds?.includes(sessionId) === true) return workspaceRefOf(workspace, registry)
    }
    return undefined
  }
}

/**
 * Resolve workspace membership through a live registry.
 *
 * Every call reads the registry's current list: the list is synchronous and
 * cheap (in-memory, durable order) and a backfill spans many minutes over which
 * the user may rename or re-group, so a cached snapshot would go stale.
 * A missing registry (an uncomposed Workspace capability) resolves Ungrouped
 * instead of failing capture.
 * @param registry - the workspace registry, when the profile mounts one.
 * @returns a resolver for the current registry state.
 */
export function createWorkspaceResolver(registry: WorkspaceRegistryLike | undefined): WorkspaceResolver {
  return (sessionId: string): WorkspaceRef | undefined => {
    if (registry === undefined) return undefined
    return resolverFrom(registry.list(), registry)(sessionId)
  }
}

/**
 * Read the workspace registry from an optional Host service lookup.
 *
 * `ctx.get('workspaceRegistry')` is the sanctioned optional-service read; the
 * capture wiring degrades to Ungrouped when the capability is absent.
 * @param get - service lookup, normally `ctx.get`.
 * @returns the registry, or undefined when the profile does not mount it.
 */
export function findWorkspaceRegistry(
  get: (name: string) => unknown,
): WorkspaceRegistryLike | undefined {
  const candidate = get('workspaceRegistry')
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const list = (candidate as { list?: unknown }).list
  if (typeof list !== 'function') return undefined
  return candidate as WorkspaceRegistryLike
}
