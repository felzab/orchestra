// Builds the page a person decides on, opens it in this computer's browser, at five widths and with the network refused,
// answers it, by a script and once by touch, mouse and keys, and ends with 0 where all it has to show stands there, what was marked
// is kept and the button gives it back word for word:
// node scripts/page-test.ts
//
// `show` itself builds it, with the stand-in for Claude Code that the tests of the mod have. The page has one item for each
// thing the parts in scripts/page/ look at. What the button gives back is seen on its next round, with the items of
// tests/blocks.ts, and what goes on into a further round on a third one with the same items.
// The parts run in a copy of the page, and no test code stands in the page itself. What claude.ai gives a published page, its
// database and its comments, is made up there.

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { crc32, deflateSync } from 'node:zlib'
import type { PageItem } from '../mod/core/page-input.ts'
import { fixedWords } from '../mod/text/pages.ts'
import { block, blockCases } from '../tests/blocks.ts'
import { browserFlags, findBrowser } from './page/browser.ts'

// By their addresses, since Node's types, by which this file is checked, and Claude Code's declare some of the same names.
const load = (path: string): Promise<unknown> => import(new URL(path, import.meta.url).href)
const { show } = (await load('../mod/ops/show.ts')) as {
  readonly show: ($: object, input: object) => Promise<{ readonly isDone: boolean; readonly text: string }>
}
const { makeEngine, standIn } = (await load('../tests/engine.ts')) as {
  readonly makeEngine: (given: object) => Engine
  readonly standIn: ($: object, calls: object) => object
}
const { data, me, workRecord } = (await load('../tests/records.ts')) as {
  readonly data: string
  readonly me: string
  readonly workRecord: (change: object) => object
}
interface Engine {
  readonly $: object
  readonly files: Map<string, string>
  readonly state: Map<string, unknown>
}

/** One start of the browser on the page. Those of one width share a profile, and so what the page has stored. */
interface Opening {
  readonly width: number
  /** Functions of the files in scripts/page/, which run in this order. */
  readonly parts: readonly string[]
  readonly state?: 'opened again' | 'the next round' | 'without storage' | 'a local file with answers' | 'a published page with answers' | 'a published page on another device' | 'the next round of the local file' | 'the next round of the published page'
}

const openings: readonly Opening[] = [
  ...[320, 360, 390, 768, 1440].map((width) => ({ width, parts: ['look', 'marks'] })),
  { width: 390, parts: ['kept'], state: 'opened again' },
  { width: 390, parts: ['fresh'], state: 'the next round' },
  { width: 390, parts: ['fresh', 'marks', 'filledIn'], state: 'without storage' },
  // Widths whose profiles hold no marks of the second round.
  { width: 320, parts: ['copies'], state: 'a local file with answers' },
  { width: 320, parts: ['goesOnHere'], state: 'the next round of the local file' },
  { width: 320, parts: ['goesOnHere'], state: 'the next round of the local file' },
  { width: 360, parts: ['sends'], state: 'a published page with answers' },
  { width: 360, parts: ['reopened'], state: 'a published page with answers' },
  { width: 414, parts: ['reopened'], state: 'a published page on another device' },
  // What the first one leaves in the database, the others find there.
  { width: 1440, parts: ['drafts'], state: 'a published page with answers' },
  { width: 1440, parts: ['reloaded'], state: 'a published page with answers' },
  { width: 768, parts: ['elsewhere'], state: 'a published page on another device' },
  { width: 1440, parts: ['goesOn'], state: 'the next round of the published page' },
  { width: 390, parts: ['isOver'], state: 'the next round of the published page' },
]
const files = ['look', 'marks', 'send', 'drafts']
/** The documents of the page's database, by their paths, as the last opening left them. */
let documents: Readonly<Record<string, unknown>> = {}
/** The fixed words that some opening has shown. */
const shownWords = new Set<string>()

interface Finding {
  readonly name: string
  readonly seen: string
  readonly wanted: string
}

/** Claude Code as `show` needs it, in a conversation that holds a work whose pages stay files. */
function openWork(template: string): Engine {
  const files = {
    '/plugin/pages/decide.html': template,
    [`${data}/my-settings.json`]: '{"publishPages":"never"}',
    [`${data}/works/shop/work.json`]: JSON.stringify(workRecord({})),
  }
  const engine = makeEngine({ conversation: me, env: { HOME: '/home/ada' }, files })
  engine.state.set('heldWork', 'shop')
  return { ...engine, $: standIn(engine.$, { tool: { check: () => Promise.resolve({ decision: 'allow' }) } }) }
}

