// What counts as read of an item, for the states in which the plan or the result goes on behind a reading.
import { expect, test } from 'claude-code/testing'
import { readFacts } from '../mod/core/order.ts'
import type { EndFacts } from '../mod/core/types.ts'
import { reviewParts } from '../mod/ops/end-review.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { coveredTexts as texts } from '../mod/text/covered.ts'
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
    if (isHeld) made.files.set(path, `${made.files.get(path) ?? ''}## ${briefTexts.requirements}\n\n- REQ-1 · ${statement}\n\n`)
  }
  for (const item of ['S1', 'S2']) await made.build(`${item}-BUILD`, { item })
  await read('R1', 'S1', false)
  await read('R2', 'S2', true)
  // Neither who read a fix nor who tried the item out has read it.
  await made.find('L-1', 'R2', { item: 'S2' })
  await made.readAgain('R2', tipOf('S2'), ['L-1'])
  await read('X1', 'S1', true, 'exercise')
  made.write('plan.json', { format: 1, sessions: [], requirements, items: items('S1') })
  const { exitCode, text } = await made.call('land', { agent: 'S1-BUILD' })
  expect([exitCode, text]).toEqual([1, expect.stringContaining(texts.gap({ kind: 'unread', item: 'S1', stage: 'slice' }, { by: 'S1-BUILD' }))])
  await read('R3', 'S1', true)
  expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
})

test('of an item that names a folder each file is read that changed since the session began, once, and again when it changes', async () => {
  const lists = { '/plugin/checklists/sources.md': '---\napplies: research\nperspective: [proof]\n---\n\n1. Is it so?\n' }
  const made = await reviewed({
    kind: 'research',
    session: { branch: null, base: null },
    plan: { items: [planned('S1', 'The tea', { paths: ['docs/research'] })] },
    files: { ...lists, '/shop/docs/research/old.md': 'old\n' },
  })
  Object.assign(made.$.fs, { copy: (from: string, to: string) => Promise.resolve(void made.files.set(to, made.files.get(from) ?? '')) })
  const [part] = reviewParts(made.$)
  const session = { name: 'shop-1', end: null }
  const ask = async () => (part?.kind === 'bar' ? part.ask({ call: made.scope, folder: shop, session } as unknown as EndFacts) : null)
  /** The coordinator writes it itself, and a Mac its own file beside it. */
  const write = async (name: string): Promise<void> => {
    await made.pass()
    for (const path of [name, '.DS_Store'].map((one) => `/shop/docs/research/${one}`)) {
      made.files.set(path, 'Tea.\n')
      made.changedAt.set(path, Date.parse(made.now()))
    }
  }
  const unread = texts.stays('shop-1', [texts.gap({ kind: 'unread', item: null, stage: 'whole' }, { by: '' })])
  expect(await ask()).toBeNull()
  await write('green/tea.md')
  expect(await ask()).toBe(unread)
  const { text } = await made.call('review', { stage: 'whole' })
  const [name = ''] = /(?<="name": ")[^"]+/.exec(text) ?? []
  expect(readFacts(made.files.get(`${shop}/briefs/${name}.md`) ?? '', name)?.reads).toEqual(['docs/research/green/tea.md'])
  await made.call('review', { stage: 'whole', end: true })
  await made.read(['W1'], made.began, { stage: 'whole', item: 'S2', job: 'review-proof', commit: null, base: null })
  expect(await ask()).toBeNull()
  await write('black.md')
  expect(await ask()).toBe(texts.stays('shop-1', [texts.gap({ kind: 'changed', item: 'S1', isInNoCommit: true }, { by: '' })]))
})
