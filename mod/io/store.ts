// The only module that writes under the two roots.
//
// A read that does not come back is given up after 20 seconds and answers `unreadable` with the cause `slow`. Before each
// write into a work's folder, which `isInWork` tells by the path, the scope is asked what bars it.
import type { EngineInterface } from 'claude-code'
import { ownFolders } from '../core/files.ts'
import { heldFolder, isInWork, resultsFolder, rootsOf, trashFolder, workFile } from '../core/paths.ts'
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

/** Whether a code says that a file is held or may not be changed. Only then is it worth another try. */
const isRefusal = (code: string): boolean => ['EPERM', 'EBUSY', 'EACCES'].includes(code)

/** What became of a call that reads. `code` is empty where Claude Code gave none. */
type Answer<T> =
  | { readonly kind: 'found'; readonly value: T }
  | { readonly kind: 'refused'; readonly code: string }
  | { readonly kind: 'slow' }

type Shut = Extract<Found<never>, { kind: 'unreadable' }>

/** Waits for a call that reads, but not for ever: after a kill Windows kept a file shut for eight minutes. */
function waitFor<T>($: EngineInterface, call: Promise<T>): Promise<Answer<T>> {
  return new Promise((resolve) => {
    const timer = $.clock.after(readLimit, () => {
      resolve({ kind: 'slow' })
    })
    call.then(
      (value) => {
        timer.cancel()
        resolve({ kind: 'found', value })
      },
      (error: unknown) => {
        timer.cancel()
        resolve({ kind: 'refused', code: codeOf(error) })
      },
    )
  })
}

/** What cannot be opened is `held` whatever the code, since nothing is known of its content. */
function shut(path: string, answer: Exclude<Answer<never>, { kind: 'found' }>): Shut {
  const [cause, reason] =
    answer.kind === 'slow'
      ? (['slow', storeTexts.slow] as const)
      : ([
          'held',
          isRefusal(answer.code) ? storeTexts.heldOrBarred(answer.code) : storeTexts.refused(answer.code),
        ] as const)
  return { kind: 'unreadable', file: { path, line: null, cause, reason } }
}

/**
 * What a call of `$.fs` that reads answers, with the same limit. A module that lists a folder, or looks whether something
 * stands there, asks through it, so that a folder that does not come back is named and not waited for.
 */
export async function reach<T>($: EngineInterface, path: string, call: Promise<T>): Promise<Found<T>> {
  const answer = await waitFor($, call)
  if (answer.kind === 'found') return answer
  return answer.kind === 'refused' && answer.code === 'ENOENT' ? { kind: 'missing' } : shut(path, answer)
}

/**
 * The text as it stands on the disk, without a change that is not saved yet. An empty one is found: only a file of JSON
 * is broken by it.
 */
export function readText($: EngineInterface, path: string): Promise<Found<string>> {
  return reach($, path, $.fs.read(path))
}

function parseFile<T>(path: string, text: string, form: Form<T>): Found<T> {
  const read = parseAs(text, form)
  if (read.kind === 'fits') return { kind: 'found', value: read.value }
  return { kind: 'unreadable', file: { path, line: null, cause: read.cause, reason: read.reason } }
}

/** The same for JSON. A file that does not parse or does not fit the form is unreadable, never missing. */
export async function readJson<T>($: EngineInterface, path: string, form: Form<T>): Promise<Found<T>> {
  const found = await readText($, path)
  return found.kind === 'found' ? parseFile(path, found.value, form) : found
}

// Writing
//
// A write is kept as an edit of a file until it is on the disk. Where another program holds the file, the edit stays here
// and goes out with the next write. Each try reads the file again and applies every edit that waits for it in order, so
// neither what another conversation changed meanwhile nor an earlier change of this one is lost.
//
// Two edits are not tried again. One of a file in `held/` would put a claim on the folder over a newer one, so it ends
// with the call that made it. One in a work is dropped once the conversation that made it no longer works there.

