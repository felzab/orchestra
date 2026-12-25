// Which checklists an order names. Each rule of the registry's list gives files, and the order names those of every rule
// together.
import type { EngineInterface } from 'claude-code'
import { isMatched, isReadable } from '../core/globs.ts'
import type { Job } from '../core/jobs.ts'
import type { ChecklistRule, Gathered } from '../core/types.ts'
import { reach, readText } from './store.ts'

type Facts = Parameters<ChecklistRule['files']>[0]

/**
 * The checklists an order names, each once, in the order of the rules, with each file or folder that could not be read.
 * Where there is none, the order has no section.
 */
export async function checklistsOf(rules: readonly ChecklistRule[], facts: Facts): Promise<Gathered<string>> {
  const files = await Promise.all(rules.map((rule) => rule.files(facts)))
  return {
    items: [...new Set(files.flatMap(({ items }) => items))],
    unreadable: files.flatMap(({ unreadable }) => unreadable),
  }
}

/**
 * The rule of the headers. A job that reads gets the checklists its header field `perspective` names it for, or those the
 * call or the reader's plan names, each where its `applies` holds for what is read. Any other job gets each checklist whose
 * `applies` holds a glob that matches one of the item's paths, and a word there, such as `always`, matches nothing for it.
 * One that builds what a person sees gets those of the word `face` too, so that whoever builds a look and whoever judges it
 * hold it against one list.
 * A path that a glob behind `!` matches as well counts as not matched. A folder that is not there gives none, and one or a
 * file that is there and cannot be read is given back as such.
 */
export function appliesRule($: EngineInterface): ChecklistRule {
  return {
    name: 'applies',
    files: async (facts) => {
      const { shipped, own, unreadable } = await checklistsIn($, facts.work.workspace)
      const stands = isReading(facts.job) ? isHeld : isForWork
      const items = settled(shipped, own).filter((one) => stands(one, facts))
      return { items: items.map(({ path }) => path), unreadable }
    },
  }
}

/** What the header field `perspective` may name: who reads by a checklist. */
export const perspectives = ['code', 'words', 'intent', 'proof', 'exercise', 'plan'] as const
type Perspective = (typeof perspectives)[number]

/** The jobs that read or try out, each with its perspective. */
const readingJobs: Partial<Record<string, Perspective>> = {
  'review-code': 'code',
  'review-words': 'words',
  'review-intent': 'intent',
  'review-proof': 'proof',
  exercise: 'exercise',
  'read-plan': 'plan',
} satisfies Partial<Record<Job, Perspective>>

const isReading = (job: string): boolean => readingJobs[job] !== undefined
const builds = (job: string): boolean => job === 'build' || job === 'fix'

const pathsRead = ({ item, paths = item.paths }: Facts): readonly string[] => paths

const matchesGlob = ({ applies }: Checklist, facts: Facts): boolean =>
  applies.kind === 'globs' && isMatched(applies.globs, pathsRead(facts))

/** Whether the order of any other job names the checklist. */
const isForWork = (one: Checklist, facts: Facts): boolean =>
  matchesGlob(one, facts) || (builds(facts.job) && one.applies.kind === 'word' && one.applies.word === 'face' && facts.item.face === true)

/** Whether the order of a job that reads names the checklist. */
function isHeld(one: Settled, facts: Facts): boolean {
  if (one.applies.kind === 'none' || one.perspective === null) return false
  // What the reader of a plan reads is no path of the item, so what the coordinator names decides alone.
  if (facts.job === 'read-plan') return (facts.checklists ?? ['words']).includes(one.name)
  return isAsked(one, facts) && holds(one, facts)
}

/**
 * Whether the reader is one of those the checklist is for. Names take the plugin's own whoever carries it, since a reader's
 * plan divides them, and hold back none of the project's own that no plan can know.
 */
function isAsked({ name, perspective, origin }: Settled, facts: Facts): boolean {
  const { job, checklists: named, perspectives: asked = [readingJobs[job]] } = facts
  const isForIt = perspective?.some((one) => asked.some((other) => other === one)) === true
  if (named === undefined) return isForIt
  return origin === 'plugin' ? named.includes(name) : isForIt && (origin === 'project' || named.includes(name))
}

