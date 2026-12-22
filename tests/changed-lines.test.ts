// How many lines were changed.
import { expect, test } from 'claude-code/testing'
import { countLines } from '../mod/core/changed-lines.ts'
import { makeGit } from './git.ts'

test('the lines changed since a commit are counted, those of new files too, and none of a binary file', () => {
  const lines = (count: number): string => 'line\n'.repeat(count)
  for (const [name, committed, uncommitted, expected] of [
    ['one line changed, and a new file', {}, { 'a.txt': 'other\ntwo\n', 'new.txt': lines(400) }, 402],
    ['a commit made since, and a change after it', { 'a.txt': 'other\ntwo\n' }, { 'a.txt': 'other\ntwo\nmore\n' }, 3],
    ['binary files, one of them new', {}, { 'b.bin': '\0\n\n', 'new.bin': 'P\0\n\n' }, 0],
    ['a last line without an end, and an empty file', {}, { 'new.txt': 'one\ntwo', 'empty.txt': '' }, 2],
    ['a file renamed', { 'a.txt': null, 'c.txt': 'one\ntwo\n' }, {}, 0],
  ] as readonly (readonly [
    string,
    Readonly<Record<string, string | null>>,
    Readonly<Record<string, string>>,
    number,
  ])[]) {
    const files = new Map([
      ['/shop/a.txt', 'one\ntwo\n'],
      ['/shop/b.bin', '\0\n'],
    ])
    const git = makeGit(files)
    const call = (...args: readonly string[]): string => git.run('/shop', args).stdout
    const put = (changes: Readonly<Record<string, string | null>>): void => {
      for (const [path, text] of Object.entries(changes)) {
        if (text === null) files.delete(`/shop/${path}`)
        else files.set(`/shop/${path}`, text)
      }
    }
    call('init', '-b', 'main')
    call('add', '-A')
    call('commit', '-m', 'first')
    const beganAt = git.commitOf('main') ?? ''
    put(committed)
    call('add', '-A')
    call('commit', '-m', 'since')
    put(uncommitted)
    const listed = call('ls-files', '--others', '--exclude-standard').split('\n').slice(0, -1)
    const texts = listed.map((path) => files.get(`/shop/${path}`) ?? '')
    expect([name, countLines(call('diff', '--numstat', beganAt), texts)]).toEqual([name, expected])
  }
})
