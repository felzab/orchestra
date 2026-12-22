// How a call of Claude Code's own tools is read, alike before it runs and where its verdict is asked.
import { expect, test } from 'claude-code/testing'
import { fileCallOf, globCallOf, shellCallOf } from '../mod/core/tool-calls.ts'

test('a call of a tool for files gives its path and whether it changes the file', () => {
  for (const [tool, input, isWrite] of [
    ['Read', { file_path: '/shop/a.txt' }, false],
    ['Grep', { pattern: 'till', path: '/shop/a.txt' }, false],
    ['Edit', { file_path: '/shop/a.txt' }, true],
    ['Write', { file_path: '/shop/a.txt' }, true],
    ['NotebookEdit', { notebook_path: '/shop/a.txt' }, true],
  ] as const) {
    expect(fileCallOf(tool, input, 'a1')).toEqual({ tool, path: '/shop/a.txt', isWrite, agentId: 'a1' })
  }
  expect(fileCallOf('Read', { file_path: 'a.txt' })?.agentId).toBeNull()
})

test('any other tool, and a call that names no path, is no call on a file', () => {
  for (const [tool, input] of [
    ['Glob', { path: '/shop' }],
    ['toString', { file_path: '/shop/a.txt' }],
    ['Grep', { pattern: 'till' }],
    ['Read', { file_path: 1 }],
    ['Read', null],
  ] as const) {
    expect([tool, fileCallOf(tool, input)]).toEqual([tool, null])
  }
})

test('a Glob reads the folder it names, unless its pattern can leave it', () => {
  const inside = { pattern: '**/*.md', path: '/shop' }
  expect(globCallOf('Glob', inside, 'a1')).toEqual({ tool: 'Glob', path: '/shop', isWrite: false, agentId: 'a1' })
  for (const [tool, input] of [
    ['Glob', { ...inside, pattern: '../*' }],
    ['Glob', { ...inside, pattern: '/till/*' }],
    ['Glob', { pattern: '**/*.md' }],
    ['Grep', inside],
  ] as const) {
    expect([tool, input, globCallOf(tool, input)]).toEqual([tool, input, null])
  }
})

test('a call of a shell gives its command, and any other tool or a call without one is none', () => {
  const call = { command: 'git status', isReadOnly: false, leavesSandbox: false, agentId: null }
  expect(shellCallOf('Bash', { command: 'git status' })).toEqual({ tool: 'Bash', ...call })
  expect(shellCallOf('PowerShell', { command: 'git status' })).toEqual({ tool: 'PowerShell', ...call })
  expect(shellCallOf('Bash', { command: 'git status' }, 'a1', true)).toMatchObject({ agentId: 'a1', isReadOnly: true })
  expect([shellCallOf('Monitor', { command: 'git status' }), shellCallOf('Bash', {})]).toEqual([null, null])
})
