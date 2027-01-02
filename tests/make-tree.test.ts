// The copy of the project that an agent works in: at which commit, and with which files.
import { expect, test } from 'claude-code/testing'
import { bringCopy, makeCopy } from '../mod/io/make-tree.ts'
import { faultsIn, inProject, makeCaller } from './caller.ts'
import { standIn } from './engine.ts'

const copy = '/shop/.claude/worktrees/agent-a1'

function commit({ files, made }: Pick<ReturnType<typeof inProject>, 'made'> & { readonly files: Map<string, string> }, text: string) {
  files.set('/shop/a.txt', text)
  made.run('/shop', ['commit', '-am', text])
  return made.commitOf('main')
}

test('a copy begins at the last commit, one that stands is given as it is, and one asked again is brought to the new commit', async () => {
  const project = inProject(makeCaller())
  const { $, files, made } = project
  const first = commit(project, 'one')
  expect(await makeCopy($, '/shop', 'a1')).toEqual({ path: copy, branch: 'worktree-agent-a1', commit: first })
  files.set(`${copy}/a.txt`, 'tried')
  const second = commit(project, 'two')
  expect(await makeCopy($, '/shop', 'a1')).toMatchObject({ commit: first })
  expect(files.get(`${copy}/a.txt`)).toBe('tried')
  expect(await bringCopy($, '/shop', 'a1')).toMatchObject({ path: copy, commit: second })
  expect(files.get(`${copy}/a.txt`)).toBe('two')
  // As behind the end of a work, after which a later wish has the same agent look once more.
  made.run('/shop', ['worktree', 'remove', '--force', copy])
  made.run('/shop', ['branch', '-D', 'worktree-agent-a1'])
  const third = commit(project, 'three')
  expect(await bringCopy($, '/shop', 'a1')).toMatchObject({ path: copy, commit: third })
  expect(files.get(`${copy}/a.txt`)).toBe('three')
})

test('it gets the ignored files that .worktreeinclude names, and one that cannot be copied costs neither the others nor the copy', async () => {
  const project = inProject(makeCaller({ platform: 'windows', env: { USERPROFILE: '/home/ada' }, files: { '/shop/.worktreeinclude': '.env\n*.txt\n' } }))
  const { run } = project.$.process
  const copied: string[] = []
  const $ = standIn(project.$, {
    process: {
      run: (argv: readonly string[], init: { readonly stdin?: string }) => {
        const command = argv.join(' ')
        // The real Git lists what the file names, also what no rule of the project ignores, and says which of it is ignored.
        if (command.includes('ls-files --others')) return Promise.resolve({ exitCode: 0, stdout: '.env\0held.env\0loose.txt\0inner/\0', stderr: '' })
        if (command.includes('check-ignore -z')) {
          expect(init.stdin).toBe('.env\0held.env\0loose.txt\0')
          return Promise.resolve({ exitCode: 0, stdout: 'held.env\0.env\0', stderr: '' })
        }
        return run(argv, init)
      },
    },
    fs: {
      copy: (from: string, to: string) => {
        if (from.includes('held')) return Promise.reject(new Error(`$.fs.copy(${from}) failed: EBUSY`))
        copied.push(`${from} ${to}`)
        return Promise.resolve()
      },
    },
  })
  expect(await makeCopy($, '/shop', 'a1')).toMatchObject({ path: copy })
  expect([copied, faultsIn(project).length]).toEqual([[`/shop/.env ${copy}/.env`], 1])
})
