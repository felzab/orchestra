// What orchestra left outside its own two folders, as it is removed for good.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, logFolder, workFolder, writtenFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asWrittenThing, isOfKind, type Work, type WrittenThing } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Scope } from '../core/types.ts'
import { notUtf8 } from '../text/exclude-line.ts'
import { type Borne, lineReasons, outsideTexts } from '../text/remove-outside.ts'
import { treeReasons } from '../text/remove-tree.ts'
import { settingsPath } from './config.ts'
import { git } from './git.ts'
import { changeJson, changeText, type Entry, reach, readEntries, readLines, readText } from './store.ts'
import { listTrees } from './unlanded.ts'
import { findAllWorks } from './works.ts'
import { spellPath } from './workspace.ts'

/** One thing outside, by its path or its address. */
interface Outside {
  readonly thing: string
  /** Why it stays and how it is deleted, or `null` where `takeOutside` takes it away. */
  readonly stays: string | null
}

/** The one line that goes. The others keep secrets out of a repository orchestra set up, and stay with it. */
const treesLine = '.claude/worktrees/'

/**
 * Each thing outside that orchestra made for this work, or for every work where `work` is `null`, and a sentence on what
 * was published. The works' own records say what there is, so it is asked while they stand. Asked again behind
 * `takeOutside`, it gives what stays by then.
 */
export async function listOutside($: EngineInterface, scope: Scope, work: string | null): Promise<readonly Outside[]> {
  const found = await gather($, scope, work)
  const made = await Promise.all(found.made.map(({ value }) => judgeMade($, value, found)))
  const left = await Promise.all(found.going.map((one) => listLeft($, one)))
  const settings = found.going.map(({ work: { workspace } }) =>
    settingsPath({ ...scope, place: { ...scope.place, workspace } }, 'project'),
  )
  const kept: Outside[] = []
  for (const thing of new Set(settings)) {
    if (await $.fs.exists(thing)) kept.push({ thing, stays: outsideTexts.projectConfig })
  }
  return [
    ...[...made, kept, ...left].flat(),
    ...found.unreadable.map(judgeUnread),
    { thing: outsideTexts.online, stays: outsideTexts.onlineStays },
  ]
}

/** Takes away what `listOutside` names as going, and gives a sentence for each. */
export async function takeOutside($: EngineInterface, scope: Scope, work: string | null): Promise<readonly string[]> {
  const found = await gather($, scope, work)
  const said: string[] = []
  for (const { id, value } of found.made) {
    const judged = await judgeMade($, value, found)
    if (!judged.some(({ stays }) => stays === null)) continue
    const { target } = value
    const written = await changeText($, scope, target, (text) => withoutLine(text ?? ''))
    if (written.kind !== 'written') {
      said.push(outsideTexts.lineHeld(treesLine, target))
      continue
    }
    said.push(outsideTexts.lineTaken(treesLine, target))
    // Otherwise the same line, written by the person later, would count as orchestra's.
    const takenBack = timeAt(await $.clock.now())
    const entry = `${writtenFolder(scope.place.roots)}/${id}.json`
    await changeJson($, scope, entry, asWrittenThing, (old) => (old === null ? null : { takenBack }))
  }
  return said
}

/** What a work that goes left in its project, by its own records. */
interface Going {
  readonly work: Work
  /**
   * Where git is asked: the work's folder, or the main checkout where that was a linked worktree that is gone by now, since
   * the agents' trees lie there (docs/platform.md, D24). `null` where neither stands.
   */
  readonly folder: string | null
  readonly repository: string
  /** The name of the folder of each agent's tree. */
  readonly trees: ReadonlySet<string>
  readonly branches: ReadonlySet<string>
  readonly unreadable: readonly Unread[]
}

interface Unread {
  readonly path: string
  readonly reason: string
}

/** The file itself may go with the removal: what it named is unknown and stays. */
const judgeUnread = ({ path, reason }: Unread): Outside => ({
  thing: outsideTexts.notedIn(path),
  stays: outsideTexts.unreadable(reason),
})

/** What a removal is about. */
interface Gathered {
  readonly going: readonly Going[]
  /** The repositories of the works that stay, each by git's own folder. */
  readonly others: readonly string[]
  /** Whether a work's record cannot be read, so that its repository is not known. */
  readonly isUnsure: boolean
  /** The entries in `written/` about the project of a work that goes, one for each target. */
  readonly made: readonly Entry<WrittenThing>[]
  /** Every one that was not taken back. */
  readonly all: readonly WrittenThing[]
  readonly unreadable: readonly Unread[]
}

