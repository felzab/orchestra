// What an order says and refuses because of the folder's git.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { briefGitTexts } from '../mod/text/brief-git.ts'
import { landingBarTexts } from '../mod/text/landing-bars.ts'
import { callOf, cutAt, data, inProject, makeCaller, me, run, withGit, worked } from './caller.ts'
import type { Engine } from './engine.ts'
import { makeGit } from './git.ts'

const design = `${data}/shop/design/till.md`
const specs = `${data}/shop/specs/shop-2.md`

/** The folder of a work whose plan holds S1 with these paths. */
function folderOf(paths: readonly string[] = [], session: Parameters<typeof worked>[1] = {}): Engine {
  const item = { id: 'S1', title: 'The till', paths, requirements: [], premises: [] }
  const plan = JSON.stringify({ format: 1, sessions: [], requirements: [], items: [item] })
  return makeCaller({ files: { ...worked(me, session).files, [`${data}/shop/plan.json`]: plan } })
}
const withoutGit = (engine: Engine): Engine => withGit(engine, makeGit(engine.files))
/** On a computer that has no git, as the made-up caller stands. */
const onNoGitAtAll = (engine: Engine): Engine => engine
const dubious = "fatal: detected dubious ownership in repository at '/shop'"
const whereGitRefuses = (engine: Engine): Engine => {
  const process = { run: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: dubious }) }
  return { ...engine, $: { ...engine.$, process } as unknown as EngineInterface }
}

/** What the call answers with every reason and part of the registry, and the orders that stand behind it. */
async function callBrief(engine: Engine, input: JsonObject) {
  const session = { ...engine.$.session, redact: (text: string) => Promise.resolve(text) }
  const $ = { ...engine.$, session, plugin: { root: '/plugin' } } as unknown as EngineInterface
  const answer = await answerCall($, makeRegistry($), callOf('brief', 'coordinator', { item: 'S1', ...input }), run)
  const orders = [...engine.files].filter(([path]) => path.startsWith(`${data}/shop/briefs/`)).map(([, text]) => text)
  return { ...answer, orders }
}

test('without git an order that would change the folder is refused and not written, and every other goes out', async () => {
  const { noGit, gitMissing, gitUnreadable } = briefGitTexts
  for (const [stateOf, job, itemPaths, paths, sentence] of [
    [withoutGit, 'build', ['src/till.ts'], [], noGit],
    [withoutGit, 'build', [], [], noGit],
    [withoutGit, 'build', [design], [specs], null],
    [withoutGit, 'build', [], [design], null],
    // The project's own folder of that name is no document of the work's.
    [withoutGit, 'build', [design], ['/shop/design/till.md'], noGit],
    [withoutGit, 'proof', ['src/till.ts'], [], noGit],
    [withoutGit, 'proof', [], ['src/till.ts'], noGit],
    [withoutGit, 'proof', [], [], null],
    [withoutGit, 'check-finding', ['src/till.ts'], [], null],
    [withoutGit, 'review-code', ['src/till.ts'], [], null],
    [onNoGitAtAll, 'build', ['src/till.ts'], [], gitMissing],
    [whereGitRefuses, 'build', ['src/till.ts'], [], gitUnreadable(dubious)],
  ] as const) {
    const input = { job, ...(paths.length === 0 ? {} : { paths: [...paths] }) }
    const { text, exitCode, orders } = await callBrief(stateOf(folderOf(itemPaths)), input)
    const expected = [stateOf.name, job, itemPaths, paths, ...(sentence === null ? [0, 1] : [1, 0])]
    expect([stateOf.name, job, itemPaths, paths, exitCode, orders.length]).toEqual(expected)
    if (sentence !== null) expect(text).toContain(sentence)
  }
})

test("in the conversation that set git up each order says so, and one whose tree would be the outer repository's is refused", async () => {
  for (const [isNew, isIgnored, job, exitCode] of [
    [true, false, 'build', 0],
    [true, true, 'check-finding', 1],
    [true, true, 'research', 0],
    // The next conversation, whose state is empty.
    [false, true, 'build', 0],
  ] as const) {
    const engine = inProject(folderOf(['src/till.ts']))
    if (isNew) engine.state.set('gitSetUp', true)
    const { process } = engine.$
    // The made-up git knows one repository, so the answer of the one further up is given here, as git 2.52 gives it.
    const outer = {
      run: (argv: string[], init?: object) =>
        argv.join(' ') === 'git -C .. check-ignore -q /shop'
          ? Promise.resolve({ exitCode: isIgnored ? 0 : 1, stdout: '', stderr: '' })
          : process.run(argv, init),
    }
    const { text, orders, ...answer } = await callBrief(
      { ...engine, $: { ...engine.$, process: outer } as unknown as EngineInterface },
      { job },
    )
    expect([isNew, isIgnored, job, answer.exitCode]).toEqual([isNew, isIgnored, job, exitCode])
    expect(text.includes(briefGitTexts.newSessionNeeded)).toBe(exitCode === 1)
    expect(orders.map((order) => order.includes(briefGitTexts.gitSince))).toEqual(exitCode === 1 ? [] : [isNew])
  }
})

test("beside another branch than the session's, or none, no order goes out for an agent that gets a copy, past override too", async () => {
  const refused = (branch: string | null): string => landingBarTexts.otherBranch(branch, 'shop-1')
  for (const [branch, job, steps, sentence] of [
    ['shop-1', 'build', [['switch', '-c', 'shop-1']], null],
    ['shop-1', 'build', [], refused('main')],
    ['shop-1', 'proof', [['switch', '--detach', 'HEAD']], refused(null)],
    // Neither has a copy that could start at the wrong commit, or a branch to compare with.
    ['shop-1', 'research', [], null],
    [null, 'build', [], null],
  ] as const) {
    const engine = inProject(folderOf(['src/till.ts'], cutAt('0a1b2c3', { branch })))
    for (const args of steps) expect([args, engine.made.run('/shop', args).exitCode]).toEqual([args, 0])
    engine.state.set('passOnce', 'the person agreed')
    const { text, exitCode, orders } = await callBrief(engine, { job })
    const expected = [branch, job, steps, ...(sentence === null ? [0, 1] : [1, 0])]
    expect([branch, job, steps, exitCode, orders.length]).toEqual(expected)
    if (sentence !== null) expect(text).toContain(sentence)
  }
})
