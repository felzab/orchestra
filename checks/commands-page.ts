// Writes docs/commands.md from the headers of the command pages and the registry of the operations. pages.check.ts holds
// the page to it.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { allowedBy } from '../mod/core/json-schema.ts'
import type { Schema } from '../mod/core/types.ts'
import { readHeader } from './header.ts'

const root = join(import.meta.dirname, '..')

// What is read of the program. Both modules are loaded by an address worked out at run time, and their types stand here
// once more, since an import would bring Claude Code's types in, which declare some of the same names as Node's.
interface Operation {
  readonly name: string
  readonly summary: string
  readonly input: Schema
  readonly callers: readonly string[]
  readonly byHand: readonly string[]
}
interface StopWords {
  readonly button: string
  readonly kept: (count: number) => string
  readonly howToGoOn: string
  readonly afterTurn: string
  readonly atOnce: string
}
interface Registry {
  readonly makeRegistry: (engine: unknown) => { readonly operations: readonly Operation[] }
  readonly stopWords: () => StopWords
}

interface WorkTexts {
  readonly noteByHand: string
  readonly statePage: string
}

const load = (path: string): Promise<unknown> => import(new URL(path, import.meta.url).href)
const { makeRegistry, stopWords } = (await load('../mod/ops/registry.ts')) as Registry
const { noteByHand, statePage } = (await load('../mod/text/work.ts')) as WorkTexts

/** Stands in for Claude Code. An operation keeps it for its handler, and none is called here. */
const engine: unknown = new Proxy(() => undefined, { get: () => engine, apply: () => engine })

/** The whole page. */
export function commandsPage(): string {
  const { operations } = makeRegistry(engine)
  const commands = readdirSync(join(root, 'skills')).map((name) => ({
    name,
    description: readHeader(readFileSync(join(root, 'skills', name, 'SKILL.md'), 'utf8')).get('description') ?? '',
  }))
  const { button, kept, howToGoOn, afterTurn, atOnce } = stopWords()
  return `${[
    '<!-- Generated from skills/ and mod/ops/registry.ts by checks/commands-page.ts: change those and never this page. -->',
    '# The commands and the operations',
    'Every command of orchestra you can type, and every operation behind them: what it does, who may call it, what it ' +
      'takes, and how to do the same by hand while a part of orchestra is broken.',
    '## The commands you type',
    table(
      ['Command', 'What it does'],
      commands.map(({ name, description }) => [`\`/orchestra:${name}\``, plain(description)]),
    ),
    '## The stop button and `/orchestra:stop`',
    [button, kept(2), howToGoOn, afterTurn, atOnce].map(plain).join(' '),
    '## The operations',
    'An operation is one thing the program of orchestra does. Claude calls most of them by itself. You can call one too, ' +
      'by its name and its fields:',
    '```text\n/orchestra:do config set=\'{"keepWorkingFilesDays": 30}\'\n```',
    'A field is typed as `name=value`. A value with spaces stands in double quotes, and a list or an object as JSON in ' +
      'single quotes. `/orchestra:do` alone lists the operations, and `/orchestra:do <operation> ?` prints the fields of ' +
      'one. [Calling orchestra from a script](configuration.md#calling-orchestra-from-a-script) says what differs there.',
    'The words below are those Claude works by. In them "the person" is you, "the coordinator" is the Claude you talk to, ' +
      'an agent is a helper it sends out, and "you" is whoever does the step.',
    '"By hand" says how the same is done without the operation, as where it broke or where orchestra ' +
      '[does not load](state.md#where-orchestra-does-not-load). [The page on the files](state.md) describes each file it names.',
    `These are the operations: ${operations.map(({ name }) => `[\`${name}\`](#${name})`).join(', ')}.`,
    ...operations.flatMap(describe),
    '## Writing down what was done by hand',
    plain(noteByHand),
  ].join('\n\n')}\n`
}

function describe({ name, summary, input, callers, byHand }: Operation): string[] {
  const fields = Object.entries(input.properties ?? {}).map(([field, schema]) => [
    `\`${field}\``,
    plain(takenBy(schema)),
    input.required?.includes(field) ? 'yes' : 'no',
    plain(schema.description ?? ''),
  ])
  const steps = byHand.map((step) =>
    plain(step).replace(
      plain(noteByHand),
      (_, at: number) => `[${at === 0 ? 'Write' : 'write'} it down](#writing-down-what-was-done-by-hand).`,
    ),
  )
  return [
    `### ${name}`,
    `${plain(summary)}. Who may call it: ${callersInWords(callers)}.`,
    fields.length === 0 ? 'It takes no fields.' : table(['Field', 'Takes', 'Needed', 'What it is for'], fields),
    ...(steps.length === 1
      ? [`By hand: ${steps.join('')}`]
      : ['By hand:', steps.map((step, index) => `${String(index + 1)}. ${step}`).join('\n')]),
  ]
}

/** What a field takes, and with an object, or a list of them, the names in it. */
function takenBy(schema: Schema): string {
  // With a pattern the description says what the text is, and it stands in the next cell.
  const taken = schema.pattern === undefined ? allowedBy(schema) : 'a text'
  const inside = Object.keys(schema.properties ?? schema.items?.properties ?? {})
  return inside.length === 0 ? taken : `${taken}, with ${inside.map((name) => `\`${name}\``).join(', ')}`
}

/** By `mayCall`: the person may call what the coordinator may, and what is the person's alone no script may. */
function callersInWords(callers: readonly string[]): string {
  if (callers.includes('coordinator')) return callers.includes('agent') ? 'Claude, you and an agent' : 'Claude and you'
  return callers.includes('person') ? 'you alone, and no script' : 'an agent alone'
}

const table = (head: readonly string[], rows: readonly (readonly string[])[]): string =>
  [head, head.map(() => '---'), ...rows]
    .map((cells) => `| ${cells.join(' | ').replaceAll('\n', '<br>')} |`)
    .join('\n')

const pageAddress = new RegExp(`${statePage.replace('state.md', '')}([\\w-]+\\.md)(#[\\w-]+)?`, 'g')

/**
 * A text of the program as Markdown: a sign such as the < of `<branch>` stands as it is, but for what is between
 * backticks, and a link to a page beside this one is one.
 */
const plain = (text: string): string =>
  text
    .split(/(`[^`]*`)/)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(/[\\<*]/g, '\\$&')))
    .join('')
    .replaceAll('|', '\\|')
    .replace(pageAddress, (_, page: string, heading = '') => `[docs/${page}](${page}${String(heading)})`)
