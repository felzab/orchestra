// A later wish on a work: what `open` finds of the work so far, and what it says of it.
import type { ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { endTexts } from '../mod/text/end.ts'
import { sessionCutTexts } from '../mod/text/session-cut.ts'
import { callOf, data, inProject, makeCaller, run } from './caller.ts'
import { standIn } from './engine.ts'

const wish = { work: 'shop', request: ['And coffee.'], unchecked: true }

/**
 * A folder in which the first session of `shop` has built `till.ts` on its branch and has ended. `on` is a branch of the
 * person's with a commit of its own, at which that session began.
 */
async function endedShop({ base = 'main', on }: { readonly base?: string; readonly on?: string } = {}) {
  const engine = inProject(makeCaller({ files: { '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' } }))
  const { files, made } = engine
  /** What GitHub says of the pull request of `shop-1`, whose last commit is that of the branch here. */
  const hub: { pull: 'MERGED' | 'OPEN' | 'CLOSED' | null; isSilent: boolean; fetches: (number | undefined)[]; isUpdated: boolean; tip: string | null } = {
    ...{ pull: null, isSilent: false, fetches: [] },
    // Whether it got a commit there behind that one, and the commit it ended at where the branch here went on.
    ...{ isUpdated: false, tip: null },
  }
  const $ = standIn(engine.$, {
    process: {
      run: (argv: string[], init?: ProcessRunInit) => {
        if (argv.includes('fetch') && !argv.includes('.')) {
          hub.fetches.push(init?.timeoutMs)
          if (hub.isSilent) return Promise.reject(new Error('$.process.run(git) aborted: still running after 60000'))
        }
        if (argv[0] !== 'gh' || hub.pull === null) return engine.$.process.run(argv, init)
        const commits = [hub.tip ?? made.commitOf('refs/heads/shop-1'), ...(hub.isUpdated ? ['f'.repeat(40)] : [])].map((oid) => ({ oid }))
        return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ state: hub.pull, headRefOid: commits.at(-1)?.oid, commits }), stderr: '' })
      },
    },
    session: { usage: () => Promise.resolve({ rateLimits: [] }) },
  })
  const git = (...args: readonly string[]): string => {
    const { exitCode, stdout, stderr } = made.run('/shop', args)
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
    return stdout.trim()
  }
  const call = (operation: string, input: JsonObject = {}) => answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
  const build = (path: string): void => {
    files.set(`/shop/${path}`, 'built\n')
    git('add', path)
    git('commit', '-m', path)
  }
  if (base !== 'main') {
    git('switch', '-c', base)
    git('branch', '-D', 'main')
  }
  if (on !== undefined) {
    git('switch', '-c', on)
    build('side.ts')
  }
  await call('open', { ...wish, kind: 'build', request: ['A till that adds up tea.'], ...(on === undefined ? {} : { base: on }) })
  build('till.ts')
  await call('settle', { open: [{ kind: 'step', text: 'Ask for the logo.', holder: 'person' }] })
  const { text: ended } = await call('end')
  return { files, hub, wait: () => engine.$.clock.sleep(60_000), git, call, build, ended, sessions: () => (JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work).sessions }
}