/** Whether `applies` holds for what is read. */
function holds(one: Checklist, facts: Facts): boolean {
  const { item, job, work, checklists: named = [], perspectives: asked = [readingJobs[job]], isFace = item.face === true } = facts
  // Whoever judges what a person sees asks whether everybody can use it too, also where the project declares nothing.
  if ((asked.includes('exercise') || named.includes('visual')) && one.name === 'accessibility' && isFace) return true
  if (one.applies.kind !== 'word') return matchesGlob(one, facts)
  switch (one.applies.word) {
    case 'always':
      return true
    case 'on-request':
      return named.includes(one.name)
    case 'research':
      return work.kind === 'research'
    case 'face':
      return isFace
    // No file of the project's says where it holds.
    case 'declared':
      return false
  }
}

/**
 * The checklists that an order leaves out for what their header says, so that `doctor` can name each with what it read:
 * those whose `applies` gives no glob and no known word, those with a glob for paths to take that holds `{` or
 * `[` and so matches none, those without a glob for paths to take, and those whose `perspective` names no reader. `workspace` is the
 * project's folder.
 */
export async function unreadChecklists($: EngineInterface, workspace: string): Promise<readonly Unread[]> {
  const { shipped, own, unreadable } = await checklistsIn($, workspace)
  const unread = unreadable.map(({ path, reason }): Unread => ({ path, why: 'unreadable', value: reason }))
  return [...shipped, ...own]
    .flatMap((one): Unread[] => {
      const { path, applies, perspective, perspectiveRead } = one
      const isDeclaring = own.includes(one) && shipped.some((other) => declares(one, other))
      const named: Unread[] =
        perspective !== null || isDeclaring
          ? []
          : [{ path, why: perspectiveRead === null ? 'noPerspective' : 'strangePerspective', value: perspectiveRead ?? '' }]
      const at = isDeclaring ? { path, isShippedKept: true } : { path }
      if (applies.kind === 'none') return [{ ...at, ...applies }, ...(applies.why === 'noHeader' ? [] : named)]
      // The plugin's own wait for a file of the project's, which can wait for none itself.
      if (applies.kind === 'word')
        return applies.word === 'declared' && own.includes(one) ? [{ ...at, why: 'onlyDeclared', value: '' }, ...named] : named
      if (isUsable(applies)) return named
      const why = applies.globs.every((glob) => glob.startsWith('!')) ? 'onlyExcluded' : 'unreadGlobs'
      return [{ ...at, why, value: applies.globs.join(', ') }, ...named]
    })
    .concat(unread)
}

/**
 * Whether `applies` says where a checklist holds: a word but `declared`, or globs for paths to take, each of which can be
 * read. One that cannot would leave its paths out without a word.
 */
function isUsable(applies: Applies): boolean {
  if (applies.kind === 'word') return applies.word !== 'declared'
  const taking = applies.kind === 'globs' ? applies.globs.filter((glob) => !glob.startsWith('!')) : []
  return taking.length > 0 && taking.every(isReadable)
}

/**
 * A checklist whose header gives nothing, with why: no header; no `applies`, a value there that is no glob and no word,
 * a glob for paths to take that holds `{` or `[`, globs that each stand behind `!`, or `declared` in a file of the project's; no
 * `perspective`, or a value there that is not of its words alone; or a file or a folder that could not be read.
 */
export interface Unread {
  readonly path: string
  readonly why:
    | 'noHeader'
    | 'noField'
    | 'noGlob'
    | 'unreadGlobs'
    | 'onlyExcluded'
    | 'onlyDeclared'
    | 'noPerspective'
    | 'strangePerspective'
    | 'unreadable'
  /** The field's value as it stands on its line, the globs it gives for the next two, why it could not be read, or `''`. */
  readonly value: string
  /** Set where the file says where a checklist of the plugin's holds, which then holds where it did before. */
  readonly isShippedKept?: boolean
}

/** What the header field `applies` gives. */
type Applies =
  | { readonly kind: 'globs'; readonly globs: readonly string[] }
  /** One of the words a checklist may read there, which name no path. */
  | { readonly kind: 'word'; readonly word: AppliesWord }
  | ({ readonly kind: 'none' } & Omit<Unread, 'path'>)

/** The words that `applies` may read in place of globs. */
export const appliesWords = ['always', 'declared', 'on-request', 'research', 'face'] as const
type AppliesWord = (typeof appliesWords)[number]