/** Has `show` build the next round of the page, and gives the page. */
async function build({ $, files }: Engine, items: readonly PageItem[]): Promise<string> {
  const { isDone, text } = await show($, { title: 'The new website', language: 'en-GB', items })
  const path = / by its whole path, (.+?\.html),/.exec(text)?.[1] ?? ''
  const page = files.get(path)
  if (!isDone || page === undefined) throw new Error(`show named no page:\n${text}`)
  // Each fixed word becomes a planted one, so that a word written into the template is told from it.
  const words = Object.entries(fixedWords).map(([key, word]) => [key, word.includes('{n}') ? `{n} ~${key}~` : `~${key}~`])
  return page.replace(JSON.stringify(fixedWords), JSON.stringify(Object.fromEntries(words)))
}

/** The items whose answers are the block of tests/blocks.ts. */
function planAnswers(): readonly PageItem[] {
  return blockCases.map(({ kind, recommended, mark }, at) => ({
    kind,
    question: `Is this right, part ${String(at + 1)}?`,
    // Of those left as they stand a list recommends its second answer, which a folded card shows alone.
    ...(recommended === undefined ? {} : { recommended: kind === 'choose' && mark === undefined ? 'B' : recommended, reason: 'It is short.' }),
    heading: at < 10 ? 'The shop' : 'The letters',
    ...(kind === 'choose'
      ? { options: ['One', 'Two', 'Three'].map((name) => ({ name, line: 'A line.' })) }
      : { exhibits: [{ text: 'Your order was sent.' }] }),
  }))
}

/** Puts a black picture into the made-up project, as a PNG (https://www.w3.org/TR/png-3/), and gives its path. */
function draw({ files }: Engine, width: number, height: number): string {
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
  const path = `/shop/${String(width)}-${String(height)}.png`
  const signature = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')
  const png = Buffer.concat([signature, chunk('IHDR', head), chunk('IDAT', rows), chunk('IEND', Buffer.alloc(0))])
  files.set(path, png.toString('latin1'))
  return path
}

