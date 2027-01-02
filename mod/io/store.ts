// The only module that writes into orchestra's own folder, but for a page of more than 4 MiB, whose parts `writePage` in
// mod/io/page-file.ts joins there. A file is replaced whole, by a second one that takes its name, so that a computer that goes
// off leaves the old one or the new one. The changes of one file follow each other, and each is made in what stands there then.
// No file that cannot be read is written over.
import type { EngineInterface } from 'claude-code'
import type { Read } from '../core/types.ts'
import { holderOf, workIn, type Work, worksIn } from '../core/work.ts'
import { storeTexts } from '../text/store.ts'
import { inTime } from './scope.ts'

// All in milliseconds.
/** After a kill Windows kept a file shut for eight minutes, and a read of it waits as long. */
const readLimit = 20_000
/** How long a write waits for a file another program holds, and one pause in between. */
const heldLimit = 10_000
const pause = 200

/** A file that cannot be read or changed, which is no fault of the program's. The message is a clause that names the file. */
export class FileTrouble extends Error {}

/** The code at the end of Claude Code's own text, as in `$.fs.rename(<path>) failed: EPERM`, or an empty text. */
const codeOf = (error: unknown): string => / failed: (E[A-Z]+)/.exec(String(error))?.[1] ?? ''
const isHeld = (error: unknown): boolean => ['EPERM', 'EBUSY', 'EACCES'].includes(codeOf(error))

/** The person's home folder, as this system's variable writes it. */
export async function readHome($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  // Claude Code loads no mod in which the name of a variable is anything but a literal.
  const home = platform === 'windows' ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
  if (home === undefined || home === '') throw new Error('the variable that names the home folder is not set')
  return home
}

