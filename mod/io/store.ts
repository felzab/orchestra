// The only module that writes under the two roots.
//
// A read that does not come back is given up after 20 seconds and answers `unreadable` with the cause `slow`. Before each
// write into a work's folder, which `isInWork` tells by the path, the scope is asked what bars it.
import type { EngineInterface } from 'claude-code'
import { ownFolders } from '../core/files.ts'
import { isInWork, resultsFolder, rootsOf, trashFolder, workFile } from '../core/paths.ts'
import { addLine, lastSegment, parseAs, parseLines, segmentName, segmentsOf, withLine } from '../core/segments.ts'
import type { Segment } from '../core/segments.ts'
import { randomHex } from '../core/time.ts'
import type { Form, Found, Gathered, JsonObject, Roots, Scope, Unreadable, Written } from '../core/types.ts'
import { storeTexts } from '../text/store.ts'

// All in milliseconds.
const readLimit = 20_000
/** The longest one write waits for a file another program holds, and the bounds of each single wait. */
const heldLimit = 12_000
const waits = { shortest: 50, longest: 500 }
const leftoverAge = 24 * 60 * 60 * 1000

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

// Writing
//
// A write is kept as an edit of a file until it is on the disk. Where another program holds the file, the edit stays here
// and goes out with the next write. Each try reads the file again and applies every edit that waits for it in order, so
// neither what another conversation changed meanwhile nor an earlier change of this one is lost.

type Edited =
  /** `null`: the file is to go. */
  | { readonly kind: 'text'; readonly text: string | null }
  | { readonly kind: 'same' }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }

interface Edit {
  /** Whether it changes what stands in the file, and does not replace it whatever it is. */
  readonly needsOld: boolean
  /** `old` is `null` where there is no file. It is called at each try. */
  readonly apply: (old: string | null) => Edited
  /** What became of it, or `null` while it waits. */
  outcome: Written | null
}

/** The edits of each file that are not on the disk yet. */
const unsaved = new Map<string, readonly Edit[]>()
/** The files a caller was told of as held. The next write of any file tries them again. */
const toldHeld = new Set<string>()
/** The last try of each file that has one under way. */
const turns = new Map<string, Promise<unknown>>()
/** The segment each folder of lines is at. */
const segments = new Map<string, Promise<Found<Segment>>>()
/** The text of each segment in use as this conversation last wrote it, or `null` before its first line there. */
const segmentTexts = new Map<string, string | null>()

const written: Written = { kind: 'written' }
const stopped: Written = { kind: 'stopped' }

function settle(path: string, edits: readonly Edit[], outcome: Written): void {
  for (const edit of edits) edit.outcome ??= outcome
  const waiting = (unsaved.get(path) ?? []).filter((edit) => edit.outcome === null)
  if (waiting.length > 0) {
    unsaved.set(path, waiting)
    return
  }
  unsaved.delete(path)
  toldHeld.delete(path)
}

/** Lets the tries of one file follow each other, since each reads the file before it writes it. */
async function inTurn<T>(path: string, run: () => Promise<T>): Promise<T> {
  const before = turns.get(path) ?? Promise.resolve()
  const mine = before.then(run)
  const ended = mine.catch(() => undefined)
  turns.set(path, ended)
  try {
    return await mine
  } finally {
    if (turns.get(path) === ended) turns.delete(path)
  }
}

const isRefusal = (error: unknown): boolean => ['EPERM', 'EBUSY', 'EACCES'].includes(codeOf(error))

async function replace($: EngineInterface, path: string, text: string): Promise<Written> {
  const unfinished = `${path}.tmp-${randomHex()}`
  await $.fs.write(unfinished, text)
  try {
    await $.fs.rename(unfinished, path)
    return written
  } catch (error) {
    // Where it cannot be removed either, the sweep of a later day finds it.
    await $.fs.remove(unfinished).catch(() => undefined)
    if (isRefusal(error)) return { kind: 'held', path }
    throw error
  }
}

async function remove($: EngineInterface, path: string): Promise<Written> {
  try {
    await $.fs.remove(path)
  } catch (error) {
    if (isRefusal(error)) return { kind: 'held', path }
    if (codeOf(error) !== 'ENOENT') throw error
  }
  return written
}

/** Puts every edit that waits for a file on the disk, in one step. */
async function tryEdits($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  if (!unsaved.has(path)) return written
  const bar = isInWork(scope.place.roots, path) ? await scope.whatBars() : null
  // Read only now, since `forget` may have dropped some meanwhile.
  const edits = unsaved.get(path) ?? []
  if (bar) {
    if (bar.kind === 'stopped') settle(path, edits, bar)
    return bar
  }
  // What stands before an edit that replaces the file whole counts for nothing.
  const lastWhole = edits.findLastIndex((edit) => !edit.needsOld)
  const inForce = edits.slice(Math.max(0, lastWhole))
  let text = inForce[0]?.needsOld ? (segmentTexts.get(path) ?? null) : null
  if (inForce[0]?.needsOld && text === null) {
    const found = await readText($, path)
    if (found.kind === 'unreadable') return found.file.cause === 'held' ? { kind: 'held', path } : found
    if (found.kind === 'found') text = found.value
  }
  let isChanged = false
  for (const edit of inForce) {
    const edited = edit.apply(text)
    if (edited.kind === 'unreadable') settle(path, [edit], edited)
    if (edited.kind !== 'text') continue
    text = edited.text
    isChanged = true
  }
  if (isChanged) {
    const put = text === null ? await remove($, path) : await replace($, path, text)
    if (put.kind === 'held') return put
    if (segmentTexts.has(path)) segmentTexts.set(path, text)
  }
  settle(path, edits, written)
  return written
}

