// Which checklists an order names. Each rule of the registry's list gives files, and the order names those of every rule
// together.
import type { EngineInterface } from 'claude-code'
import { isMatched, isReadable } from '../core/globs.ts'
import type { Job } from '../core/jobs.ts'
import { guidePages } from '../core/pages.ts'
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
 * A path that a glob behind `!` matches as well counts as not matched. A folder that is not there gives none, and one or a
 * file that is there and cannot be read is given back as such.
 */
export function appliesRule($: EngineInterface): ChecklistRule {
  return {
    name: 'applies',
    files: async (facts) => {
      const { shipped, own, unreadable } = await checklistsIn($, facts.work.workspace)
      const stands = isReading(facts.job) ? isHeld : matchesGlob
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

const pathsRead = ({ item, paths = item.paths }: Facts): readonly string[] => paths

const matchesGlob = ({ applies }: Checklist, facts: Facts): boolean =>
  applies.kind === 'globs' && isMatched(applies.globs, pathsRead(facts))

/** Whether the order of a job that reads names the checklist. */
function isHeld(one: Checklist, facts: Facts): boolean {
  const { job, checklists: named } = facts
  if (one.applies.kind === 'none' || one.perspective === null) return false
  // What the reader of a plan reads is no path of the item, so what the coordinator names decides alone.
  if (job === 'read-plan') return (named ?? ['words']).includes(one.name)
  return (named === undefined ? isOfReader(one, facts) : named.includes(one.name)) && holds(one, facts)
}

/** What the Code reader of the whole change holds: each item was read by the others before. */
const ofTheWhole = ['contract', 'data', 'security']

/** Whether a reader holds the checklist by its perspective. The one reader of a slice of code and text has both. */
function isOfReader({ name, perspective }: Checklist, facts: Facts): boolean {
  const { job, stage } = facts
  const own = readingJobs[job]
  if (stage === 'whole' && own === 'code') return ofTheWhole.includes(name)
  const isForBoth = stage === 'slice' && (own === 'code' || own === 'words') && isMixed(pathsRead(facts))
  const asked = isForBoth ? ['code', 'words'] : [own]
  return perspective?.some((one) => asked.includes(one)) === true
}

/** Whether the paths hold both code and text for readers, for which a writer gets both pages of the guide. */
const isMixed = (paths: readonly string[]): boolean => {
  const pages = guidePages('', { job: 'build', paths, isPlanSession: false })
  return ['code', 'writing'].every((page) => pages.includes(`/guide/${page}.md`))
}

/** Whether `applies` holds for what is read. */
function holds(one: Checklist, facts: Facts): boolean {
  const { item, job, work, checklists: named = [], isFace = item.face === true } = facts
  // Whoever uses what a person sees tries it by keyboard too, also where the project declares nothing.
  if (job === 'exercise' && one.name === 'accessibility' && isFace) return true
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
    // The project has no file by which it would declare it.
    case 'declared':
      return false
  }
}

/**
 * The checklists that an order leaves out for what their header says, so that `doctor` can name each with what it read:
 * those whose `applies` gives no glob and no known word, those whose globs match no path by rule, since each glob not
 * behind `!` holds `{` or `[`, or none stands so, and those whose `perspective` names no reader. `workspace` is the
 * project's folder.
 */
export async function unreadChecklists($: EngineInterface, workspace: string): Promise<readonly Unread[]> {
  const { shipped, own, unreadable } = await checklistsIn($, workspace)
  const unread = unreadable.map(({ path, reason }): Unread => ({ path, why: 'unreadable', value: reason }))
  const declaring = own.filter((one) => shipped.some((other) => declares(one, other)))
  return [...shipped, ...own]
    .flatMap((one): Unread[] => {
      const { path, applies, perspective, perspectiveRead } = one
      const named: Unread[] =
        perspective !== null || declaring.includes(one)
          ? []
          : [{ path, why: perspectiveRead === null ? 'noPerspective' : 'strangePerspective', value: perspectiveRead ?? '' }]
      if (applies.kind === 'none') return [{ path, ...applies }, ...(applies.why === 'noHeader' ? [] : named)]
      if (applies.kind === 'word') return named
      const kept = applies.globs.filter((glob) => !glob.startsWith('!'))
      if (kept.some(isReadable)) return named
      const why = kept.length === 0 ? 'onlyExcluded' : 'unreadGlobs'
      return [{ path, why, value: applies.globs.join(', ') }, ...named]
    })
    .concat(unread)
}

/**
 * A checklist whose header gives nothing, with why: no header; no `applies`, a value there that is no glob and no word,
 * globs that each hold `{` or `[`, or globs that each stand behind `!`; no `perspective`, or a value there that is not of
 * its words alone; or a file or a folder that could not be read.
 */
export interface Unread {
  readonly path: string
  readonly why:
    | 'noHeader'
    | 'noField'
    | 'noGlob'
    | 'unreadGlobs'
    | 'onlyExcluded'
    | 'noPerspective'
    | 'strangePerspective'
    | 'unreadable'
  /** The field's value as it stands on its line, the globs it gives for the next two, why it could not be read, or `''`. */
  readonly value: string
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

/**
 * The checklists as an order chooses among them: the plugin's, each with the `applies` of the file by which the project
 * declares it, and with that file in its place where it has items of its own, and then the project's own.
 */
function settled(shipped: readonly Checklist[], own: readonly Checklist[]): readonly Checklist[] {
  const declared = shipped.map((one) => {
    const by = own.find((other) => declares(other, one))
    if (by === undefined) return one
    const { path } = by.hasItems ? by : one
    return { ...one, path, applies: by.applies, perspective: by.perspective ?? one.perspective }
  })
  return [...declared, ...own.filter((one) => !shipped.some((other) => declares(one, other)))]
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
