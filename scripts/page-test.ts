// Opens the page a person decides on in this computer's browser, at five widths and with the network refused, and ends with
// 0 where all it has to show stands there: node scripts/page-test.ts [<a built page>]
//
// Without an argument it fills pages/decide.html by hand, with one item for each thing the parts in scripts/page/ look at.
// A built page has to hold such items too.
// The parts run in a copy of the page, and no test code stands in the page itself.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { browserFlags, browserPlaces } from '../mod/core/browser.ts'

const widths = [320, 360, 390, 768, 1440]
/** Each is a file in scripts/page/ with a function of that name, and they run in this order. */
const parts = ['look']

interface Finding {
  readonly name: string
  readonly seen: string
  readonly wanted: string
}

function fill(template: string): string {
  const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400"/></svg>'
  const pictures = { aa11: `data:image/svg+xml;base64,${Buffer.from(drawing).toString('base64')}` }
  const picture = (text: string, caption?: string) => ({ file: 'aa11', text, caption })
  const keys = 'send copy marked recommendedCount needsAnswer recommended fits change none note fullSize close sent copied copyByHand tooLong'
  const counted = ['marked', 'recommendedCount', 'needsAnswer', 'fullSize']
  const words = Object.fromEntries(keys.split(' ').map((key) => [key, counted.includes(key) ? `{n} ~${key}~` : `~${key}~`]))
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
      exhibits: [picture('The old menu', 'Before'), picture('The new menu', 'After')],
    },
    {
      kind: 'approve',
      heading: 'W'.repeat(120),
      question: 'Does the letter say it right?',
      exhibits: [{ text: 'Dear neighbours,\n\nplease leave your gate open.', where: 'The letter' }],
    },
    { kind: 'approve', question: 'Does the farm close in January?', line: 'The heating is repaired then.' },
  ]
  const data = {
    title: 'The new website',
    language: 'de',
    page: 'k3f2',
    round: 1,
    words,
    pictures,
    items: items.map((item, at) => ({ ...item, number: at + 1 })),
  }
  const json = JSON.stringify(data).replaceAll('<', '\\u003c')
  return template.replace('id="data"></script>', () => `id="data">${json}</script>`)
}

/** The page with the parts behind its own script. They write what they found into the page, as one encoded text. */
function addParts(page: string): string {
  const sources = parts.map((part) => readFileSync(new URL(`page/${part}.js`, import.meta.url), 'utf8'))
  return `${page}<script>${sources.join('\n')}
addEventListener('load', async () => {
  const misses = []
  let count = 0
  const check = (name, seen, wanted) => {
    count += 1
    const texts = [JSON.stringify(seen), JSON.stringify(wanted)]
    if (texts[0] !== texts[1]) misses.push({ name, seen: String(texts[0]), wanted: String(texts[1]) })
  }
  const width = innerWidth
  try {
    for (const part of [${parts.join(', ')}]) await part(check, JSON.parse(document.getElementById('data').textContent))
  } catch (error) {
    misses.push({ name: 'the parts run to their end', seen: String(error), wanted: '' })
  }
  document.body.dataset.found = encodeURIComponent(JSON.stringify({ width, count, misses }))
})</script>`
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
function open(browser: string, folder: string, file: string, width: number): readonly Finding[] {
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
  console.log(`${String(width)} pixels: ${String(result.count)} checks, ${String(result.misses.length)} missed`)
  if (result.width === width) return result.misses
  return [{ name: 'the page has the width asked for', seen: String(result.width), wanted: String(width) }, ...result.misses]
}

const template = readFileSync(new URL('../pages/decide.html', import.meta.url), 'utf8')
const [built] = process.argv.slice(2)
const forbidden = template.match(/\b(alert|confirm|prompt)\s*\(|\bon(touch|pointer)\w*|['"](touch|pointer)\w*['"]/g) ?? []
for (const use of forbidden) console.error(`pages/decide.html: ${use} has no place in the page`)
const folder = mkdtempSync(join(tmpdir(), 'orchestra-page-'))
let missed = forbidden.length
try {
  const file = join(folder, 'page.html')
  writeFileSync(file, addParts(built === undefined ? fill(template) : readFileSync(built, 'utf8')))
  const browser = findBrowser()
  for (const width of widths) {
    for (const { name, seen, wanted } of open(browser, folder, file, width)) {
      missed += 1
      console.error(`${String(width)} pixels: ${name}\n  seen:   ${seen}\n  wanted: ${wanted}`)
    }
  }
} finally {
  // The browser's last processes let go of the profile a moment after it ended.
  rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}
process.exitCode = missed === 0 ? 0 : 1