/** Tries once more what could not be saved before. */
async function saveHeld($: EngineInterface, scope: Scope, path: string): Promise<void> {
  for (const held of [...toldHeld].filter((other) => other !== path)) {
    if (scope.signal.aborted) return
    // What fails here fails for the file it belongs to, which goes on waiting, and not for the write under way.
    await inTurn(held, () => tryEdits($, scope, held)).catch(() => undefined)
  }
}

async function save($: EngineInterface, scope: Scope, path: string, edit: Edit): Promise<Written> {
  unsaved.set(path, [...(unsaved.get(path) ?? []), edit])
  await saveHeld($, scope, path)
  let msLeft = heldLimit
  for (;;) {
    let outcome: Written
    try {
      // Another caller's try may have taken this edit along, before this one or with another end.
      const tried = await inTurn(path, async () =>
        edit.outcome || scope.signal.aborted ? stopped : tryEdits($, scope, path),
      )
      outcome = edit.outcome ?? tried
    } catch (error) {
      settle(path, [edit], stopped)
      throw error
    }
    if (outcome.kind !== 'held') {
      settle(path, [edit], outcome)
      return outcome
    }
    const random = waits.shortest + Math.random() * (waits.longest - waits.shortest)
    const wait = Math.min(random, msLeft, scope.patience.msLeft)
    if (wait <= 0) {
      toldHeld.add(path)
      return outcome
    }
    msLeft -= wait
    scope.patience.msLeft -= wait
    await $.clock.sleep(wait)
  }
}

export function writeText($: EngineInterface, scope: Scope, path: string, text: string): Promise<Written> {
  return save($, scope, path, { needsOld: false, apply: () => ({ kind: 'text', text }), outcome: null })
}

const toText = (value: object): string => `${JSON.stringify(value, null, 2)}\n`

/** Writes a new file whole. A file that may already stand is changed by `changeJson`. */
export function writeJson($: EngineInterface, scope: Scope, path: string, value: object): Promise<Written> {
  return writeText($, scope, path, toText(value))
}

/** The fields to write. One that is `undefined` is taken out of the file. */
export type Change<T> = { readonly [K in keyof T]?: T[K] | undefined }

/**
 * Reads the file again, hands what it holds to `change` and writes the fields it answers with over the old ones. A
 * field `change` does not name stays, one the form does not know among them. `null` writes nothing and answers
 * `written`. `change` is called anew at each try, so it answers from `old` alone.
 */
export function changeJson<T>(
  $: EngineInterface,
  scope: Scope,
  path: string,
  form: Form<T>,
  change: (old: T | null) => Change<T> | null,
): Promise<Written> {
  const apply = (text: string | null): Edited => {
    const old: Found<T> = text === null ? { kind: 'missing' } : parseFile(path, text, form)
    if (old.kind === 'unreadable') return old
    const fields = change(old.kind === 'found' ? old.value : null)
    if (fields === null) return { kind: 'same' }
    // JSON leaves out a field that is `undefined`.
    return { kind: 'text', text: toText({ ...(old.kind === 'found' ? old.value : {}), ...fields }) }
  }
  return save($, scope, path, { needsOld: true, apply, outcome: null })
}

/** The same for a text a person may have changed by hand: `change` gets it as it stands now. */
export function changeText(
  $: EngineInterface,
  scope: Scope,
  path: string,
  change: (old: string | null) => string | null,
): Promise<Written> {
  const apply = (old: string | null): Edited => {
    const text = change(old)
    return text === null ? { kind: 'same' } : { kind: 'text', text }
  }
  return save($, scope, path, { needsOld: true, apply, outcome: null })
}

