// What counts as read of an item, for the states in which the plan or the result goes on behind a reading.
import { expect, test } from 'claude-code/testing'
import type { Reading } from '../mod/core/covered.ts'
import { readFacts } from '../mod/core/order.ts'
import type { EndFacts } from '../mod/core/types.ts'
import { treesOf } from '../mod/io/readings.ts'
import { reviewParts } from '../mod/ops/end-review.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { coveredTexts as texts } from '../mod/text/covered.ts'
import { agentFiles } from './caller.ts'
import { loadLimit } from './engine.ts'
import { planned, reviewed, shop } from './reviewed.ts'

test('a requirement that is moved to an item counts as read there once a reader of that item has it in the order', async () => {
  const statement = 'A sum below nothing is refused.'
  const requirements = [{ id: 'REQ-1', statement, source: 'sentence 1', proof: 'node --test ends with 0', kind: 'test' as const }]
  const items = (of: string) => ['S1', 'S2'].map((id) => planned(id, 'It', { requirements: id === of ? ['REQ-1'] : [] }))
  const made = await reviewed({ plan: { requirements, items: items('S2') } })
  const tipOf = (item: string): string => made.git(made.treeOf(`${item}-BUILD`), 'rev-parse', 'HEAD')
  const read = async (reader: string, item: string, isHeld: boolean, stage: 'slice' | 'exercise' = 'slice'): Promise<void> => {
    await made.read([reader], tipOf(item), { item, stage })
    const path = `${shop}/briefs/${reader}.md`
    if (isHeld) made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.requirements}\n\n- ${briefTexts.requirement('REQ-1', statement, 'sentence 1', 'x')}\n\n`)
  }
  for (const item of ['S1', 'S2']) await made.build(`${item}-BUILD`, { item })
  await read('R1', 'S1', false)
  await read('R2', 'S2', true)
  // Neither who read a fix of the other item, with an answer for it there, nor who tried this one out has read it.
  await made.find('L-1', 'R2', { item: 'S2' })
  await made.readAgain('R2', tipOf('S2'), ['L-1'])
  const again = JSON.parse(made.files.get(`${shop}/reports/R2.2.json`) ?? '') as object
  made.write('reports/R2.2.json', { ...again, requirements: [{ id: 'REQ-1', verdict: 'met', evidence: 'Seen.' }] })
  await read('X1', 'S1', true, 'exercise')
  made.write('plan.json', { format: 1, sessions: [], requirements, items: items('S1') })
  const { exitCode, text } = await made.call('land', { agent: 'S1-BUILD' })
  expect([exitCode, text]).toEqual([1, expect.stringContaining(texts.gap({ kind: 'unread', item: 'S1', stage: 'slice', given: ['REQ-1'] }, { by: 'S1-BUILD' }))])
  await read('R3', 'S1', true)
  expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
})

test('a requirement counts as read only in the words that the plan has now', async () => {
  const old = 'A sum below nothing is refused.'
  const wish = { id: 'REQ-1', statement: old, source: 'sentence 1', proof: 'node --test ends with 0', kind: 'test' as const }
  const items = [planned('S1', 'The till', { requirements: [wish.id] }), planned('S2', 'The drawer')]
  const amend = (made: Awaited<ReturnType<typeof reviewed>>, statement: string, proof = wish.proof): void => {
    made.append('amendments.jsonl', { id: 'AM-1', at: made.now(), changes: [{ requirement: wish.id, planned: { statement: old, proof: wish.proof }, built: { statement, proof } }], reason: 'r', evidence: 'e', decidedBy: 'person', ruling: 1, specificationLines: [], costOfReversal: 'c' })
    made.write('plan.json', { format: 1, sessions: [], items, requirements: [{ ...wish, statement, proof }] })
  }
  const other = 'A sum of nothing is refused too.'
  /** Its finder has the requirement on the page of the repair, and gives a verdict. */
  const answer = async (made: Awaited<ReturnType<typeof reviewed>>): Promise<void> => {
    await made.find('L-1', 'R1')
    await made.readAgain('R1', made.git(made.treeOf('S1-BUILD'), 'rev-parse', 'HEAD'), ['L-1'])
    const report = JSON.parse(made.files.get(`${shop}/reports/R1.2.json`) ?? '') as object
    made.write('reports/R1.2.json', { ...report, requirements: [{ id: wish.id, verdict: 'met', evidence: 'Seen.' }] })
    await made.pass()
  }
  const cases: readonly (readonly [string, boolean, (made: Awaited<ReturnType<typeof reviewed>>) => Promise<void> | void, boolean])[] = [
    ['as it was read', true, () => undefined, false],
    ['with another proof', true, (made) => { amend(made, old, 'node --test tests/till.test.ts') }, false],
    ['with other words', true, (made) => { amend(made, other) }, true],
    ['with fewer words', true, (made) => { amend(made, 'A sum below nothing') }, true],
    ['answered for with a repair', false, answer, false],
    ['answered for in its old words', false, async (made) => { await answer(made); amend(made, other) }, true],
    ['answered for in its new words', true, async (made) => { amend(made, other); await answer(made) }, false],
  ]
  for (const [name, isInOrder, arrange, isOwed] of cases) {
    const made = await reviewed({ plan: { items, requirements: [wish] } })
    await made.read(['R1'], await made.build('S1-BUILD'))
    const path = `${shop}/briefs/R1.md`
    if (isInOrder) made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.requirements}\n\n- ${briefTexts.requirement(wish.id, old, wish.source, `test: ${wish.proof}`)}\n\n`)
    await made.pass()
    await arrange(made)
    const { exitCode, text } = await made.call('land', { agent: 'S1-BUILD' })
    const said = texts.gap({ kind: 'unread', item: 'S1', stage: 'slice', given: [wish.id] }, { by: 'S1-BUILD' })
    expect([name, exitCode, text.includes(said)]).toEqual([name, isOwed ? 1 : 0, isOwed])
  }
})

