// Holds the headers of the three agent definitions, and that each job has its page. Claude Code says nothing where a header
// lacks a field, and the agent then runs on the session's model or with tools it must not have.

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { jobs } from '../mod/core/jobs.ts'
import { readHeader } from './header.ts'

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
  test(`${name} names itself, its model, its effort and a description of one line`, () => {
    const header = readHeader(readDefinition(name))
    assert.equal(header.get('name'), name)
    assert.equal(header.get('model'), 'opus')
    assert.equal(header.get('effort'), 'high')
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

test('each job of a planned work has its page, and only the page for a large work, which is no job, stands beside them', () => {
  // An order names the page without a look.
  assert.deepEqual(readdirSync(new URL('../jobs/', import.meta.url)).sort(), [...jobs.filter((job) => !['check', 'measure', 'research'].includes(job)), 'review-large'].map((page) => `${page}.md`).sort())
})

test('the writer inherits every tool but Agent', () => {
  const header = readHeader(readDefinition('writer'))
  assert.equal(header.get('disallowedTools'), 'Agent')
  assert.equal(header.get('tools'), undefined)
})

// The two lists below hold no `ToolSearch`: a list without it carries the schema of each tool it names, which saves the
// agent one request before its first call of `report`.

test('the runner has its thirteen tools, and no Agent and no connected tool', () => {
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
    'mcp__orchestra__render',
  ])
})

test('the reviewer has its five tools, none of which runs or writes', () => {
  const tools = readHeader(readDefinition('reviewer')).get('tools')?.split(', ')
  assert.deepEqual(tools, ['Read', 'Grep', 'Glob', 'WebFetch', 'mcp__orchestra__report'])
})
