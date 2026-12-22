// Deletes what orchestra keeps on this computer, after the person's yes to the list of it. Nobody else may call it.
//
// Only what the list named goes: the question may stand open for long, and another conversation may begin a work meanwhile.
// Of a work the file in `held/` goes first and `work.json` last, so that the same call finishes a removal that was cut
// short. No write here asks `whatBars`, since the person may delete a work whichever conversation holds its folder.
import type { EngineInterface } from 'claude-code'
import { ownFolders } from '../core/files.ts'
import {
  agentsFolder,
  heldFolder,
  logFolder,
  policiesFolder,
  settingsFile,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { asHeld, asHelper, asLogLine, asStarted } from '../core/records.ts'
import type { Call, Form, JsonObject, Operation, Outcome, Scope, Unreadable } from '../core/types.ts'
import { isUnderWay, runs } from '../io/agents.ts'
import { removeFolder } from '../io/remove-folder.ts'
import { takeHeld } from '../io/remove-held.ts'
import { listOutside, takeOutside } from '../io/remove-outside.ts'
import { reach, readEntries, readLines } from '../io/store.ts'
import { nameFile, ran, step } from '../io/work.ts'
import { findAllWorks, findShut } from '../io/works.ts'
import { removeSteps, removeTexts, type Listed } from '../text/remove.ts'

/** How long a record that reads `running` counts after the last line of its work's log, in milliseconds. */
const freshFor = 60 * 60_000
/** The longest question Claude Code takes, in characters: it refuses one of 2,001 before the dialog opens (2.1.354). */
const longest = 2000

export function remove($: EngineInterface): Operation {
  return {
    name: 'remove',
    summary: 'Deletes a work, or everything orchestra keeps on this computer, after a question',
    input: {
      type: 'object',
      properties: {
        work: {
          type: 'string',
          minLength: 1,
          description: 'The work to delete. Without it, everything orchestra keeps on this computer.',
        },
      },
      additionalProperties: false,
    },
    callers: ['person'],
    // To take the folder would mark the agents of the conversation that holds it as stopped, before anybody has answered.
    changes: 'outside the work',
    handler: (call) => runRemove($, call),
    byHand: ['Claude never does this by hand. Name the folders to the person, who deletes them.'],
  }
}

/** A file, a link or a folder as the list found it. */
interface Thing {
  readonly path: string
  /** In bytes, all that lies in it included. A link counts as nothing. */
  readonly size: number
  readonly inside: readonly Thing[]
}

interface Listing {
  readonly works: readonly {
    readonly name: string
    readonly folder: Thing
    /** What it has elsewhere under the two roots. */
    readonly beside: readonly Thing[]
  }[]
  /** The works whose record cannot be read, which stay, where everything is to go. */
  readonly unreadWorks: readonly string[]
  /**
   * What belongs to no single work, and goes with all of them. Where one work is to go, its file in `held/`, which
   * `takeHeld` deletes, since it may name another work by then.
   */
  readonly shared: readonly Thing[]
  /** What the person set. */
  readonly own: readonly Thing[]
  /** What lies under the two roots and is no work's, and why it stays. */
  readonly strange: readonly Staying[]
  /** What lies outside the two roots, of which some goes. */
  readonly outside: Outside
}

type Outside = Awaited<ReturnType<typeof listOutside>>
interface Staying {
  readonly thing: string
  readonly stays: string
}

const staying = (outside: Outside): readonly Staying[] =>
  outside.flatMap(({ thing, stays }) => (stays === null ? [] : [{ thing, stays }]))

async function runRemove($: EngineInterface, call: Call): Promise<Outcome> {
  const { roots } = call.place
  const { work = null } = call.input as JsonObject & { readonly work?: string }
  const listing = await step(removeSteps.list, () => list($, call, work))
  if (typeof listing === 'string') return { kind: 'failed', text: listing }
  const { works, unreadWorks, shared, own, strange, outside } = listing
  const names = works.map(({ name }) => name)
  const lookForAgents = () => step(removeSteps.agents, () => findAtWork($, call, [...names, ...unreadWorks]))
  const atWork = await lookForAgents()
  if (atWork !== null) return { kind: 'failed', text: atWork }
  const stays = [...strange, ...staying(outside)]
  const goes = [
    ...works.flatMap(({ folder, beside }) => [folder, ...beside]),
    ...shared,
    ...outside.filter((one) => one.stays === null).map(({ thing }) => ({ path: thing, size: null })),
  ]
  if (goes.length + own.length === 0) return ran([removeTexts.nothingKept, removeTexts.staying(stays)])
  const listed = { goes, own: work === null ? own : null, stays, roots: [...new Set([roots.data, roots.cache])] }
  const words = await ask($, listed, work)
  if (typeof words !== 'string') return words
  call.signal.throwIfAborted()
  const sinceAtWork = await lookForAgents()
  if (sinceAtWork !== null) return { kind: 'failed', text: sinceAtWork }
  // The shared folders and the excluded line may serve a work that is new.
  const now = await step(removeSteps.list, () => findAllWorks($, roots))
  if (work === null && now.items.some(({ name }) => !names.includes(name))) {
    return { kind: 'failed', text: removeTexts.newWork }
  }

  const said: string[] = []
  for (const name of names) {
    const freed = await step(removeSteps.free, () => takeHeld($, call, name))
    if (freed.kind === 'stops') return { kind: 'failed', text: `${removeTexts.noneYet} ${freed.text}` }
    // Without `work` the damaged ones it leaves go or stay with the folder, as listed.
    if (work !== null) said.push(...freed.said)
  }
  // Both read the records of the works, so they come before those go.
  said.push(...(await step(removeSteps.outside, () => takeOutside($, call, work))))
  const left = staying(await step(removeSteps.outside, () => listOutside($, call, work)))
  const isWithOwn = words === removeTexts.answers.worksAndSettings
  const stayed = await step(removeSteps.take, () => take($, call, listing, isWithOwn))
  const settings = own.length === 0 ? null : isWithOwn ? 'deleted' : 'left'
  const deleted = work === null ? removeTexts.deletedAll(settings) : removeTexts.deletedWork(work)
  const answer = ran([
    stayed.length === 0 ? deleted : removeTexts.stuck(stayed),
    ...said,
    removeTexts.staying([...strange, ...left]),
  ])
  return stayed.length === 0 ? answer : { ...answer, kind: 'failed' }
}

/** Puts the question, and gives the answer that deletes, or how the call ends without one. */
async function ask($: EngineInterface, listed: Listed, work: string | null): Promise<string | Outcome> {
  const { answers } = removeTexts
  const offered = listed.own === null ? [answers.work] : [answers.works, answers.worksAndSettings]
  const list = removeTexts.list(listed)
  let words: string
  try {
    words = await $.ui.ask(questionOf($, listed, work), [...offered, answers.nothing])
  } catch (error) {
    // A dialog that the person closes arrives as a rejection, as one that Claude Code did not open: with a question that
    // is too long for it, in don't-ask mode, or where nobody can answer.
    const reason = String(error).replace(/^.*?\$\.[\w.]+: /s, '')
    const said = reason.includes("The user doesn't want") ? removeTexts.noAnswer : removeTexts.notAsked(reason)
    return { kind: 'failed', text: `${said}\n\n${list}` }
  }
  if (words === answers.nothing) return ran([removeTexts.nothing])
  return offered.includes(words) ? words : { kind: 'failed', text: `${removeTexts.noAnswer}\n\n${list}` }
}

/** The question with the whole list, or with as much of what goes as fits once the list stands in the conversation. */
function questionOf($: EngineInterface, listed: Listed, work: string | null): string {
  const list = removeTexts.list(listed)
  const whole = removeTexts.question(list, work)
  if (whole.length <= longest) return whole
  // A terminal draws a line break within one call as an unknown sign, and of a line 2,000 characters.
  for (const line of list.split('\n').flatMap((one) => one.match(/.{1,2000}/g) ?? [])) $.ui.log(line)
  const short = (shown: number): string => removeTexts.question(removeTexts.shortList(listed, shown), work)
  let shown = listed.goes.length
  while (shown > 0 && short(shown).length > longest) shown -= 1
  return short(shown)
}

// The list

/** Everything that would go and what stays, or why there is no such list. */
async function list($: EngineInterface, scope: Scope, work: string | null): Promise<Listing | string> {
  const { roots } = scope.place
  const unread: Unreadable[] = []
  const found = await findAllWorks($, roots)
  const known = new Set(found.items.map(({ name }) => name))
  const folders = new Map<string, Thing>()
  const beside = new Map<string, Thing[]>()
  const shared: Thing[] = []
  const own: Thing[] = []
  const strange: Staying[] = []
  const unreadWorks: string[] = []

  // Both variables may name one folder.
  for (const root of new Set([roots.data, roots.cache])) {
    for (const entry of await entriesOf($, root, unread)) {
      const { name } = entry
      if (work !== null && name !== work) continue
      const path = `${root}/${name}`
      if (root === roots.data && !ownFolders.includes(name) && (await isEmptied($, path, entry))) known.add(name)
      const isLeft = entry.kind === 'file' && isTemporary(name)
      const isOurs = known.has(name) || ownFolders.includes(name) || path === settingsFile(roots) || isLeft
      if (!isOurs) {
        const shut = root === roots.data ? findShut(scope, name, found.unreadable) : undefined
        if (shut !== undefined) unreadWorks.push(name)
        strange.push({ thing: path, stays: shut === undefined ? removeTexts.notOurs : nameFile(shut) })
        continue
      }
      const thing = await lookAt($, path, entry, unread)
      if (known.has(name)) {
        if (root === roots.data) folders.set(name, thing)
        else beside.set(name, [thing])
      } else if (path === settingsFile(roots)) {
        own.push(thing)
      } else if (path === policiesFolder(roots)) {
        const [left, kept] = [thing.inside.filter(isLeftover), thing.inside.filter((one) => !isLeftover(one))]
        shared.push(...left)
        own.push(folderOf(path, kept))
      } else {
        shared.push(thing)
      }
    }
  }
  if (work !== null) {
    const shut = findShut(scope, work, found.unreadable)
    if (shut !== undefined) return removeTexts.notRead(nameFile(shut))
    if (unread.length === 0 && !folders.has(work)) return removeTexts.noWork(work)
    const started = await entriesNaming($, work, `${roots.data}/started`, asStarted, unread)
    beside.set(work, [...(beside.get(work) ?? []), ...started])
    shared.push(...(await entriesNaming($, work, heldFolder(roots), asHeld, unread)))
  }
  if (unread.length > 0) return removeTexts.notListed(unread)
  // An entry in one of these may name a work that stays, whose agents and conversations then need it.
  const ofWorks = ['held', 'started', 'waiting', 'written'].map((name) => `${roots.data}/${name}`)
  const kept = unreadWorks.length === 0 ? [] : shared.filter(({ path }) => ofWorks.includes(path))
  if (kept.length > 0) {
    strange.push({ thing: kept.map(({ path }) => path).join(', '), stays: removeTexts.mayBeNeeded })
  }
  return {
    works: [...folders].map(([name, folder]) => ({ name, folder, beside: beside.get(name) ?? [] })),
    unreadWorks,
    shared: shared.filter((one) => !kept.includes(one)),
    own,
    strange,
    outside: await listOutside($, scope, work),
  }
}

/** Whether a folder holds nothing, as where a removal could delete all of a work but the folder itself. */
async function isEmptied($: EngineInterface, path: string, { kind, isLink }: Entry): Promise<boolean> {
  if (kind !== 'dir' || isLink) return false
  const unread: Unreadable[] = []
  return (await entriesOf($, path, unread)).length + unread.length === 0
}

/** What a write that was cut short left beside its file. */
const isTemporary = (name: string): boolean => /\.tmp-[0-9a-f]{8}$/.test(name)
const isLeftover = ({ path }: Thing): boolean => isTemporary(path)

type Entry = Awaited<ReturnType<EngineInterface['fs']['list']>>[number]

/** What lies in a folder, by name. One that is there and cannot be listed goes to `unread`. */
async function entriesOf($: EngineInterface, folder: string, unread: Unreadable[]): Promise<readonly Entry[]> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind === 'unreadable') unread.push(listed.file)
  if (listed.kind !== 'found') return []
  return [...listed.value].sort((one, other) => (one.name < other.name ? -1 : 1))
}

