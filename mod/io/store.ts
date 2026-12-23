// The only module that writes under the two roots.
//
// A read that does not come back is given up after 20 seconds and answers `unreadable` with the cause `slow`. Before each
// write into a work's folder, which `isInWork` tells by the path, the scope is asked what bars it.
import type { EngineInterface } from 'claude-code'
import { isInWork, rootsOf } from '../core/paths.ts'
import { addLine, nextSegment, parseAs, parseLines, segmentsOf } from '../core/segments.ts'
import { randomHex } from '../core/time.ts'
import type { Form, Found, Gathered, Roots, Scope, Unreadable, Written } from '../core/types.ts'
import { storeTexts } from '../text/store.ts'

// All in milliseconds.
const readLimit = 20_000
/** The longest one write waits for a file another program holds, and the bounds of each single wait. */
const heldLimit = 12_000
const waits = { shortest: 50, longest: 500 }

/** One entry of a folder of entries, with its file's name without the ending. */
export interface Entry<T> {
  readonly id: string
  readonly value: T
}

/** The person's home folder, as this system's variable writes it. */
export async function readHome($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  // Claude Code loads no mod in which the name of a variable is anything but a literal.
  const home = platform === 'windows' ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
  if (home === undefined || home === '') throw new Error('the variable that names the home folder is not set')
  return home
}

