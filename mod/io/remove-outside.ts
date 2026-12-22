// What orchestra left outside its own two folders, as it is removed for good.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, logFolder, workFolder, writtenFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asWrittenThing, isOfKind, type Work, type WrittenThing } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Scope } from '../core/types.ts'
import { notUtf8 } from '../text/exclude-line.ts'
import { lineReasons, outsideTexts } from '../text/remove-outside.ts'
import { settingsPath } from './config.ts'
import { git } from './git.ts'
import { changeJson, changeText, type Entry, reach, readEntries, readLines, readText } from './store.ts'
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
  const left = await Promise.all(found.going.map((one) => listLeft($, scope, one)))
  return [
    ...[...made, ...left].flat(),
    ...found.unreadable.map(({ path, reason }) => ({ thing: path, stays: outsideTexts.unreadable(reason) })),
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

/** What a removal is about. */
interface Gathered {
  readonly going: readonly Work[]
  /** The repositories of the works that stay, each by git's own folder. */
  readonly others: readonly string[]
  /** Whether a work's record cannot be read, so that its repository is not known. */
  readonly isUnsure: boolean
  /** The entries in `written/` about the project of a work that goes, one for each target. */
  readonly made: readonly Entry<WrittenThing>[]
  /** Every one that was not taken back. */
  readonly all: readonly WrittenThing[]
  readonly unreadable: readonly { readonly path: string; readonly reason: string }[]
}

async function gather($: EngineInterface, scope: Scope, work: string | null): Promise<Gathered> {
  const { roots } = scope.place
  const works = await findAllWorks($, roots)
  const written = await readEntries($, writtenFolder(roots), asWrittenThing)
  const isGoing = ({ name }: Work): boolean => work === null || name === work
  const going = works.items.filter(isGoing)
  const own = await Promise.all(going.map(({ workspace }) => repositoryOf($, workspace)))
  const others = works.items.filter((one) => !isGoing(one))
  const configs = going.map(({ workspace }) =>
    settingsPath({ ...scope, place: { ...scope.place, workspace } }, 'project'),
  )
  const open = written.items.filter(({ value }) => value.takenBack === null)
  // The project decides and not the work the entry names, which may have been removed while another one kept the line.
  const isMeant = ({ kind, target, value }: WrittenThing): boolean =>
    (kind === 'git' || kind === 'projectConfig' || (kind === 'excludeLine' && value === treesLine)) &&
    (work === null ||
      configs.includes(target) ||
      own.some((folder) => target === folder || target === excludeOf(folder)))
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
  if (kind === 'projectConfig') return [{ thing: target, stays: outsideTexts.projectConfig }]
  const inside = found.all.flatMap(({ target: path, value }) =>
    path.startsWith(`${target}/`) && typeof value === 'string' && value !== treesLine ? [value] : [],
  )
  return [{ thing: target, stays: outsideTexts.repository(inside) }]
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
  const checkouts = await listCheckouts($, repository)
  if (checkouts === null) return judged(lineReasons.notAsked)
  return judged(checkouts.trees.some((tree) => tree.includes(`/${treesLine}`)) ? lineReasons.treeStands : null)
}

/** The text without the line, every other byte as it was, or `null` where the line does not stand there. */
function withoutLine(text: string): string | null {
  const lines = text.split(/(?<=\n)/)
  const place = lines.findIndex((line) => line.replace(/\r?\n$/, '') === treesLine)
  return place === -1 ? null : lines.toSpliced(place, 1).join('')
}

/** The trees and branches that still stand of a work's agents, landed or not, and of its sessions. */
async function listLeft($: EngineInterface, scope: Scope, work: Work): Promise<readonly Outside[]> {
  const { workspace } = work
  const folder = workFolder(scope.place.roots, work.name)
  const agents = await readEntries($, agentsFolder(folder), asHelper)
  const log = await readLines($, logFolder(folder), asLogLine)
  const unread = [...agents.unreadable, ...log.unreadable].map(({ path, reason }) => ({
    thing: path,
    stays: outsideTexts.unreadable(reason),
  }))
  // The log alone knows the tree of an agent that was killed before its record named it, and what was discarded.
  const known = [
    ...agents.items.map(({ value }) => value),
    ...log.items.flatMap((line) => (isOfKind(line, 'treeMade') ? [line] : [])),
    ...log.items.flatMap((line) => (isOfKind(line, 'discarded') ? line.branches : [])),
    ...work.sessions.filter(({ isBranchOurs }) => isBranchOurs === true),
  ]
  const names = new Set(known.flatMap((one) => ('agentId' in one && one.agentId ? [`agent-${one.agentId}`] : [])))
  const recorded = new Set(known.flatMap(({ branch }) => branch ?? []))
  if (names.size + recorded.size === 0 || !(await $.fs.exists(`${workspace}/.git`))) return unread

  const checkouts = await listCheckouts($, workspace)
  const refs = await askGit($, workspace, ['for-each-ref', '--format=%(refname)', 'refs/heads'])
  if (checkouts === null || refs === null) return [{ thing: workspace, stays: outsideTexts.notAsked }, ...unread]
  const trees = checkouts.trees.filter((tree) => names.has(tree.split(`/${treesLine}`).at(-1) ?? ''))
  const branches = refs.map((ref) => ref.replace('refs/heads/', '')).filter((branch) => recorded.has(branch))
  return [
    ...(await Promise.all(
      trees.map(async (tree) => ({
        thing: tree,
        stays: outsideTexts.tree(workspace, tree, {
          isLocked: checkouts.locked.includes(tree),
          links: await findLinks($, tree),
        }),
      })),
    )),
    ...branches.map((branch) => ({
      thing: outsideTexts.branchName(branch),
      stays: outsideTexts.branch(workspace, branch, checkouts.branches.includes(branch)),
    })),
    ...unread,
  ]
}

/**
 * The checkouts beside the main one that still stand, each one that is locked, as Claude Code leaves that of an agent it was
 * killed with, and each branch that one of all of them stands on.
 */
async function listCheckouts($: EngineInterface, folder: string) {
  const lines = await askGit($, folder, ['worktree', 'list', '--porcelain'])
  if (lines === null) return null
  const behind = (word: string): readonly string[] =>
    lines.flatMap((line) => (line.startsWith(word) ? [line.slice(word.length)] : []))
  // Git names the main one first, and goes on naming one whose folder was deleted by hand.
  const listed = behind('worktree ').slice(1)
  const isThere = await Promise.all(listed.map((tree) => $.fs.exists(`${tree}/.git`)))
  const locked = lines.flatMap((line, index) =>
    /^locked\b/.test(line)
      ? (lines
          .slice(0, index)
          .findLast((one) => one.startsWith('worktree '))
          ?.slice(9) ?? [])
      : [],
  )
  return { trees: listed.filter((_tree, index) => isThere[index]), locked, branches: behind('branch refs/heads/') }
}

/**
 * The links in a tree that git does not track and that lead out of it, since git empties what a junction leads to
 * (docs/platform.md, D81). One that stays within the tree, as a package manager makes thousands, leads to what goes anyway.
 */
async function findLinks($: EngineInterface, tree: string): Promise<readonly string[]> {
  const top = await landing($, tree)
  const links: string[] = []
  for (const link of await linksBelow($, tree)) {
    const landed = await landing($, link)
    if (landed !== null && !`${landed}/`.startsWith(`${top ?? tree}/`)) links.push(link)
  }
  if (links.length === 0) return []
  const answer = await git($, tree, ['ls-files', '-z'])
  const tracked = new Set(answer === 'missing' ? [] : answer.stdout.split('\0').map((path) => `${tree}/${path}`))
  return links.filter((link) => !tracked.has(link))
}

/** Where a path leads, or `null` for nowhere. */
async function landing($: EngineInterface, path: string): Promise<string | null> {
  const found = await reach($, path, $.fs.stat(path, { resolve: true }))
  return found.kind === 'found' ? (found.value.realPath?.replaceAll('\\', '/') ?? null) : null
}

async function linksBelow($: EngineInterface, folder: string): Promise<readonly string[]> {
  const listed = await reach($, folder, $.fs.list(folder))
  const links: string[] = []
  for (const { name, kind, isLink } of listed.kind === 'found' ? listed.value : []) {
    const path = `${folder}/${name}`
    if (isLink) links.push(path)
    else if (kind === 'dir') links.push(...(await linksBelow($, path)))
  }
  return links
}

/** The lines git printed, or `null` where there is no git or it refused. */
async function askGit($: EngineInterface, folder: string, args: readonly string[]): Promise<readonly string[] | null> {
  const answer = await git($, folder, args)
  if (answer === 'missing' || answer.exitCode !== 0) return null
  return answer.stdout.split('\n').filter((line) => line !== '')
}