test('git is asked once what a commit holds, however many landings and looks come after its reading', async () => {
  const made = await reviewed()
  const tip = (): string => made.git('/shop', 'rev-parse', 'shop-1')
  const land = async (agent: string): Promise<void> => { expect(await made.call('land', { agent })).toMatchObject({ exitCode: 0 }) }
  await made.read(['R1'], await made.build('S1-BUILD'))
  await land('S1-BUILD')
  await made.read(['W1'], tip(), { stage: 'whole', item: 'S9', job: 'review-intent' })
  await made.read(['U1'], tip(), { stage: 'exercise', item: 'S9', job: 'exercise' })
  for (const id of ['L-1', 'L-2', 'L-3']) {
    await made.find(id, 'W1', { stage: 'whole' })
    await made.readAgain('W1', await made.build(`S1-FIX-${id}`, { job: 'fix', findings: [id] }), [id])
    await land(`S1-FIX-${id}`)
  }
  const read = new Set([...made.files].flatMap(([path, text]) => (path.startsWith(`${shop}/reports/`) ? (/"commit":"(\w+)"/.exec(text)?.slice(1) ?? []) : [])))
  // A conversation of its own, which has asked nothing yet.
  const asked: string[] = []
  const $ = { ...made.$, process: { ...made.$.process, run: (...given: Parameters<typeof made.$.process.run>) => {
    asked.push(...given[0].flatMap((one) => (one.endsWith('^{tree}') && read.has(one.slice(0, -'^{tree}'.length)) ? [one] : [])))
    return made.$.process.run(...given)
  } } }
  const [part] = reviewParts($)
  const session = { name: 'shop-1', end: null }
  for (let look = 0; look < 3; look += 1) {
    expect(part?.kind === 'bar' ? await part.ask({ call: made.scope, folder: shop, session } as unknown as EndFacts) : '').toBeNull()
  }
  const landed = [...new Set(asked)].map((commit) => asked.filter((one) => one === commit).length)
  expect([asked.length > 0, landed]).toEqual([true, landed.map(() => 1)])
})