test('a wish on a work that left something open names it by the number that closes it from then on', async () => {
  const shop = await endedShop()
  expect(shop.ended).toContain('`shop-L-1`')
  const { text } = await shop.call('open', wish)
  const [, id = ''] = /by its number alone now: `([^`]+)`\./.exec(text) ?? []
  const closed = await shop.call('settle', { close: [{ id, how: 'moot', evidence: 'It came.' }] })
  expect([id, closed.exitCode]).toEqual(['L-1', 0])

  // Nothing is left open by now, so the next wish says nothing of it.
  await shop.call('end')
  expect((await shop.call('open', { ...wish, request: ['And cocoa.'] })).text).not.toContain('is its own again')
})

test('a wish begins at the base that holds the work by a merge on this computer, whatever became of its pull request', async () => {
  for (const [pull, isMerged] of [['OPEN', true], ['CLOSED', true], ['OPEN', false]] as const) {
    const shop = await endedShop()
    shop.git('remote', 'add', 'origin', '../origin.git')
    shop.git('push', 'origin', 'main')
    shop.git('switch', 'main')
    if (isMerged) shop.git('merge', '--ff-only', 'shop-1')
    shop.build('other.ts')
    shop.hub.pull = pull
    const { exitCode, text } = await shop.call('open', wish)
    expect([pull, isMerged, exitCode, text.includes(sessionCutTexts.onUnmerged('shop-1', 'main'))]).toEqual([pull, isMerged, 0, !isMerged])
    const stands = [shop.sessions()[1]?.base, shop.files.has('/shop/till.ts'), shop.files.has('/shop/other.ts')]
    expect([pull, isMerged, ...stands]).toEqual([pull, isMerged, isMerged ? 'main' : 'shop-1', true, isMerged])
  }
})

test('a wish begins at what was merged on GitHub since, which it fetches where there is a remote, and goes on where that one is silent', async () => {
  for (const [isSilent, from] of [[false, 'main'], [false, 'shop-1'], [true, 'main']] as const) {
    const shop = await endedShop()
    const { git, hub, files } = shop
    git('remote', 'add', 'origin', '../origin.git')
    // As GitHub squashes it: one commit of its own on the base there, and nothing here knows of it.
    const old = git('rev-parse', 'main')
    git('switch', 'main')
    shop.build('till.ts')
    git('push', 'origin', 'main')
    git('update-ref', '-d', 'refs/remotes/origin/main', 'main')
    git('switch', '--detach', old)
    git('branch', '-D', 'main')
    git('switch', '-c', 'main')
    git('switch', from)
    Object.assign(hub, { pull: 'MERGED', isSilent })
    const { exitCode } = await shop.call('open', wish)
    // It waits for the remote as long as `begin` does.
    expect([isSilent, from, exitCode, hub.fetches]).toEqual([isSilent, from, 0, [60_000]])
    expect([isSilent, from, shop.sessions()[1]?.base, files.has('/shop/till.ts')]).toEqual([isSilent, from, 'main', !isSilent])
  }
  const alone = await endedShop()
  expect([(await alone.call('open', wish)).exitCode, alone.hub.fetches]).toEqual([0, []])
})

test('a merge that GitHub made counts for the commits it took in, and a branch that is gone from here as merged', async () => {
  const cases: readonly (readonly [string, string, (shop: Awaited<ReturnType<typeof endedShop>>) => void])[] = [
    ['with a commit made on GitHub behind it', 'main', ({ hub }) => void Object.assign(hub, { pull: 'MERGED', isUpdated: true })],
    [
      'with a commit made here since',
      'shop-1',
      ({ hub, git, build }) => {
        Object.assign(hub, { pull: 'MERGED', tip: git('rev-parse', 'shop-1') })
        build('later.ts')
      },
    ],
    [
      'gone, and nobody to ask',
      'main',
      ({ git }) => {
        git('switch', 'main')
        git('branch', '-D', 'shop-1')
      },
    ],
  ]
  for (const [name, base, before] of cases) {
    const shop = await endedShop()
    shop.git('remote', 'add', 'origin', '../origin.git')
    shop.git('push', 'origin', 'main')
    before(shop)
    const { exitCode } = await shop.call('open', wish)
    expect([name, exitCode, shop.sessions()[1]?.base]).toEqual([name, 0, base])
  }
})

test("where no branch is the default one, a work's branch that is checked out stands for the one it was cut from", async () => {
  const shop = await endedShop({ base: 'work' })
  shop.git('switch', 'work')
  shop.git('merge', '--ff-only', 'shop-1')
  shop.git('switch', 'shop-1')
  expect((await shop.call('open', wish)).exitCode).toBe(0)
  expect(shop.sessions()[1]).toMatchObject({ name: 'shop-2', branch: 'shop-2', base: 'work' })
})

test('a wish builds on the unmerged work under its name, whatever only read in between', async () => {
  for (const kind of ['question', 'research']) {
    const shop = await endedShop()
    await shop.call('open', { ...wish, kind, request: ['What does the till do with coins?'] })
    await shop.call('end')
    shop.git('switch', 'main')
    const { exitCode, text } = await shop.call('open', { ...wish, kind: 'build' })
    expect([kind, exitCode, text.includes(sessionCutTexts.onUnmerged('shop-1', 'main'))]).toEqual([kind, 0, true])
    expect([kind, shop.sessions().map(({ base }) => base), shop.files.has('/shop/till.ts')]).toEqual([kind, ['main', null, 'shop-1'], true])
  }
})

test("a work that began on the person's branch goes back into it, and a later wish begins there", async () => {
  for (const isMerged of [true, false]) {
    const shop = await endedShop({ on: 'side' })
    expect(shop.sessions()[0]?.base).toBe('side')
    expect(shop.ended).toContain(endTexts.goesInto('shop-1', { branch: 'side', main: 'main' }))
    shop.git('switch', 'side')
    if (isMerged) shop.git('merge', '--ff-only', 'shop-1')
    shop.build('beside.ts')
    const { text } = await shop.call('open', wish)
    expect([isMerged, text.includes(sessionCutTexts.onUnmerged('shop-1', 'side'))]).toEqual([isMerged, !isMerged])
    const held = ['side.ts', 'till.ts', 'beside.ts'].map((path) => shop.files.has(`/shop/${path}`))
    expect([shop.sessions()[1]?.base, held]).toEqual(isMerged ? ['side', [true, true, true]] : ['shop-1', [true, true, false]])
    expect((await shop.call('end')).text).toContain(endTexts.goesInto('shop-2', { branch: 'side', main: 'main' }))
  }
  // Once the base holds that branch, the work goes where every other one goes.
  const shop = await endedShop({ on: 'side' })
  shop.git('switch', 'main')
  shop.git('merge', '--ff-only', 'side')
  expect((await shop.call('end')).text).not.toContain('This work began on')
  expect((await endedShop()).ended).not.toContain('This work began on')
})

test('a wish that needs no check is promised one only where that of the work before it is still to go out', async () => {
  const shop = await endedShop()
  await shop.call('open', { work: 'shop', request: ['And coffee.'], way: 'simple' })
  const { text } = await shop.call('open', { ...wish, request: ['Make the button blue.'] })
  expect(text).toContain('The level stays "simple" for what was built before this wish. Where its check has not gone out yet, that check takes the wish in; otherwise the wish gets none.')
})

test('wishes built one on the other and merged as a whole leave no branch and no word that they are not merged', async () => {
  for (const isMerged of [true, false]) {
    const shop = await endedShop()
    for (const path of ['coffee.ts', 'cocoa.ts']) {
      await shop.call('open', { ...wish, request: [`And ${path}.`] })
      shop.build(path)
      // The one that ended last is looked at first.
      await shop.wait()
      await shop.call('end')
    }
    expect(shop.sessions().map(({ base }) => base)).toEqual(['main', 'shop-1', 'shop-2'])
    shop.git('switch', 'main')
    if (isMerged) shop.git('merge', '--ff-only', 'shop-3')
    const { text } = await shop.call('begin', { new: true })
    expect([isMerged, shop.git('for-each-ref', '--format=%(refname)', 'refs/heads').split('\n').length]).toEqual([isMerged, isMerged ? 1 : 4])
    const names = [...text.matchAll(/The Git branch (\S+) stays on this computer[^\n]*? (\S+) does not hold all its commits/g)].map(([, branch, base]) => [branch, base])
    expect([isMerged, names]).toEqual([isMerged, isMerged ? [] : ['shop-3', 'shop-2', 'shop-1'].map((branch) => [branch, 'main'])])
  }
})