interface Checklist {
  readonly path: string
  /** Its file's name without the ending, by which a call or a reader's plan names it. */
  readonly name: string
  readonly applies: Applies
  /** Who reads by it, or `null` where the header does not say it in the known words. */
  readonly perspective: readonly Perspective[] | null
  /** The field's value as it stands, or `null` where there is no such field. */
  readonly perspectiveRead: string | null
  /** Whether a list stands below the header. */
  readonly hasItems: boolean
}

/**
 * Whether a file of the project's says where the plugin's checklist of its name holds, in place of being one of the
 * project's own: for one that waits to be declared, and for `data`, which holds everywhere until the project narrows it.
 */
const declares = (own: Checklist, { name, applies }: Checklist): boolean =>
  own.name === name && (name === 'data' || (applies.kind === 'word' && applies.word === 'declared'))

/** A checklist as an order chooses it: the plugin's, one of the project's own, or one of these under a name of the plugin's. */
interface Settled extends Checklist {
  readonly origin: 'plugin' | 'project' | 'namesake'
}

/**
 * The checklists as an order chooses among them: the plugin's, each with the `applies` of the file by which the project
 * declares it, where that can be used, and with that file in its place where it has items of its own; and then the
 * project's own.
 */
function settled(shipped: readonly Checklist[], own: readonly Checklist[]): readonly Settled[] {
  const declared = shipped.map((one): Settled => {
    const by = own.find((other) => declares(other, one))
    const path = by?.hasItems === true ? by.path : one.path
    return { ...one, path, applies: by !== undefined && isUsable(by.applies) ? by.applies : one.applies, origin: 'plugin' }
  })
  const others = own
    .filter((one) => !shipped.some((other) => declares(one, other)))
    .map((one): Settled => ({ ...one, origin: shipped.some(({ name }) => name === one.name) ? 'namesake' : 'project' }))
  return [...declared, ...others]
}

/** The names under which a reader can be given a checklist, each once, by which a call names one. */
export async function namesOfChecklists($: EngineInterface, workspace: string): Promise<readonly string[]> {
  const { shipped, own } = await checklistsIn($, workspace)
  const usable = settled(shipped, own).filter(({ applies, perspective }) => applies.kind !== 'none' && perspective !== null)
  return [...new Set(usable.map(({ name }) => name))].sort()
}

/**
 * Those of the paths that the project's own `data` list names by its globs: where it says that its stored data is written,
 * which puts an item at the high tier. Without such a file there are none.
 */
export async function dataPaths($: EngineInterface, workspace: string, paths: readonly string[]): Promise<Gathered<string>> {
  const { own, unreadable } = await checklistsIn($, workspace)
  const applies = own.find(({ name }) => name === 'data')?.applies
  const globs = applies?.kind === 'globs' ? applies.globs : []
  return { items: paths.filter((path) => isMatched(globs, [path])), unreadable }
}

/**
 * Each checklist of the plugin's folder and of the project's, by name, with each file or folder that is there and could
 * not be read.
 */
async function checklistsIn($: EngineInterface, workspace: string) {
  const [shipped, own] = await Promise.all([
    readFolder($, `${$.plugin.root}/checklists`),
    readFolder($, `${workspace}/.claude/orchestra/checklists`),
  ])
  return { shipped: shipped.items, own: own.items, unreadable: [...shipped.unreadable, ...own.unreadable] }
}

async function readFolder($: EngineInterface, folder: string): Promise<Gathered<Checklist>> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind === 'missing') return { items: [], unreadable: [] }
  if (listed.kind === 'unreadable') return { items: [], unreadable: [listed.file] }
  const names = listed.value
    .filter(({ name, kind }) => kind === 'file' && name.endsWith('.md'))
    .map(({ name }) => name)
    .sort()
  const read = await Promise.all(
    names.map(async (name) => {
      const path = `${folder}/${name}`
      return { path, name: name.slice(0, -'.md'.length), text: await readText($, path) }
    }),
  )
  return {
    items: read.flatMap(({ path, name, text }) =>
      text.kind === 'found' ? [{ path, name, ...readChecklist(text.value) }] : [],
    ),
    unreadable: read.flatMap(({ text }) => (text.kind === 'unreadable' ? [text.file] : [])),
  }
}

