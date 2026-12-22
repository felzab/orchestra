import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { publishWay } from '../mod/ops/show-publish.ts'
import { data, makeCaller, me, recorded, run, worked } from './caller.ts'

type Files = Readonly<Record<string, string>>

const path = '/tmp/scratchpad/pages/shop-1-1.html'
const link = 'https://claude.ai/artifact/shop'
const record = `${data}/shop/work.json`

async function wayOf(files: Files, earlier: string | null = null) {
  const { $ } = makeCaller({ files })
  const { what, told } = await publishWay($, await makeScope($, run), { path, link: earlier })
  return { what, told, text: told.join('\n') }
}
const set = (value: string): Files => ({ [`${data}/my-settings.json`]: JSON.stringify({ publishPages: value }) })
const { files: here = {} } = worked(me)
const away = { ...(JSON.parse(here[record] ?? '') as object), away: { since: recorded.createdAt, words: 'Back at six.' } }
const gone: Files = { ...here, [record]: JSON.stringify(away) }

test('a page is published or asked about by what the person set, and otherwise stays a file that is named', async () => {
  const cases: readonly (readonly [Files, string, string])[] = [
    [set('always'), 'publish', 'name the whole path of the file'],
    [set('ask'), 'ask', 'name the whole path of the file'],
    [set('never'), 'file', 'set to stay on this computer'],
    [{}, 'file', 'set to stay on this computer'],
    // A ruling comes before the person's file, and what cannot be read of it may say "never".
    [{ ...here, ...set('always'), [`${data}/shop/rulings.jsonl`]: '{"number": 1,\n' }, 'file', 'cannot be read'],
  ]
  for (const [files, what, says] of cases) {
    const way = await wayOf(files)
    expect([files, way.what]).toEqual([files, what])
    expect(way.text).toContain(says)
    expect(way.text).toContain(path)
    // Nothing of how a page is published reaches the coordinator where it stays a file.
    expect(way.text.includes('page tools')).toBe(what !== 'file')
  }
})

test('a page waits as a file while the person is away, and what was set follows once they have written', async () => {
  for (const value of ['always', 'ask']) {
    const { what, told } = await wayOf({ ...gone, ...set(value) })
    expect([value, what]).toEqual([value, 'file'])
    expect(told[0]).toContain(path)
    expect(told[0]).toContain('Once they have written again')
    expect(told.slice(1)).toEqual((await wayOf({ ...here, ...set(value) })).told)
  }
  expect(await wayOf({ ...gone, ...set('never') })).toEqual(await wayOf(set('never')))
})

test('the question comes before the publish in each round, and the first alone hands over its link and declares', async () => {
  for (const value of ['always', 'ask']) {
    const first = await wayOf(set(value))
    const later = await wayOf(set(value), link)
    const places = (told: readonly string[], ...words: string[]) =>
      words.map((word) => told.findIndex((one) => one.includes(word)))

    // Under `always` it is the question whether an instruction of the person's own holds, which one page settles.
    expect(places(first.told, 'through the ask tool', path, 'call show', 'capability "comments"')).toEqual([0, 1, 2, 3])
    expect(first.text).toContain('Declare none from a terminal')
    const asked = value === 'ask' ? 0 : -1
    const next = places(later.told, 'through the ask tool', link, 'no longer exists', 'capability "comments"')
    expect(next).toEqual([asked, asked + 1, asked + 2, -1])
    expect(later.told[asked + 1]).toContain('declare nothing again')
  }
})
