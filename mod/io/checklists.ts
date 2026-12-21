// Which checklists an order names. Each rule of the registry's list gives files, and the order names those of every rule
// together; a later session adds a rule for a job, or puts its own in place of the first.
import type { EngineInterface } from 'claude-code'
import { isMatched, isReadable } from '../core/globs.ts'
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
 * The first rule: each checklist of the plugin's `checklists/` and of the project's `.claude/orchestra/checklists/` whose
 * header field `applies` holds a glob that matches one of the item's paths, where no glob behind `!` matches it as well.
 * A word in place of the globs, such as `always`, matches nothing. A folder that is not there gives none, and one or a
 * file that is there and cannot be read is given back as such.
 */
export function appliesRule($: EngineInterface): ChecklistRule {
  return {
    name: 'applies',
    files: async ({ item, work }) => {
      const { items, unreadable } = await checklistsIn($, work.workspace)
      const matched = items.filter(({ applies }) => applies.kind === 'globs' && isMatched(applies.globs, item.paths))
      return { items: matched.map(pathOf), unreadable }
    },
  }
}

/**
 * The checklists that the first rule names for no path, though their `applies` reads no word it knows, so that `doctor`
 * can name each with what it read: those that give no glob, and those whose globs match no path by rule, since each glob
 * not behind `!` holds `{` or `[`, or none stands so. `workspace` is the project's folder.
 */
export async function unreadChecklists($: EngineInterface, workspace: string): Promise<readonly Unread[]> {
  const { items, unreadable } = await checklistsIn($, workspace)
  const unread = unreadable.map(({ path, reason }): Unread => ({ path, why: 'unreadable', value: reason }))
  return items
    .flatMap(({ path, applies }): Unread[] => {
      if (applies.kind === 'none') return [{ path, ...applies }]
      if (applies.kind === 'word') return []
      const kept = applies.globs.filter((glob) => !glob.startsWith('!'))
      if (kept.some(isReadable)) return []
      return [{ path, why: kept.length === 0 ? 'onlyExcluded' : 'unreadGlobs', value: applies.globs.join(', ') }]
    })
    .concat(unread)
}

/**
 * A checklist whose `applies` gives nothing, with why: no header, no field, a value that is no glob and no word, globs
 * that each hold `{` or `[`, globs that each stand behind `!`, or a file or a folder that could not be read.
 */
export interface Unread {
  readonly path: string
  readonly why: 'noHeader' | 'noField' | 'noGlob' | 'unreadGlobs' | 'onlyExcluded' | 'unreadable'
  /** The field's value as it stands on its line, the globs it gives for the next two, why it could not be read, or `''`. */
  readonly value: string
}

/** What the header field `applies` gives. */
type Applies =
  | { readonly kind: 'globs'; readonly globs: readonly string[] }
  /** One of the words a checklist may read there, which name no path. */
  | { readonly kind: 'word' }
  | ({ readonly kind: 'none' } & Omit<Unread, 'path'>)

/** The words that `applies` may read in place of globs. A later session gives each its meaning. */
export const appliesWords = ['always', 'declared', 'on-request', 'research', 'face']

interface Checklist {
  readonly path: string
  readonly applies: Applies
}

const pathOf = ({ path }: Checklist): string => path

/**
 * Each checklist of the plugin's folder and then of the project's, by name, with each file or folder that is there and
 * could not be read.
 */
async function checklistsIn($: EngineInterface, workspace: string): Promise<Gathered<Checklist>> {
  const folders = [`${$.plugin.root}/checklists`, `${workspace}/.claude/orchestra/checklists`]
  const found = await Promise.all(folders.map((folder) => readFolder($, folder)))
  return { items: found.flatMap(({ items }) => items), unreadable: found.flatMap(({ unreadable }) => unreadable) }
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
      return { path, text: await readText($, path) }
    }),
  )
  return {
    items: read.flatMap(({ path, text }) => (text.kind === 'found' ? [{ path, applies: appliesOf(text.value) }] : [])),
    unreadable: read.flatMap(({ text }) => (text.kind === 'unreadable' ? [text.file] : [])),
  }
}

/**
 * The header field `applies`: a list in YAML's flow form on its line, JSON's `["src/**"]` among them, a list of YAML's
 * block form on the lines below it, one `- ` entry each, plain or in quotes, or one value alone, which is a known word or
 * a glob holding `*`, `?` or `/`. A comment after ` #` and a byte-order mark before the header are passed over.
 */
function appliesOf(text: string): Applies {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end === -1) return { kind: 'none', why: 'noHeader', value: '' }
  const header = lines.slice(1, end)
  const at = header.findIndex((line) => /^applies:/.test(line))
  if (at === -1) return { kind: 'none', why: 'noField', value: '' }
  const value = valueOf((header[at] ?? '').slice('applies:'.length))
  const none: Applies = { kind: 'none', why: 'noGlob', value }
  if (value.startsWith('[')) return globsOf(flowOf(value)) ?? none
  if (value !== '') {
    const scalar = scalarOf(value)
    if (appliesWords.includes(scalar)) return { kind: 'word' }
    return /[*?/]/.test(scalar) ? { kind: 'globs', globs: [scalar] } : none
  }
  const entries = []
  for (const line of header.slice(at + 1)) {
    const entry = /^\s*-\s+(.+)$/.exec(line)?.[1]
    if (entry === undefined) break
    entries.push(scalarOf(valueOf(entry)))
  }
  return globsOf(entries) ?? none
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
