// Reads the header of a command page or of an agent's definition. Claude Code's validation passes one that is no valid
// YAML, and the page or the agent then loads without the fields it gives.

import assert from 'node:assert/strict'

/**
 * The header's entries. Node reads no YAML, so this takes one form of it, a plain value on the line of its key, and
 * throws on any other: what it refuses may be YAML, and what it takes is.
 */
export function readHeader(page: string): Map<string, string> {
  const header = /^---\n(.*?)\n---\n/s.exec(page.replaceAll('\r\n', '\n'))?.[1]
  assert.ok(header !== undefined, 'the page opens with a header between two lines of ---')
  const entries = header.split('\n').map((line): [string, string] => {
    const [, key, value] = /^([a-z][a-zA-Z-]*): ([^\s[\]{}>|*&!%@`'"#,?:-].*)$/.exec(line) ?? []
    assert.ok(key !== undefined && value !== undefined && !/:(\s|$)|\s#|\s$/.test(value), `cannot read: ${line}`)
    return [key, value]
  })
  assert.equal(new Set(entries.map(([key]) => key)).size, entries.length, 'no key stands twice')
  return new Map(entries)
}
