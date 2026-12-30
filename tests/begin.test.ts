// What `begin` says of the works in a folder, and what it leaves unsaid.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { wordGitSetUp } from '../mod/io/folder.ts'
import { readSettings } from '../mod/io/settings.ts'
import { noteCleared } from '../mod/io/store.ts'
import { begin, type BeginInput } from '../mod/ops/begin.ts'
import { workTexts } from '../mod/text/work.ts'
import { checkRecord, data, inProject, lookRecord, makeCaller, me, pageThatWaits, recordPath, withWorks, workRecord } from './caller.ts'
import { now } from './engine.ts'

const ago = (minutes: number): string => new Date(now - minutes * 60_000).toISOString()
const answersOf = (name: string): string => `${data}/works/${name}/answers.jsonl`

/** What it says in a project that holds these works, and the engine behind it. */
function folder(works: readonly Partial<Work>[], files?: Readonly<Record<string, string>>) {
  const engine = withWorks(works, files)
  const say = async (input: BeginInput = {}): Promise<string> => (await begin(engine.$, input)).text
  return { ...engine, say }
}
const other = { conversations: ['another'], title: 'the till' }

test('a work that waits is named with the file of the answers, and of several none is chosen', async () => {
  const one = folder([{}])
  expect(await one.say()).toBe(workTexts.waits(workRecord(), answersOf('shop'), false))
  expect(one.steps).toEqual([])
  const two = folder([{ workedAt: ago(9) }, { name: 'till', workedAt: ago(8) }])
  expect(await two.say()).toBe(workTexts.severalWait(['till', 'shop']))
  expect(await two.say({ work: 'shop' })).toContain('The work "shop" waits here')
  expect(await begin(two.$, { work: 'old' })).toEqual({ isDone: false, text: workTexts.notWaiting('old', ['till', 'shop']) })
  expect(await folder([]).say()).toBe(`${workTexts.noneWaits}\n${workTexts.figures(null)}`)
})

test('a work that is taken up names the files that lie in no commit', async () => {
  const { files, say } = folder([{ conversations: ['another'], workedAt: ago(9) }])
  files.set('/shop/till.ts', 'half')
  expect((await say()).split('\n')).toContain(workTexts.leftLoose(['till.ts']))
})

test('whoever takes up a work whose page waits for the person is told so, to ask none of it anew', async () => {
  const page = { title: 'The shop', count: 1, at: 'https://claude.ai/artifact/k3f2' }
  const { say } = folder([{ conversations: ['another'], workedAt: ago(9) }], pageThatWaits)
  expect((await say()).split('\n')).toContain(workTexts.pageWaits(page))
})

test('a check that was cut off is said, and one that still runs is not', async () => {
  const looks = [lookRecord({ answeredAt: null, status: null })]
  const { say, agents } = folder([{ checks: [checkRecord({ looks })] }])
  expect(await say()).toContain('was cut off')
  agents.push({ id: 'a1', type: 'orchestra:check', status: 'running' })
  expect(await say()).not.toContain('was cut off')
  // Somebody went out in its place and has answered.
  const later = checkRecord({ agentId: 'a2', looks: [lookRecord({ askedAt: ago(-1), answeredAt: ago(-2) })] })
  expect(await folder([{ checks: [checkRecord({ looks }), later] }]).say()).not.toContain('was cut off')
  // The first look answered, and the one at the correction did not.
  const again = [lookRecord(), lookRecord({ askedAt: ago(-1), answeredAt: null, status: null })]
  expect(await folder([{ checks: [checkRecord({ looks: again })] }]).say()).toContain('was cut off')
})

test('it asks where another conversation worked in the last five minutes, and says it in a sentence where that is longer ago', async () => {
  const near = folder([{ ...other, workedAt: ago(4) }])
  expect(await near.say()).toContain(workTexts.atWork(workRecord(other), false))
  expect(await near.say({ new: true })).toContain(workTexts.atWork(workRecord(other), true))
  // Also where an answer that is open here is to be built after all.
  const asking = folder([{ name: 'till', kind: 'question' }, { ...other, workedAt: ago(4) }])
  expect(await asking.say({ new: true })).toContain(workTexts.atWork(workRecord(other), true))
  // One that changes nothing goes on beside a new work, and stops only where it is taken up here itself.
  const review = folder([{ ...other, kind: 'question', workedAt: ago(4) }])
  expect(await review.say({ new: true })).not.toContain(workTexts.atWork(workRecord(other), true))
  expect(await review.say()).toContain(workTexts.atWork(workRecord(other), false))
  // Nobody is at work on one that they stopped, or that gave way to another work.
  for (const change of [{ stoppedAt: ago(1) }, { gaveWayTo: 'till' }]) {
    const said = await folder([{ ...other, ...change, workedAt: ago(1) }]).say()
    expect([said.includes(workTexts.atWork(workRecord(other), false)), said.includes('was last worked on in')]).toEqual([false, true])
  }
  const far = { ...other, workedAt: ago(6) }
  expect(await folder([far]).say()).toContain(workTexts.lastWorkedOn(workRecord(far)))
  const beside = await folder([far]).say({ new: true })
  expect([beside.includes(workTexts.atWork(workRecord(other), true)), beside.includes(workTexts.goesOnWaiting(['shop']))]).toEqual([false, true])
})