function planItems(engine: Engine): readonly PageItem[] {
  const picture = (text: string, caption: string | null, height = 400, width = 600) =>
    ({ file: draw(engine, width, height), text, ...(caption === null ? {} : { caption }), scale: 2 }) as const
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
        { name: 'The rooms', line: 'A list first.', exhibits: [picture('A list of rooms', 'Phone'), picture('One room', null)] },
        { name: 'Nothing', line: 'The search leads to the rooms.' },
        { name: 'The dates', line: 'A calendar first.', exhibits: [picture('A calendar', 'Phone, dark')] },
      ],
    },
    {
      kind: 'choose',
      question: 'How do guests ask? <img src=x onerror=x()>',
      options: [
        { name: 'Per Formular', meaning: 'With a form', language: 'de', line: 'By hand.', exhibits: [{ text: 'Bitte ausfüllen.', where: 'Above the form', meaning: 'Please fill in.', language: 'de-AT' }] },
        { name: 'At once </script>', line: 'The calendar takes it.' },
        { name: 'By phone in the hours that stand on the door and on the first page of the shop', line: 'In the hours named.' },
      ],
    },
    {
      kind: 'approve',
      heading: 'W'.repeat(120),
      question: 'Is the shorter menu right?',
      line: 'Eight entries became three.',
      recommended: 'fits',
      reason: 'Five were never opened.',
      exhibits: [{ file: draw(engine, 1440, 1400), text: 'The old menu', caption: 'Before' }, picture('The new menu', 'After <img src=x onerror=x()>')],
    },
    {
      kind: 'approve',
      heading: 'W'.repeat(120),
      question: 'Does the letter say it right?',
      exhibits: [{ text: 'Dear neighbours </script>,\n\nplease leave your gate open.', where: 'The letter' }],
    },
    { kind: 'approve', question: 'Does the farm close in January?', line: `The heating is repaired then. ${'It takes about two weeks. '.repeat(8)}\nGuests are told in the autumn.`, problem: 'A guest who has booked stands in the cold.', example: 'A family books in October.\nhttps://example.org/heating' },
    {
      kind: 'choose',
      question: 'Which way does the path go?',
      options: ['Left', 'Right', 'Over', 'Under the old railway bridge and then past the pond', 'Round'].map((name) => ({ name, exhibits: [picture(`A path that goes ${name}`, null, 1000, 500)] })),
    },
    { kind: 'approve', question: 'May the sign be shorter?', exhibits: [{ text: 'Please close the gate behind you.', where: 'Today' }, { text: 'Close the gate.', where: 'New' }] },
    {
      kind: 'approve',
      question: 'Is the page of the rooms right?',
      exhibits: [
        { ...picture('The rooms before', 'Before', 4000), view: 'Phone' },
        { ...picture('The rooms now', 'Now', 1300), view: 'Phone' },
        { ...picture('The rooms, short', 'Short'), view: 'Phone' },
        { ...picture('The rooms, wide', null), view: 'Computer' },
        { text: Array.from({ length: 40 }, (_, at) => `Room ${String(at + 1)} looks to the garden.`).join('\n'), where: 'The list' },
      ],
    },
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
  if (state?.includes(' published page') === true) opened = page.replace('<head>', `<head>${runtime}`)
  // The id is a new one for each work.
  const id = /"page":"(\w+)"/.exec(page)?.[1] ?? ''
  return `${opened}<script>addEventListener('pageshow', async () => {
  const answered = ${JSON.stringify({ block: block.replace('k3f2', id), cases: blockCases }).replaceAll('<', '\\u003c')}
  const documents = new Map(Object.entries(${JSON.stringify(documents).replaceAll('<', '\\u003c')}))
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
  // Nobody taps before the page is drawn, and it cuts its long pictures behind the first frame.
  await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))
  try {
    for (const part of [${parts.join(', ')}]) await part(check, JSON.parse(document.getElementById('data').textContent))
  } catch (error) {
    misses.push({ name: 'the parts run to their end', seen: String(error), wanted: '' })
  }
  document.body.dataset.found = encodeURIComponent(JSON.stringify({ size, count, misses, words: [...seenWords], documents: Object.fromEntries(documents) }))
}, { once: true })</script>`
}

/** What the parts found at one width. A missing result is a miss. */
async function open(browser: string, folder: string, file: string, { width, state }: Opening): Promise<readonly Finding[]> {
  const height = 900
  const { call, close } = connect(browser, join(folder, `profile-${String(width)}`), width, height, 30)
  let found: unknown
  try {
    const { send, evaluate } = await openTab(call)
    // The page's clock runs ahead wherever nothing is left to do, so no part waits. The flag `--virtual-time-budget` does the
    // same, but with it Chrome on a slow Mac now and then waits for good.
    await send('Emulation.setVirtualTimePolicy', { policy: 'advance' })
    await send('Page.navigate', { url: pathToFileURL(file).href })
    while (typeof found !== 'string') {
      await wait(100)
      found = await evaluate('document.body?.dataset.found')
    }
  } catch (error) {
    return [{ name: 'the page gives a result within 30 seconds', seen: String(error), wanted: 'one' }]
  } finally {
    await close()
  }
  const result = JSON.parse(decodeURIComponent(found)) as { size: readonly number[]; count: number; misses: readonly Finding[]; words: readonly string[]; documents: typeof documents }
  documents = result.documents
  for (const word of result.words) shownWords.add(word)
  console.log(`${String(width)} pixels${state === undefined ? '' : `, ${state}`}: ${String(result.count)} checks, ${String(result.misses.length)} missed`)
  const [seen, wanted] = [result.size.join(' by '), `${String(width)} by ${String(height)}`]
  return seen === wanted ? result.misses : [{ name: 'the page has the size asked for', seen, wanted }, ...result.misses]
}

/**
 * Speaks to the browser over its pipe (https://chromedevtools.github.io/devtools-protocol/), without a port. One that has not
 * ended after so many seconds is ended, and each call that still waits then fails.
 */
