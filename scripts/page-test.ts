// Builds the page a person decides on, opens it in this computer's browser, at five widths and with the network refused,
// answers it, by a script and once by touch, mouse and keys, and ends with 0 where all it has to show stands there, what was marked
// is kept and the button gives it back word for word:
// node scripts/page-test.ts
//
// `/orchestra:do show` builds it in real runs of Claude Code, in a throwaway work with a configuration folder of its own,
// which calls no model and needs no sign-in. On Windows start it in Git Bash, whose `bash` runs scripts/candidate.sh.
// The page has one item for each thing the parts in scripts/page/ look at. What the button gives back is seen on its next
// round, with the items of tests/blocks.ts.
// The parts run in a copy of the page, and no test code stands in the page itself.

import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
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
/** The fixed words that some opening has shown. */
const shownWords = new Set<string>()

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
  const told = type(folder, `/orchestra:do show title="The new website" language=en-GB items='${JSON.stringify(items)}'`, '-c')
  const path = / by its whole path, (.+?\.html),/.exec(told)?.[1]
  if (path === undefined) throw new Error(`show named no page:\n${told}`)
  // Each fixed word becomes a planted one, so that a word written into the template is told from it.
  const words = Object.entries(fixedWords).map(([key, word]) => [key, word.includes('{n}') ? `{n} ~${key}~` : `~${key}~`])
  return readFileSync(path, 'utf8').replace(JSON.stringify(fixedWords), JSON.stringify(Object.fromEntries(words)))
}