type Edited =
  /** `null`: the file is to go. */
  { readonly kind: 'text'; readonly text: string | null } | { readonly kind: 'same' } | Shut

interface Draft {
  /** Whether it changes what stands in the file, and does not replace it whatever it is. */
  readonly needsOld: boolean
  /** `old` is `null` where there is no file. It is called at each try. */
  readonly apply: (old: string | null) => Edited
  /** The line it adds, where it adds one. */
  readonly line?: string
}

interface Edit extends Draft {
  /** Where it was made. */
  readonly scope: Scope
  /** Its caller was told that it is not saved yet, and hears no more of it. */
  isKept: boolean
  /** What became of it, or `null` while it waits. */
  outcome: Written | { readonly kind: 'threw'; readonly error: unknown } | null
}

/** A segment as this conversation last wrote it. */
interface Remembered {
  readonly text: string
  readonly size: number
  readonly mtimeMs: number
}

/** The edits of each file that are not on the disk yet. A reload of the mod drops them. */
const unsaved = new Map<string, readonly Edit[]>()

interface Turn {
  readonly ended: Promise<unknown>
  /** What it answers, where it only reads the lines of the file. */
  read?: Promise<LinesRead>
}

/** The last turn of each file that has one under way. */
const turns = new Map<string, Turn>()
/** The segment each folder of lines is at. */
const segments = new Map<string, Promise<Segment | Shut>>()
/** Each segment in use, `null` before this conversation's first line there. */
const segmentTexts = new Map<string, Remembered | null>()

const written: Written = { kind: 'written' }
const stopped: Written = { kind: 'stopped' }

function settle(path: string, edits: readonly Edit[], outcome: NonNullable<Edit['outcome']>): void {
  for (const edit of edits) edit.outcome ??= outcome
  const waiting = (unsaved.get(path) ?? []).filter((edit) => edit.outcome === null)
  if (waiting.length > 0) unsaved.set(path, waiting)
  else unsaved.delete(path)
}

/** Settles edits that will not be written. Of one whose caller has gone, the debug log alone can tell. */
function drop($: EngineInterface, path: string, edits: readonly Edit[], outcome: NonNullable<Edit['outcome']>): void {
  if (edits.some((edit) => edit.isKept)) $.ui.log(storeTexts.dropped(path), { to: 'debug' })
  settle(path, edits, outcome)
}

/** Lets the tries of one file follow each other, since each reads the file before it writes it. */
async function inTurn<T>(path: string, run: () => Promise<T>): Promise<T> {
  const before = turns.get(path)?.ended ?? Promise.resolve()
  const mine = before.then(run)
  const turn: Turn = { ended: mine.catch(() => undefined) }
  turns.set(path, turn)
  try {
    return await mine
  } finally {
    if (turns.get(path) === turn) turns.delete(path)
  }
}

async function replace($: EngineInterface, path: string, text: string): Promise<Written> {
  const unfinished = `${path}.tmp-${randomHex()}`
  let isWhole = false
  try {
    await $.fs.write(unfinished, text)
    // Before the rename, which keeps both: afterwards they could be those of somebody else's write.
    const { size, mtimeMs } = segmentTexts.has(path) ? await $.fs.stat(unfinished) : { size: 0, mtimeMs: 0 }
    isWhole = true
    await $.fs.rename(unfinished, path)
    if (segmentTexts.has(path)) segmentTexts.set(path, { text, size, mtimeMs })
    return written
  } catch (error) {
    // Where it cannot be removed either, the sweep of a later day finds it.
    await $.fs.remove(unfinished).catch(() => undefined)
    if (isWhole && isRefusal(codeOf(error))) return { kind: 'held', path }
    throw error
  }
}

async function remove($: EngineInterface, path: string): Promise<Written> {
  try {
    await $.fs.remove(path)
  } catch (error) {
    if (isRefusal(codeOf(error))) return { kind: 'held', path }
    if (codeOf(error) !== 'ENOENT') throw error
  }
  return written
}

