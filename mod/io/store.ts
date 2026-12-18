// The only module that writes under the two roots.
//
// A read that does not come back is given up after 20 seconds and answers `unreadable` with the cause `slow`. Before each
// write into a work's folder, which `isInWork` tells by the path, the scope is asked what bars it.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import { isInWork, rootsOf } from '../core/paths.ts'
import { parseAs } from '../core/segments.ts'
import { randomHex } from '../core/time.ts'
import type { Form, Found, Gathered, JsonObject, Roots, Scope, Unreadable, Written } from '../core/types.ts'
import { storeTexts } from '../text/store.ts'

/** How long a read may take, in milliseconds. */
const readLimit = 20_000

/** One entry of a folder of entries, with its file's name without the ending. */
export interface Entry<T> {
  readonly id: string
  readonly value: T
}

export async function findRoots($: EngineInterface): Promise<Roots> {
  const { platform } = await $.session.info()
  const system = platform === 'windows' || platform === 'macos' ? platform : 'linux'
  const home = system === 'windows' ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
  if (home === undefined || home === '') throw new Error('the variable that names the home folder is not set')
  const dataHome = (await $.env.get('XDG_DATA_HOME')) ?? null
  const cacheHome = (await $.env.get('XDG_CACHE_HOME')) ?? null
  return rootsOf({ system, home, dataHome, cacheHome })
}

/** The code at the end of Claude Code's own text, as in `$.fs.rename(<path>) failed: EPERM`, or an empty text. */
function codeOf(error: unknown): string {
  return / failed: (E[A-Z]+)/.exec(String(error))?.[1] ?? ''
}

/** Waits for a call that reads, but not for ever: after a kill Windows kept a file shut for eight minutes. */
async function reach<T>($: EngineInterface, path: string, call: Promise<T>): Promise<Found<T>> {
  const unreadable = (cause: Unreadable['cause'], reason: string) =>
    ({ kind: 'unreadable', file: { path, line: null, cause, reason } }) as const
  return new Promise((resolve) => {
    const timer = $.clock.after(readLimit, () => {
      resolve(unreadable('slow', storeTexts.slow))
    })
    call.then(
      (value) => {
        timer.cancel()
        resolve({ kind: 'found', value })
      },
      (error: unknown) => {
        timer.cancel()
        const code = codeOf(error)
        resolve(code === 'ENOENT' ? { kind: 'missing' } : unreadable('held', storeTexts.refused(code)))
      },
    )
  })
}

/** The text as it stands. An empty one is found: only a file of JSON is broken by it. */
export function readText($: EngineInterface, path: string): Promise<Found<string>> {
  return reach($, path, $.fs.read(path))
}

function parseFile<T>(path: string, text: string, form: Form<T>): Found<T> {
  const read = parseAs(text, form)
  if (read.kind === 'fits') return { kind: 'found', value: read.value }
  return { kind: 'unreadable', file: { path, line: null, cause: read.cause, reason: read.reason } }
}

/** A file that does not parse or does not fit the form is unreadable, never missing. */
export async function readJson<T>($: EngineInterface, path: string, form: Form<T>): Promise<Found<T>> {
  const found = await readText($, path)
  return found.kind === 'found' ? parseFile(path, found.value, form) : found
}

async function replace($: EngineInterface, scope: Scope, path: string, text: string): Promise<Written> {
  if (scope.signal.aborted) return { kind: 'stopped' }
  const bar = isInWork(scope.place.roots, path) ? await scope.whatBars() : null
  if (bar) return bar
  const unfinished = `${path}.tmp-${randomHex()}`
  await $.fs.write(unfinished, text)
  await $.fs.rename(unfinished, path)
  return { kind: 'written' }
}

export function writeText($: EngineInterface, scope: Scope, path: string, text: string): Promise<Written> {
  return replace($, scope, path, text)
}

/** Writes a new file whole. A file that may already stand is changed by `changeJson`. */
export function writeJson($: EngineInterface, scope: Scope, path: string, value: object): Promise<Written> {
  return writeText($, scope, path, `${JSON.stringify(value, null, 2)}\n`)
}

/** The fields to write. One that is `undefined` is taken out of the file. */
export type Change<T> = { readonly [K in keyof T]?: T[K] | undefined }

/**
 * Reads the file again, hands what it holds to `change` and writes the fields it answers with over the old ones. A
 * field `change` does not name stays, one the form does not know among them. `null` writes nothing and answers
 * `written`.
 */
export async function changeJson<T>(
  $: EngineInterface,
  scope: Scope,
  path: string,
  form: Form<T>,
  change: (old: T | null) => Change<T> | null,
): Promise<Written> {
  const old = await readJson($, path, form)
  if (old.kind === 'unreadable') return old
  const fields = change(old.kind === 'found' ? old.value : null)
  if (fields === null) return { kind: 'written' }
  // A field that is `undefined` is left out by JSON itself.
  return writeJson($, scope, path, { ...(old.kind === 'found' ? old.value : {}), ...fields })
}

/** The same for a text a person may have changed by hand: `change` gets it as it stands now. */
export function changeText(
  $: EngineInterface,
  scope: Scope,
  path: string,
  change: (old: string | null) => string | null,
): Promise<Written> {
  return notBuilt($, scope, path, change)
}

export function removeFile($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  return notBuilt($, scope, path)
}

/** Reads each `.json` file of a folder. A folder that is missing holds none. */
export async function readEntries<T>($: EngineInterface, folder: string, form: Form<T>): Promise<Gathered<Entry<T>>> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind === 'unreadable') return { items: [], unreadable: [listed.file] }
  const names = listed.kind === 'found' ? listed.value.map((entry) => entry.name) : []
  const ids = names.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length))
  const items: Entry<T>[] = []
  const unreadable: Unreadable[] = []
  // One that went between the listing and its reading is missing, and no entry any more.
  const read = async (id: string) => ({ id, found: await readJson($, `${folder}/${id}.json`, form) })
  for (const { id, found } of await Promise.all(ids.sort().map(read))) {
    if (found.kind === 'found') items.push({ id, value: found.value })
    if (found.kind === 'unreadable') unreadable.push(found.file)
  }
  return { items, unreadable }
}

/** Adds one line to the open segment of a folder, or to a single `.jsonl` file. A log's lines go through `logLine`. */
export function appendLine($: EngineInterface, scope: Scope, path: string, line: JsonObject): Promise<Written> {
  return notBuilt($, scope, path, line)
}

/** The lines of a folder's segments or of one `.jsonl` file, oldest first; with `last`, only so many from the end. */
export function readLines<T>($: EngineInterface, path: string, form: Form<T>, last?: number): Promise<Gathered<T>> {
  return notBuilt($, path, form, last)
}

/** Drops the open segments and the unsaved writes of a work's folder, since another conversation has written there. */
export function forget(folder: string): void {
  notBuilt(folder)
}

/** Deletes what a crash left: temporary files and results older than a day. */
export function sweepLeftovers($: EngineInterface, scope: Scope): Promise<void> {
  return notBuilt($, scope)
}