function connect(browser: string, profile: string, width: number, height: number, seconds: number) {
  const flags = [...browserFlags(profile, width, height), '--remote-debugging-pipe', 'about:blank']
  const child = spawn(browser, flags, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const [, , , commands, answers] = child.stdio as unknown as readonly [null, null, null, Writable, Readable]
  const waiting = new Map<number, (answer: Answer) => void>()
  let text = ''
  answers.setEncoding('utf8').on('data', (piece: string) => {
    const messages = (text + piece).split('\0')
    text = messages.pop() ?? ''
    for (const message of messages.map((one) => JSON.parse(one) as Answer)) waiting.get(message.id ?? 0)?.(message)
  })
  // A command that a browser at its end no longer reads.
  commands.on('error', () => {})
  const late = setTimeout(() => child.kill('SIGKILL'), seconds * 1000)
  let hasEnded = false
  const ended = new Promise<void>((resolve) => {
    child.once('exit', () => {
      hasEnded = true
      clearTimeout(late)
      for (const fail of waiting.values()) fail({ error: { message: 'the browser has ended' } })
      resolve()
    })
  })
  let last = 0
  const call = (method: string, params: object = {}, sessionId?: string): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      last += 1
      waiting.set(last, ({ error, result = {} }) => {
        if (error === undefined) resolve(result)
        else reject(new Error(`${method}: ${error.message}`))
      })
      if (hasEnded) waiting.get(last)?.({ error: { message: 'the browser has ended' } })
      else commands.write(`${JSON.stringify({ id: last, method, params, sessionId })}\0`)
    })
  // It may end before it answers this one.
  const close = () => Promise.all([call('Browser.close').catch(() => null), ended])
  return { call, close }
}

interface Answer {
  readonly id?: number
  readonly result?: Record<string, unknown>
  readonly error?: { readonly message: string }
}

/** A new tab, and what speaks to it. */
async function openTab(call: ReturnType<typeof connect>['call']) {
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = (await call('Target.attachToTarget', { targetId, flatten: true })) as { readonly sessionId: string }
  const send = (method: string, params?: object) => call(method, params, sessionId)
  const evaluate = async (expression: string): Promise<unknown> => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (exceptionDetails !== undefined) throw new Error(JSON.stringify(exceptionDetails))
    return (result as { readonly value?: unknown }).value
  }
  return { send, evaluate }
}

