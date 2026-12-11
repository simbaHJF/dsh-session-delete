/**
 * Host half of the session-delete bundle: one authenticated route that
 * permanently removes a stored session's log directory and its derived local
 * records, then drops the session from Workspace accounting and the archive
 * and pin sets.
 */
import { lstat, readdir, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** Loader plugin name. */
export const name = 'session-delete'

/** The shared API channel owns peer admission, so only an owner Peer reaches the route. */
export const inject = ['connection']

const DELETE_ROUTE = '/api/dsh-session-delete/delete'
const SAFE_RECORD_KEY = /^[A-Za-z0-9_-]+$/
const PROGRESS_KEY = 'session-delete'

/** One refused deletion with a stable wire code and HTTP status. */
class DeleteFailure extends Error {
  /**
   * @param code - stable client-facing code.
   * @param message - diagnostic message; the Client localizes the headline.
   * @param status - HTTP status for the route response.
   */
  constructor(code, message, status) {
    super(message)
    this.name = 'SessionDeleteFailure'
    this.code = code
    this.status = status
  }
}

/**
 * Register the deletion route for the lifetime of this plugin.
 * @param ctx - Host context carrying Connection and the optional Session services.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: DELETE_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: request => handleDelete(ctx, request),
  }), `${PROGRESS_KEY}: authenticated delete route`)
}

/**
 * Answer one POST deletion request.
 * @param ctx - Host context.
 * @param request - authenticated Fetch request with a JSON body.
 * @returns a JSON receipt or a stable failure.
 */
async function handleDelete(ctx, request) {
  if (request.method !== 'POST') return failure(405, 'session-delete/method', 'only POST is supported')
  let body
  try {
    body = await request.json()
  } catch {
    return failure(400, 'session-delete/bad-request', 'the request body is not JSON')
  }
  const sessionId = typeof body === 'object' && body !== null && typeof body.sessionId === 'string'
    ? body.sessionId.trim()
    : ''
  if (sessionId === '') return failure(400, 'session-delete/bad-request', 'sessionId is required')

  try {
    const result = await deleteSession(ctx, sessionId)
    return json(200, { ok: true, value: result })
  } catch (error) {
    if (error instanceof DeleteFailure) return failure(error.status, error.code, error.message)
    return failure(500, 'session-delete/failed', `unexpected failure: ${messageOf(error)}`)
  }
}

/**
 * Delete one stored session's durable data and its UI accounting.
 * @param ctx - Host context.
 * @param sessionId - exact Session identity from the menu target.
 * @returns the deletion receipt.
 */
async function deleteSession(ctx, sessionId) {
  // A live Agent owns the Session's write handle; deleting under it would make
  // the next append recreate a headerless log. Refuse until the Host releases it.
  if (ctx.get('agents')?.get(sessionId) !== undefined || ctx.get('sessions')?.get(sessionId) !== undefined) {
    throw new DeleteFailure(
      'session-delete/live',
      `session '${sessionId}' is still open in this Host; restart DSH before deleting`,
      409,
    )
  }
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined) {
    throw new DeleteFailure('session-delete/unavailable', 'session persistence is not mounted', 503)
  }

  let snapshots
  try {
    snapshots = await persistence.list()
  } catch (error) {
    throw new DeleteFailure('session-delete/failed', `cannot list stored sessions: ${messageOf(error)}`, 500)
  }
  const snapshot = snapshots.find(entry => String(entry.header.id) === sessionId)
  if (snapshot === undefined) {
    throw new DeleteFailure('session-delete/not-found', `session '${sessionId}' is not stored`, 404)
  }

  // Background jobs or subagent descendants may still append into the log.
  // Refuse instead of deleting under a writer the Host cannot settle here.
  let activity
  try {
    activity = await ctx.waterfall('workspace/session-activity', { sessionId }, () => Promise.resolve([]))
  } catch (error) {
    throw new DeleteFailure(
      'session-delete/busy',
      `cannot determine the running work for '${sessionId}': ${messageOf(error)}`,
      409,
    )
  }
  if (activity.length > 0) {
    throw new DeleteFailure(
      'session-delete/busy',
      `session '${sessionId}' still has running work (${activity.map(entry => entry.kind).join(', ')})`,
      409,
    )
  }

  if (snapshot.location !== undefined && snapshot.location.kind !== 'jsonl') {
    throw new DeleteFailure(
      'session-delete/unsupported',
      `session '${sessionId}' is stored by the unsupported '${snapshot.location.kind}' backend`,
      409,
    )
  }
  const warnings = []
  let removedFiles = 0
  try {
    await ctx.parallel('workspace/session-stop', { sessionId })
  } catch (error) {
    warnings.push(`stopping session work: ${messageOf(error)}`)
  }
  const logPath = snapshot.location?.path
  if (typeof logPath === 'string' && logPath !== '') {
    if (!/^session(\.[A-Za-z0-9]+)*\.jsonl(\.zstd)?$/.test(basename(logPath))) {
      throw new DeleteFailure(
        'session-delete/unsafe-path',
        `refusing to delete '${logPath}': it is not a session log file`,
        500,
      )
    }
    const directory = dirname(logPath)
    await assertSessionDirectory(sessionId, directory)
    try {
      removedFiles = (await readdir(directory)).length
      await rm(directory, { recursive: true, force: false })
    } catch (error) {
      throw new DeleteFailure('session-delete/failed', `cannot remove '${directory}': ${messageOf(error)}`, 500)
    }
  }

  try {
    await removeProjectionCache(ctx, sessionId)
  } catch (error) {
    warnings.push(`projection cache: ${messageOf(error)}`)
  }

  try {
    await detachAccounting(ctx, sessionId)
  } catch (error) {
    warnings.push(`workspace accounting: ${messageOf(error)}`)
  }

  // Drop the row from connected Client lists without waiting for a reconnect.
  ctx.emit('api-session/removed', sessionId)
  return { sessionId, removedFiles, warnings }
}

