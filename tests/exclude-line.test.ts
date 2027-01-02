// The line in the repository's info/exclude.
import { expect, test } from 'claude-code/testing'
import { copiesFolder } from '../mod/core/agent-tree.ts'
import { excludeCopies } from '../mod/io/exclude-line.ts'
import { storeTexts } from '../mod/text/store.ts'
import { inProject, makeCaller } from './caller.ts'

const file = '/shop/.git/info/exclude'

/** The project with git and a linked worktree, with this text in its exclude file, or none. */
function project(text: string | null) {
  const engine = inProject(makeCaller())
  engine.made.run('/shop', ['worktree', 'add', '-b', 'feat', '/trees/feat'])
  if (text === null) engine.files.delete(file)
  else engine.files.set(file, text)
  return engine
}

test('the line is added on a line of its own in the main repository, in its place, and every other byte stays', async () => {
  for (const [text, after] of [
    [null, `${copiesFolder}\n`],
    ['# mine\r\n*.log', `# mine\r\n*.log\n${copiesFolder}\n`],
    ['*.log\n', `*.log\n${copiesFolder}\n`],
  ] as const) {
    for (const folder of ['/shop', '/trees/feat']) {
      const { $, files, steps } = project(text)
      await excludeCopies($, folder)
      // A rename would leave the file to its owner alone.
      expect([files.get(file), steps]).toEqual([after, [`write ${file}`]])
    }
  }
})

test('a line that is there already is not written again, and without git there is no such file', async () => {
  const { $, steps } = project(`*.log\r\n${copiesFolder}\r\n`)
  await excludeCopies($, '/shop')
  const bare = makeCaller()
  await excludeCopies(bare.$, '/shop')
  expect([steps, bare.steps]).toEqual([[], []])
})

test('a file that is not saved as UTF-8 is left as it is, since its letters would be lost', async () => {
  const { $, steps } = project('# B\uFFFDro\n')
  await expect(excludeCopies($, '/shop')).rejects.toThrow(storeTexts.notUtf8)
  expect(steps).toEqual([])
})