export async function findRoots($: EngineInterface): Promise<Roots> {
  const { platform } = await $.session.info()
  const system = platform === 'windows' || platform === 'macos' ? platform : 'linux'
  const home = await readHome($)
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

/** The text as it stands on the disk. An empty one is found: only a file of JSON is broken by it. */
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
// Each try reads the file again and makes its change in what stands there then, so what another conversation wrote while
// the file was held is kept. Nothing is kept of a change that was refused to the end: whoever asked for it hears so.

type Edited =
  /** `null`: the file is to go. */
  { readonly kind: 'text'; readonly text: string | null } | { readonly kind: 'same' } | Shut

/** `old` is `null` where there is no file. It is called anew at each try. */
type Edit = (old: string | null) => Edited

const written: Written = { kind: 'written' }
const stopped: Written = { kind: 'stopped' }

/** The end of the last try of each path that has one under way. */
const turns = new Map<string, Promise<unknown>>()

/**
 * Lets the tries of one path follow each other, since each reads the file before it writes it. What is no write of a file
 * takes a name of its own as `path`.
 */
export async function inTurn<T>(path: string, run: () => Promise<T>): Promise<T> {
  const mine = (turns.get(path) ?? Promise.resolve()).then(run)
  const ended = mine.catch(() => undefined)
  turns.set(path, ended)
  try {
    return await mine
  } finally {
    if (turns.get(path) === ended) turns.delete(path)
  }
}

/** What a listing tells of a file, by which one change of it is told from another. */
export interface Stand {
  readonly size: number
  readonly mtimeMs: number
}

/** How each file stood when this process last wrote it, and `null` where this process took it away. */
const lastLeft = new Map<string, Stand | null>()

/**
 * Whether the file at this path stands as this process left it, so that nobody else has changed it since. `now` is what
 * a listing gives of it, or `null` where none stands there. Whoever names what others changed asks this first. Its limit:
 * what somebody changed in a file that this process then wrote again counts as this process's own.
 */
export function isOwnWrite(path: string, now: Stand | null): boolean {
  const left = lastLeft.get(path)
  if (left === undefined || left === null || now === null) return left === now
  return left.size === now.size && left.mtimeMs === now.mtimeMs
}

/** Whether this is the name or the path of what a write that was cut short leaves beside its file. */
export const isTemporary = (name: string): boolean => /\.tmp-[0-9a-f]{8}$/.test(name)

async function replace($: EngineInterface, path: string, text: string): Promise<Written> {
  const unfinished = `${path}.tmp-${randomHex()}`
  try {
    await $.fs.write(unfinished, text)
    // Before the rename, which keeps both values, so that no other program's change is taken for this one.
    const left = await $.fs.stat(unfinished).catch(() => null)
    await $.fs.rename(unfinished, path)
    if (left === null) lastLeft.delete(path)
    else lastLeft.set(path, { size: left.size, mtimeMs: left.mtimeMs })
    return written
  } catch (error) {
    // Where it cannot be removed either, it stays, and every reader passes it over.
    await $.fs.remove(unfinished).catch(() => undefined)
    if (isRefusal(codeOf(error))) return { kind: 'held', path }
    throw error
  }
}

async function remove($: EngineInterface, path: string): Promise<Written> {
  try {
    await $.fs.remove(path)
    lastLeft.set(path, null)
  } catch (error) {
    if (isRefusal(codeOf(error))) return { kind: 'held', path }
    if (codeOf(error) !== 'ENOENT') throw error
  }
  return written
}

/** The text of a file, or `null` for none. */
async function readOld($: EngineInterface, path: string): Promise<Answer<string | null>> {
  const read = await waitFor($, $.fs.read(path))
  return read.kind === 'refused' && read.code === 'ENOENT' ? { kind: 'found', value: null } : read
}

/** Makes one change, once. Without `needsOld` it replaces the file whatever stands there. */
async function tryEdit($: EngineInterface, scope: Scope, path: string, edit: Edit, needsOld = true): Promise<Written> {
  const old: Answer<string | null> = needsOld ? await readOld($, path) : { kind: 'found', value: null }
  // Asked only now, since the folder may have been taken and the handler given up while the file was read.
  const bar = isInWork(scope.place.roots, path) ? await scope.whatBars() : null
  if (bar) return bar
  if (scope.signal.aborted) return stopped
  if (old.kind !== 'found') {
    return old.kind === 'refused' && isRefusal(old.code) ? { kind: 'held', path } : shut(path, old)
  }
  const edited = edit(old.value)
  if (edited.kind === 'unreadable') return edited
  if (edited.kind === 'same') return written
  return edited.text === null ? remove($, path) : replace($, path, edited.text)
}

/** Tries again while another program holds the file. Each try waits its turn behind those of the same `path`. */
async function save($: EngineInterface, scope: Scope, path: string, run: () => Promise<Written>): Promise<Written> {
  let from = await $.clock.now()
  let msLeft = heldLimit
  for (;;) {
    const outcome = await inTurn(path, run)
    const random = waits.shortest + Math.random() * (waits.longest - waits.shortest)
    const wait = Math.min(random, msLeft, scope.patience.msLeft)
    if (outcome.kind !== 'held' || wait <= 0) return outcome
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
  return save($, scope, path, () => tryEdit($, scope, path, () => ({ kind: 'text', text }), false))
}

const toText = (value: object): string => `${JSON.stringify(value, null, 2)}\n`

/** What became of a file to be made: `taken` where one stood there already, which is left as it is. */
export type Created = Written | { readonly kind: 'taken' }

/**
 * Makes a new file, and only where none stands, which it leaves as it is. Of two callers in this process at once one alone
 * makes it, since the look and the write take one turn of the path. Only the conversation that holds a folder writes into
 * its work, so another process makes the same file only where it takes the folder in the few milliseconds between the
 * look and the rename, whose rename then replaces this one: a gap too unlikely to close with a claim (docs/platform.md,
 * D21, builds none).
 */
export async function createText($: EngineInterface, scope: Scope, path: string, text: string): Promise<Created> {
  // Set at each try, so the last one decides.
  const seen = { isTaken: false }
  const made = await save($, scope, path, () =>
    tryEdit($, scope, path, (old) => {
      seen.isTaken = old !== null
      return seen.isTaken ? { kind: 'same' } : { kind: 'text', text }
    }),
  )
  return seen.isTaken && made.kind === 'written' ? { kind: 'taken' } : made
}

/**
 * Makes an empty folder. `$.fs` has no call for that and makes the folders above a file it writes, so one is written there
 * and removed again. Where it cannot be made nothing is said: who writes there finds that out, and can make it.
 */
export async function makeFolder($: EngineInterface, folder: string): Promise<void> {
  const path = `${folder}/empty.tmp-${randomHex()}`
  await waitFor($, $.fs.write(path, ''))
  await waitFor($, $.fs.remove(path))
}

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
 * so it answers from `old` alone.
 */
export function changeJson<T>(
  $: EngineInterface,
  scope: Scope,
  path: string,
  form: Form<T>,
  change: (old: T | null) => Change<T> | null,
): Promise<Written> {
  const edit: Edit = (text) => {
    const old: Found<T> = text === null ? { kind: 'missing' } : parseFile(path, text, form)
    if (old.kind === 'unreadable') return old
    const fields = change(old.kind === 'found' ? old.value : null)
    if (fields === null) return { kind: 'same' }
    // JSON leaves out a field that is `undefined`.
    return { kind: 'text', text: toText({ ...(old.kind === 'found' ? old.value : {}), ...fields }) }
  }
  return save($, scope, path, () => tryEdit($, scope, path, edit))
}

/** The same for a text a person may have changed by hand: `change` gets it as it stands now. */
export function changeText(
  $: EngineInterface,
  scope: Scope,
  path: string,
  change: (old: string | null) => string | null,
): Promise<Written> {
  const edit: Edit = (old) => {
    const text = change(old)
    return text === null ? { kind: 'same' } : { kind: 'text', text }
  }
  return save($, scope, path, () => tryEdit($, scope, path, edit))
}

/** A file that is gone already counts as removed. */
export function removeFile($: EngineInterface, scope: Scope, path: string): Promise<Written> {
  return save($, scope, path, () => tryEdit($, scope, path, () => ({ kind: 'text', text: null }), false))
}

/**
 * Reads each `.json` file of a folder. A folder that is missing holds none. The form has to take every sort of entry the
 * folder holds, as `issues/` holds two, or those of the other sort are named as broken.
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

/** The file the next line of a folder goes into. */
async function findSegment($: EngineInterface, folder: string): Promise<string | Shut> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind === 'unreadable') return listed
  return `${folder}/${nextSegment(listed.kind === 'found' ? listed.value : [])}`
}

/** Adds one line to the open segment of a folder, or to a single `.jsonl` file. A log's lines go through `logLine`. */
export function appendLine($: EngineInterface, scope: Scope, path: string, line: object): Promise<Written> {
  return appendLines($, scope, path, [line])
}

/** The same for several lines in one write, so that all of them stand or none. */
export function appendLines(
  $: EngineInterface,
  scope: Scope,
  path: string,
  lines: readonly object[],
): Promise<Written> {
  if (lines.length === 0) return Promise.resolve(written)
  const text = lines.map((line) => JSON.stringify(line)).join('\n')
  // Looked for at each try, so that a line behind the one that filled a segment goes into the next.
  return save($, scope, path, async () => {
    const file = isLineFile(path) ? path : await findSegment($, path)
    if (typeof file !== 'string') return file
    return tryEdit($, scope, file, (old) =>
      old === ''
        ? { kind: 'unreadable', file: { path: file, line: null, cause: 'broken', reason: storeTexts.empty } }
        : { kind: 'text', text: addLine(old, text) },
    )
  })
}

/**
 * The lines of a folder's segments or of one `.jsonl` file, oldest first. With `last` it gives only so many from the end,
 * and what cannot be read is named from the first of those on.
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
