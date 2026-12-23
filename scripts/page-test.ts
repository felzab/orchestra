// Opens the page a person decides on in this computer's browser, at five widths and with the network refused, answers it, and
// ends with 0 where all it has to show stands there, what was marked is kept and the button gives it back word for word:
// node scripts/page-test.ts [<a built page>]
//
// Without an argument it fills pages/decide.html by hand, with one item for each thing the parts in scripts/page/ look at.
// A built page has to hold such items too. What the button gives back is seen on a page of its own, with the items of
// tests/blocks.ts.
// The parts run in a copy of the page, and no test code stands in the page itself.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { browserFlags, browserPlaces } from '../mod/core/browser.ts'
import { block, blockCases } from '../tests/blocks.ts'

/** One start of the browser on the page. Those of one width share a profile, and so what the page has stored. */
interface Opening {
  readonly width: number
  /** Functions of the files in scripts/page/, which run in this order. */
  readonly parts: readonly string[]
  readonly state?: 'opened again' | 'the next round' | 'without storage' | 'a local file with answers' | 'a published page with answers'
}

const openings: readonly Opening[] = [
  ...[320, 360, 390, 768, 1440].map((width) => ({ width, parts: ['look', 'marks'] })),
  { width: 390, parts: ['kept'], state: 'opened again' },
  { width: 390, parts: ['fresh'], state: 'the next round' },
  { width: 390, parts: ['fresh', 'marks', 'filledIn'], state: 'without storage' },
  // Widths whose profiles hold no marks of the second round.
  { width: 320, parts: ['copies'], state: 'a local file with answers' },
  { width: 360, parts: ['sends'], state: 'a published page with answers' },
]
const files = ['look', 'marks', 'send']

interface Finding {
  readonly name: string
  readonly seen: string
  readonly wanted: string
}

/** The page's fixed words, each of them a planted one. */
function plantWords(): Readonly<Record<string, string>> {
  const keys = 'send copy marked recommendedCount needsAnswer recommended fits change none note fullSize close sent copied copyByHand tooLong'
  const counted = ['marked', 'recommendedCount', 'needsAnswer', 'fullSize']
  return Object.fromEntries(keys.split(' ').map((key) => [key, counted.includes(key) ? `{n} ~${key}~` : `~${key}~`]))
}

function fillIn(template: string, items: readonly object[], more: object): string {
  const numbered = items.map((item, at) => ({ ...item, number: at + 1 }))
  const data = { title: 'The new website', page: 'k3f2', words: plantWords(), pictures: {}, ...more, items: numbered }
  return template.replace('id="data"></script>', () => `id="data">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`)
}

/** The page whose answers are the block of tests/blocks.ts. */
function fillAnswers(template: string): string {
  // The browser gives the line end of Windows back as another one, which is no change of the person's.
  const items = blockCases.map(({ kind, recommended }) => ({
    kind,
    question: 'Is this right?',
    ...(recommended === undefined ? {} : { recommended, reason: 'It is short.' }),
    ...(kind === 'choose'
      ? { options: ['One', 'Two', 'Three'].map((name) => ({ name, line: 'A line.' })) }
      : { exhibits: [{ text: 'Your order\r\nwas sent.' }] }),
  }))
  return fillIn(template, items, { round: 2 })
}