test('what several commits hold costs one call of Git, and one more for each where Git has cleared one of them away', async () => {
  const made = await reviewed()
  const commits = [made.began, await made.build('S1-BUILD')]
  const gone = 'f'.repeat(40)
  for (const [read, count] of [[commits, 1], [[...commits, gone], 4]] as const) {
    let calls = 0
    const $ = { ...made.$, process: { ...made.$.process, run: (...given: Parameters<typeof made.$.process.run>) => {
      calls += 1
      return made.$.process.run(...given)
    } } }
    // Of its own, so that nothing is known yet.
    const scope = { ...made.scope, place: { ...made.scope.place } }
    const trees = await treesOf($, scope, read.map((commit) => ({ commit }) as Reading))
    expect([calls, [...trees]]).toEqual([count, commits.map((commit) => [commit, made.git('/shop', 'rev-parse', `${commit}^{tree}`)])])
  }
})

/** A work whose result, the item S1, is in no commit. Its files lie in `docs/research`, where `old.md` was before. */
async function inNoCommit(paths: readonly string[], way: 'simple' | 'thorough' = 'simple') {
  const headerOf = (perspective: string): string => `---\napplies: always\nperspective: [${perspective}]\n---\n\n1. Is it so?\n`
  const lists = Object.fromEntries(['intent', 'words', 'proof', 'exercise'].map((one) => [`/plugin/checklists/${one}.md`, headerOf(one)]))
  const plan = (named: readonly string[]) => ({ items: [planned('S1', 'The tea', { paths: named })] })
  const made = await reviewed({
    ...{ kind: 'research', session: { branch: null, base: null, way }, plan: plan(paths) },
    files: { ...(lists as Record<string, string>), '/shop/docs/research/old.md': 'old\n' },
  })
  Object.assign(made.$.fs, { copy: (from: string, to: string) => Promise.resolve(void made.files.set(to, made.files.get(from) ?? '')) })
  const [part] = reviewParts(made.$)
  const session = { name: 'shop-1', end: null }
  /** Whoever a stage orders goes out with the files the order names, and reports. */
  const give = async (stage: string, verdict = 'accepted', more: object = {}): Promise<readonly string[]> => {
    await made.pass()
    const { text } = await made.call('review', { stage })
    const given = new Set<string>()
    for (const [name] of text.matchAll(/(?<="name": ")[^"]+/g)) {
      const path = `${shop}/briefs/${name}.md`
      made.changedAt.set(path, Date.parse(made.now()))
      const facts = readFacts(made.files.get(path) ?? '', name)
      const agent = { type: 'orchestra:reviewer', job: facts?.job ?? null, item: facts?.item ?? null, tree: null, branch: null, state: 'reported', report: `${shop}/reports/${name}.1.md` } as const
      for (const [file, record] of Object.entries(agentFiles(name.toLowerCase(), name, agent))) made.files.set(file, record)
      const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
      made.write(`reports/${name}.1.json`, { name, round: 1, at: made.now(), status: 'done', summary: 'Done.', ...lists, ...more })
      made.log('judged', { agent: name, round: 1, verdict, reason: null })
      for (const one of facts?.reads ?? []) given.add(one.replace('docs/research/', ''))
    }
    return [...given].toSorted()
  }
  const close = async (stage: string): Promise<void> => {
    const { exitCode, text } = await made.call('review', { stage, end: true })
    expect([exitCode, text]).toEqual([0, expect.anything()])
  }
  return {
    ...{ give, close },
    ask: async () => (part?.kind === 'bar' ? part.ask({ call: made.scope, folder: shop, session } as unknown as EndFacts) : null),
    /** The coordinator writes it itself, or copies it with the date it had. */
    write: async (name: string, at?: number): Promise<void> => {
      await made.pass()
      made.files.set(`/shop/docs/research/${name}`, 'Tea.\n')
      made.changedAt.set(`/shop/docs/research/${name}`, at ?? Date.parse(made.now()))
    },
    plan: (named: readonly string[]): void => { made.write('plan.json', { format: 1, sessions: [], ...plan(named) }) },
    /** All that its level asks for. */
    read: async (): Promise<readonly string[]> => {
      const given = await give('whole')
      await close('whole')
      if (way === 'thorough') {
        await give('exercise')
        await close('exercise')
      }
      return given
    },
  }
}

