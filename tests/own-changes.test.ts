// The branch of a session that goes on.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import type { Call, Phase } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { seeToBranch } from '../mod/io/own-changes.ts'
import { folderTexts } from '../mod/text/folder.ts'
import { ownChangesTexts } from '../mod/text/own-changes.ts'
import { sessionCutTexts } from '../mod/text/session-cut.ts'
import { workTexts } from '../mod/text/work.ts'
import { cutAt, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const whose = { work: 'shop', session: 'shop-1', branch: 'shop-1' }
const goes: Phase = { kind: 'goes', said: [] }
const stops = (text: string): Phase => ({ kind: 'stops', text })

/** What `begin` does with the branch of the work `shop`, whose session holds `change`, in this folder. */
async function seeTo(
  $: EngineInterface,
  change: Partial<Session>,
  folder = '/shop',
  kind: Work['kind'] = 'build',
): Promise<Phase> {
  const work: Work = { ...recorded, kind, sessions: recorded.sessions.map((one) => ({ ...one, ...change })) }
  const at = { ...$, session: { ...$.session, root: () => Promise.resolve(folder) } }
  const call: Call = {
    ...(await makeScope(at, run)),
    input: {},
    caller: 'coordinator',
    agentId: null,
    origin: null,
    isTyped: true,
    notes: [],
  }
  return seeToBranch(at, call, work)
}

test("going on checks the session's branch out, or says why it is not, and leaves the person's changes as they are", async () => {
  for (const { name, steps = [], mine, held = false, folder = '/shop', ends, on } of [
    // Git would refuse the very switch to it.
    {
      name: 'it is checked out, with an edit, and a killed step left something open',
      steps: ['switch shop-1', 'cherry-pick main'],
      mine: 'mine',
      ends: goes,
      on: 'shop-1',
    },
    { name: 'another one is', ends: goes, on: 'shop-1' },
    { name: 'none is', steps: ['switch --detach main'], ends: goes, on: 'shop-1' },
    {
      name: 'an edit is in the way',
      mine: 'mine',
      ends: stops(
        sessionCutTexts.notSwitched(
          'shop-1',
          'error: Your local changes to the following files would be overwritten by merge:\n\ta.txt\nAborting',
        ),
      ),
      on: 'main',
    },
    {
      name: 'commits stand on no branch',
      steps: ['switch --detach main', 'commit --allow-empty -m mine'],
      ends: stops(ownChangesTexts.onNoBranch),
      on: '',
    },
    {
      name: 'only the remote still has the branch',
      steps: ['remote add origin https://example.com/shop.git', 'push origin shop-1', 'branch -D shop-1'],
      ends: stops(ownChangesTexts.notThere(whose, 'fatal: invalid reference: shop-1')),
      on: 'main',
    },
    {
      name: 'another program holds a file',
      held: true,
      ends: stops(sessionCutTexts.filesHeld("error: unable to unlink old 'a.txt': Invalid argument")),
      on: 'shop-1',
    },
    {
      name: 'a worktree on another branch',
      steps: ['worktree add -b other /tree'],
      folder: '/tree',
      ends: stops(ownChangesTexts.leftAlone(whose, 'other')),
      on: 'other',
    },
  ] as readonly {
    readonly name: string
    readonly steps?: readonly string[]
    /** What the person wrote into `a.txt` and put into no commit. */
    readonly mine?: string
    readonly held?: boolean
    readonly folder?: string
    readonly ends: Phase
    readonly on: string
  }[]) {
    const { $, files, made } = inProject(makeCaller(worked(me)))
    const call = (words: string, at = '/shop'): string => made.run(at, words.split(' ')).stdout.trim()
    call('switch -c shop-1')
    files.set('/shop/a.txt', 'session')
    call('commit -am session')
    call('switch main')
    for (const step of steps) call(step)
    if (mine !== undefined) files.set('/shop/a.txt', mine)
    if (held) made.held.add('/shop/a.txt')
    expect([name, await seeTo($, cutAt('0a1b2c3'), folder)]).toEqual([name, ends])
    expect([name, call('branch --show-current', folder)]).toEqual([name, on])
    if (mine !== undefined) expect([name, files.get('/shop/a.txt')]).toEqual([name, mine])
  }
})

test('without git that answers going on stops, and git is asked nothing for a session that records no branch or has ended', async () => {
  const refusal = 'fatal: detected dubious ownership in repository'
  const { $ } = makeCaller(worked(me))
  const failing = (stderr: string): EngineInterface =>
    ({
      ...$,
      process: { run: () => Promise.resolve({ exitCode: 128, stdout: '', stderr }) },
    }) as unknown as EngineInterface
  const onBranch = cutAt('0a1b2c3')
  for (const [engine, ends] of [
    [$, stops(`${folderTexts.install.linux}\n${ownChangesTexts.goesOnAlone}`)],
    [failing(refusal), stops(workTexts.gitRefusal(refusal))],
    [
      failing('fatal: not a git repository (or any of the parent directories): .git'),
      stops(ownChangesTexts.noCommits(whose)),
    ],
  ] as const) {
    expect(await seeTo(engine, onBranch)).toEqual(ends)
  }
  for (const change of [{ branch: null }, { ...onBranch, end: recorded.createdAt }]) {
    expect(await seeTo(failing(refusal), change)).toEqual(goes)
  }
})

test('a session that builds and whose set-up never finished stops with the call that finishes it, and one that only reads goes on', async () => {
  const { $ } = makeCaller(worked(me))
  // The last step of `open` writes the commit, so a kill before it leaves none.
  for (const branch of [null, 'shop-1']) {
    expect(await seeTo($, { branch, beganAt: undefined })).toEqual(stops(ownChangesTexts.unfinished('shop', 'shop-1')))
  }
  expect(await seeTo($, { beganAt: undefined }, '/shop', 'research')).toEqual(goes)
})