function fill(template: string): string {
  const draw = (width: number) => {
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="400"><rect width="100%" height="100%"/></svg>`
    return `data:image/svg+xml;base64,${Buffer.from(drawing).toString('base64')}`
  }
  const pictures = { aa11: draw(600), bb22: draw(1440) }
  const picture = (text: string, caption?: string) => ({ file: 'aa11', text, caption, scale: 2 })
  const items = [
    {
      kind: 'choose',
      question: 'Which start page?',
      recommended: 'B',
      reason: 'It names the prices.',
      options: [
        { name: 'The view', line: 'A photo first.', exhibits: [picture('A photo of hills', 'Phone')] },
        { name: 'The rooms', line: 'A list first.', exhibits: [picture('A list of rooms', 'Phone')] },
        { name: 'The dates', line: 'A calendar first.', exhibits: [picture('A calendar', 'Phone')] },
      ],
    },
    {
      kind: 'choose',
      question: 'How do guests ask? <img src=x onerror=x()>',
      options: [
        { name: 'A form', line: 'By hand.' },
        { name: 'At once </script>', line: 'The calendar takes it.' },
        { name: 'By phone', line: 'In the hours named.' },
      ],
    },
    {
      kind: 'approve',
      heading: 'W'.repeat(120),
      question: 'Is the shorter menu right?',
      line: 'Eight entries became three.',
      recommended: 'fits',
      reason: 'Five were never opened.',
      exhibits: [{ file: 'bb22', text: 'The old menu', caption: 'Before' }, picture('The new menu', 'After')],
    },
    {
      kind: 'approve',
      heading: 'W'.repeat(120),
      question: 'Does the letter say it right?',
      exhibits: [{ text: 'Dear neighbours,\n\nplease leave your gate open.', where: 'The letter' }],
    },
    { kind: 'approve', question: 'Does the farm close in January?', line: 'The heating is repaired then.' },
    { kind: 'approve', question: 'And this answer to late guests?', exhibits: [{ text: 'We are closed.' }] },
  ]
  return fillIn(template, items, { language: 'de', round: 1, pictures })
}

/** The page with the parts behind its own script. They write what they found into the page, as one encoded text. */
function addParts(page: string, { parts, state }: Opening): string {
  const sources = files.map((name) => readFileSync(new URL(`page/${name}.js`, import.meta.url), 'utf8'))
  const refusal = "<script>Object.defineProperty(window, 'localStorage', { get() { throw new Error('refused') } })</script>"
  // The calls of the page's runtime wait here for what the part answers.
  const runtime = '<script>const asked = []; window.claude = { use: (name) => new Promise((answer) => asked.push({ name, answer })) }</script>'
  let opened = page
  if (state === 'without storage') opened = page.replace('<head>', `<head>${refusal}`)
  if (state === 'the next round') opened = page.replace(/"round":(\d+)/, (_, round) => `"round":${String(Number(round) + 1)}`)
  if (state === 'a published page with answers') opened = page.replace('<head>', `<head>${runtime}`)
  return `${opened}<script>const answered = ${JSON.stringify({ block, cases: blockCases }).replaceAll('<', '\\u003c')}
${sources.join('\n')}
addEventListener('pageshow', async () => {
  const misses = []
  let count = 0
  const check = (name, seen, wanted) => {
    count += 1
    const texts = [JSON.stringify(seen), JSON.stringify(wanted)]
    if (texts[0] !== texts[1]) misses.push({ name, seen: String(texts[0]), wanted: String(texts[1]) })
  }
  const width = innerWidth
  addEventListener('error', ({ message }) => misses.push({ name: 'no script of the page fails', seen: message, wanted: '' }))
  try {
    for (const part of [${parts.join(', ')}]) await part(check, JSON.parse(document.getElementById('data').textContent))
  } catch (error) {
    misses.push({ name: 'the parts run to their end', seen: String(error), wanted: '' })
  }
  document.body.dataset.found = encodeURIComponent(JSON.stringify({ width, count, misses }))
}, { once: true })</script>`
}

const system = ({ win32: 'windows', darwin: 'macos' } as const)[process.platform as string] ?? 'linux'

function findBrowser(): string {
  const folders = {
    windows: [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA],
    macos: ['/Applications', join(homedir(), 'Applications')],
    linux: (process.env.PATH ?? '').split(delimiter),
  }[system].flatMap((folder) => folder ?? [])
  for (const { path } of browserPlaces(system, folders)) {
    const [before = '', after] = path.split('*')
    if (after === undefined && existsSync(path)) return path
    if (after === undefined || !existsSync(before)) continue
    const versions = readdirSync(before).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    const found = versions.map((version) => before + version + after).find((program) => existsSync(program))
    if (found !== undefined) return found
  }
  throw new Error('No Chrome, Chromium or Edge was found on this computer')
}

/** What the parts found at one width. The exit code of the browser says nothing of it, so a missing result is a miss. */
function open(browser: string, folder: string, file: string, { width, state }: Opening): readonly Finding[] {
  const flags = [
    ...browserFlags(system, join(folder, `profile-${String(width)}`), { width, height: 900, scale: 1 }),
    '--host-resolver-rules=MAP * ~NOTFOUND',
    // Without a budget the page is printed before anything that is written later than at once.
    '--virtual-time-budget=10000',
    '--dump-dom',
  ]
  const { stdout } = spawnSync(browser, [...flags, pathToFileURL(file).href], {
    encoding: 'utf8',
    killSignal: 'SIGKILL',
    maxBuffer: 2 ** 28,
    timeout: 30_000,
  })
  const found = /data-found="([^"]+)"/.exec(stdout)?.[1]
  if (found === undefined) return [{ name: 'the page gives a result within 30 seconds', seen: 'none', wanted: 'one' }]
  const result = JSON.parse(decodeURIComponent(found)) as { width: number; count: number; misses: readonly Finding[] }
  console.log(`${String(width)} pixels${state === undefined ? '' : `, ${state}`}: ${String(result.count)} checks, ${String(result.misses.length)} missed`)
  if (result.width === width) return result.misses
  return [{ name: 'the page has the width asked for', seen: String(result.width), wanted: String(width) }, ...result.misses]
}

const template = readFileSync(new URL('../pages/decide.html', import.meta.url), 'utf8')
const [built] = process.argv.slice(2)
const forbidden = template.match(/\b(alert|confirm|prompt)\s*\(|\bon(touch|pointer|key)\w*|['"](touch|pointer|key(down|up|press))\w*['"]/g) ?? []
for (const use of forbidden) console.error(`pages/decide.html: ${use} has no place in the page`)
const folder = mkdtempSync(join(tmpdir(), 'orchestra-page-'))
let missed = forbidden.length
try {
  const file = join(folder, 'page.html')
  const page = built === undefined ? fill(template) : readFileSync(built, 'utf8')
  const answers = fillAnswers(template)
  const browser = findBrowser()
  for (const opening of openings) {
    writeFileSync(file, addParts(opening.state?.endsWith('with answers') === true ? answers : page, opening))
    for (const { name, seen, wanted } of open(browser, folder, file, opening)) {
      missed += 1
      console.error(`${String(opening.width)} pixels: ${name}\n  seen:   ${seen}\n  wanted: ${wanted}`)
    }
  }
} finally {
  // The browser's last processes let go of the profile a moment after it ended.
  rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}
process.exitCode = missed === 0 ? 0 : 1