async function gather($: EngineInterface, scope: Scope, work: string | null): Promise<Gathered> {
  const { roots } = scope.place
  const works = await findAllWorks($, roots)
  const written = await readEntries($, writtenFolder(roots), asWrittenThing)
  const isGoing = ({ name }: Work): boolean => work === null || name === work
  const going = await Promise.all(works.items.filter(isGoing).map((one) => readGoing($, scope, one)))
  const others = works.items.filter((one) => !isGoing(one))
  const open = written.items.filter(({ value }) => value.takenBack === null)
  // The settings of a repository orchestra set up are named with it.
  const isOwnGit = (config: string): boolean =>
    open.some(({ value: { kind, target } }) => kind === 'git' && configOf(target) === config)
  // The project decides and not the work the entry names, which may have been removed while another one kept the line.
  const isMeant = ({ kind, target, value }: WrittenThing): boolean =>
    (kind === 'git' ||
      (kind === 'gitConfig' && !isOwnGit(target)) ||
      (kind === 'excludeLine' && value === treesLine)) &&
    (work === null ||
      going.some(({ repository }) => [repository, configOf(repository), excludeOf(repository)].includes(target)))
  return {
    going,
    others: await Promise.all(others.map(({ workspace }) => repositoryOf($, workspace))),
    isUnsure: works.unreadable.length > 0,
    made: [...new Map(open.filter(({ value }) => isMeant(value)).map((one) => [one.value.target, one])).values()],
    all: open.map(({ value }) => value),
    unreadable: written.unreadable,
  }
}

const excludeOf = (repository: string): string => `${repository}/info/exclude`
const configOf = (repository: string): string => `${repository}/config`
/** The checkout of a repository, or the repository itself where it lies elsewhere. Git runs in both. */
const checkoutOf = (repository: string): string => repository.replace(/\/\.git$/, '')