/** The text of a file, or `null` for none. A segment's is remembered, and counts while the file is still the same. */
async function readOld($: EngineInterface, path: string): Promise<Answer<string | null>> {
  const own = segmentTexts.get(path)
  if (own) {
    const stat = await waitFor($, $.fs.stat(path))
    const isSame = stat.kind === 'found' && stat.value.size === own.size && stat.value.mtimeMs === own.mtimeMs
    if (isSame) return { kind: 'found', value: own.text }
  }
  const read = await waitFor($, $.fs.read(path))
  return read.kind === 'refused' && read.code === 'ENOENT' ? { kind: 'found', value: null } : read
}

/**
 * The edits of a file that whoever writes now may put on the disk. In a work each one made elsewhere is asked for by the
 * scope it was made in, since the one who writes may be let in where its maker is not: the record of a fault, or a
 * conversation that went on in this process after a clear.
 */
async function admit($: EngineInterface, scope: Scope, path: string): Promise<readonly Edit[]> {
  const edits = unsaved.get(path) ?? []
  if (!isInWork(scope.place.roots, path)) return edits
  const admitted: Edit[] = []
  for (const edit of edits) {
    if (edit.scope.place.conversation !== scope.place.conversation) {
      // One that still has its caller is left to that one's own try.
      if (edit.isKept) drop($, path, [edit], stopped)
      continue
    }
    const bar = edit.scope === scope ? null : await edit.scope.whatBars()
    if (bar === null) admitted.push(edit)
    else if (bar.kind === 'stopped') drop($, path, [edit], bar)
  }
  return admitted
}

/** Puts every edit that waits for a file on the disk, in one step. */
async function tryEdits($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  const edits = await admit($, scope, path)
  if (edits.length === 0) return written
  // What stands before an edit that replaces the file whole counts for nothing.
  const lastWhole = Math.max(
    0,
    edits.findLastIndex((edit) => !edit.needsOld),
  )
  const old: Answer<string | null> = edits[lastWhole]?.needsOld
    ? await readOld($, path)
    : { kind: 'found', value: null }
  // Asked only now, since the folder may have been taken and the handler given up while the file was read.
  const bar = isInWork(scope.place.roots, path) ? await scope.whatBars() : null
  if (bar) {
    if (bar.kind === 'stopped') drop($, path, edits, bar)
    return bar
  }
  if (scope.signal.aborted) return stopped
  if (old.kind !== 'found') {
    return old.kind === 'refused' && isRefusal(old.code) ? { kind: 'held', path } : shut(path, old)
  }

  let text = old.value
  let isChanged = false
  const done = edits.slice(0, lastWhole)
  for (const edit of edits.slice(lastWhole)) {
    // `forget` may have dropped it meanwhile.
    if (edit.outcome !== null) continue
    let edited: Edited
    try {
      edited = edit.apply(text)
    } catch (error) {
      drop($, path, [edit], { kind: 'threw', error })
      continue
    }
    if (edited.kind === 'unreadable') {
      // A program that writes the file in place leaves it empty for a moment, so one that waits goes on waiting.
      if (!edit.isKept) settle(path, [edit], edited)
      continue
    }
    done.push(edit)
    if (edited.kind === 'same') continue
    text = edited.text
    isChanged = true
  }
  if (isChanged) {
    const put = text === null ? await remove($, path) : await replace($, path, text)
    if (put.kind === 'held') return put
  }
  settle(path, done, written)
  return written
}

/** Tries once more what could not be saved before. */
async function saveKept($: EngineInterface, scope: Scope, path: string): Promise<void> {
  const others = [...unsaved].filter(([other, edits]) => other !== path && edits.some((edit) => edit.isKept))
  for (const [other] of others) {
    if (scope.signal.aborted) return
    // What fails here fails for the file it belongs to, which goes on waiting, and not for the write under way.
    await inTurn(other, () => tryEdits($, scope, other)).catch(() => undefined)
  }
}