/**
 * Refuse to delete anything that is not exactly the Session's own directory.
 * @param sessionId - Session whose directory is deleted.
 * @param directory - candidate directory derived from the stored log path.
 */
async function assertSessionDirectory(sessionId, directory) {
  if (basename(directory) !== encodeSegment(sessionId)) {
    throw new DeleteFailure(
      'session-delete/unsafe-path',
      `refusing to delete '${directory}': its name is not the encoded session id`,
      500,
    )
  }
  let entry
  try {
    entry = await lstat(directory)
  } catch (error) {
    throw new DeleteFailure('session-delete/failed', `cannot inspect '${directory}': ${messageOf(error)}`, 500)
  }
  if (!entry.isDirectory() || entry.isSymbolicLink()) {
    throw new DeleteFailure(
      'session-delete/unsafe-path',
      `refusing to delete '${directory}': it is not a real directory`,
      500,
    )
  }
}

/**
 * Remove this Session's projection-cache record when the shipped layout is visible.
 * @param ctx - Host context carrying the home-path helper.
 * @param sessionId - Session whose cache record is removed.
 */
async function removeProjectionCache(ctx, sessionId) {
  if (!SAFE_RECORD_KEY.test(sessionId)) return
  const homePath = ctx.get('dshHomePath')
  if (typeof homePath !== 'function') return
  const file = join(homePath('storages'), 'session_projcache', 'sessions', `${sessionId}.json`)
  await rm(file, { force: true })
}

/**
 * Drop the Session from Workspace membership, the archive set, and the pin set.
 * @param ctx - Host context carrying the optional Workspace registry.
 * @param sessionId - Session to detach.
 */
async function detachAccounting(ctx, sessionId) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return
  for (const workspace of registry.list()) {
    if (workspace.sessionIds.includes(sessionId)) await workspace.detachSession(sessionId)
  }
  if (registry.archivedSessionIds.includes(sessionId)) await registry.unarchiveSession(sessionId)
  if (registry.pinnedSessionIds.includes(sessionId)) await registry.unpinSession(sessionId)
}

/**
 * Encode one Session id exactly as the JSONL backend names its directory.
 * @param raw - Session id string.
 * @returns one safe path segment.
 */
function encodeSegment(raw) {
  if (raw.length === 0) throw new Error('cannot encode an empty path segment')
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let index = 0; index < raw.length; index++) {
    const code = raw.charCodeAt(index)
    const character = String.fromCharCode(code)
    out += character !== '~' && /^[A-Za-z0-9._-]$/.test(character)
      ? character
      : `~${code.toString(16).toUpperCase().padStart(4, '0')}`
  }
  return out
}

/**
 * Build one JSON response with no store.
 * @param status - HTTP status.
 * @param value - JSON body.
 * @returns the response.
 */
function json(status, value) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

/**
 * Build one stable failure response.
 * @param status - HTTP status.
 * @param code - stable failure code.
 * @param message - diagnostic message.
 * @returns the response.
 */
function failure(status, code, message) {
  return json(status, { ok: false, error: { code, message } })
}

/**
 * Read a message from an unknown failure.
 * @param error - unknown thrown value.
 * @returns display text.
 */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}
