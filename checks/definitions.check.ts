// Holds the headers of the three agent definitions. Claude Code says nothing where a header lacks a field, and the
// agent then runs on the session's model or with tools it must not have.

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { readHeader } from './header.ts'

/**
 * What this check calls of the mod. It is imported by its address, so that the type check of `checks/`, which holds
 * Node's types, does not read the mod's, which declare some of the same names (tsconfig.node.json).
 */
interface Mod {
  readonly makeRegistry: ($: object) => { readonly operations: readonly object[] }
  readonly hasTool: (operation: object) => boolean
  readonly toolOf: (operation: string) => string
}

const load = async (path: string): Promise<Partial<Mod>> =>
  (await import(new URL(path, import.meta.url).href)) as Partial<Mod>
const mod = { ...(await load('../mod/ops/registry.ts')), ...(await load('../mod/ops/sections.ts')) } as Mod

const folder = new URL('../agents/', import.meta.url)
const names = ['reviewer', 'runner', 'writer']

const readDefinition = (name: string) => readFileSync(new URL(`${name}.md`, folder), 'utf8')

test('the three definitions stand in agents/ and no other file', () => {
  // Claude Code loads a definition from a subfolder too.
  assert.deepEqual(
    readdirSync(folder, { recursive: true }).sort(),
    names.map((name) => `${name}.md`),
  )
})

for (const name of names) {
  test(`${name} names itself, its model, its effort, its turns and a description of one line`, () => {
    const header = readHeader(readDefinition(name))
    assert.equal(header.get('name'), name)
    assert.equal(header.get('model'), 'opus')
    assert.equal(header.get('effort'), 'high')
    // While the person is away nothing else ends an agent that runs on, since the usage stop holds new dispatches alone.
    assert.equal(header.get('maxTurns'), '1000')
    assert.match(header.get('description') ?? '', /^[A-Z].*\.$/)
  })

  test(`${name} preloads no skill, sets no window and no isolation`, () => {
    // `isolation` would refuse the agent in every folder without git.
    const keys = [...readHeader(readDefinition(name)).keys()]
    assert.deepEqual(
      keys.filter((key) => ['skills', 'autoCompactWindow', 'isolation'].includes(key)),
      [],
    )
  })

  test(`${name} names no page, since the pages go by job`, () => {
    assert.doesNotMatch(readDefinition(name), /\bguide\/|\b[\w-]+\.md\b/)
  })
}

test('the writer inherits every tool but Agent', () => {
  const header = readHeader(readDefinition('writer'))
  assert.equal(header.get('disallowedTools'), 'Agent')
  assert.equal(header.get('tools'), undefined)
})

// The two lists below hold no `ToolSearch`: a list without it carries the schema of each tool it names, which saves the
// agent one request before its first call of `report`.

test('the runner has its twelve tools, and no Agent and no connected tool', () => {
  // Without a list it would inherit both, and the person's connected tools.
  const tools = readHeader(readDefinition('runner')).get('tools')?.split(', ')
  assert.deepEqual(tools, [
    'Bash',
    'PowerShell',
    'Read',
    'Grep',
    'Glob',
    'Edit',
    'Write',
    'NotebookEdit',
    'WebFetch',
    'WebSearch',
    'SendMessage',
    'mcp__orchestra__report',
  ])
})

test('each tool of a server that a definition names is one orchestra registers', () => {
  // A name orchestra does not register gives the agent no tool of that name. Building the list reads nothing through `$`.
  const registered = mod
    .makeRegistry({})
    .operations.filter(mod.hasTool)
    .map((operation) => mod.toolOf((operation as { readonly name: string }).name))
  const unknown = names.flatMap((name) => {
    const header = readHeader(readDefinition(name))
    const tools = ['tools', 'disallowedTools'].flatMap((key) => header.get(key)?.split(', ') ?? [])
    const servers = tools.filter((tool) => tool.startsWith('mcp__') && !registered.includes(tool))
    return servers.map((tool) => `${name} names ${tool}`)
  })
  assert.deepEqual(unknown, [])
})

test('the reviewer has its five tools, none of which runs or writes', () => {
  const tools = readHeader(readDefinition('reviewer')).get('tools')?.split(', ')
  assert.deepEqual(tools, ['Read', 'Grep', 'Glob', 'WebFetch', 'mcp__orchestra__report'])
})