async function save($: EngineInterface, scope: Scope, path: string, draft: Draft): Promise<Written> {
  // Before the edit is taken in, since a handler that was given up gets no answer and would leave it behind.
  let from = await $.clock.now()
  const edit: Edit = { ...draft, scope, isKept: false, outcome: null }
  unsaved.set(path, [...(unsaved.get(path) ?? []), edit])
  await saveKept($, scope, path)
  let msLeft = heldLimit
  for (;;) {
    let outcome: NonNullable<Edit['outcome']>
    try {
      // Another caller's try may have taken this edit along, before this one or with another end.
      const tried = await inTurn(path, async () =>
        edit.outcome || scope.signal.aborted ? stopped : tryEdits($, scope, path),
      )
      outcome = edit.outcome ?? tried
    } catch (error) {
      outcome = { kind: 'threw', error }
    }
    const random = waits.shortest + Math.random() * (waits.longest - waits.shortest)
    const wait = outcome.kind === 'held' ? Math.min(random, msLeft, scope.patience.msLeft) : 0
    if (wait <= 0) {
      const isClaim = path.startsWith(`${heldFolder(scope.place.roots)}/`)
      if (outcome.kind === 'held' && !isClaim) edit.isKept = true
      else settle(path, [edit], outcome)
      if (outcome.kind === 'threw') throw outcome.error
      return outcome
    }
    await $.clock.sleep(wait)
    // On a slow disk the tries take seconds of their own. A clock that was set back gives no time again.
    const now = await $.clock.now()
    const spent = Math.max(wait, now - from)
    from = now
    msLeft -= spent
    scope.patience.msLeft -= spent
  }
}

/** Writes a file whole, over a broken one too. Where it waits for a held file, it lands over whatever stands there then. */
export function writeText($: EngineInterface, scope: Scope, path: string, text: string): Promise<Written> {
  return save($, scope, path, { needsOld: false, apply: () => ({ kind: 'text', text }) })
}

const toText = (value: object): string => `${JSON.stringify(value, null, 2)}\n`

/** The same for JSON. It is for a new file: one that may already stand is changed by `changeJson`. */
export function writeJson($: EngineInterface, scope: Scope, path: string, value: object): Promise<Written> {
  return writeText($, scope, path, toText(value))
}

/** The fields to write. One that is `undefined` is taken out of the file. */
export type Change<T> = { readonly [K in keyof T]?: T[K] | undefined }

/**
 * Reads the file again, hands what it holds to `change` and writes the fields it answers with over the old ones. A
 * field `change` does not name stays, one the form does not know among them. Only the fields at the top are merged: a list
 * or an object within is replaced whole. `null` writes nothing and answers `written`. `change` is called anew at each try,
 * so it answers from `old` alone. Where it throws, its change is dropped and the error thrown on.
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
  return save($, scope, path, { needsOld: true, apply })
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
  return save($, scope, path, { needsOld: true, apply })
}

/** A file that is gone already counts as removed. */
export function removeFile($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  return save($, scope, path, { needsOld: false, apply: () => ({ kind: 'text', text: null }) })
}

/**
 * Reads each `.json` file of a folder. A folder that is missing holds none. The form has to take every sort of entry the
 * folder holds, as `accounts/` and `issues/` hold two, or those of the other sort are named as broken.
 */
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

async function findSegment($: EngineInterface, folder: string): Promise<Segment | Shut> {
  const listed = await reach($, folder, $.fs.list(folder))
  return listed.kind === 'unreadable' ? listed : lastSegment(listed.kind === 'found' ? listed.value : [])
}

/** The file the next line of a folder goes into. The callers of one moment get it in the order of their calls. */
async function nextPlace($: EngineInterface, folder: string, bytes: number): Promise<string | Shut> {
  const before = segments.get(folder) ?? findSegment($, folder)
  const after = before.then((at) => ('kind' in at ? at : withLine(at, bytes)))
  segments.set(folder, after)
  const at = await after
  if ('kind' in at) {
    segments.delete(folder)
    return at
  }
  const path = `${folder}/${segmentName(at.number)}`
  if (!segmentTexts.has(path)) segmentTexts.set(path, null)
  segmentTexts.delete(`${folder}/${segmentName(at.number - 1)}`)
  return path
}