const unread = texts.stays('shop-1', [texts.gap({ kind: 'unread', item: null, stage: 'whole' }, { by: '' }), texts.enough])
const changed = texts.stays('shop-1', [texts.gap({ kind: 'changed', item: 'S1', isInNoCommit: true }, { by: '' }), texts.enough])

test('of an item that names a folder each file of this session is read, once, and again when it changes', async () => {
  // A plan can name it from the folder it starts in too.
  for (const path of ['docs/research', './docs/research', '.']) {
    const { ask, write, read } = await inNoCommit([path])
    expect([path, await ask()]).toEqual([path, null])
    await write('green/tea.md')
    expect([path, await ask()]).toEqual([path, unread])
    expect([path, await read()]).toEqual([path, ['green/tea.md']])
    expect([path, await ask()]).toEqual([path, null])
    await write('black.md')
    // Beside it stands what programs write.
    for (const name of ['.DS_Store', '~$black.docx', 'node_modules/one/index.js']) await write(name)
    expect([path, await ask()]).toEqual([path, changed])
    expect([path, await read()]).toEqual([path, ['black.md', 'green/tea.md']])
    expect([path, await ask()]).toEqual([path, null])
    // A picture that was copied in keeps the date it had before, and Git does not hold it.
    await write('tea.png', 0)
    expect([path, await ask()]).toEqual([path, changed])
    expect([path, await read()]).toEqual([path, ['black.md', 'green/tea.md', 'tea.png']])
    expect([path, await ask()]).toEqual([path, null])
    // So does one that takes the place of a file that Git holds.
    await write('old.md', 0)
    expect([path, await ask()]).toEqual([path, changed])
    expect([path, await read()]).toEqual([path, ['black.md', 'green/tea.md', 'old.md', 'tea.png']])
    expect([path, await ask()]).toEqual([path, null])
  }
})

test('a file that comes with an older date behind a reading is asked for until somebody has read the whole with it', { timeoutMs: loadLimit }, async () => {
  type Work = Awaited<ReturnType<typeof inNoCommit>>
  const folder = 'docs/research'
  const left = { unread: [{ what: 'S1', left: 'The end of it.' }] }
  /** The level, what the plan names, what the first reading reports, the file, and what is done with it that reads nothing of it. */
  const cases: readonly (readonly [string, 'simple' | 'thorough', readonly string[], object, string, (work: Work) => Promise<unknown>])[] = [
    ['its reader was sent back', 'simple', [folder], {}, 'tea.png', async ({ give, close }) => { await give('whole', 'sent-back'); await close('whole') }],
    ['somebody only tried the result out', 'thorough', [folder], {}, 'tea.png', ({ give }) => give('exercise')],
    ['somebody read only what an earlier one left', 'thorough', [folder], left, 'tea.png', ({ give }) => give('whole')],
    ['the plan names it by itself since', 'simple', [folder], {}, 'tea.png', ({ plan }) => { plan([folder, `${folder}/tea.png`]); return Promise.resolve() }],
    ['the plan named it before it was there', 'simple', [folder, `${folder}/tea.png`], {}, 'tea.png', () => Promise.resolve()],
    // Such a file is named to a reader and never copied.
    ['it may be private', 'simple', [folder, `${folder}/.env`], {}, '.env', () => Promise.resolve()],
  ]
  for (const [name, way, paths, more, file, goesOn] of cases) {
    const work = await inNoCommit(paths, way)
    await work.write('green.md')
    await work.give('whole', 'accepted', more)
    if (more !== left) await work.close('whole')
    if (way === 'thorough') await work.give('exercise')
    if (more !== left) expect([name, await work.ask()]).toEqual([name, null])
    await work.write(file, 0)
    await goesOn(work)
    expect([name, await work.ask()]).toEqual([name, changed])
    if (way === 'thorough') for (const stage of ['whole', 'exercise']) await work.close(stage)
    await work.read()
    expect([name, await work.ask()]).toEqual([name, null])
  }
})
