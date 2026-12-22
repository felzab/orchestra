// Whether sessions work on the folder's one branch.
import { expect, test } from 'claude-code/testing'
import type { WrittenThing } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { isHomeBranch } from '../mod/io/home-branch.ts'
import { data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const setUp: WrittenThing = {
  kind: 'git',
  target: '/shop/.git',
  value: null,
  work: 'shop',
  session: 'shop-1',
  at: recorded.createdAt,
  takenBack: null,
}

test('sessions work on the one branch where orchestra set this very folder up, with a remote too, and nowhere else', async () => {
  for (const [name, entry, remote, isHome] of [
    ['set up here', setUp, null, true],
    ['set up here, on a host by now', setUp, 'https://example.com/shop.git', true],
    ["the person's own git", null, null, false],
    ['another folder, as where this one is a copy of it', { ...setUp, target: '/old/shop/.git' }, null, false],
    ['a setting of git alone', { ...setUp, kind: 'gitConfig' }, null, false],
    ['taken back', { ...setUp, takenBack: recorded.createdAt }, null, false],
  ] as const) {
    const engine = makeCaller(worked(me))
    if (entry !== null) engine.files.set(`${data}/written/one.json`, JSON.stringify(entry))
    const { $, made } = inProject(engine)
    if (remote !== null) made.run('/shop', ['remote', 'add', 'origin', remote])
    expect([name, await isHomeBranch($, await makeScope($, run))]).toEqual([name, isHome])
  }
})
