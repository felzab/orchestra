// Builds the page a person decides on, opens it in this computer's browser, at five widths and with the network refused,
// answers it, and ends with 0 where all it has to show stands there, what was marked is kept and the button gives it back
// word for word:
// node scripts/page-test.ts
//
// `/orchestra:do show` builds it in real runs of Claude Code, in a throwaway work with a configuration folder of its own,
// which calls no model and needs no sign-in. On Windows start it in Git Bash, whose `bash` runs scripts/candidate.sh.
// The page has one item for each thing the parts in scripts/page/ look at. What the button gives back is seen on its next
// round, with the items of tests/blocks.ts.
// The parts run in a copy of the page, and no test code stands in the page itself.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import { browserFlags, browserPlaces } from '../mod/core/browser.ts'
import type { PageItem } from '../mod/core/page-input.ts'
import { fixedWords } from '../mod/text/page-input.ts'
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

/** Runs a command of orchestra's in Claude Code and gives its answer. All that the run leaves stands in the folder. */
function type(folder: string, command: string, ...flags: readonly string[]): string {
  const { error, status, stdout, stderr } = spawnSync('bash', ['candidate.sh', join(folder, 'run'), command, ...flags], {
    cwd: import.meta.dirname,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_CONFIG_DIR: join(folder, 'config') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (error !== undefined) throw error
  if (status !== 0) throw new Error(`"${command.slice(0, 40)}" ended with ${String(status)}:\n${stdout}${stderr}`)
  return stdout
}

/** Has `show` build the next round of the page in the conversation that `open` began, and gives the page. */
function show(folder: string, items: readonly PageItem[]): string {
  // Each fixed word is a planted one, so that a word written into the template is told from it.
  const words = Object.entries(fixedWords).map(([key, word]) => [key, word.includes('{n}') ? `{n} ~${key}~` : `~${key}~`])
  const fields = `words='${JSON.stringify(Object.fromEntries(words))}' items='${JSON.stringify(items)}'`
  const told = type(folder, `/orchestra:do show title="The new website" language=de ${fields}`, '-c')
  const path = / is built: (.+\.html)$/m.exec(told)?.[1]
  if (path === undefined) throw new Error(`show named no page:\n${told}`)
  return readFileSync(path, 'utf8')
}

/** The items whose answers are the block of tests/blocks.ts. */
function planAnswers(): readonly PageItem[] {
  // The browser gives the line end of Windows back as another one, which is no change of the person's.
  return blockCases.map(({ kind, recommended }, at) => ({
    kind,
    question: 'Is this right?',
    ...(recommended === undefined ? {} : { recommended, reason: 'It is short.' }),
    heading: at < 10 ? 'The shop' : 'The letters',
    ...(kind === 'choose'
      ? { options: ['One', 'Two', 'Three'].map((name) => ({ name, line: 'A line.' })) }
      : { exhibits: [{ text: 'Your order\r\nwas sent.' }] }),
  }))
}

/** Writes a black picture into the folder, as a PNG (https://www.w3.org/TR/png-3/), and gives its path. */
function draw(folder: string, width: number, height: number): string {
  const number = (value: number) => {
    const bytes = Buffer.alloc(4)
    bytes.writeUInt32BE(value)
    return bytes
  }
  const chunk = (name: string, data: Buffer) => {
    const named = Buffer.concat([Buffer.from(name), data])
    return Buffer.concat([number(data.length), named, number(crc32(named))])
  }
  // One byte of grey for each pixel, and before each row one that says it is not filtered.
  const head = Buffer.concat([number(width), number(height), Buffer.from([8, 0, 0, 0, 0])])
  const rows = deflateSync(Buffer.alloc((width + 1) * height))
  // Git Bash makes one backslash of two in what it is started with, and JSON writes two for each of a path.
  const path = join(folder, `${String(width)}-${String(height)}.png`).replaceAll('\\', '/')
  const signature = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')
  writeFileSync(path, Buffer.concat([signature, chunk('IHDR', head), chunk('IDAT', rows), chunk('IEND', Buffer.alloc(0))]))
  return path
}

function planItems(folder: string): readonly PageItem[] {
  // `show` refuses options with the same picture, so each has a height of its own.
  const picture = (text: string, caption: string, height = 400) => ({ file: draw(folder, 720, height), text, caption, scale: 2 }) as const
  return [
    {
      kind: 'choose',
      question: 'Which start page?',
      line: 'Most guests come from a search.\nPrices stand on the second page today: https://example.org/prices, or\nhttps://example.org/prices?from=search&to=rooms\nBoth stay.',
      recommended: 'B',
      reason: 'It names the prices.',
      options: [
        { name: 'The view', line: 'A photo first.', exhibits: [picture('A photo of hills', 'Phone')] },
        { name: 'The rooms', line: 'A list first.', exhibits: [picture('A list of rooms', 'Phone', 401), picture('One room', 'Phone, further down', 403)] },
        { name: 'Nothing', line: 'The search leads to the rooms.' },
        { name: 'The dates', line: 'A calendar first.', exhibits: [picture('A calendar', 'Phone', 402)] },
      ],
    },
    {
      kind: 'choose',
      question: 'How do guests ask? <img src=x onerror=x()>',
      options: [
        { name: 'Per Formular', meaning: 'With a form', line: 'By hand.', exhibits: [{ text: 'Bitte ausfüllen.', where: 'Above the form', meaning: 'Please fill in.' }] },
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
      exhibits: [{ file: draw(folder, 1440, 1400), text: 'The old menu', caption: 'Before' }, picture('The new menu', 'After <img src=x onerror=x()>')],
    },
    {
      kind: 'approve',
      heading: 'W'.repeat(120),
      question: 'Does the letter say it right?',
      exhibits: [{ text: 'Dear neighbours </script>,\n\nplease leave your gate open.', where: 'The letter' }],
    },
    { kind: 'approve', question: 'Does the farm close in January?', line: `The heating is repaired then. ${'It takes about two weeks. '.repeat(8)}\nGuests are told in the autumn.` },
    {
      kind: 'approve',
      question: 'And this answer to late guests?',
      exhibits: [{ text: 'In winter\r\nWir haben zu.\r\nBis zum Frühling!\r\n\r\nIn summer\r\nBitte ruft an.', meaning: '\nWe are closed.\nSee you in spring!\n\n\nPlease call.', where: 'The answer' }],
    },
  ]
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
  // The id is a new one for each work.
  const id = /"page":"(\w+)"/.exec(page)?.[1] ?? ''
  return `${opened}<script>const answered = ${JSON.stringify({ block: block.replace('k3f2', id), cases: blockCases }).replaceAll('<', '\\u003c')}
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

// Elsewhere on Windows `bash` is the one of WSL, which would run the script in Linux, with a path it cannot read.
if (system === 'windows' && process.env.MSYSTEM === undefined) throw new Error('Start this in Git Bash')
const template = readFileSync(new URL('../pages/decide.html', import.meta.url), 'utf8')
const forbidden = template.match(/\b(alert|confirm|prompt)\s*\(|\bon(touch|pointer|key)\w*|['"](touch|pointer|key(down|up|press))\w*['"]/g) ?? []
for (const use of forbidden) console.error(`pages/decide.html: ${use} has no place in the page`)
const folder = mkdtempSync(join(tmpdir(), 'orchestra-page-'))
let missed = forbidden.length
try {
  const file = join(folder, 'page.html')
  const browser = findBrowser()
  type(folder, `/orchestra:do open work=website kind=research request='["Look at the website."]'`)
  const page = show(folder, planItems(folder))
  const answers = show(folder, planAnswers())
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
