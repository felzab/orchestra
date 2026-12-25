// What counts as read of an item, for the states in which the plan or the result goes on behind a reading.
import { expect, test } from 'claude-code/testing'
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