/** What only a finger, a mouse and the keys can show, on the page as a phone, a tablet and a computer have it. */
async function drive(call: ReturnType<typeof connect>['call'], file: string): Promise<readonly Finding[]> {
  const { send, evaluate } = await openTab(call)
  const turn = async (width: number, height: number) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
    await wait(400)
  }
  await turn(390, 844)
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Page.enable')
  await send('Page.navigate', { url: pathToFileURL(file).href })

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

  // A browser that no longer knows a flag of `browserFlags` says nothing, and the page would then not be seen to do without
  // an address.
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

  const grounds: unknown[] = []
  for (const [device, chosen] of [['light', ''], ['dark', ''], ['light', 'dark'], ['dark', 'light']]) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: device }] })
    grounds.push(await evaluate(`document.documentElement.dataset.theme = '${String(chosen)}'; getComputedStyle(document.body).backgroundColor`))
  }
  await evaluate('delete document.documentElement.dataset.theme')
  await send('Emulation.setEmulatedMedia', { features: [] })
  const [light, dark] = grounds
  check('the page is light or dark as the device is, unless the person chose the other on claude.ai', [light === dark, ...grounds], [false, light, dark, dark, light])

  const { nodes } = (await send('Accessibility.getFullAXTree')) as { readonly nodes: readonly { readonly role?: { readonly value: string }; readonly name?: { readonly value: string } }[] }
  const spoken = nodes.filter(({ role }) => role?.value === 'radio').map(({ name }) => name?.value)
  check("a screen reader gets an answer's letter and its name once, as two words", [spoken.slice(0, 5), spoken.includes('A Per Formular')], [['A The view', 'B The rooms', 'C Nothing', 'D The dates', '~none~'], true])

  const cards = "document.querySelectorAll('.item')"
  const shown = `${cards}[0].querySelector('.pictures:not([hidden])')`
  const figure = (at: number) => `${shown}.children[${String(at)}]`
  // The pictures come to rest at the way from the card's edge to its text.
  const inView = () => evaluate(`[...${shown}.children].findIndex((each) => Math.round(each.getBoundingClientRect().left - ${cards}[0].getBoundingClientRect().left) === 16)`)
  await evaluate(`${shown}.scrollIntoView({ block: 'center' })`)
  await wait(100)
  await touch(shown, -50)
  check('a light swipe ends at the next picture', await inView(), 1)
  const chosen = (card: string) => evaluate(`${card}.querySelector(':checked')?.value ?? null`)
  check('looking chooses nothing', await chosen(`${cards}[0]`), null)

  // The button that this chooses lies below the window.
  await evaluate(`scrollBy(0, ${figure(1)}.getBoundingClientRect().top - 700)`)
  await wait(100)
  const placed = await evaluate('scrollY')
  await touch(`${figure(1)}.querySelector('.name')`)
  check("a tap on the name above a picture chooses it, and the page stays where it is", [await chosen(`${cards}[0]`), (await evaluate('scrollY')) === placed], ['B', true])
  await touch(`${figure(1)}.querySelector('.name')`)

  await evaluate(`${shown}.scrollIntoView({ block: 'center' })`)
  await touch(`${figure(1)}.querySelector('.picture')`)
  const large = "document.querySelector('.slide:not([inert])')"
  const seen = [await evaluate(`${large}.querySelector('img').alt`)]
  await touch(large, -50)
  seen.push(await evaluate(`${large}.querySelector('img').alt`))
  check('a tap opens a picture large, and a light swipe leads to that of the next option', seen, ['A list of rooms', 'A calendar'])
  await touch("document.querySelector('.choose')")
  check('and its button chooses that one', await chosen(`${cards}[0]`), 'D')
  await touch("document.querySelector('.choose')")
  await touch("document.querySelector('.shut')")
  check('closed, nothing of it is left', await evaluate("document.querySelector('dialog:modal')"), null)

  const drafted = `${cards}[1].querySelector('.answer .text p')`
  await evaluate(`${drafted}.scrollIntoView({ block: 'center' })`)
  await touch(drafted)
  check('a tap on the text of an option chooses it', await chosen(`${cards}[1]`), 'A')
  await touch(drafted)

  // A long picture and a long text show their beginning, with the button for the rest at the end of what is to be seen.
  const rooms = `${cards}[${cards}.length - 2]`
  const isCut = (block: string, whole: string, opener: string) => evaluate(`(() => {
    const [box, all, button] = [${block}, ...${JSON.stringify([whole, opener])}.map((part) => ${block}.querySelector(part))].map((element) => element.getBoundingClientRect())
    return [box.height < all.height, button.width > 60, button.width === 0 || button.bottom <= box.bottom]
  })()`)
  const picture = (at: number) => isCut(`${rooms}.querySelectorAll('.picture')[${String(at)}]`, 'img', '.corner')
  check('of a long picture the beginning shows, with words on its button, and a screen of a phone stands whole', [await picture(0), await picture(1)], [[true, true, true], [false, false, true]])
  const heights = `[...${rooms}.querySelectorAll('.picture')].slice(0, 2).map((each) => each.offsetHeight)`
  check('and the long one ends where that ends', await evaluate(`new Set(${heights}).size`), 1)
  await evaluate(`${rooms}.querySelector('.picture').scrollIntoView()`)
  await touch(`${rooms}.querySelector('.corner')`)
  check('the button opens the whole picture', await evaluate("document.querySelector('.slide:not([inert]) img').getBoundingClientRect().height"), 2000)
  await touch("document.querySelector('.shut')")
  const text = `${rooms}.querySelector('.text')`
  const texts = [await isCut(text, '.box', '.more')]
  while (texts.length < 3) {
    await evaluate(`${text}.querySelector('.more').scrollIntoView({ block: 'center' })`)
    await wait(100)
    await touch(`${text}.querySelector('.more')`)
    texts.push(await isCut(text, '.box', '.more'))
  }
  check('of a long text too, and its button shows all of it and less again', texts, [[true, true, true], [false, true, true], [true, true, true]])
  check('and then the beginning of the text is in view', await evaluate(`${text}.getBoundingClientRect().top >= 0`), true)
  check('no short text has such a button', await evaluate(`[...document.querySelectorAll('.more')].filter((more) => more.checkVisibility()).length`), 1)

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
    const [box, button] = [field, ${last}.querySelector('.add')].map((element) => element.getBoundingClientRect())
    // A browser leaves the field's lower padding out of view.
    const isEndSeen = field.scrollTop + field.clientHeight >= field.scrollHeight - 16
    return [field.matches('textarea'), button.top >= 0, box.top >= button.bottom, box.bottom <= 844 - 381, isEndSeen]
  })()`
  check('a note opened after an answer stands with its button in view and above the keyboard, with its last line', await evaluate(stands), [true, true, true, true, true])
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
  /** Checks where the bar stands, once that is as `wanted` or five seconds have gone, since a slow computer draws it later. */
  const checkBar = async (name: string, wanted: Awaited<ReturnType<typeof barStands>>) => {
    for (let tries = 0; tries < 50 && !isDeepStrictEqual(await barStands(), wanted); tries += 1) await wait(100)
    check(name, await barStands(), wanted)
  }
  const add = `${cards}[0].querySelector('.add')`
  await evaluate(`${add}.scrollIntoView({ block: 'center' })`)
  await wait(100)
  await touch(add)
  await checkBar('while a note is written the bar waits right below the last card', { isWriting: true, isBelow: true, isAtEdge: false })
  await evaluate('document.activeElement.blur()')
  await checkBar('after it the bar is back at the lower edge', { isWriting: false, isBelow: false, isAtEdge: true })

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
    return [document.activeElement.matches('textarea'), Math.round(side.top), field.top < 110]
  })()`
  check('on a wide touch screen a note is written near the top, and the list stays beside it', await evaluate(besides), [true, 0, true])
  await evaluate('document.activeElement.blur()')
  await wait(400)

  // Where a computer has a mouse. A picture is judged by its colours, so nothing may lie on it. Linux without a mouse has no such
  // rule, so there the check shows nothing.
  await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 820, deviceScaleFactor: 1, mobile: false })
  const washes: unknown[] = []
  for (const element of ['.add', '.zoom']) {
    const one = `[...document.querySelectorAll('.item ${element}')].find((each) => each.checkVisibility())`
    await evaluate(`${one}.scrollIntoView({ block: 'center' })`)
    const [x = 0, y = 0] = (await evaluate(`(() => { const { left, top, width, height } = ${one}.getBoundingClientRect(); return [left + width / 2, top + height / 2] })()`)) as number[]
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await wait(100)
    washes.push(await evaluate(`[${one}.matches(':hover'), getComputedStyle(${one}).backgroundImage]`))
  }
  check('under a mouse neither a picture nor "Add a note" is shaded', washes, [[true, 'none'], [true, 'none']])

  const name = `${figure(1)}.querySelector('.name')`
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
  check('narrow again, the list is away', await evaluate(`${row('2')}.checkVisibility()`), false)
  console.log(`by touch, mouse and keys: ${String(count)} checks, ${String(findings.length)} missed`)
  return findings
}

