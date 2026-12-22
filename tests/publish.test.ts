import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { publishWay } from '../mod/ops/show-publish.ts'
import { makeCaller, run } from './caller.ts'

test('a built page stays a file on this computer', async () => {
  const { $ } = makeCaller()
  const way = await publishWay($, await makeScope($, run), { path: '/home/ada/page.html', link: null })
  expect(way).toEqual({ what: 'file', told: [] })
})
