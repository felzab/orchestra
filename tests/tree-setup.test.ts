// The set-up of a tree by the project's command, and what is kept of it.
import type { ProcessSpawnRequest } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { mayRun } from '../mod/io/command-approval.ts'
import { makeScope } from '../mod/io/scope.ts'
import { keepSetUp, setUpNote, setUpTree } from '../mod/io/tree-setup.ts'
import { agentFiles, data, faultsIn, held, makeCaller, me, run, worked } from './caller.ts'
import { standIn } from './engine.ts'

const command = 'pnpm install'
const tree = { agentId: 'a7', path: `/Läden & mehr/.claude/worktrees/agent-a7`, branch: 'worktree-agent-a7', commit: null }
const project = { '/shop/.claude/orchestra/config.json': JSON.stringify({ 'tree.setup': command }) }
const folderIn = (session: string): string => `/home/ada/.cache/orchestra/shop/${session}/scratch/agent-a7`
const folder = folderIn('shop-1')
const ended = (exitCode: number | null, tail = '') => ({ kind: 'ran', exitCode, seconds: 1, tail }) as const

/** A live session, and a fresh tree of the agent `a7` in a project whose path holds a space and an umlaut. */
async function treeOf(given: Readonly<Record<string, string>> = {}, answers: readonly string[] = []) {
  const caller = makeCaller({ files: { ...worked(me).files, ...given }, answers })
  const { $ } = caller
  const scope = await makeScope($, run)
  return { ...caller, scope, keep: (ran: Parameters<typeof keepSetUp>[3]) => keepSetUp($, scope, { tree, folder, command }, ran) }
}

test('a project without a command sets up nothing and leaves no file', async () => {
  const { $, scope, files } = await treeOf()
  await setUpTree($, scope, tree)
  expect([...files.keys()].filter((path) => path.startsWith(folder))).toEqual([])
})

test('a command the person has not said yes to does not run, asks nobody, and is named in the folder of the session the agent belongs to', async () => {
  const earlier = agentFiles('a7', 'CHECK')
  const index = Object.entries(earlier).find(([path]) => path.includes('/started/')) ?? ['', '']
  for (const [session, files] of [
    // While the tree of a new agent is made, no entry names it.
    ['shop-1', project],
    ['shop-0', { ...project, [index[0]]: index[1].replace('"session":"shop-1"', '"session":"shop-0"') }],
  ] as const) {
    const one = await treeOf(files)
    await setUpTree(one.$, one.scope, tree)
    expect(one.files.get(`${folderIn(session)}/set-up.txt`)).toContain(
      `${command}\nWhat became of it: it did not run, since the person has not said yes to it.`,
    )
    expect(one.asked).toEqual([])
  }
})

test('an allowed command runs in the tree, and is stopped once its ten minutes are over', async () => {
  const one = await treeOf(project, ['Run it'])
  expect(await mayRun(one.$, one.scope, command)).toBe('allowed')
  const started: ProcessSpawnRequest[] = []
  let hasEnded = false
  let begin: () => void = () => undefined
  const hasBegun = new Promise<void>((resolve) => {
    begin = resolve
  })
  const spawn = (request: ProcessSpawnRequest) => {
    started.push(request)
    begin()
    // The one that prints what the stopped command had printed.
    if (hasEnded) return { next: () => Promise.resolve({ done: true, value: { code: 0, signal: null } }) }
    let end: () => void = () => undefined
    const over = new Promise((resolve) => {
      end = () => {
        hasEnded = true
        resolve({ done: true, value: undefined })
      }
    })
    const stop = () => {
      end()
      return over
    }
    return { next: () => over, return: stop }
  }
  const $ = standIn(one.$, { process: { spawn }, settings: { read: () => Promise.resolve(undefined) } })
  const running = setUpTree($, one.scope, tree)
  await hasBegun
  await $.clock.sleep(10 * 60_000 - 1)
  expect(hasEnded).toBe(false)
  await $.clock.sleep(1)
  await running
  expect(one.files.get(`${folder}/set-up.txt`)).toContain('it was stopped after ten minutes')
  expect(started[0]?.argv.at(-1)).toBe(command)
  expect(started.map(({ cwd }) => cwd)).toEqual([tree.path, tree.path])
})

test('where nothing can tell which session is live, no set-up is passed over in silence', async () => {
  for (const path of [held, `${data}/shop/work.json`]) {
    const one = await treeOf(project)
    one.state.set('heldWork', 'shop')
    one.files.set(path, '{')
    await expect(setUpTree(one.$, one.scope, tree)).rejects.toThrow('read the work this conversation holds')
  }
})

test('the agent reads the command, how it ended and the last lines it printed, however it ended', async () => {
  const head = `The command that sets up this copy of the project: ${command}\nWhat became of it: `
  for (const [ran, text] of [
    [ended(0, 'one\r\ntwo'), 'it ended with exit code 0.\n\nIts last lines:\none\ntwo\n'],
    [ended(1), 'it ended with exit code 1.\n'],
    [ended(null, 'half'), 'it was stopped after ten minutes, before it was done.\n\nIts last lines:\nhalf\n'],
  ] as const) {
    const one = await treeOf()
    await one.keep(ran)
    expect(one.files.get(`${folder}/set-up.txt`)).toBe(head + text)
    expect(faultsIn(one)).toEqual([])
  }
  // A file that another program holds is a fault of its own.
  const shut = await treeOf()
  shut.holdFile(`${folder}/set-up.txt`, 'EPERM', Infinity)
  await expect(shut.keep(ended(0))).rejects.toThrow("keep what the set-up of an agent's tree printed")
})

test('the reply names the agent, the command and how it ended, once, and says nothing of a set-up that went well', async () => {
  const one = await treeOf()
  const note = (agentId = 'a7') => setUpNote(one.$, agentId)
  // An agent without a tree is asked about too.
  expect(await note('a9')).toBe(null)
  for (const [ran, words] of [
    [ended(1), 'it ended with exit code 1'],
    [ended(null), 'it was stopped after ten minutes, before it was done'],
    [{ kind: 'notRun', why: 'unasked' }, 'it did not run, since the person has not said yes to it'],
    [{ kind: 'notRun', why: 'barred' }, "it did not run, since a permission rule of the person's keeps Claude from running it"],
    [
      { kind: 'notRun', why: 'refused' },
      'it did not run, since the person said no to it; the next conversation, or a changed command, asks again',
    ],
  ] as const) {
    await one.keep(ran)
    expect(await note()).toBe(
      `The agent's copy of the project was not set up as it should be by the command "${command}": ${words}. ` +
        `The agent has started all the same, and ${folder}/set-up.txt holds what is known of it.`,
    )
    expect(await note()).toBe(null)
  }
  // Its spawn names it once the tree stands.
  await one.keep(ended(1))
  for (const [path, text] of Object.entries(agentFiles('a7', 'CHECK'))) one.files.set(path, text)
  expect(await note()).toStartWith("The agent CHECK's copy of the project was not set up")
  await one.keep(ended(0))
  expect(await note()).toBe(null)
})
