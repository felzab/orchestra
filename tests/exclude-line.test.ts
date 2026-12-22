// The lines in the repository's info/exclude.
import { expect, test } from 'claude-code/testing'
import type { WrittenThing } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { excludeLines } from '../mod/io/exclude-line.ts'
import { listOutside, takeOutside } from '../mod/io/remove-outside.ts'
import { data, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

const line = '.claude/worktrees/'
const file = '/shop/.git/info/exclude'

/** The project with git and a linked worktree, with this text in its exclude file, or none. */
function project(text: string | null, files: Readonly<Record<string, string>> = {}) {
  const given = worked(me)
  const engine = makeCaller({ files: { ...given.files, ...files, ...(text === null ? {} : { [file]: text }) } })
  const git = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '--', 'a.txt'],
    ['commit', '-m', 'one'],
    ['worktree', 'add', '-b', 'feat', '/trees/feat'],
  ]) {
    git.run('/shop', args)
  }
  const { $ } = withGit(engine, git)
  /** Each answer of so many calls at once, from a session in this folder. */
  const excludeFrom = async (root: string, times = 1) => {
    const session = { ...$.session, root: () => Promise.resolve(root) }
    const here = { ...$, session }
    const scope = await makeScope(here, run)
    return Promise.all(Array.from({ length: times }, () => excludeLines(here, scope, [line])))
  }
  const entries = () =>
    [...engine.files].flatMap(([path, one]) =>
      path.startsWith(`${data}/written/`) ? [JSON.parse(one) as WrittenThing] : [],
    )
  return { ...engine, $, excludeFrom, entries }
}

test('the line is noted and then written on a line of its own, and every other byte stays', async () => {
  const noted = {
    kind: 'excludeLine',
    target: file,
    value: line,
    work: 'shop',
    session: 'shop-1',
    takenBack: null,
  }
  // As a call left it that was killed between the note and the line.
  const left = { [`${data}/written/one.json`]: JSON.stringify({ ...noted, at: recorded.createdAt }) }
  for (const [text, files, after] of [
    [null, {}, `${line}\n`],
    ['# mine\r\n*.log', {}, `# mine\r\n*.log\n${line}\n`],
    ['*.log\n', left, `*.log\n${line}\n`],
  ] as const) {
    const one = project(text, files)
    expect(await one.excludeFrom('/shop')).toEqual([{ kind: 'written' }])
    expect(one.files.get(file)).toBe(after)
    expect(one.entries()).toMatchObject([noted])
    // Behind the note, and in its place: a rename would leave the file to its owner alone.
    expect(one.steps.at(-1)).toBe(`write ${file}`)
  }
})

test('the removal takes the line out in the same way, and leaves every other', async () => {
  const { $, excludeFrom, files, steps } = project('# mine\n')
  await excludeFrom('/shop')
  const scope = await makeScope($, run)
  const going = (await listOutside($, scope, null)).filter(({ stays }) => stays === null).map(({ thing }) => thing)
  steps.length = 0
  await takeOutside($, scope, null, going)
  expect([files.get(file), steps[0]]).toEqual(['# mine\n', `write ${file}`])
})

test('a line that is there already is neither written nor noted as made by orchestra', async () => {
  const { excludeFrom, entries, steps } = project(`*.log\r\n${line}\r\n`)
  expect([await excludeFrom('/shop'), entries(), steps]).toEqual([[null], [], []])
})

test('a file that is not saved as UTF-8 is left as it is, since its letters would be lost', async () => {
  const { excludeFrom, entries, steps } = project('# B\uFFFDro\n')
  expect([await excludeFrom('/shop'), entries(), steps]).toMatchObject([[{ kind: 'unreadable' }], [], []])
})

test('a file that another program holds keeps its text, and is named', async () => {
  const { excludeFrom, files, holdFile } = project('# mine\n')
  holdFile(file, 'EBUSY', Infinity)
  expect(await excludeFrom('/shop')).toEqual([{ kind: 'held', path: file }])
  expect(files.get(file)).toBe('# mine\n')
})

test('of three trees at once one writes the line, in the main repository from wherever the session runs', async () => {
  for (const root of ['/shop', '/shop/src', '/trees/feat']) {
    const { excludeFrom, entries, files } = project('', { '/shop/src/till.ts': '' })
    const answers = await excludeFrom(root, 3)
    expect([root, answers, files.get(file), entries().length]).toEqual([
      root,
      [{ kind: 'written' }, null, null],
      `${line}\n`,
      1,
    ])
  }
})