const template = readFileSync(new URL('../pages/decide.html', import.meta.url), 'utf8')
const forbidden = template.match(/\b(alert|confirm|prompt)\s*\(|\bon(touch|pointer)\w*|['"](touch|pointer)\w*['"]/g) ?? []
for (const use of forbidden) console.error(`pages/decide.html: ${use} has no place in the page`)
const folder = mkdtempSync(join(tmpdir(), 'orchestra-page-'))
let missed = forbidden.length
try {
  const file = join(folder, 'page.html')
  const browser = findBrowser()
  const engine = openWork(template)
  const page = await build(engine, planItems(engine))
  const answers = await build(engine, planAnswers())
  const further = await build(engine, planAnswers())
  for (const opening of openings) {
    const { state = '' } = opening
    const opened = state.startsWith('the next round of') ? further : / with answers$|^a published page/.test(state) ? answers : page
    writeFileSync(file, addParts(opened, opening))
    for (const { name, seen, wanted } of await open(browser, folder, file, opening)) {
      missed += 1
      console.error(`${String(opening.width)} pixels: ${name}\n  seen:   ${seen}\n  wanted: ${wanted}`)
    }
  }
  for (const word of Object.keys(fixedWords).filter((key) => !shownWords.has(key))) {
    missed += 1
    console.error(`the word "${word}" shows nowhere`)
  }
  writeFileSync(file, page)
  const { call, close } = connect(browser, join(folder, 'profile-touch'), 390, 844, 300)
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
