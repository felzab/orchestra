// Holds the headers of the three agent definitions. Claude Code says nothing where a header lacks a field, and the
// agent then runs on the session's model or with tools it must not have.
//
// Run from the repository's root, with Node 22.18 or later: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const folder = new URL('../agents/', import.meta.url)
const names = ['reviewer', 'runner', 'writer']

const readDefinition = (name: string) => readFileSync(new URL(`${name}.md`, folder), 'utf8').replaceAll('\r\n', '\n')

/** The header's fields as written. A value that runs over several lines reads as empty or cut, and fails its test. */
const readHeader = (name: string): Partial<Record<string, string>> => {
  const header = /^---\n(.*?)\n---\n/s.exec(readDefinition(name))?.[1] ?? ''
  const fields = header.matchAll(/^(\w+):[ \t]*(.*)$/gm)
  return Object.fromEntries([...fields].map(([, key = '', value = '']): [string, string] => [key, value]))
}

test('the three definitions stand in agents/ and no other file', () => {
  // Claude Code loads a definition from a subfolder too.
  assert.deepEqual(
    readdirSync(folder, { recursive: true }).sort(),
    names.map((name) => `${name}.md`),
  )
})

for (const name of names) {
  test(`${name} names itself, its model, its effort and a description of one line`, () => {
    const header = readHeader(name)
    assert.equal(header.name, name)
    assert.equal(header.model, 'opus')
    assert.equal(header.effort, 'high')
    assert.match(header.description ?? '', /^[A-Z].*\.$/)
  })

  test(`${name} preloads no skill, sets no window and no isolation`, () => {
    // `isolation` would refuse the agent in every folder without git.
    const keys = Object.keys(readHeader(name))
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
  const header = readHeader('writer')
  assert.equal(header.disallowedTools, 'Agent')
  assert.equal(header.tools, undefined)
})

test('the runner has a list of tools without Agent and ToolSearch', () => {
  // Without a list it would inherit both, and the person's connected tools.
  const { tools } = readHeader('runner')
  assert.ok(tools)
  assert.doesNotMatch(tools, /\b(Agent|ToolSearch)\b/)
})

test('the reviewer has its five tools, none of which runs or writes', () => {
  const tools = readHeader('reviewer').tools?.split(', ')
  assert.deepEqual(tools, ['Read', 'Grep', 'Glob', 'WebFetch', 'mcp__orchestra__report'])
})
