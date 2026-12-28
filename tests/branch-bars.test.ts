// What bars a `gate` and a commit of the project's settings.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { barOf } from '../mod/io/branch-bars.ts'
import { workTexts } from '../mod/text/work.ts'
import { cutAt, data, held, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import type { Given } from './engine.ts'
import { makeGit } from './git.ts'

/** The folder `/shop` with git, on the session's branch `shop-1`, one commit behind it on `main`. */
function shop(given: Given = worked(me, cutAt('0a1b2c3'))) {
  const engine = makeCaller(given)
  const git = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
    ['switch', '-c', 'shop-1'],
  ]) {
    git.run('/shop', args)
  }
  return { ...withGit(engine, git), git }
}

/** The text such a call is barred with, or `null` where nothing bars it. */
async function bar($: EngineInterface): Promise<string | null> {
  const phase = await barOf($, await makeScope($, run))
  return phase.kind === 'stops' ? phase.text : null
}

test("the call goes on where the session's branch is checked out, and names both where another or none is", async () => {
  const { $, git } = shop()
  expect(await bar($)).toBe(null)
  git.run('/shop', ['switch', 'main'])
  expect(await bar($)).toMatch(/"main" checked out.* works on "shop-1"/)
  // As in the middle of a rebase.
  git.run('/shop', ['switch', '--detach', 'shop-1'])
  expect(await bar($)).toMatch(/no branch checked out.* branch "shop-1"/)
})

test("where git was cut off while it wrote, nothing begins on files that would count as the person's changes", async () => {
  const { $, files } = shop()
  files.set('/shop/.git/index.lock', '')
  expect(await bar($)).toBe(workTexts.gitCutOff('/shop', '/shop/.git/index.lock', 'person'))
})

test('where the session has no branch, has ended or was never opened, the way on is "open"', async () => {
  const ended = { ...cutAt('0a1b2c3'), end: recorded.createdAt }
  const research = worked(me)
  const file = `${data}/shop/work.json`
  const files = { ...research.files, [file]: (research.files?.[file] ?? '').replace('"build"', '"research"') }
  for (const [given, way] of [
    [worked(me), /Call "open" for this session again/],
    [{ ...research, files }, /"research".*operation "open"/],
    [worked(me, ended), /operation "open"/],
    [{}, /operation "open"/],
  ] as const) {
    expect(await bar(shop(given).$)).toMatch(way)
  }
})

test('a git that is missing or refuses the folder bars the call with its own words', async () => {
  const { $ } = shop()
  const scope = await makeScope($, run)
  const answering = (answer: () => Promise<unknown>) =>
    ({ ...$, process: { run: answer } }) as unknown as EngineInterface
  const missing = answering(() => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')))
  const refusing = answering(() =>
    Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership\n' }),
  )
  expect(await barOf(missing, scope)).toMatchObject({ kind: 'stops', text: expect.stringMatching(/^Git could not/) })
  expect(await barOf(refusing, scope)).toMatchObject({
    kind: 'stops',
    text: expect.stringContaining('> fatal: detected dubious ownership'),
  })
})

test('a file that does not say who holds the folder bars the call and is named', async () => {
  const { $, files, state } = shop()
  state.set('heldWork', 'shop')
  files.set(held, '{')
  expect(await bar($)).toContain(held)
})
