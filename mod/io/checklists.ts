// Which checklists an order names. Each rule of the registry's list gives files, and the order names those of every rule
// together; a later session adds a rule for a job, or puts its own in place of the first.
import type { EngineInterface } from 'claude-code'
import { isMatched } from '../core/globs.ts'
import type { ChecklistRule } from '../core/types.ts'
import { reach, readText } from './store.ts'

type Facts = Parameters<ChecklistRule['files']>[0]

/** The checklists an order names, each once, in the order of the rules. Where there is none, the order has no section. */
export async function checklistsOf(rules: readonly ChecklistRule[], facts: Facts): Promise<readonly string[]> {
  const files = await Promise.all(rules.map((rule) => rule.files(facts)))
  return [...new Set(files.flat())]
}

/**
 * The first rule: each checklist of the plugin's `checklists/` and of the project's `.claude/orchestra/checklists/` whose
 * header field `applies` holds a glob that matches one of the item's paths, where no glob behind `!` matches it as well.
 * A word in place of the globs, such as `always`, matches nothing. A folder or a file that cannot be read gives none.
 */
export function appliesRule($: EngineInterface): ChecklistRule {
  return {
    name: 'applies',
    files: async ({ item, work }) => {
      const folders = [`${$.plugin.root}/checklists`, `${work.workspace}/.claude/orchestra/checklists`]
      const found = await Promise.all(folders.map((folder) => matchingIn($, folder, item.paths)))
      return found.flat()
    },
  }
}

async function matchingIn($: EngineInterface, folder: string, paths: readonly string[]): Promise<readonly string[]> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind !== 'found') return []
  const names = listed.value
    .filter(({ name, kind }) => kind === 'file' && name.endsWith('.md'))
    .map(({ name }) => name)
    .sort()
  const matched = await Promise.all(
    names.map(async (name) => {
      const path = `${folder}/${name}`
      const text = await readText($, path)
      return text.kind === 'found' && isMatched(appliesOf(text.value), paths) ? [path] : []
    }),
  )
  return matched.flat()
}

/**
 * The globs of the header field `applies`: a list in JSON on its line, as `applies: ["src/**"]`, a list of YAML's block
 * form on the lines below it, one `- ` entry each, plain or in quotes, or one glob alone, which holds `*`, `?` or `/`, so
 * that a word such as `always` is none. A comment after ` #` and a byte-order mark before the header are passed over.
 * Anything else gives none.
 */
function appliesOf(text: string): readonly string[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end === -1) return []
  const header = lines.slice(1, end)
  const at = header.findIndex((line) => /^applies:/.test(line))
  if (at === -1) return []
  const rest = valueOf((header[at] ?? '').slice('applies:'.length))
  if (rest.startsWith('[')) return asGlobs(rest)
  if (rest !== '') return [scalarOf(rest)].filter((glob) => /[*?/]/.test(glob))
  const entries = []
  for (const line of header.slice(at + 1)) {
    const entry = /^\s*-\s+(.+)$/.exec(line)?.[1]
    if (entry === undefined) break
    entries.push(scalarOf(valueOf(entry)))
  }
  return entries.filter((entry) => entry !== '')
}

/** A value of the header without its comment, which YAML opens with ` #`. */
const valueOf = (text: string): string => text.replace(/(?:^|\s+)#.*$/, '').trim()

/** A plain value as it stands, and a quoted one without its quotes, or `''` where those do not read. */
function scalarOf(text: string): string {
  if (text.startsWith("'") && text.endsWith("'") && text.length > 1) return text.slice(1, -1).replaceAll("''", "'")
  if (!text.startsWith('"')) return text
  const [glob = ''] = asGlobs(`[${text}]`)
  return glob
}

/** The strings of a list in JSON, or none where the text is no such list. */
function asGlobs(json: string): readonly string[] {
  try {
    const value: unknown = JSON.parse(json)
    return Array.isArray(value) && value.every((one) => typeof one === 'string') ? value : []
  } catch {
    return []
  }
}