/** Git's own folder, which all worktrees of a repository share. Where git does not say, it is where it mostly lies. */
async function repositoryOf($: EngineInterface, workspace: string): Promise<string> {
  const answer = await git($, workspace, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  if (answer === 'missing' || answer.exitCode !== 0) return `${workspace}/.git`
  return spellPath($, answer.stdout.replace(/\r?\n$/, ''))
}

/** What is to be said of a thing that was made, and nothing where it is gone. */
async function judgeMade($: EngineInterface, thing: WrittenThing, found: Gathered): Promise<readonly Outside[]> {
  const { kind, target } = thing
  if (kind === 'excludeLine') return judgeLine($, target, found)
  if (!(await $.fs.exists(target))) return []
  const repository = kind === 'git' ? target : target.slice(0, -configOf('').length)
  const borne = await findBorne($, repository, found.all)
  if (kind === 'git') return [{ thing: target, stays: outsideTexts.repository(checkoutOf(repository), borne) }]
  return borne.length === 0 ? [] : [{ thing: target, stays: outsideTexts.settings(checkoutOf(repository), borne) }]
}

/** The name and the address that orchestra wrote and each new commit still bears, not those the person has set since. */
async function findBorne($: EngineInterface, repository: string, all: Gathered['all']): Promise<readonly Borne[]> {
  const wrote = all.flatMap(({ target, value }) =>
    target === configOf(repository) && typeof value === 'string' ? [value] : [],
  )
  const borne: Borne[] = []
  for (const key of ['user.name', 'user.email'] as const) {
    const value = wrote.find((one) => one.startsWith(`${key}=`))?.slice(key.length + 1)
    if (value === undefined) continue
    const answer = await git($, repository, ['config', '--show-scope', '--get', key])
    const now = answer === 'missing' ? null : answer.stdout.replace(/\r?\n$/, '')
    if (now === null || now === `local\t${value}`) borne.push({ key, value })
  }
  return borne
}

async function judgeLine($: EngineInterface, path: string, found: Gathered): Promise<readonly Outside[]> {
  const read = await readText($, path)
  if (read.kind === 'missing') return []
  const judged = (stays: string | null): readonly Outside[] => [{ thing: outsideTexts.line(treesLine, path), stays }]
  if (read.kind === 'unreadable') return judged(lineReasons.notChangeable(read.file.reason))
  if (withoutLine(read.value) === null) {
    return read.value.includes(treesLine.slice(0, -1)) ? judged(lineReasons.changed) : []
  }
  if (read.value.includes('\uFFFD')) return judged(lineReasons.notChangeable(notUtf8))
  const repository = path.slice(0, -excludeOf('').length)
  if (found.others.includes(repository)) return judged(lineReasons.otherWork)
  if (found.isUnsure) return judged(lineReasons.unknownWork)
  const folder = found.going.find((one) => one.repository === repository)?.folder ?? checkoutOf(repository)
  const checkouts = await listCheckouts($, folder)
  const isTree = ({ path: tree, isThere }: Checkout): boolean => isThere && tree.includes(`/${treesLine}`)
  if (checkouts?.some(isTree)) return judged(lineReasons.treeStands)
  // Git lists one no longer whose removal broke off, and its folder is left.
  const place = `${checkouts?.[0]?.path ?? folder}/.claude/worktrees`
  const listed = await reach($, place, $.fs.list(place))
  if (listed.kind === 'found' && listed.value.some((one) => one.kind === 'dir')) return judged(lineReasons.treeStands)
  return judged(checkouts === null || listed.kind === 'unreadable' ? lineReasons.notAsked : null)
}

/** The text without the line, every other byte as it was, or `null` where the line does not stand there. */
function withoutLine(text: string): string | null {
  const lines = text.split(/(?<=\n)/)
  const place = lines.findIndex((line) => line.replace(/\r?\n$/, '') === treesLine)
  return place === -1 ? null : lines.toSpliced(place, 1).join('')
}

async function readGoing($: EngineInterface, scope: Scope, work: Work): Promise<Going> {
  const records = workFolder(scope.place.roots, work.name)
  // An agent whose record cannot be read counts as running, and then nothing is removed.
  const agents = (await readEntries($, agentsFolder(records), asHelper)).items.map(({ value }) => value)
  const log = await readLines($, logFolder(records), asLogLine)
  // The log alone knows the tree of an agent that was killed before its record named it, and what was discarded.
  const made = log.items.flatMap((line) => (isOfKind(line, 'treeMade') ? [line] : []))
  const discarded = log.items.flatMap((line) => (isOfKind(line, 'discarded') ? line.branches : []))
  const sessions = work.sessions.filter(({ isBranchOurs }) => isBranchOurs === true)
  const paths = [...agents.map(({ tree }) => tree ?? ''), ...made.map(({ path }) => path)]
  let folder: string | null = null
  for (const place of new Set([work.workspace, ...paths.map((path) => path.split(`/${treesLine}`)[0] ?? '')])) {
    if (place !== '' && (await $.fs.exists(`${place}/.git`))) folder ??= place
  }
  return {
    work,
    folder,
    repository: await repositoryOf($, folder ?? work.workspace),
    trees: new Set([...agents, ...made].flatMap(({ agentId }) => (agentId ? [`agent-${agentId}`] : []))),
    branches: new Set([...agents, ...made, ...discarded, ...sessions].flatMap(({ branch }) => branch ?? [])),
    unreadable: log.unreadable,
  }
}

/** The trees and branches that still stand of a work's agents, landed or not, and of its sessions. */
async function listLeft($: EngineInterface, going: Going): Promise<readonly Outside[]> {
  const { folder } = going
  const unread = going.unreadable.map(judgeUnread)
  if (folder === null || going.trees.size + going.branches.size === 0) return unread

  const checkouts = await listCheckouts($, folder)
  const refs = await askGit($, folder, ['for-each-ref', '--format=%(refname)', 'refs/heads'])
  if (checkouts === null || refs === null) return [{ thing: folder, stays: outsideTexts.notAsked }, ...unread]
  const isOurs = ({ path, isThere }: Checkout): boolean =>
    isThere && going.trees.has(path.split(`/${treesLine}`).at(-1) ?? '')
  const trees = checkouts.filter(isOurs)
  const barOf = (branch: string): string => {
    const on = checkouts.find((one) => one.branch === branch)
    if (on === undefined) return ''
    if (!on.isThere) return outsideTexts.copyGone(folder, on.path, on.lock !== null)
    return trees.includes(on) ? outsideTexts.copyAbove : outsideTexts.folderOn(on.path)
  }
  const branches = refs.map((ref) => ref.replace('refs/heads/', '')).filter((branch) => going.branches.has(branch))
  return [
    ...(await Promise.all(trees.map((tree) => judgeTree($, folder, tree)))),
    ...branches.map((branch) => ({
      thing: outsideTexts.branchName(branch),
      stays: outsideTexts.branch(folder, branch, barOf(branch)),
    })),
    ...unread,
  ]
}

async function judgeTree($: EngineInterface, folder: string, { path, head, branch, lock }: Checkout): Promise<Outside> {
  const { links, unlisted } = await findLinks($, path)
  // Git removes a tree on no branch without a word, also where its commit is on none.
  const holding =
    branch === null
      ? await askGit($, folder, ['for-each-ref', '--format=%(refname)', '--contains', head, 'refs/heads'])
      : [branch]
  const isOnNone = holding === null || holding.length === 0
  return { thing: path, stays: outsideTexts.tree(folder, path, { isOnNone, links, unlisted, lock }) }
}

type Checkout = Awaited<ReturnType<typeof listTrees>>[number] & {
  /** Git goes on naming one whose folder was deleted by hand. */
  readonly isThere: boolean
}

/** Each checkout of the repository this folder is the top of, the main one first, or `null` where git cannot be asked. */
async function listCheckouts($: EngineInterface, folder: string): Promise<readonly Checkout[] | null> {
  const listed = (await $.fs.exists(`${folder}/.git`)) ? await listTrees($, folder).catch(() => null) : null
  if (listed === null) return null
  return Promise.all(
    listed.map(async (one, index) => {
      const isThere = await $.fs.exists(`${one.path}/.git`)
      // In place of a submodule's main checkout git names a folder of its own.
      return index === 0 && !isThere ? { ...one, path: folder, isThere: true } : { ...one, isThere }
    }),
  )
}

/**
 * The links in a tree that git does not track and that lead out of it, since git empties what a junction leads to
 * (docs/platform.md, D81). One that stays within the tree, as a package manager makes thousands, leads to what goes anyway.
 * One of which nobody knows where it leads is named. `unlisted` says which folder could not be looked through, if any.
 */
async function findLinks($: EngineInterface, tree: string): Promise<Links> {
  const top = await landing($, tree)
  const { links: all, unlisted } = await linksBelow($, tree)
  const links: string[] = []
  for (const link of all) {
    const landed = (await landing($, link)) ?? ''
    if (!`${landed}/`.startsWith(`${top ?? tree}/`)) links.push(link)
  }
  if (links.length === 0) return { links, unlisted }
  const answer = await git($, tree, ['ls-files', '-z'])
  const tracked = new Set(answer === 'missing' ? [] : answer.stdout.split('\0').map((path) => `${tree}/${path}`))
  return { links: links.filter((link) => !tracked.has(link)), unlisted }
}

/** Where a path leads, or `null` where that is nowhere or not known. */
async function landing($: EngineInterface, path: string): Promise<string | null> {
  const found = await reach($, path, $.fs.stat(path, { resolve: true }))
  return found.kind === 'found' ? (found.value.realPath?.replaceAll('\\', '/') ?? null) : null
}

interface Links {
  readonly links: readonly string[]
  readonly unlisted: string | null
}

async function linksBelow($: EngineInterface, tree: string): Promise<Links> {
  const links: string[] = []
  const folders = [tree]
  for (const folder of folders) {
    const listed = await reach($, folder, $.fs.list(folder))
    if (listed.kind !== 'found') {
      return { links, unlisted: treeReasons.unlisted(folder, listed.kind === 'missing' ? null : listed.file.reason) }
    }
    for (const { name, kind, isLink } of listed.value) {
      if (isLink) links.push(`${folder}/${name}`)
      else if (kind === 'dir') folders.push(`${folder}/${name}`)
    }
  }
  return { links, unlisted: null }
}

/** The lines git printed, or `null` where there is no git or it refused. */
async function askGit($: EngineInterface, folder: string, args: readonly string[]): Promise<readonly string[] | null> {
  const answer = await git($, folder, args)
  if (answer === 'missing' || answer.exitCode !== 0) return null
  return answer.stdout.split('\n').filter((line) => line !== '')
}
