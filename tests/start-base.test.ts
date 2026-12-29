// What `begin` says of the branch a new work begins at.
import type { ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { startBaseTexts } from '../mod/text/start-base.ts'
import { at, callOf, data, inProject, makeCaller, run, sessionRecord, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

type Git = (...args: readonly string[]) => string

interface Case {
  /** What happens in the project once its first commit is pushed. */
  readonly after?: (git: Git, files: Map<string, string>) => void
  /** Whether the work `shop` is open here, which `begin` goes on with. */
  readonly isOpen?: true
  readonly folder?: string
  readonly remotes?: readonly string[]
  /** What a fetch from the remote prints as it fails, or `null` where it does not come back. */
  readonly fetchFails?: string | null
}

/** The project `/shop` on `main`, whose first commit the remotes have. */
function makeShop({ after, isOpen, folder = '/shop', remotes = ['origin'], fetchFails }: Case) {
  const engine = inProject(makeCaller({ root: folder, files: { '/shop/b.txt': 'one\n' } }))
  const { files, made } = engine
  const git: Git = (...args) => {
    const { exitCode, stdout, stderr } = made.run('/shop', args)
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
    return stdout.trim()
  }
  for (const remote of remotes) {
    git('remote', 'add', remote, `../${remote}.git`)
    git('push', remote, 'main')
  }
  after?.(git, files)
  if (isOpen) files.set(`${data}/shop/work.json`, JSON.stringify(workRecord()))
  const fetches: { readonly words: string; readonly init: ProcessRunInit | undefined }[] = []
  const $ = standIn(engine.$, {
    process: {
      run: (argv: string[], init?: ProcessRunInit) => {
        if (argv.includes('fetch') && !argv.includes('.')) {
          fetches.push({ words: argv.slice(1).join(' '), init })
          if (fetchFails === null) return Promise.reject(new Error('$.process.run(git) aborted: still running after 60000'))
          if (fetchFails !== undefined) return Promise.resolve({ exitCode: 128, stdout: '', stderr: fetchFails })
        }
        return engine.$.process.run(argv, init)
      },
    },
  })
  const begin = (input: JsonObject = {}) => answerCall($, makeRegistry($), callOf('begin', 'coordinator', input), run)
  return { files, made, git, begin, fetches }
}

/** One more commit on the branch that is checked out. */
function commit(git: Git, files: Map<string, string>, text: string): void {
  files.set('/shop/a.txt', text)
  git('add', '-A')
  git('commit', '-m', text)
}

/** Two commits come to `main` on the remote, and nothing here knows of them. */
function behind(git: Git, files: Map<string, string>, remote = 'origin'): void {
  for (const text of ['two\n', 'three\n']) commit(git, files, text)
  git('push', remote, 'main')
  git('update-ref', '-d', `refs/remotes/${remote}/main`, 'main')
  git('switch', '--detach', 'main~2')
  git('branch', '-D', 'main')
  git('switch', '-c', 'main')
}

const setUp = {
  kind: 'git',
  target: '/shop/.git',
  value: null,
  work: 'shop',
  at,
  takenBack: null,
}

test('begin fetches the base of a new work, moves nothing, and says what stands between it and the server', async () => {
  const cases: readonly (readonly [string, Case, /** The words of the answer, `null` where it says nothing. */ string | RegExp | null])[] = [
    ['level', {}, null],
    ['behind', { after: behind }, 'ask nothing about it: call open with "base" at "main", so that the work begins on the newest state'],
    [
      'a commit of its own',
      {
        after: (git, files) => {
          behind(git, files)
          commit(git, files, 'mine\n')
        },
      },
      'and has 1 commit that the server lacks. Git can only join them by a merge',
    ],
    [
      'ahead',
      {
        after: (git, files) => {
          commit(git, files, 'mine\n')
        },
      },
      null,
    ],
    [
      'in a folder orchestra set up',
      {
        after: (git, files) => {
          behind(git, files)
          files.set(`${data}/written/0001.json`, JSON.stringify(setUp))
        },
      },
      '"Your work goes on in the Git branch main itself.',
    ],
    [
      'a linked worktree',
      {
        after: (git, files) => {
          behind(git, files)
          git('worktree', 'add', '-b', 'till', '/till')
        },
        folder: '/till',
      },
      'This folder has a Git branch of its own, so it was left alone.',
    ],
    ['the only remote under another name', { remotes: ['hub'], after: (git, files) => { behind(git, files, 'hub') } }, 'is 2 commits behind hub/main'],
    ['out of reach', { fetchFails: 'fatal: no such host\n' }, /no such host$/],
    [
      'out of reach and behind what was fetched before',
      {
        fetchFails: 'fatal: no such host\n',
        after: (git, files) => {
          behind(git, files)
          git('fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main')
        },
      },
      'call open with "base" at "main", which leaves that branch as it is',
    ],
    ['the fetch does not come back', { fetchFails: null }, 'did not answer within a minute'],
    [
      'a base nobody has pushed',
      { after: (git) => git('push', 'origin', '--delete', 'main') },
      null,
    ],
    ['a base that the server had and has no more', { fetchFails: "fatal: couldn't find remote ref refs/heads/main\n" }, "couldn't find remote ref"],
    [
      "in a fork, a base of the other project's",
      {
        remotes: ['origin', 'upstream'],
        after: (git, files) => {
          behind(git, files, 'upstream')
          git('fetch', '--no-tags', 'upstream', '+refs/heads/main:refs/remotes/upstream/main')
          files.set('/shop/.claude/orchestra/config.json', JSON.stringify({ base: 'upstream/main' }))
        },
      },
      null,
    ],
  ]
  for (const [name, given, said] of cases) {
    const shop = makeShop(given)
    const tip = shop.made.commitOf('refs/heads/main')
    const { text } = await shop.begin()
    const remote = given.remotes?.at(-1) ?? 'origin'
    expect([name, shop.fetches.map(({ words }) => words)]).toEqual([
      name,
      [`-c fetch.recurseSubmodules=false fetch --no-tags ${remote} +refs/heads/main:refs/remotes/${remote}/main`],
    ])
    expect([name, shop.made.commitOf('refs/heads/main')]).toEqual([name, tip])
    expect([name, /origin|upstream|hub/.test(text)]).toEqual([name, said !== null])
    expect(text).toMatch(said ?? '')
  }
  // Nobody is there to type a password, and a fetch has longer than a question to the remote.
  const { begin, fetches } = makeShop({})
  await begin()
  expect(fetches[0]?.init).toMatchObject({ timeoutMs: 60_000, env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'false' } })
})

test("begin names the person's branch as the one to begin at where it holds commits that the base lacks, and no other", async () => {
  const stands = startBaseTexts.beginsThere({ branch: 'side', main: 'main' })
  const onSide = (git: Git, files: Map<string, string>): void => {
    git('switch', '-c', 'side')
    commit(git, files, 'mine\n')
  }
  const works = (change: object, end: object | null = null) => (git: Git, files: Map<string, string>) => {
    onSide(git, files)
    const work = workRecord({ name: 'till', end: end as null, sessions: [sessionRecord({ name: 'till-1', branch: 'side', base: 'main', ...change })] })
    files.set(`${data}/till/work.json`, JSON.stringify(work))
  }
  const over = { at, how: 'done' }
  const cases: readonly (readonly [string, Case, boolean])[] = [
    ['with commits of its own', { after: onSide }, true],
    ['without a remote', { after: onSide, remotes: [] }, true],
    ['holding nothing', { after: (git) => git('switch', '-c', 'side') }, false],
    ['the base itself', {}, false],
    ['the one of a folder orchestra set up', { after: (git, files) => { onSide(git, files); files.set(`${data}/written/0001.json`, JSON.stringify(setUp)) } }, false],
    ['of an unfinished work', { after: works({ isBranchOurs: false }) }, false],
    ['that open made for a work that ended', { after: works({ isBranchOurs: true, end: at }, over) }, false],
    ['of a work that ended, by the name Claude gave it', { after: works({ isBranchOurs: false, end: at }, over) }, true],
  ]
  for (const [name, given, isNamed] of cases) {
    const { text } = await makeShop(given).begin({ new: true })
    expect([name, text.includes(stands), text.includes('Only where the work is to begin at')]).toEqual([name, isNamed, false])
  }

  // That the base is behind the server's matters only to a work that begins there.
  const both = makeShop({ after: (git, files) => { behind(git, files); onSide(git, files) } })
  const { text } = await both.begin({ new: true })
  const [, level = ''] = text.split(`${stands}\n\n${startBaseTexts.instead('main', '')}`)
  expect(level).toStartWith('The Git branch main on this computer is 2 commits behind origin/main.')
})

test('begin asks no remote where there is none, and none for a work that goes on', async () => {
  for (const given of [{ remotes: [] }, { isOpen: true, after: behind }] as const) {
    const shop = makeShop(given)
    expect((await shop.begin()).exitCode).toBe(0)
    expect(shop.fetches).toEqual([])
  }
})
