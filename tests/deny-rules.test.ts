// The person's rules on their files.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { ruleFor } from '../mod/io/deny-rules.ts'
import { makeCaller, me, run, worked } from './caller.ts'

test('until the rules are asked, every file counts as denied', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await ruleFor($, await makeScope($, run), 'change', '/shop/a.txt')).toBe('deny')
})
