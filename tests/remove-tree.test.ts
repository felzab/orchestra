// How the copies of agents go, without a file of the person's.
import { expect, test } from 'claude-code/testing'
import { makeCopy } from '../mod/io/make-tree.ts'
import { removeCopies } from '../mod/io/remove-tree.ts'
import { copyTexts } from '../mod/text/folder.ts'
import { inProject, makeCaller, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

const copyOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
const workOf = (...ids: readonly string[]) =>
  workRecord({ checks: ids.map((agentId) => ({ agentId, errand: 'all', inPlaceOf: null, looks: [] })) })

/** A project on Windows with the copies of these agents, each with a link to installed packages in it. */
async function project(...ids: readonly string[]) {
  const engine = inProject(
    makeCaller({ platform: 'windows', env: { USERPROFILE: '/home/ada' }, files: { '/packages/one.js': 'mine' } }),
  )
  for (const id of ids) {
    await makeCopy(engine.$, '/shop', id)
    engine.links.set(`${copyOf(id)}/node_modules`, '/packages')
  }
  return { ...engine, stands: (id: string) => engine.files.has(`${copyOf(id)}/a.txt`) }
}

test('every link is taken out before git removes a copy, since git empties the folder it leads to', async () => {
  const engine = await project('a1')
  const { run } = engine.$.process
  let linksThen: readonly string[] = ['not removed']
  const $ = standIn(engine.$, {
    process: {
      run: (argv: readonly string[], init: object) => {
        if (argv.includes('remove')) linksThen = [...engine.links.keys()]
        return run(argv, init)
      },
    },
  })
  expect(await removeCopies($, workOf('a1'))).toEqual([])
  expect([linksThen, engine.stands('a1'), engine.made.commitOf('worktree-agent-a1')]).toEqual([[], false, null])
  expect(engine.files.get('/packages/one.js')).toBe('mine')
})

test('a copy that cannot go is named with why, whole and with its links, and the next one goes', async () => {
  const cases: [string, (engine: Awaited<ReturnType<typeof project>>) => typeof engine.$][] = [
    [
      copyTexts.locked,
      ({ $, made }) => {
        made.run('/shop', ['worktree', 'lock', copyOf('a1')])
        return $
      },
    ],
    [
      copyTexts.runs,
      ({ $, agents }) => {
        agents.push({ id: 'a1', type: 'orchestra:check', status: 'running' })
        return $
      },
    ],
    [
      copyTexts.unlisted,
      ({ $ }) => {
        const { list } = $.fs
        const refuse = (path?: string) => (path === copyOf('a1') ? Promise.reject(new Error('planted')) : list(path))
        return standIn($, { fs: { list: refuse } })
      },
    ],
    [
      'EBUSY',
      ({ $ }) => {
        const { remove } = $.fs
        const refuse = (path: string) =>
          path.startsWith(copyOf('a1')) ? Promise.reject(new Error(`$.fs.remove(${path}) failed: EBUSY`)) : remove(path)
        return standIn($, { fs: { remove: refuse } })
      },
    ],
  ]
  for (const [why, plant] of cases) {
    const engine = await project('a1', 'b2')
    const said = await removeCopies(plant(engine), workOf('a1', 'b2'))
    expect([why, said.length, said[0]?.includes(copyOf('a1')), said[0]?.includes(why)]).toEqual([why, 1, true, true])
    expect([engine.stands('a1'), engine.links.has(`${copyOf('a1')}/node_modules`), engine.stands('b2')]).toEqual([true, true, false])
  }
})

test('a folder that git left half removed is named, and so is the copy of an agent that did not check', async () => {
  const engine = await project('a1', 'c3')
  const { run } = engine.$.process
  const $ = standIn(engine.$, {
    process: {
      run: async (argv: readonly string[], init: object) => {
        if (!argv.includes('remove')) return run(argv, init)
        // The real Git takes a copy off its list before it meets a file that another program holds.
        await run(argv, init)
        return { exitCode: 255, stdout: '', stderr: 'error: failed to delete: Permission denied' }
      },
    },
  })
  const words = 'error: failed to delete: Permission denied'
  expect(await removeCopies($, workOf('a1'))).toEqual([copyTexts.left(copyOf('a1'), words), copyTexts.others([copyOf('c3')])])
  expect([engine.made.commitOf('worktree-agent-a1'), engine.stands('c3')]).toEqual([null, true])
})
