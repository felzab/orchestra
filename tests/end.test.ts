// What keeps a work open at its end, what the end does in its order, and the facts it gives the closing message.
import { expect, test } from 'claude-code/testing'
import { placeLine } from '../mod/core/check.ts'
import type { Check, Look, Work } from '../mod/core/work.ts'
import { end } from '../mod/ops/end.ts'
import { branchTexts } from '../mod/text/branches.ts'
import { checkTexts } from '../mod/text/check.ts'
import { endTexts } from '../mod/text/end.ts'
import { checkRecord, data, inProject, lookRecord, makeCaller, me, pageThatWaits, recordPath, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

const at = (minute: number): string => new Date(Date.UTC(2026, 0, 2, 4, minute)).toISOString()

/** A project with one commit for each of these counts of lines, on the branch of the work, and the work with its checks. */
function built(counts: readonly number[], make: (commits: readonly string[]) => Partial<Work> = () => ({})) {
  const engine = inProject(makeCaller())
  const { made, files, state } = engine
  const commits = [made.commitOf('main') ?? '']
  made.run('/shop', ['switch', '-c', 'shop'])
  counts.forEach((count, index) => {
    files.set(`/shop/part${String(index)}.ts`, 'one\n'.repeat(count))
    made.run('/shop', ['add', '-A'])
    made.run('/shop', ['commit', '-m', 'part'])
    commits.push(made.commitOf('shop') ?? '')
  })
  const work = workRecord({ from: commits[0], stoodOn: 'main', ...make(commits) })
  files.set(`${data}/works/shop/work.json`, JSON.stringify(work))
  state.set('heldWork', 'shop')
  return { ...engine, commits }
}
const check = (agentId: string, change: Partial<Check>, ...commits: readonly (string | undefined)[]): Check => {
  const looks = commits.map((commit = '', index) => lookRecord({ askedAt: at(index), commit, answeredAt: at(index) }))
  return checkRecord({ agentId, looks, ...change })
}
/** The call in a text, as Claude makes it. */
const callIn = (text: string) =>
  JSON.parse(text.slice(text.indexOf('{'))) as { readonly prompt: string; readonly isolation?: string; readonly model?: string }

test('a work that nobody has checked stays open, with the call of a check that begins at the state before', async () => {
  const { $, commits, record } = built([3])
  const { isDone, text } = await end($, {})
  const { prompt, ...call } = callIn(text)
  expect([isDone, record().endedAt, text.startsWith(checkTexts.notChecked(''))]).toEqual([false, null, true])
  expect(call).toEqual({ subagent_type: 'orchestra:check', description: checkTexts.description, isolation: 'worktree' })
  expect(prompt).toBe(checkTexts.order(`${data}/works/shop/answers.jsonl`, commits[0] ?? null))
})

test('each thing that is still to be looked at is asked for in its own way', async () => {
  // Two commits since the check are a part of its own.
  const part = built([3, 2600], ([, one]) => ({ checks: [check('a1', {}, one)] }))
  const asked = await end(part.$, {})
  expect(asked.text.startsWith(checkTexts.partNotChecked(''))).toBe(true)
  expect(callIn(asked.text).prompt).toBe(
    `${checkTexts.order(`${data}/works/shop/answers.jsonl`, part.commits[1] ?? null)}\n${checkTexts.furtherPart}`,
  )

  const thorough = built([3], ([, one]) => ({ level: 'thorough', checks: [check('a1', {}, one)] }))
  const beside = await end(thorough.$, {})
  expect(beside.text.startsWith(checkTexts.beside.own(''))).toBe(true)
  expect(callIn(beside.text).prompt).toContain(`commit ${thorough.commits[0] ?? ''}.`)

  const large = built([20_001], ([, one]) => ({ checks: [check('a1', {}, one)] }))
  const missing = await end(large.$, {})
  expect(missing.text.startsWith(checkTexts.beside.missing(''))).toBe(true)
  expect(callIn(missing.text).prompt.endsWith(checkTexts.missingHarm)).toBe(true)
})

test('whoever knows the work gets one message, and somebody fresh goes in the place of one that another conversation sent', async () => {
  for (const [kind, wish] of [
    ['correction', {}],
    ['wish', { wishAt: at(5) }],
  ] as const) {
    const sentBy = (startedIn: string) => built([3, 60], ([, one]) => ({ ...wish, checks: [check('a1', { startedIn }, one)] }))
    const { $, commits } = sentBy('another')
    const fresh = (await end($, {})).text
    expect(callIn(fresh).prompt.split('\n').at(-1)).toBe(
      checkTexts.inPlace('a1', [`${data}/works/shop/reports/a1.1.md`], null, null),
    )
    expect(callIn(fresh).prompt).toContain(`commit ${commits[1] ?? ''}.`)
    const { text } = await end(sentBy(me).$, {})
    expect(text).toBe(
      kind === 'correction'
        ? checkTexts.correctionNotSeen('a1', 60)
        : checkTexts.wishNotSeen(checkTexts.sendWish('a1', `${data}/works/shop/answers.jsonl`)),
    )
  }
})

test('where a further look was cut off, somebody fresh goes in the place of an agent of another conversation', async () => {
  const cutOff = (startedIn: string, isFirst = false) =>
    built([3, 80], ([, one, two]) => {
      const [first, second] = [lookRecord({ askedAt: at(0), commit: one ?? '' }), lookRecord({ askedAt: at(1), commit: two ?? '', answeredAt: null, status: null })]
      return { checks: [checkRecord({ startedIn, looks: isFirst ? [second] : [first, second] })] }
    })
  expect((await end(cutOff('another').$, {})).text).toContain(placeLine('a1'))
  expect((await end(cutOff(me).$, {})).text).toBe(checkTexts.correctionNotSeen('a1', 80))
  // Of one that never answered nobody takes the place: all of it is still to be checked.
  expect((await end(cutOff('another', true).$, {})).text.startsWith(checkTexts.notChecked(''))).toBe(true)
})

test('what an agent left unopened goes to whoever takes its place, and holds the end no longer once that one has answered', async () => {
  const first = (commit: string | undefined, notOpened: string) =>
    checkRecord({ startedIn: 'another', looks: [lookRecord({ askedAt: at(0), commit: commit ?? '', notOpened })] })
  const { text } = await end(built([3, 60], ([, one]) => ({ checks: [first(one, 'b.ts')] })).$, {})
  expect(callIn(text).prompt.split('\n').at(-1)).toBe(checkTexts.inPlace('a1', [`${data}/works/shop/reports/a1.1.md`], null, 'b.ts'))

  const behind = async (notOpened: string, second: Partial<Look>) => {
    const { $ } = built([3, 60], ([, one, two]) => {
      const look = lookRecord({ askedAt: at(1), commit: two ?? '', ...second })
      return { checks: [first(one, notOpened), checkRecord({ agentId: 'a2', inPlaceOf: 'a1', looks: [look] })] }
    })
    const answer = await end($, {})
    return answer.isDone ? null : answer.text
  }
  expect(await behind('b.ts', {})).toBe(null)
  expect(await behind('b.ts', { notOpened: 'c.ts' })).toBe(checkTexts.leftUnread([checkTexts.notOpened('a2', 'c.ts')]))
  // Nobody could hand on what the first one did not say.
  expect(await behind('', {})).toBe(checkTexts.leftUnread([checkTexts.notOpened('a1', '')]))
})

test('what a reader of how it is made left unopened holds the end until a check of all of it has read that', async () => {
  const look = (minute: number, commit: string | undefined, notOpened: string | null = null) =>
    lookRecord({ askedAt: at(minute), commit: commit ?? '', answeredAt: at(minute), notOpened })
  /** `reader` went out in minute 1. */
  type Case = readonly [what: string, isRead: boolean, checks: (reader: Check, zero?: string, one?: string, two?: string) => readonly Check[], change?: Partial<Work>]
  const all = (...looks: readonly Look[]) => checkRecord({ looks })
  const cases: readonly Case[] = [
    ['behind it', true, (reader, _zero, one) => [reader, all(look(2, one))]],
    ['behind it, and what that one left was read since', true, (reader, _zero, one) => [reader, all(look(2, one, 'c.ts'), look(3, one))]],
    ['behind it, and something is left', false, (reader, _zero, one) => [reader, all(look(2, one, 'c.ts'))]],
    ['before it, and once more behind it', false, (reader, _zero, one) => [reader, all(look(0, one), look(2, one))]],
    ['before it, and somebody else of what came since', false, (reader, _zero, one, two) => [all(look(0, one)), reader, { ...all(look(2, two)), agentId: 'a2' }]],
    ['of a later wish', false, (reader, _zero, one) => [reader, all(look(3, one))], { wishAt: at(2) }],
    ['of an earlier wish, and once more behind it', false, (reader, _zero, one, two) => [all(look(0, one), look(2, two)), { ...reader, looks: [look(1, two, 'b.ts')] }], { wishAt: at(1) }],
    ['behind it, which read for a review', false, (reader, _zero, one) => [{ ...reader, share: 'all' }, all(look(2, one))]],
    ['from a later state on', false, (reader, zero, one) => [{ ...reader, olderFrom: zero ?? '' }, all(look(2, one))]],
    ['for one harm alone', false, (reader, _zero, one) => [all(look(0, one)), reader, checkRecord({ agentId: 'h1', errand: 'harm', looks: [look(2, one)] })]],
  ]
  for (const [index, [what, isRead, checks, change]] of cases.entries()) {
    // The same call again ends a work, so each reader has a name of its own.
    const agentId = `r${String(index)}`
    const { $ } = built([3, 4], ([zero, one, two]) => {
      return { checks: checks(checkRecord({ agentId, errand: 'made', looks: [look(1, one, 'b.ts')] }), zero, one, two), ...change }
    })
    const { isDone, text } = await end($, {})
    expect([what, isDone, text.includes(checkTexts.notOpened(agentId, 'b.ts'))]).toEqual([what, isRead, !isRead])
  }
})

test('a work ends only on its own branch, or by their word', async () => {
  const { $, made, record } = built([3], ([, one]) => ({ checks: [check('a1', {}, one)] }))
  made.run('/shop', ['switch', 'main'])
  const { isDone, text } = await end($, {})
  expect([isDone, text, record().endedAt]).toEqual([false, `${branchTexts.returns('shop', 'main')} ${branchTexts.andBringOver}`, null])
  made.run('/shop', ['switch', 'shop'])
  made.run('/shop', ['switch', '-c', 'feature/till'])
  expect([(await end($, {})).isDone, record().branch]).toEqual([true, 'feature/till'])
})

test('a question takes on no branch that another work gave the folder meanwhile', async () => {
  const { $, made, record } = built([], () => ({ kind: 'question', branch: null }))
  made.run('/shop', ['switch', '-c', 'till'])
  expect([(await end($, {})).isDone, record().branch]).toEqual([true, null])
})

test('while an agent still checks, or waits for a command of its own, nothing ends, not even at their word', async () => {
  const { $, agents, record } = built([3])
  agents.push({ id: 'a1', type: 'orchestra:check', status: 'waiting' })
  expect(await end($, { endsWork: 'Enough.' })).toEqual({ isDone: false, text: endTexts.stillChecking })
  expect(record().endedAt).toBe(null)
})

test('a checked work ends with who checked it, what they found and what nobody has looked at since', async () => {
  const { $, record, files } = built([3, 40], ([, one]) => ({
    checks: [check('a1', {}, one), check('a2', { errand: 'harm' }, one), check('a3', { errand: 'made' }, one)],
  }))
  files.set('/shop/draft.txt', 'mine')
  const { isDone, text } = await end($, { leftToDo: 'Print the list.', nextStage: 'The letters.' })
  const reports = `${data}/works/shop/reports`
  for (const part of [
    endTexts.ended('shop'),
    endTexts.checked(1, 1),
    endTexts.reports([`${reports}/a1.1.md`, `${reports}/a2.1.md`], true),
    endTexts.since(40, 1, true),
    endTexts.loose(['draft.txt']),
    '`git merge shop`',
    endTexts.stage('shop'),
  ]) {
    expect(text).toContain(part)
  }
  expect([isDone, record().endedAt === null]).toEqual([true, false])
  expect(record()).toMatchObject({ nextStage: 'The letters.', leftToDo: 'Print the list.' })
})

test('what the person ends without a check is told as unchecked, and one whose check stands on the last commit as whole', async () => {
  const given = built([3])
  const { text } = await end(given.$, { endsWork: 'Enough.' })
  expect([text.includes(endTexts.notChecked), given.record().endedAt === null]).toEqual([true, false])
  const whole = built([3], ([, one]) => ({ checks: [check('a1', {}, one)] }))
  expect((await end(whole.$, {})).text).toContain(endTexts.nothingSince)
})

test('a review ends without a check and without a word of one', async () => {
  const { $ } = built([], () => ({ kind: 'question' }))
  expect(await end($, {})).toEqual({ isDone: true, text: endTexts.ended('shop') })
})

test('the copies of the checks go before the end is recorded, so that a call that was cut off is made again', async () => {
  const { $, made, files, record } = built([3], ([, one]) => ({ checks: [check('a1', {}, one)] }))
  const copy = '/shop/.claude/worktrees/agent-a1'
  made.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', copy])
  const shut = standIn($, { fs: { rename: () => Promise.reject(new Error('cut off')) } })
  await expect(end(shut, {})).rejects.toThrow('cut off')
  expect([record().endedAt, [...files.keys()].some((path) => path.startsWith(copy))]).toEqual([null, false])
  expect((await end($, {})).isDone).toBe(true)
})

test('a next stage that is no longer wanted is taken away by one call, also while another work is open', async () => {
  const till = `${data}/works/till/work.json`
  const { $, files, record } = built([3])
  const drop = () => end($, { work: 'till', endsWork: 'No letters after all.' })
  expect(await drop()).toEqual({ isDone: false, text: endTexts.noStage('till') })
  files.set(till, JSON.stringify(workRecord({ name: 'till', conversations: ['old'], endedAt: at(0), nextStage: 'The letters.' })))
  expect(await drop()).toEqual({ isDone: true, text: endTexts.stageDropped('till') })
  expect([record('till').nextStage, record().endedAt]).toEqual([null, null])
})

test('a conversation that no longer holds the work ends nothing', async () => {
  const { $ } = built([3], () => ({ conversations: [me, 'another'] }))
  expect(await end($, { endsWork: 'Enough.' })).toEqual({ isDone: false, text: endTexts.noWork })
})

test('a page and a question that they have not answered are named at the end, and nothing that is written down holds a key', async () => {
  const { $, files, record } = built([3], ([, one]) => ({ checks: [check('a1', {}, one)] }))
  const asked = { at: at(0), by: 'dialog', key: 'k', question: 'Which colour?', words: null }
  files.set(`${data}/works/shop/answers.jsonl`, `${JSON.stringify(asked)}\n`)
  for (const [path, page] of Object.entries(pageThatWaits)) files.set(path, page)
  const key = `ghp_${'a1B2'.repeat(9)}`
  const { text } = await end($, { leftToDo: `Take back ${key}.`, nextStage: `Use ${key}.` })
  const waiting = [endTexts.page('The shop', 'https://claude.ai/artifact/k3f2'), 'Which colour?']
  expect(text).toContain(endTexts.waiting(waiting))
  // The next start names them too, with what is theirs to do and without that.
  expect(record().leftToDo?.endsWith(`. ${endTexts.unanswered(waiting)}`)).toBe(true)
  files.set(recordPath, JSON.stringify({ ...record(), endedAt: null }))
  await end($, {})
  expect(record().leftToDo).toBe(endTexts.unanswered(waiting))
  expect(JSON.stringify(record()).includes(key)).toBe(false)
})