/** Orchestra's own folder: by the XDG Base Directory Specification, and on a Mac where its programs keep what is theirs. */
export async function dataFolder($: EngineInterface): Promise<string> {
  const { platform } = await $.session.info()
  const given = (await $.env.get('XDG_DATA_HOME')) ?? ''
  // By the specification a path that is not absolute is passed over. Claude Code reaches no network location.
  const isWhole = (platform === 'windows' ? /^[A-Za-z]:[\\/]/ : /^\//).test(given)
  const above = isWhole ? given : `${await readHome($)}/${platform === 'macos' ? 'Library/Application Support' : '.local/share'}`
  return `${(platform === 'windows' ? above.replaceAll('\\', '/') : above).replace(/\/+$/, '')}/orchestra`
}

/** What a file holds, or `null` where there is none. It rejects where the file cannot be read, with Claude Code's own error. */
async function readNow($: EngineInterface, path: string): Promise<string | null> {
  const reading = $.fs.read(path).catch((error: unknown) => {
    if (codeOf(error) === 'ENOENT') return null
    throw error
  })
  const value = await inTime($, reading, readLimit, new FileTrouble(`${path}: ${storeTexts.slow}`))
  if (value instanceof FileTrouble) throw value
  return value
}

const troubleWith = (path: string, error: unknown): FileTrouble =>
  error instanceof FileTrouble ? error : new FileTrouble(`${path}: ${String(error)}`)

export async function readText($: EngineInterface, path: string): Promise<Read<string>> {
  try {
    const value = await readNow($, path)
    return value === null ? { kind: 'missing' } : { kind: 'found', value }
  } catch (error) {
    return { kind: 'unreadable', why: troubleWith(path, error).message }
  }
}

/** The end of the last change of each file that has one under way. */
const turns = new Map<string, Promise<unknown>>()

/**
 * Changes a file by what it holds then, `null` for none, and leaves it as it is where `change` gives `null`. It is called anew
 * at each try, so it answers from what it is given alone.
 */
export function changeText($: EngineInterface, path: string, change: (old: string | null) => string | null): Promise<void> {
  return changeInTurn($, path, (old) => ({ text: change(old), value: undefined }))
}

/** What a file is to hold, `null` to leave it as it is, and what whoever changes it is given then. */
interface Change<T> {
  readonly text: string | null
  readonly value: T
}

async function changeInTurn<T>($: EngineInterface, path: string, change: (old: string | null) => Change<T>): Promise<T> {
  const mine = (turns.get(path) ?? Promise.resolve()).then(() => tryChange($, path, change))
  const ended = mine.catch(() => undefined)
  turns.set(path, ended)
  try {
    return await mine
  } finally {
    if (turns.get(path) === ended) turns.delete(path)
  }
}

async function tryChange<T>($: EngineInterface, path: string, change: (old: string | null) => Change<T>): Promise<T> {
  const until = (await $.clock.now()) + heldLimit
  for (;;) {
    let old: string | null
    try {
      old = await readNow($, path)
    } catch (error) {
      if (!isHeld(error) || (await $.clock.now()) >= until) throw troubleWith(path, error)
      await $.clock.sleep(pause)
      continue
    }
    const { text, value } = change(old)
    if (text === null) return value
    const beside = `${path}.tmp-${Math.random().toString(16).slice(2, 10)}`
    try {
      await $.fs.write(beside, text)
      await $.fs.rename(beside, path)
      return value
    } catch (error) {
      await $.fs.remove(beside).catch(() => undefined)
      if (!isHeld(error)) throw error
      if ((await $.clock.now()) >= until) throw new FileTrouble(storeTexts.held(path))
      await $.clock.sleep(pause)
    }
  }
}

export const toText = (value: object): string => `${JSON.stringify(value, null, 2)}\n`

/** Adds these lines to a file of lines in one write, so that all of them stand or none. */
export function addLines($: EngineInterface, path: string, lines: readonly object[]): Promise<void> {
  const added = lines.map((line) => `${JSON.stringify(line)}\n`).join('')
  return changeText($, path, (old) => (added === '' ? null : `${old ?? ''}${added}`))
}

/** The lines of a file, oldest first, without those that cannot be read. */
export async function readLines($: EngineInterface, path: string): Promise<readonly unknown[]> {
  const read = await readText($, path)
  if (read.kind === 'unreadable') throw new FileTrouble(read.why)
  const rows = read.kind === 'found' ? read.value.split('\n').filter((row) => row !== '') : []
  return rows.flatMap((row): readonly unknown[] => {
    try {
      return [JSON.parse(row)]
    } catch {
      return []
    }
  })
}

// The works

/** The folder of a work, in which the files stand that mod/core/work.ts names. */
export async function workFolder($: EngineInterface, name: string): Promise<string> {
  return `${await dataFolder($)}/works/${name}`
}

const recordIn = (folder: string): string => `${folder}/work.json`

export async function readWork($: EngineInterface, name: string): Promise<Read<Work>> {
  const path = recordIn(await workFolder($, name))
  const read = await readText($, path)
  if (read.kind !== 'found') return read
  const work = workIn(read.value)
  return typeof work === 'string' ? { kind: 'unreadable', why: `${path}: ${work}` } : { kind: 'found', value: work }
}

/** Every work, with why each record that cannot be read is not among them. */
export async function readWorks(
  $: EngineInterface,
): Promise<{ readonly works: readonly Work[]; readonly unreadable: readonly string[] }> {
  const listed = await $.fs.list(`${await dataFolder($)}/works`).catch((error: unknown) => {
    if (codeOf(error) === 'ENOENT') return []
    throw error
  })
  // The Finder of a Mac leaves a file of its own in a folder that was opened there.
  const folders = listed.filter(({ kind, isLink }) => kind === 'dir' || isLink)
  const all = await Promise.all(folders.map(({ name }) => readWork($, name)))
  return {
    works: all.flatMap((one) => (one.kind === 'found' ? [one.value] : [])),
    unreadable: all.flatMap((one) => (one.kind === 'unreadable' ? [one.why] : [])),
  }
}

/**
 * The work this conversation held last, also once it has ended, or `null` where it held none or another conversation has gone
 * on with it. The state is asked before any file, so that a plain chat costs none.
 */
export async function findLastWork($: EngineInterface): Promise<Work | null> {
  const { value: name = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (name === null) return null
  const read = await readWork($, name)
  if (read.kind === 'unreadable') throw new FileTrouble(read.why)
  return read.kind === 'found' && holderOf(read.value) === (await $.session.id()) ? read.value : null
}

/** The work that is open in this conversation, or `null`. */
export async function findOwnWork($: EngineInterface): Promise<Work | null> {
  const work = await findLastWork($)
  return work?.endedAt === null ? work : null
}

/**
 * Writes the fields that `change` gives into the record, and gives it, or `null` where another conversation holds the work by
 * now. Nobody works on one that has ended, so any conversation changes that, such as the first `begin` behind it.
 */
export async function changeWork($: EngineInterface, name: string, change: (work: Work) => Partial<Work>): Promise<Work | null> {
  const own = await $.session.id()
  return changeRecord($, name, (old) => {
    const isOurs = old !== null && (old.endedAt !== null || holderOf(old) === own)
    return isOurs ? { ...old, ...change(old) } : null
  })
}

/**
 * Writes what came of the agents of a work, whoever holds it by now: Claude Code tells of an agent in the conversation that runs
 * it alone, so an answer that is not written down there is lost.
 */
export function changeLooks(
  $: EngineInterface,
  name: string,
  change: (work: Work) => Partial<Pick<Work, 'checks' | 'from'>>,
): Promise<Work | null> {
  return changeRecord($, name, (old) => (old === null ? null : { ...old, ...change(old) }))
}

/** Makes the record of a work, or of one that stands takes it over: `make` gives all of it, `null` standing for none. */
export async function takeWork($: EngineInterface, name: string, make: (old: Work | null) => Work): Promise<Work> {
  const own = await $.session.id()
  const work = await changeRecord($, name, (old) => {
    const made = make(old)
    return { ...made, gaveWayTo: null, conversations: [...made.conversations.filter((id) => id !== own), own] }
  })
  // It comes back with the transcript, also in a branch, which holds nothing: another conversation is the last in the record.
  await $.state.set({ plugin: 'orchestra', key: 'heldWork' }, name, { lasts: 'transcript' })
  await $.state.set({ plugin: 'orchestra', key: 'isReplaced' }, false)
  return work
}

/**
 * Has what other conversations build in a folder give way to the work that this one began to build there: two that build in one
 * folder put their commits on each other's branch. `beginTurn` tells each of the others.
 */
export async function takeFolder($: EngineInterface, folder: string, name: string): Promise<void> {
  const own = await $.session.id()
  for (const one of worksIn((await readWorks($)).works, folder)) {
    await changeRecord($, one.name, (old) => {
      const holder = old === null || old.endedAt !== null || old.kind === 'question' ? own : (holderOf(old) ?? own)
      return old === null || holder === own ? null : { ...old, gaveWayTo: name }
    })
  }
}

async function changeRecord<T extends Work | null>(
  $: EngineInterface,
  name: string,
  change: (old: Work | null) => T,
): Promise<T> {
  const path = recordIn(await workFolder($, name))
  return changeInTurn($, path, (text) => {
    const old = text === null ? null : workIn(text)
    if (typeof old === 'string') throw new FileTrouble(`${path}: ${old}`)
    const work = change(old)
    return { text: work === null ? null : toText(work), value: work }
  })
}

/** The work that this window held as it was cleared: the conversation before that one is no other that is at work. */
let clearedWork: string | null = null
export function noteCleared(name: string): void {
  clearedWork = name
}
export const wasClearedHere = (name: string): boolean => clearedWork === name