/** What the header of a checklist gives, and whether a list stands below it. A byte-order mark before it is passed over. */
function readChecklist(text: string): Omit<Checklist, 'path' | 'name'> {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const end = lines.indexOf('---', 1)
  const hasHeader = lines[0] === '---' && end !== -1
  const hasItems = lines.slice(hasHeader ? end + 1 : 0).some((line) => /^\s*(?:\d+[.)]|[-*+])\s+\S/.test(line))
  if (!hasHeader) {
    const applies: Applies = { kind: 'none', why: 'noHeader', value: '' }
    return { applies, perspective: null, perspectiveRead: null, hasItems }
  }
  const header = lines.slice(1, end)
  const named = fieldOf(header, 'perspective')
  const words = perspectives.filter((one) => named?.entries?.includes(one))
  const isKnown = words.length > 0 && words.length === new Set(named?.entries).size
  return {
    applies: appliesOf(fieldOf(header, 'applies')),
    perspective: isKnown ? words : null,
    perspectiveRead: named === null ? null : named.value === '' ? (named.entries ?? []).join(', ') : named.value,
    hasItems,
  }
}

/** A field of the header: its value as it stands on its line, and the entries it gives, `null` where that is no list. */
interface Field {
  readonly value: string
  readonly isList: boolean
  readonly entries: readonly string[] | null
}

/**
 * A field of the header, or `null` where it holds none of the name: a list in YAML's flow form on its line, JSON's
 * `["src/**"]` among them, a list of YAML's block form on the lines below it, one `- ` entry each, plain or in quotes, or
 * one value alone, which is its one entry. A comment after ` #` is passed over.
 */
function fieldOf(header: readonly string[], name: string): Field | null {
  const at = header.findIndex((line) => line.startsWith(`${name}:`))
  if (at === -1) return null
  const value = valueOf((header[at] ?? '').slice(name.length + 1))
  if (value.startsWith('[')) return { value, isList: true, entries: flowOf(value) }
  if (value !== '') return { value, isList: false, entries: [scalarOf(value)] }
  const entries = []
  for (const line of header.slice(at + 1)) {
    const entry = /^\s*-\s+(.+)$/.exec(line)?.[1]
    if (entry === undefined) break
    entries.push(scalarOf(valueOf(entry)))
  }
  return { value, isList: true, entries }
}

/** What `applies` gives: globs, of which one alone holds `*`, `?` or `/`, or a known word. */
function appliesOf(field: Field | null): Applies {
  if (field === null) return { kind: 'none', why: 'noField', value: '' }
  const { value, isList, entries } = field
  const none: Applies = { kind: 'none', why: 'noGlob', value }
  if (isList) return globsOf(entries) ?? none
  const [scalar = ''] = entries ?? []
  const word = appliesWords.find((one) => one === scalar)
  if (word !== undefined) return { kind: 'word', word }
  return /[*?/]/.test(scalar) ? { kind: 'globs', globs: [scalar] } : none
}

/** The entries as globs, or `null` where none is left. */
function globsOf(entries: readonly string[] | null): Applies | null {
  const globs = (entries ?? []).filter((entry) => entry !== '')
  return globs.length === 0 ? null : { kind: 'globs', globs }
}

/** A value of the header without its comment, which YAML opens with ` #`. */
const valueOf = (text: string): string => text.replace(/(?:^|\s+)#.*$/, '').trim()

/** The entries of a list in YAML's flow form, `[a, 'b', "c"]`, or `null` where the text is none. */
function flowOf(text: string): readonly string[] | null {
  const inside = /^\[(.*)\]$/.exec(text)?.[1]
  if (inside === undefined) return null
  // An entry in double quotes, in single quotes, or plain up to the next comma, then that comma or the end.
  const flowEntry = /\s*("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s,"'][^,]*)\s*(?:,|$)/y
  const entries: string[] = []
  while (flowEntry.lastIndex < inside.length && inside.slice(flowEntry.lastIndex).trim() !== '') {
    const entry = flowEntry.exec(inside)?.[1]
    if (entry === undefined) return null
    entries.push(scalarOf(entry.trim()))
  }
  return entries
}

/** A plain value as it stands, and a quoted one without its quotes, or `''` where those do not read. */
function scalarOf(text: string): string {
  if (text.startsWith("'") && text.endsWith("'") && text.length > 1) return text.slice(1, -1).replaceAll("''", "'")
  if (!text.startsWith('"')) return text
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}
