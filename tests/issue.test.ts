// The text for orchestra's tracker, which becomes public: nobody but the person looks through it again.
import { expect, test } from 'claude-code/testing'
import { withoutHome } from '../mod/core/issue-text.ts'
import { issue, type IssueInput } from '../mod/ops/issue.ts'
import { issueTexts } from '../mod/text/issue.ts'
import { secretStrings } from '../mod/text/secrets.ts'
import { makeCaller } from './caller.ts'

const asked: IssueInput = {
  kind: 'wish',
  title: 'two people in one folder',
  where: '/orchestra:start, 50 % & more',
  what: 'We both open the folder.\n\nWhat happens then?',
  expected: 'To know it beforehand.',
}

async function write(change: Partial<IssueInput> = {}, given: Parameters<typeof makeCaller>[0] = {}) {
  const { text } = await issue(makeCaller(given).$, { ...asked, ...change })
  const link = /https:\S+/.exec(text)?.[0] ?? ''
  const fields: Record<string, string> = {}
  new URL(link).searchParams.forEach((value, name) => (fields[name] = value))
  return { text, link, fields }
}

test('a report, a question and a wish each stand whole in the block and in the link to their form', async () => {
  for (const kind of ['report', 'question', 'wish'] as const) {
    const signature = '7c1e90ab42d6'
    const { text, link, fields } = await write({ kind, ...(kind === 'report' ? { signature } : {}) })
    const { title, where, what, expected } = asked
    const versions = 'orchestra 1.0.0, Claude Code 2.1.358, linux'
    const filled = { versions, where, what, expected, ...(kind === 'report' ? { signature } : {}) }
    expect(fields).toEqual({ template: `${kind}.yml`, title: `${kind}: ${title}`, ...filled })
    expect(text.split('\n\n').slice(0, 3)).toEqual([issueTexts.handOn, issueTexts.opens(kind, true), link])
    const block = [`Title: ${kind}: ${title}`, `Versions: ${versions}`, `Where: ${where}`, `What happened or what is asked: ${what}`]
    expect(text).toContain(`\`\`\`text\n${block.join('\n')}\nExpected: ${expected}\n${kind === 'report' ? `Signature: ${signature}\n` : ''}\`\`\``)
  }
})

test('a text too long for a link is given whole, with a link that fills in the title alone', async () => {
  // The block around the text holds one of its own.
  const what = `${'word '.repeat(450)}\n\`\`\`\nls\n\`\`\``
  const { text, fields } = await write({ what })
  expect(fields).toEqual({ template: 'wish.yml', title: `wish: ${asked.title}` })
  expect(text).toContain(issueTexts.opens('wish', false))
  expect(text).toContain(`: ${what}\n`)
  expect(text.split('\n').filter((line) => line.startsWith('````'))).toEqual(['````text', '````'])
})

test('a key and the home folder stand in no part of the text and not in the link', async () => {
  // Made up and put together as the test runs, so that no scanner takes this file for a leak.
  const body = 'Zq7Rw2Lx9Tb4'.repeat(4)
  const keys = [
    ['ghp', body],
    ['sk-ant-api03', body],
    ['xoxb-1', body],
    ['AKIA', 'ZQ7RW2LX9TB4ZQ7R'],
  ].map(([start = '', end = '']) => `${start}${start === 'AKIA' ? '' : start === 'ghp' ? '_' : '-'}${end}`)
  keys.push(`-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`)
  for (const key of keys) {
    const parts = key.includes('\n') ? { what: key, expected: key } : { title: key, where: key, what: key, expected: key }
    const { text, link, fields } = await write({ kind: 'report', ...parts })
    const [, secret = key] = /([A-Za-z0-9]{16,})/.exec(key.replace(/-----[^-]*-----/g, '')) ?? []
    expect([key.slice(0, 12), text.includes(secret), link.includes(secret)]).toEqual([key.slice(0, 12), false, false])
    expect([fields.what, text.endsWith(secretStrings.notKept)]).toEqual([secretStrings.removed, true])
  }

  const at = String.raw`It failed at C:\Users\anna\a.ts, c:/users/anna/b.ts and /c/Users/anna/c.ts`
  const windows = { platform: 'windows', env: { USERPROFILE: 'C:\\Users\\anna' } } as const
  const { text, fields } = await write({ title: at, where: at, what: at, expected: at }, windows)
  const told = String.raw`It failed at ~\a.ts, ~/b.ts and ~/c.ts`
  expect(fields).toMatchObject({ title: `wish: ${told}`, where: told, what: told, expected: told })
  expect(text.includes('anna')).toBe(false)
})

test('the home folder reads as ~ however a program writes it, and no other folder does', () => {
  const cases: readonly (readonly [text: string, home: string, told: string])[] = [
    // Windows: with either slash and in any case, as JSON has it, by Git Bash, in an address, by its short name, and as
    // Claude Code names its folder of a project.
    [String.raw`At C:\Users\anna\bakery, "c:/users/ANNA/a.ts" and C:\\Users\\anna.`, 'C:\\Users\\anna', String.raw`At ~\bakery, "~/a.ts" and ~.`],
    ["cd '/c/Users/Anna Lee/shop'", 'C:/Users/Anna Lee/', "cd '~/shop'"],
    ['file:///C:/Users/Anna%20L%C3%B6w/a.mjs', 'C:\\Users\\Anna L\u00f6w', 'file:///~/a.mjs'],
    [String.raw`C:\Users\ANNALE~1\AppData\Local\Temp`, 'C:/Users/Anna Lee', String.raw`~\AppData\Local\Temp`],
    [String.raw`~\.claude\projects\C--Users-anna-bakery and c--users-annabel`, 'C:/Users/anna', String.raw`~\.claude\projects\~-bakery and c--users-annabel`],
    // macOS and Linux
    ['/Users/anna.lee/a.ts, file:///Users/anna.lee/a.mjs and -Users-anna-lee-bakery', '/Users/anna.lee', '~/a.ts, file://~/a.mjs and ~-bakery'],
    ['bash: /home/anna/.bashrc: line 3 and "/home/anna"', '/home/anna', 'bash: ~/.bashrc: line 3 and "~"'],
    // Other folders, whose names only begin so or look so, and a home folder that names nobody
    [String.raw`C:\Users\annabel C:\Users\anna-old C:\Users\anna.lee`, 'C:/Users/anna', String.raw`C:\Users\annabel C:\Users\anna-old C:\Users\anna.lee`],
    ['/home/a.b+c/x, /home/axb+c and /HOME/a.b+c', '/home/a.b+c', '~/x, /home/axb+c and /HOME/a.b+c'],
    ['npm --root src/root/index.ts', '/root', 'npm --root src/root/index.ts'],
  ]
  for (const [text, home, told] of cases) expect([text, home, withoutHome(text, home)]).toEqual([text, home, told])
})