/**
 * Adds one line to the open segment of a folder, or to a single `.jsonl` file. A log's lines go through `logLine`. The line
 * is written as it is handed over, so a number in it comes from `readLines`, which gives those that are not saved yet too.
 */
export async function appendLine($: EngineInterface, scope: Scope, path: string, line: JsonObject): Promise<Written> {
  const text = JSON.stringify(line)
  const bytes = new TextEncoder().encode(text).length + 1
  const file = isLineFile(path) ? path : await nextPlace($, path, bytes)
  if (typeof file !== 'string') return file
  const apply = (old: string | null): Edited =>
    old === ''
      ? { kind: 'unreadable', file: { path: file, line: null, cause: 'broken', reason: storeTexts.empty } }
      : { kind: 'text', text: addLine(old, text) }
  return save($, scope, file, { needsOld: true, apply, line: text })
}

/**
 * The lines of a folder's segments or of one `.jsonl` file, oldest first, and behind them those this conversation has not
 * saved yet. With `last` it gives only so many from the end, and what cannot be read is named from the first of those on.
 */
export async function readLines<T>(
  $: EngineInterface,
  path: string,
  form: Form<T>,
  last = Infinity,
): Promise<Gathered<T>> {
  const listed = isLineFile(path) ? null : await reach($, path, $.fs.list(path))
  if (listed?.kind === 'unreadable') return { items: [], unreadable: [listed.file] }
  const onDisk = listed?.kind === 'found' ? listed.value.map((entry) => entry.name) : []
  // The first line of a segment may wait before there is a file.
  const waiting = [...unsaved.keys()]
    .filter((file) => file.startsWith(`${path}/`))
    .map((file) => file.slice(path.length + 1))
  const names = segmentsOf([...new Set([...onDisk, ...waiting])])
  const files = listed === null ? [path] : names.map((name) => `${path}/${name}`)
  let items: readonly T[] = []
  let unreadable: readonly Unreadable[] = []
  for (const file of files.reverse()) {
    if (items.length >= last) break
    const read = await readLineFile($, file, form, last - items.length)
    items = [...read.items, ...items]
    unreadable = [...read.unreadable, ...unreadable]
  }
  return { items, unreadable }
}

/** The text of a file of lines, and the lines that wait for it. */
interface LinesRead {
  readonly found: Found<string>
  readonly lines: readonly string[]
}

/**
 * Reads in its turn, so that no line is met on the disk and among those that wait, or at neither place. A read behind
 * another one shares its answer, so that a file that does not come back costs them one wait.
 */
function readInTurn($: EngineInterface, path: string): Promise<LinesRead> {
  const last = turns.get(path)?.read
  if (last !== undefined) return last
  const answer = inTurn(path, async () => {
    const found = await readText($, path)
    return { found, lines: (unsaved.get(path) ?? []).flatMap((edit) => edit.line ?? []) }
  })
  const turn = turns.get(path)
  if (turn !== undefined) turn.read = answer
  return answer
}

async function readLineFile<T>($: EngineInterface, path: string, form: Form<T>, most: number): Promise<Gathered<T>> {
  const { found, lines } = await readInTurn($, path)
  const onDisk = found.kind === 'found' ? found.value : null
  const text = onDisk === '' ? onDisk : lines.reduce<string | null>(addLine, onDisk)
  const read = text === null ? { items: [], unreadable: [] } : parseLines(path, text, form, most)
  return found.kind === 'unreadable' ? { ...read, unreadable: [found.file, ...read.unreadable] } : read
}

/**
 * Drops the open segments and the unsaved writes of a work's folder, since another conversation has written there. Call it
 * once the folder is taken and before any write into it, which it would drop as well.
 */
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
