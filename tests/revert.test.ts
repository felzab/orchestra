// The commit that takes a landing back.
import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { isUndone, revert } from '../mod/io/revert.ts'
import { notYetTexts } from '../mod/text/not-yet.ts'
import { makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

test('nothing is taken back yet, and the answer says so', async () => {
  const { $ } = makeCaller(worked(me))
  expect(await revert($, await makeScope($, run), '0a1b2c3')).toEqual({ kind: 'stops', text: notYetTexts.step })
})

test('a landing is undone while its last undo stands, however often it was taken back and given back', async () => {
  const engine = makeCaller()
  const made = makeGit(engine.files)
  const { $ } = withGit(engine, made)
  const call = (...args: string[]): void => {
    expect([args, made.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  /** The commit the branch ends at after this call. */
  const after = (...args: string[]): string => {
    call(...args)
    return made.commitOf('HEAD') ?? ''
  }
  call('init', '-b', 'main')
  call('add', '-A')
  call('commit', '-m', 'first')
  call('switch', '-c', 'till')
  engine.files.set('/shop/till.txt', 'one\n')
  call('add', '-A')
  call('commit', '-m', 'Till')
  call('switch', 'main')
  const landing = after('merge', '--no-ff', '--no-edit', 'till')
  const found = [await isUndone($, '/shop', landing)]
  const undo = after('revert', '--no-edit', '-m', '1', landing)
  found.push(await isUndone($, '/shop', landing))
  for (let time = 0; time < 3; time += 1) {
    after('revert', '--no-edit', 'HEAD')
    found.push(await isUndone($, '/shop', landing))
  }
  expect(found).toEqual([false, true, false, true, false])
  // The first undo was given back, taken back again and given back.
  expect(await isUndone($, '/shop', undo)).toBe(true)
  await expect(isUndone($, '/shop', 'nowhere')).rejects.toThrow('git log ended with 128')
})