test('nothing is asked about the conversation that was cleared in this window', async () => {
  const work = { ...other, name: 'cleared', workedAt: ago(1) }
  const { say } = folder([work])
  noteCleared('cleared')
  expect(await say()).not.toContain(workTexts.atWork(workRecord(work), false))
})

test('the work that is open in this conversation takes a new wish in, and one that gave way only waits', async () => {
  expect(await folder([{ conversations: ['another', me] }]).say({ new: true })).toContain(workTexts.isOpenHere('shop'))
  const said = await folder([{ gaveWayTo: 'till' }]).say({ new: true })
  expect([said.includes(workTexts.isOpenHere('shop')), said.includes(workTexts.goesOnWaiting(['shop']))]).toEqual([false, true])
  expect(said).not.toContain('worked on in')
})

test('what an ended work left for the person is said once, whichever conversation asks', async () => {
  const { say, record } = folder([{ ...other, endedAt: ago(9), leftToDo: 'Print the list.' }])
  expect(await say({ new: true })).toContain(workTexts.leftToDo('shop', 'Print the list.'))
  expect(record().leftToDo).toBe(null)
  expect(await say({ new: true })).not.toContain('Print the list.')
})

test('the next stage of an ended work is named in each start until it begins', async () => {
  const work = { ...other, endedAt: ago(9), nextStage: 'The letters.' }
  for (const input of [{}, { new: true }, { work: 'shop' }]) {
    expect(await folder([work]).say(input)).toContain(workTexts.nextStage(workRecord(work), answersOf('shop')))
  }
})

test('a new work, and a bare start where nothing waits, hear of files in no commit and of the level that the person set, and get the times', async () => {
  const settings = { [`${data}/my-settings.json`]: '{"thoroughness":"thorough"}' }
  const { files, say } = folder([], settings)
  files.set('/shop/draft.txt', 'mine')
  for (const said of [await say({ new: true }), await say()]) {
    for (const part of [workTexts.loose(['draft.txt']), workTexts.levelSet('thorough'), workTexts.figures(null)]) {
      expect(said).toContain(part)
    }
  }
  expect(await folder([{ endedAt: ago(9), nextStage: 'The letters.' }]).say()).not.toContain(workTexts.figures(null))
})

test('a folder that was renamed finds its work, and one whose folder stands is not named', async () => {
  const gone = { name: 'till', folder: '/gone' }
  expect(await folder([gone]).say()).toContain(workTexts.folderGone(workRecord(gone), answersOf('till')))
  expect(await folder([{ name: 'till', folder: '/plugin' }]).say()).not.toContain('/plugin')
})

test('a script that typed the start is told that nobody can answer', async () => {
  const { say, state } = folder([])
  expect(await say({ new: true })).not.toContain(workTexts.nobodyThere)
  state.set('isScripted', true)
  expect(await say({ new: true })).toContain(workTexts.nobodyThere)
})

test('a damaged record is named beside the works that can be read', async () => {
  const path = `${data}/works/till/work.json`
  const said = await folder([{}], { [path]: '{' }).say()
  expect([said.includes('The work "shop" waits here'), said.includes(path)]).toEqual([true, true])
})

test('the plan gives the share of a week, and without it nothing is said of one', () => {
  expect(workTexts.figures('max_20x')).toContain('about 0.6 to 6.4 %')
  expect(workTexts.figures('max_5x')).toContain('about 1.1 to 12.8 %')
  expect(workTexts.figures('team')).toContain('Say nothing of their week')
  // A share at the stop has its own sentence.
  expect([workTexts.leftOfWeek(89, 90), workTexts.leftOfWeek(90, 90)].map((text) => text.startsWith('Say in'))).toEqual([false, true])
})

test('a folder without Git history has the yes to it asked before a new work, and not for one that goes on', async () => {
  const { $, made, files } = inProject(makeCaller({ work: { conversations: ['another'] } }))
  made.run('/shop', ['update-ref', '-d', 'refs/heads/main', made.commitOf('main') ?? ''])
  const words = await wordGitSetUp($, '/shop')
  expect((await begin($, { new: true })).text).toContain(words)
  expect((await begin($, {})).text).not.toContain(words)
  files.delete(recordPath)
  expect((await begin($, {})).text).toContain(words)
})

test('a new work hears what in the two files of settings does not count', async () => {
  const wrong = { [`${data}/my-settings.json`]: '{"usageStopPercent":"ninety"}', '/shop/.claude/orchestra/config.json': '{"gate":' }
  const { $, say } = folder([], wrong)
  const { person, project } = await readSettings($, '/shop', null)
  expect([person.wrong.length, project.wrong.length]).toEqual([1, 1])
  expect(await say({ new: true })).toContain(workTexts.wrongSettings([...person.wrong, ...project.wrong]))
  expect(await folder([]).say({ new: true })).not.toContain('Tell them in your first reply')
})
