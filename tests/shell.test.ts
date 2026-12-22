// A shell command taken apart.
import { expect, test } from 'claude-code/testing'
import { readShell, type ShellCommand } from '../mod/core/shell.ts'

test('no command is taken apart yet, so each counts as unknown', () => {
  const unknown: ShellCommand = {
    parts: [],
    heredocs: [],
    variables: {},
    hasQuotedBacktick: false,
    faults: ['git status'],
  }
  expect(readShell('git status', 'Bash', '/shop')).toEqual(unknown)
})
