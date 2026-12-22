import { expect, test } from 'claude-code/testing'
import { makeScope } from '../mod/events/session.ts'
import { publishWay } from '../mod/ops/show-publish.ts'
import { data, makeCaller, me, run, worked } from './caller.ts'

const mine = `${data}/my-settings.json`
const path = '/tmp/scratchpad/pages/shop-1-1.html'
const link = 'https://claude.ai/artifact/shop'

async function wayOf(files: Readonly<Record<string, string>>, earlier: string | null = null) {
  const { $ } = makeCaller({ files })
  const { what, told } = await publishWay($, await makeScope($, run), { path, link: earlier })
  return { what, told, text: told.join('\n') }
}
const set = (value: string) => ({ [mine]: JSON.stringify({ publishPages: value }) })

test('a page is published or asked about by what the person set, and otherwise stays a file that is named', async () => {
  const cases: readonly (readonly [Readonly<Record<string, string>>, string, string])[] = [
    [set('always'), 'publish', 'name the file'],
    [set('ask'), 'ask', 'name the file'],
    [set('never'), 'file', '"publishPages" is "never"'],
    [{}, 'file', '"publishPages" is "never"'],
    // What cannot be read may say "never": the person's file, and a ruling that comes before it.
    [{ [mine]: '{"publishPages": "alway' }, 'file', 'cannot be read'],
    [{ ...worked(me).files, ...set('always'), [`${data}/shop/rulings.jsonl`]: '{"number": 1,\n' }, 'file', 'cannot be read'],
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

test('the question comes before the publish in each round, and the first alone declares and hands over its link', async () => {
  for (const value of ['always', 'ask']) {
    const first = await wayOf(set(value))
    const later = await wayOf(set(value), link)
    const places = (told: readonly string[], ...words: string[]) =>
      words.map((word) => told.findIndex((one) => one.includes(word)))

    // Under `always` it is the question whether an instruction of the person's own holds, which one page settles.
    expect(places(first.told, 'the ask tool', path, 'capability "comments"', 'call show')).toEqual([0, 1, 2, 3])
    expect(first.text).toContain('Declare none from a terminal')
    const asked = value === 'ask' ? 0 : -1
    expect(places(later.told, 'through the ask tool', link, 'capability "comments"')).toEqual([asked, asked + 1, asked + 2])
    expect(later.told[asked + 1]).toContain('declare nothing again')
    expect(later.told[asked + 2]).toStartWith('Only where the publish gives another link')
  }
})