const folderOf = (path: string, inside: readonly Thing[]): Thing => ({
  path,
  size: inside.reduce((sum, { size }) => sum + size, 0),
  inside,
})

/** `isLink` of the listing tells a link, on Windows a junction too, which is not followed (docs/platform.md, D81). */
async function lookAt(
  $: EngineInterface,
  path: string,
  { kind, isLink, size }: Entry,
  unread: Unreadable[],
): Promise<Thing> {
  if (isLink || kind !== 'dir') return { path, size: isLink ? 0 : size, inside: [] }
  const inside: Thing[] = []
  for (const entry of await entriesOf($, path, unread)) {
    inside.push(await lookAt($, `${path}/${entry.name}`, entry, unread))
  }
  return folderOf(path, inside)
}

/** The files of a folder of entries that name this work. */
async function entriesNaming(
  $: EngineInterface,
  work: string,
  folder: string,
  form: Form<{ readonly work: string }>,
  unread: Unreadable[],
): Promise<readonly Thing[]> {
  const { items } = await readEntries($, folder, form)
  const names = items.filter(({ value }) => value.work === work).map(({ id }) => `${id}.json`)
  const things: Thing[] = []
  for (const entry of await entriesOf($, folder, unread)) {
    if (names.includes(entry.name)) things.push(await lookAt($, `${folder}/${entry.name}`, entry, unread))
  }
  return things
}