/** The items whose answers are the block of tests/blocks.ts. */
function planAnswers(): readonly PageItem[] {
  // The browser gives the line end of Windows back as another one, which is no change of the person's.
  return blockCases.map(({ kind, recommended, mark }, at) => ({
    kind,
    question: 'Is this right?',
    // Of those left as they stand a list recommends its second answer, which a folded card shows alone.
    ...(recommended === undefined ? {} : { recommended: kind === 'choose' && mark === undefined ? 'B' : recommended, reason: 'It is short.' }),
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
      short: 'Start page',
      recommended: 'B',
      reason: 'It names the prices.',
      options: [
        { name: 'The view', exhibits: [picture('A photo of hills', 'Phone')] },
        { name: 'The rooms', line: 'A list first.', exhibits: [picture('A list of rooms', 'Phone', 401), picture('One room', 'Phone, further down', 403)] },
        { name: 'Nothing', line: 'The search leads to the rooms.' },
        { name: 'The dates', line: 'A calendar first.', exhibits: [picture('A calendar', 'Phone', 402)] },
      ],
    },
    {
      kind: 'choose',
      question: 'How do guests ask? <img src=x onerror=x()>',
      options: [
        { name: 'Per Formular', meaning: 'With a form', language: 'de', line: 'By hand.', exhibits: [{ text: 'Bitte ausfüllen.', where: 'Above the form', meaning: 'Please fill in.', language: 'de-AT' }] },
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
    { kind: 'approve', question: 'Does the farm close in January?', line: `The heating is repaired then. ${'It takes about two weeks. '.repeat(8)}\nGuests are told in the autumn.`, problem: 'A guest who has booked stands in the cold.', example: 'A family books in October.\nhttps://example.org/heating' },
    { kind: 'approve', question: 'May the sign be shorter?', exhibits: [{ text: 'Please close the gate behind you.', where: 'Today' }, { text: 'Close the gate.', where: 'New' }] },
    {
      kind: 'approve',
      question: 'And this answer to late guests?',
      exhibits: [{ text: 'In winter\r\nWir haben zu.\r\nBis zum Frühling!\r\n\r\nIn summer\r\nBitte ruft an.', meaning: '\nWe are closed.\nSee you in spring!\n\n\nPlease call.', language: 'de', where: 'The answer' }],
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
  return `${opened}<script>addEventListener('pageshow', async () => {
  const answered = ${JSON.stringify({ block: block.replace('k3f2', id), cases: blockCases }).replaceAll('<', '\\u003c')}
  const seenWords = new Set()
  ${sources.join('\n')}
  const misses = []
  let count = 0
  const check = (name, seen, wanted) => {
    count += 1
    const texts = [JSON.stringify(seen), JSON.stringify(wanted)]
    if (texts[0] !== texts[1]) misses.push({ name, seen: String(texts[0]), wanted: String(texts[1]) })
  }
  const size = [innerWidth, innerHeight]
  addEventListener('error', ({ message }) => misses.push({ name: 'no script of the page fails', seen: message, wanted: '' }))
  addEventListener('unhandledrejection', ({ reason }) => misses.push({ name: 'no script of the page fails', seen: String(reason), wanted: '' }))
  try {
    for (const part of [${parts.join(', ')}]) await part(check, JSON.parse(document.getElementById('data').textContent))
  } catch (error) {
    misses.push({ name: 'the parts run to their end', seen: String(error), wanted: '' })
  }
  document.body.dataset.found = encodeURIComponent(JSON.stringify({ size, count, misses, words: [...seenWords] }))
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
  const height = 900
  const flags = [
    ...browserFlags(system, join(folder, `profile-${String(width)}`), { width, height, scale: 1 }),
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
  const result = JSON.parse(decodeURIComponent(found)) as { size: readonly number[]; count: number; misses: readonly Finding[]; words: readonly string[] }
  for (const word of result.words) shownWords.add(word)
  console.log(`${String(width)} pixels${state === undefined ? '' : `, ${state}`}: ${String(result.count)} checks, ${String(result.misses.length)} missed`)
  const [seen, wanted] = [result.size.join(' by '), `${String(width)} by ${String(height)}`]
  return seen === wanted ? result.misses : [{ name: 'the page has the size asked for', seen, wanted }, ...result.misses]
}

/** Speaks to the browser over its pipe (https://chromedevtools.github.io/devtools-protocol/), without a port. */
function connect(browser: string, folder: string) {
  const flags = [...browserFlags(system, join(folder, 'profile-touch'), { width: 390, height: 844, scale: 1 }), '--remote-debugging-pipe', 'about:blank']
  const child = spawn(browser, flags, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const [, , , commands, answers] = child.stdio as unknown as readonly [null, null, null, Writable, Readable]
  const waiting = new Map<number, (answer: Answer) => void>()
  let text = ''
  answers.setEncoding('utf8').on('data', (piece: string) => {
    const messages = (text + piece).split('\0')
    text = messages.pop() ?? ''
    for (const message of messages.map((one) => JSON.parse(one) as Answer)) waiting.get(message.id ?? 0)?.(message)
  })
  let last = 0
  const call = (method: string, params: object = {}, sessionId?: string): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      last += 1
      waiting.set(last, ({ error, result = {} }) => {
        if (error === undefined) resolve(result)
        else reject(new Error(`${method}: ${error.message}`))
      })
      commands.write(`${JSON.stringify({ id: last, method, params, sessionId })}\0`)
    })
  const ended = new Promise((resolve) => child.once('exit', resolve))
  return { call, close: () => Promise.all([call('Browser.close'), ended]) }
}

interface Answer {
  readonly id?: number
  readonly result?: Record<string, unknown>
  readonly error?: { readonly message: string }
}

/** What only a finger, a mouse and the keys can show, on the page as a phone, a tablet and a computer have it. */
async function drive(call: ReturnType<typeof connect>['call'], file: string): Promise<readonly Finding[]> {
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = (await call('Target.attachToTarget', { targetId, flatten: true })) as { readonly sessionId: string }
  const send = (method: string, params?: object) => call(method, params, sessionId)
  const turn = async (width: number, height: number) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
    await wait(400)
  }
  await turn(390, 844)
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Page.enable')
  await send('Page.navigate', { url: pathToFileURL(file).href })

  const evaluate = async (expression: string): Promise<unknown> => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (exceptionDetails !== undefined) throw new Error(JSON.stringify(exceptionDetails))
    return (result as { readonly value?: unknown }).value
  }
  // A busy computer takes longer than a second for it. The blank page before it counts as loaded too.
  const isLoaded = "location.protocol === 'file:' && document.readyState === 'complete'"
  for (let tries = 0; tries < 200 && (await evaluate(isLoaded)) !== true; tries += 1) await wait(100)
  /** Puts a finger down at the middle of an element, moves it by `distance` to the side, and lifts it. */
  const touch = async (element: string, distance = 0) => {
    const steps = distance === 0 ? 0 : 6
    // Chromium takes a finger that rests for 40 milliseconds between two events for a still one, so a slow computer would lose
    // the speed of the swipe. So each event has its own time.
    const start = Date.now() / 1000
    const timeOf = (step: number) => start + step * 0.012
    const [x = 0, y = 0] = (await evaluate(`(() => { const { left, top, width, height } = ${element}.getBoundingClientRect(); return [left + width / 2, top + height / 2] })()`)) as number[]
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp: timeOf(0) })
    for (let step = 1; step <= steps; step += 1) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (distance * step) / steps, y }], timestamp: timeOf(step) })
      await wait(12)
    }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: timeOf(steps + 1) })
    // Longer than the bar stays away after a field, and than the pictures take to come to rest.
    await wait(1000)
  }
  const pressSpace = async () => {
    const key = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }
    await send('Input.dispatchKeyEvent', { type: 'keyDown', text: ' ', ...key })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
  }
  const findings: Finding[] = []
  let count = 0
  const check = (name: string, seen: unknown, wanted: unknown) => {
    count += 1
    const [one = '', other = ''] = [seen, wanted].map((value) => JSON.stringify(value))
    if (one !== other) findings.push({ name, seen: one, wanted: other })
  }

  // A browser that no longer knows a flag of `browserFlags` says nothing, and a file that `render` draws could then tell a
  // stranger that it was opened.
  const server = createServer((_, response) => response.end()).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  const reached = await evaluate(`Promise.all([
    fetch('${address}', { mode: 'no-cors' }).then(() => 'by a request', () => null),
    new Promise((resolve) => {
      const peer = new RTCPeerConnection()
      peer.onicecandidate = ({ candidate }) => resolve(candidate?.candidate || null)
      peer.createDataChannel('')
      peer.setLocalDescription()
    }),
  ])`)
  server.close()
  check('a page in a file reaches no address, neither by a request nor by WebRTC', reached, [null, null])

  const { nodes } = (await send('Accessibility.getFullAXTree')) as { readonly nodes: readonly { readonly role?: { readonly value: string }; readonly name?: { readonly value: string } }[] }
  const spoken = nodes.filter(({ role }) => role?.value === 'radio').map(({ name }) => name?.value)
  check("a screen reader gets an answer's letter and its name as two words", spoken.includes('A Per Formular'), true)

  const cards = "document.querySelectorAll('.item')"
  const pictures = `${cards}[0].querySelector('.pictures')`
  const inView = () => evaluate(`Math.round(${pictures}.scrollLeft / ${pictures}.clientWidth)`)
  await evaluate(`${cards}[0].querySelector('.tabs button').click(); ${pictures}.scrollIntoView({ block: 'center' })`)
  await wait(100)
  await touch(pictures, -50)
  check('a light swipe ends at the next picture', await inView(), 1)
  const chosen = (card: string) => evaluate(`${card}.querySelector(':checked')?.value ?? null`)
  check('looking chooses nothing', await chosen(`${cards}[0]`), null)

  // The option's name, where its button lies, has left the window above, and "Choose" stands at half its height.
  const act = `[...${cards}[0].querySelectorAll('.act')].find((each) => each.checkVisibility({ visibilityProperty: true }))`
  await evaluate(`scrollBy(0, ${act}.closest('.answer').getBoundingClientRect().top + 80)`)
  await wait(100)
  const placed = await evaluate('scrollY')
  await touch(act)
  check('a tap on "Choose" chooses, and the page stays where it is', [await chosen(`${cards}[0]`), (await evaluate('scrollY')) === placed], ['B', true])
  await evaluate(`${cards}[0].querySelector(':checked').click()`)

  const last = `${cards}[${cards}.length - 1]`
  const first = `${last}.querySelector('.answer')`
  await evaluate(`${last}.scrollIntoView({ block: 'end' })`)
  const answers: unknown[] = []
  for (const act of [() => touch(first), () => touch(first), pressSpace, pressSpace]) {
    if (act === pressSpace) await evaluate(`${first}.querySelector('input').focus({ preventScroll: true })`)
    await act()
    answers.push(await chosen(last))
  }
  check('a second tap takes an answer back, and so does the space bar', answers, ['fits', null, 'fits', null])

  await touch(first)
  await touch(`${last}.querySelector('.add')`)
  await send('Input.insertText', { text: `${'A line of a note that goes on.\n'.repeat(15)}The last line.` })
  await wait(400)
  // The keyboard of a phone with the line above it takes 381 pixels, of which a page in a frame is not told.
  const stands = `(() => {
    const field = document.activeElement
    const [box, strip] = [field, ${last}.querySelector('.strip')].map((element) => element.getBoundingClientRect())
    // A browser leaves the field's lower padding out of view.
    const isEndSeen = field.scrollTop + field.clientHeight >= field.scrollHeight - 16
    return [field.matches('textarea'), Math.round(strip.top), box.top >= strip.bottom, box.bottom <= 844 - 381, isEndSeen]
  })()`
  check('a note opened after an answer stands below its strip and above the keyboard, with its last line', await evaluate(stands), [true, 0, true, true, true])
  await evaluate('document.activeElement.blur()')
  await wait(400)
  // Whether a field is written in, and the distances from the last card to the bar and from the bar to the lower edge.
  const barStands = async () => {
    const [isWriting, below, toEdge] = (await evaluate(`(() => {
      const bar = document.querySelector('.bar').getBoundingClientRect()
      return [document.activeElement.matches('textarea'), bar.top - ${last}.getBoundingClientRect().bottom, Math.round(innerHeight - bar.bottom)]
    })()`)) as readonly [boolean, number, number]
    return { isWriting, isBelow: below >= 0 && below < 40, isAtEdge: toEdge === 0 }
  }
  const add = `${cards}[0].querySelector('.add')`
  await evaluate(`${add}.scrollIntoView({ block: 'center' })`)
  await wait(100)
  await touch(add)
  check('while a note is written the bar waits right below the last card', await barStands(), { isWriting: true, isBelow: true, isAtEdge: false })
  await evaluate('document.activeElement.blur()')
  await wait(400)
  check('after it the bar is back at the lower edge', await barStands(), { isWriting: false, isBelow: false, isAtEdge: true })

  // As a tablet does where it is turned: wide the list stands beside the questions, and narrow in the overview.
  const row = (at: string) => `document.querySelectorAll('.rows button')[${at}]`
  await turn(1100, 700)
  await evaluate(`${cards}[2].scrollIntoView()`)
  await wait(400)
  check('on a wide screen the list marks the question that is read', await evaluate(`[${row('2')}.checkVisibility(), ${row('2')}.ariaCurrent]`), [true, 'true'])

  // Written in a wide window, the last note gets its room below as well, and the list beside it stays where it is.
  await turn(1180, 820)
  await evaluate('scrollTo(0, document.body.scrollHeight)')
  await touch(`${last}.querySelector('textarea[name^="note-"]')`)
  const besides = `(() => {
    const [side, field] = ['.side', ':focus'].map((element) => document.querySelector(element).getBoundingClientRect())
    return [document.activeElement.matches('textarea'), Math.round(side.top), field.top < 100]
  })()`
  check('on a wide touch screen a note is written near the top, and the list stays beside it', await evaluate(besides), [true, 0, true])
  await evaluate('document.activeElement.blur()')
  await wait(400)

  // Where a computer has a mouse. A picture is judged by its colours, so nothing may lie on it. Linux without a mouse has no such
  // rule, so there the check shows nothing.
  await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 820, deviceScaleFactor: 1, mobile: false })
  const washes: unknown[] = []
  for (const element of ['.add', '.zoom:not([hidden])']) {
    const one = `[...document.querySelectorAll('.item ${element}')].find((each) => each.checkVisibility({ visibilityProperty: true }))`
    await evaluate(`${one}.scrollIntoView({ block: 'center' })`)
    const [x = 0, y = 0] = (await evaluate(`(() => { const { left, top, width, height } = ${one}.getBoundingClientRect(); return [left + width / 2, top + height / 2] })()`)) as number[]
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await wait(100)
    washes.push(await evaluate(`[${one}.matches(':hover'), getComputedStyle(${one}).backgroundImage]`))
  }
  check('under a mouse neither a picture nor "Add a note" is shaded', washes, [[true, 'none'], [true, 'none']])

  // Narrower than the columns, where the name of the option in view lies free of its button.
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 820, deviceScaleFactor: 1, mobile: false })
  await wait(400)
  const name = `${act}.closest('.answer').querySelector('.name')`
  const before = await chosen(`${cards}[0]`)
  await evaluate(`${name}.scrollIntoView({ block: 'center' })`)
  const [left = 0, right = 0, y = 0] = (await evaluate(`(() => { const { left, right, top, height } = ${name}.getBoundingClientRect(); return [left, right, top + height / 2] })()`)) as number[]
  const button = { button: 'left', buttons: 1, clickCount: 1, y }
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: left + 1, ...button })
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: right - 1, ...button })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: right - 1, ...button, buttons: 0 })
  check("dragging over an option's name selects it and changes no answer", [await evaluate('String(getSelection())'), await chosen(`${cards}[0]`)], ['The rooms', before])
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })

  await turn(390, 844)
  const told = `[...${cards}[0].querySelectorAll('.panel > .answer')].filter((answer) => answer.checkVisibility({ visibilityProperty: true })).map((answer) => answer.querySelector('input').value)`
  check('narrow again, the list is away and the recommended option is told', await evaluate(`[${row('2')}.checkVisibility(), ...${told}]`), [false, 'B'])
  console.log(`by touch, mouse and keys: ${String(count)} checks, ${String(findings.length)} missed`)
  return findings
}

// Elsewhere on Windows `bash` is the one of WSL, which would run the script in Linux, with a path it cannot read.
if (system === 'windows' && process.env.MSYSTEM === undefined) throw new Error('Start this in Git Bash')
const template = readFileSync(new URL('../pages/decide.html', import.meta.url), 'utf8')
const forbidden = template.match(/\b(alert|confirm|prompt)\s*\(|\bon(touch|pointer)\w*|['"](touch|pointer)\w*['"]/g) ?? []
for (const use of forbidden) console.error(`pages/decide.html: ${use} has no place in the page`)
// By its real name: Windows can give a short one, such as RUNNER~1, and a Mac a link, and Claude Code then takes the pictures
// for files outside the project.
const folder = mkdtempSync(join(realpathSync.native(tmpdir()), 'orchestra-page-'))
let missed = forbidden.length
try {
  const file = join(folder, 'page.html')
  const browser = findBrowser()
  type(folder, `/orchestra:do open work=website kind=research request='["Look at the website."]'`)
  // Inside the project, since `show` takes no picture that Claude Code would ask about.
  const page = show(folder, planItems(join(folder, 'run', 'work')))
  const answers = show(folder, planAnswers())
  for (const opening of openings) {
    writeFileSync(file, addParts(opening.state?.endsWith('with answers') === true ? answers : page, opening))
    for (const { name, seen, wanted } of open(browser, folder, file, opening)) {
      missed += 1
      console.error(`${String(opening.width)} pixels: ${name}\n  seen:   ${seen}\n  wanted: ${wanted}`)
    }
  }
  for (const word of Object.keys(fixedWords).filter((key) => !shownWords.has(key))) {
    missed += 1
    console.error(`the word "${word}" shows nowhere`)
  }
  writeFileSync(file, page)
  const { call, close } = connect(browser, folder)
  try {
    for (const { name, seen, wanted } of await drive(call, file)) {
      missed += 1
      console.error(`by touch, mouse and keys: ${name}\n  seen:   ${seen}\n  wanted: ${wanted}`)
    }
  } finally {
    // A browser that still runs would keep the folder from being deleted.
    await close()
  }
} finally {
  // The browser's last processes let go of the profile a moment after it ended.
  rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}
process.exitCode = missed === 0 ? 0 : 1