/** A file that is gone already counts as removed. */
export function removeFile($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  return save($, scope, path, { needsOld: false, apply: () => ({ kind: 'text', text: null }), outcome: null })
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

const isLineFile = (path: string): boolean => path.endsWith('.jsonl')

async function findSegment($: EngineInterface, folder: string): Promise<Found<Segment>> {
  const listed = await reach($, folder, $.fs.list(folder))
  return listed.kind === 'unreadable'
    ? listed
    : { kind: 'found', value: lastSegment(listed.kind === 'found' ? listed.value : []) }
}

/** The file the next line of a folder goes into. The callers of one moment get it in the order of their calls. */
async function nextPlace($: EngineInterface, folder: string, bytes: number): Promise<Found<string>> {
  const before = segments.get(folder) ?? findSegment($, folder)
  const after = before.then((at) =>
    at.kind === 'found' ? ({ kind: 'found', value: withLine(at.value, bytes) } as const) : at,
  )
  segments.set(folder, after)
  const at = await after
  if (at.kind !== 'found') {
    segments.delete(folder)
    return at
  }
  const path = `${folder}/${segmentName(at.value.number)}`
  if (!segmentTexts.has(path)) segmentTexts.set(path, null)
  segmentTexts.delete(`${folder}/${segmentName(at.value.number - 1)}`)
  return { kind: 'found', value: path }
}

/** Adds one line to the open segment of a folder, or to a single `.jsonl` file. A log's lines go through `logLine`. */
export async function appendLine($: EngineInterface, scope: Scope, path: string, line: JsonObject): Promise<Written> {
  const text = JSON.stringify(line)
  const bytes = new TextEncoder().encode(text).length + 1
  const place: Found<string> = isLineFile(path) ? { kind: 'found', value: path } : await nextPlace($, path, bytes)
  if (place.kind === 'unreadable') return place
  const file = place.kind === 'found' ? place.value : path
  const apply = (old: string | null): Edited =>
    old?.trim() === ''
      ? { kind: 'unreadable', file: { path: file, line: null, cause: 'broken', reason: storeTexts.empty } }
      : { kind: 'text', text: addLine(old, text) }
  return save($, scope, file, { needsOld: true, apply, outcome: null })
}

/**
 * The lines of a folder's segments or of one `.jsonl` file, oldest first; with `last`, only so many from the end. What
 * cannot be read is then named from the first of those on.
 */
export async function readLines<T>(
  $: EngineInterface,
  path: string,
  form: Form<T>,
  last = Infinity,
): Promise<Gathered<T>> {
  const listed = isLineFile(path) ? null : await reach($, path, $.fs.list(path))
  if (listed?.kind === 'unreadable') return { items: [], unreadable: [listed.file] }
  const names = listed?.kind === 'found' ? segmentsOf(listed.value.map((entry) => entry.name)) : []
  const files = listed === null ? [path] : names.map((name) => `${path}/${name}`)
  let items: readonly T[] = []
  let unreadable: readonly Unreadable[] = []
  for (const file of files.reverse()) {
    if (items.length >= last) break
    const found = await readText($, file)
    if (found.kind === 'missing') continue
    const read =
      found.kind === 'found'
        ? parseLines(file, found.value, form, last - items.length)
        : { items: [], unreadable: [found.file] }
    items = [...read.items, ...items]
    unreadable = [...read.unreadable, ...unreadable]
  }
  return { items, unreadable }
}

/** Drops the open segments and the unsaved writes of a work's folder, since another conversation has written there. */
export function forget(folder: string): void {
  const isBelow = (path: string): boolean => path.startsWith(`${folder}/`)
  for (const [path, edits] of unsaved) if (isBelow(path)) settle(path, edits, stopped)
  for (const path of segments.keys()) if (isBelow(path)) segments.delete(path)
  for (const path of segmentTexts.keys()) if (isBelow(path)) segmentTexts.delete(path)
}

/**
 * Deletes what a crash left: temporary files and results older than a day. It enters orchestra's own folders and those of
 * works, which hold a `work.json`, and no other. What cannot be read or removed now waits for the next time.
 */
export async function sweepLeftovers($: EngineInterface, scope: Scope): Promise<void> {
  const { roots } = scope.place
  const oldFrom = (await $.clock.now()) - leftoverAge
  await Promise.all([sweepFolder($, scope, roots.data, oldFrom), sweepFolder($, scope, roots.cache, oldFrom)])
}

async function sweepFolder($: EngineInterface, scope: Scope, folder: string, oldFrom: number): Promise<void> {
  const { roots } = scope.place
  const isRoot = folder === roots.data || folder === roots.cache
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind !== 'found') return
  const isLeftover = (name: string): boolean => folder === resultsFolder(roots) || /\.tmp-[0-9a-f]{8}$/.test(name)
  const sweep = async (name: string, kind: string, mtimeMs: number): Promise<void> => {
    const path = `${folder}/${name}`
    if (kind === 'file' && mtimeMs <= oldFrom && isLeftover(name)) {
      if (scope.signal.aborted || (isInWork(roots, path) && (await scope.whatBars()))) return
      await $.fs.remove(path).catch(() => undefined)
    }
    // A link is of no kind that is entered. What lies in `trash` goes as a whole.
    if (kind !== 'dir' || path === trashFolder(roots)) return
    if (!isRoot || ownFolders.includes(name) || (await hasWork($, path))) await sweepFolder($, scope, path, oldFrom)
  }
  await Promise.all(listed.value.map(({ name, kind, mtimeMs }) => sweep(name, kind, mtimeMs)))
}

async function hasWork($: EngineInterface, folder: string): Promise<boolean> {
  const answer = await reach($, folder, $.fs.exists(workFile(folder)))
  return answer.kind === 'found' && answer.value
}