// Who is at work

/**
 * Why none of these works may go yet, or `null`. This process does not see an agent of another conversation, so one whose
 * record was not seen to end counts as at work for an hour after the last line of its work's log.
 */
async function findAtWork($: EngineInterface, scope: Scope, works: readonly string[]): Promise<string | null> {
  const agents: { name: string; work: string }[] = []
  const files: Unreadable[] = []
  const now = await $.clock.now()
  for (const work of works) {
    const folder = workFolder(scope.place.roots, work)
    const records = await readEntries($, agentsFolder(folder), asHelper)
    const log = await readLines($, logFolder(folder), asLogLine, 1)
    files.push(...records.unreadable)
    if (records.items.some(({ value }) => isUnderWay(value))) files.push(...log.unreadable)
    const lastLine = log.items.at(-1)
    const isFresh = lastLine !== undefined && now - Date.parse(lastLine.at) < freshFor
    for (const { value } of records.items) {
      if ((isFresh && isUnderWay(value)) || (await runs($, value))) agents.push({ name: value.name, work })
    }
  }
  return agents.length + files.length === 0 ? null : removeTexts.atWork(agents, files)
}

// The deletion

/** Deletes what was listed under the two roots, and gives each path that stayed. */
async function take(
  $: EngineInterface,
  call: Call,
  { works, shared, own }: Listing,
  isWithOwn: boolean,
): Promise<readonly Unreadable[]> {
  const stayed: Unreadable[] = []
  for (const { folder, beside } of works) {
    call.signal.throwIfAborted()
    stayed.push(...(await takeWork($, folder.path, beside)))
  }
  if (call.input['work'] !== undefined) return stayed

  for (const thing of [...shared, ...(isWithOwn ? own : [])]) {
    call.signal.throwIfAborted()
    stayed.push(...(await takeThing($, thing)))
  }
  return stayed
}

/** While anything of the work stays, its record does too, since a folder without one is taken for no work. */
async function takeWork($: EngineInterface, folder: string, beside: readonly Thing[]): Promise<readonly Unreadable[]> {
  const stayed: Unreadable[] = []
  const inside = await entriesOf($, folder, stayed)
  const paths = inside.map(({ name }) => `${folder}/${name}`).filter((path) => path !== workFile(folder))
  for (const path of [...beside.map((thing) => thing.path), ...paths]) stayed.push(...(await removeFolder($, path)))
  if (stayed.length > 0) return stayed
  return takeThing($, folderOf(folder, [{ path: workFile(folder), size: 0, inside: [] }]))
}

/** Deletes what was listed of a thing, and then the thing itself, which stays where something new lies in it. */
async function takeThing($: EngineInterface, { path, inside }: Thing): Promise<readonly Unreadable[]> {
  const stayed: Unreadable[] = []
  for (const one of inside) stayed.push(...(await takeThing($, one)))
  if (stayed.length > 0) return stayed
  const removed = await reach($, path, $.fs.remove(path))
  if (removed.kind !== 'unreadable') return []
  const { file } = removed
  return [file.reason.includes('ENOTEMPTY') ? { ...file, reason: removeTexts.notEmpty } : file]
}
