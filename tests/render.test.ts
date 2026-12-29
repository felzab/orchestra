// Pictures of a page: who may have them, where they go, and what stays behind of the browser.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Caller, JsonObject } from '../mod/core/types.ts'
import { holdAsk } from '../mod/events/away.ts'
import { makeScope } from '../mod/io/scope.ts'
import { answerCall } from '../mod/ops/do.ts'
import { render } from '../mod/ops/render.ts'
import { renderTexts } from '../mod/text/render.ts'
import { agentFiles, at, callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import { type Calls, type Given, standIn } from './engine.ts'

const cache = '/home/ada/.cache/orchestra/shop/shop-1'
const agentId = 'a0000000000000001'

/** What a browser does with a page of one width: it draws it, or it does one of these. */
type Way = 'draws' | 'hangs' | 'leaves nothing' | 'knows no virtual screen' | 'does not start'

/** The head of a PNG with this width and height, each sign a byte. */
const picture = (width: number, height: number): string =>
  `${'.'.repeat(16)}${[width, height].map((size) => String.fromCharCode(0, 0, size >> 8, size & 255)).join('')}`

/**
 * A computer with Chrome, on which each width that `ways` does not name is drawn. With `only` its Chrome does not know the flag
 * for the look, and shows each page in that one.
 */
function computer(given: Given = {}, ways: Readonly<Record<number, Way>> = {}, only: 'light' | 'dark' | null = null) {
  const env = { HOME: '/home/ada', PATH: '/usr/bin' }
  const engine = makeCaller({
    ...worked(me),
    ...given,
    env,
    files: { '/usr/bin/google-chrome': '', '/shop/home.html': '', ...worked(me).files, ...given.files },
  })
  const started: (readonly string[])[] = []
  const closed: number[] = []
  const running = new Set<number>()
  const flag = (argv: readonly string[], name: string): string =>
    argv.find((one) => one.startsWith(`--${name}=`))?.slice(name.length + 3) ?? ''
  const screenOf = (argv: readonly string[]) => (/\d+x\d+/.exec(flag(argv, 'screen-info'))?.[0] ?? '').split('x').map(Number)
  const wayOf = (argv: readonly string[]): Way => ways[screenOf(argv)[0] ?? 0] ?? 'draws'
  const lookOf = (argv: readonly string[]): string => only ?? (flag(argv, 'blink-settings') === 'preferredColorScheme=1' ? 'light' : 'dark')
  const printed = new Set<number>()
  const process = {
    open: ({ argv }: { readonly argv: readonly string[] }) => {
      if (wayOf(argv) === 'does not start') return Promise.reject(new Error('$.process.open failed to start: EACCES'))
      engine.files.set(`${flag(argv, 'user-data-dir')}/Default/Preferences`, '{}')
      running.add(started.length)
      return Promise.resolve({ token: started.push(argv) - 1 })
    },
    read: async ({ token }: { readonly token: number }) => {
      const argv = started[token] ?? []
      const [width = 0, height = 0] = screenOf(argv)
      const way = wayOf(argv)
      if (argv.includes('--dump-dom') && !printed.has(token)) {
        printed.add(token)
        return { stream: 'stdout', text: `<html><head><title>${lookOf(argv)}</title></head></html>` }
      }
      if (way === 'hangs') {
        while (running.size > 1) await Promise.resolve()
        await engine.$.clock.sleep(20_000)
        return new Promise(() => undefined)
      }
      if (way === 'draws' && !argv.includes('--dump-dom')) engine.files.set(flag(argv, 'screenshot'), picture(width, height))
      if (way === 'knows no virtual screen') engine.files.set(flag(argv, 'screenshot'), picture(800, 600))
      running.delete(token)
      return { exit: { code: 0, signal: null } }
    },
    close: ({ token }: { readonly token: number }) => {
      closed.push(token)
      return Promise.resolve()
    },
  } satisfies Calls['process']
  const $ = standIn(engine.$, { process })
  const ask = (input: JsonObject, caller: Caller = 'coordinator') =>
    answerCall($, { operations: [render($)] }, callOf('render', caller, input), run)
  const pictures = () => [...engine.files.keys()].filter((path) => path.startsWith(`${cache}/`)).sort()
  return { ...engine, $, started, closed, ask, pictures }
}

test('a picture is made for the conversation that works here, in the folder of its session, and for nobody else', async () => {
  for (const [caller, given, isMade] of [
    ['coordinator', {}, true],
    ['agent', { files: agentFiles(agentId, 'CHECK') }, false],
    // No session is open.
    ['coordinator', worked(me, { end: at }), false],
  ] as const) {
    const shop = computer(given)
    const { exitCode, text } = await shop.ask({ view: '/shop/home.html', widths: [390] }, caller)
    const path = `${cache}/captures/home-390.png`
    expect([exitCode, shop.started.length, shop.pictures()]).toEqual(isMade ? [0, 1, [path]] : [1, 0, []])
    expect(faultsIn(shop)).toEqual([])
    if (!isMade) continue
    expect(text).toContain(`${path}: 390 by 900 pixels`)
    expect(text).toContain('Chrome, at /usr/bin/google-chrome.')
  }
})

test('a picture bears the name of its view, and an earlier one stays as it is', async () => {
  const shop = computer({ files: { '/shop/a b/Über #1 50%.html': '' } })
  for (const [view, address, name] of [
    ['/shop/home.html', 'file:///shop/home.html', 'home-390.png'],
    ['/shop/home.html', 'file:///shop/home.html', 'home-390-2.png'],
    ['/shop/a b/Über #1 50%.html', 'file:///shop/a%20b/%C3%9Cber%20%231%2050%25.html', 'Über-1-50-390.png'],
    ['http://localhost:3000/', 'http://localhost:3000/', 'localhost-390.png'],
    ['http://localhost:3000/über-uns', 'http://localhost:3000/über-uns', 'über-uns-390.png'],
    ['http://localhost:3000/50%', 'http://localhost:3000/50%', '50-390.png'],
    [`http://localhost:3000/${'a'.repeat(300)}`, `http://localhost:3000/${'a'.repeat(300)}`, `${'a'.repeat(80)}-390.png`],
    ['http://localhost:3000/orders?id=7#top', 'http://localhost:3000/orders?id=7#top', 'orders-390.png'],
  ] as const) {
    const { text } = await shop.ask({ view, widths: [390] })
    expect(text).toContain(`${cache}/captures/${name}: `)
    expect(shop.started.at(-1)?.at(-1)).toBe(address)
  }
  expect(shop.pictures().length).toBe(8)
})

test('a file is drawn cut off from the network, which its answer says, and a page at an address is not', async () => {
  for (const [view, isCutOff] of [['/shop/home.html', true], ['http://localhost:3000/', false]] as const) {
    const shop = computer({}, { 500: 'leaves nothing' })
    const { text } = await shop.ask({ view, widths: [390] })
    const kept = ['--host-resolver-rules=MAP * ~NOTFOUND', '--webrtc-ip-handling-policy=disable_non_proxied_udp']
    expect([view, kept.map((flag) => shop.started[0]?.includes(flag))]).toEqual([view, [isCutOff, isCutOff]])
    expect([view, text.includes(renderTexts.offline)]).toEqual([view, isCutOff])
    // Without a picture nothing can be missing from it.
    expect((await shop.ask({ view, widths: [500] })).text).not.toContain(renderTexts.offline)
  }
})

test('a picture is called light or dark only where the browser gives that look, which is asked until it says yes', async () => {
  // A test page that does not end in time says nothing of the look.
  const busy = computer({}, { 320: 'hangs' })
  const late = await busy.ask({ view: '/shop/home.html', widths: [390], scheme: 'dark' })
  const why = renderTexts.lateScheme('Chrome', '/usr/bin/google-chrome', 'dark')
  expect([late, busy.started.length, busy.closed, busy.pictures()]).toEqual([{ exitCode: 1, text: why }, 1, [0], []])
  // In this order, since a yes counts for each call after it: a no is asked again, and so is the other look.
  for (const [scheme, only, setting, name, starts] of [
    [undefined, null, null, 'home-390.png', 1],
    ['dark', 'light', 0, null, 1],
    ['dark', null, 0, 'home-390-dark.png', 2],
    ['light', 'light', 1, 'home-390-light.png', 2],
    ['light', null, 1, 'home-390-light.png', 1],
  ] as const) {
    const shop = computer({}, {}, only)
    const { exitCode, text } = await shop.ask({ view: '/shop/home.html', widths: [390], ...(scheme && { scheme }) })
    const flags = shop.started.flatMap((argv) => argv.filter((one) => one.startsWith('--blink-settings')))
    expect([scheme, only, exitCode, shop.started.length]).toEqual([scheme, only, name === null ? 1 : 0, starts])
    expect(flags).toEqual(setting === null ? [] : Array<string>(starts).fill(`--blink-settings=preferredColorScheme=${String(setting)}`))
    expect(shop.pictures()).toEqual(name === null ? [] : [`${cache}/captures/${name}`])
    const said = renderTexts.noScheme('Chrome', '/usr/bin/google-chrome', 'dark')
    expect(text.includes(said)).toBe(name === null)
    if (name !== null) expect(text).toContain(renderTexts.taken(`${cache}/captures/${name}`, { width: 390, height: 900 }, scheme))
  }
})

test('no browser starts for a view or a size that is not taken, nor for a file that is missing', async () => {
  const view = '/shop/home.html'
  for (const [input, exitCode] of [
    [{ view: 'home.html', widths: [390] }, 2],
    [{ view: 'file:///shop/home.html', widths: [390] }, 2],
    [{ view: 'http://', widths: [390] }, 2],
    [{ view, widths: [] }, 2],
    [{ view, widths: [319] }, 2],
    [{ view, widths: [3841] }, 2],
    [{ view, widths: [390], scale: 3 }, 2],
    [{ view, widths: [390], scheme: 'blue' }, 2],
    [{ view: '/shop/gone.html', widths: [390] }, 1],
    [{ view: '/shop', widths: [390] }, 1],
    [{ view: '/shop/poster.PDF', widths: [390] }, 1],
    [{ view: '/shop/letter.docx', widths: [390] }, 1],
    [{ view: 'http://localhost:3000/poster.pdf?page=2', widths: [390] }, 1],
    // The browser draws no higher picture and says nothing of what it cuts.
    [{ view, widths: [390], height: 16_385 }, 2],
    [{ view, widths: [390], height: 8193, scale: 2 }, 2],
  ] as const) {
    const shop = computer({ files: { '/shop/poster.PDF': '', '/shop/letter.docx': '' } })
    expect([input, (await shop.ask(input)).exitCode, shop.started]).toEqual([input, exitCode, []])
    expect(faultsIn(shop)).toEqual([])
  }
})

test('a file is drawn only where Claude Code lets Claude read it, by each of its paths, or where the person typed the call', async () => {
  const files = { '/shop/closed.html': '' }
  const links = { '/shop/link.html': '/shop/closed.html' }
  for (const [decision, ruled, view, caller, isDrawn] of [
    ['deny', '/shop/closed.html', '/shop/closed.html', 'coordinator', false],
    ['deny', '/shop/closed.html', '/shop/link.html', 'coordinator', false],
    ['deny', '/shop/link.html', '/shop/link.html', 'coordinator', false],
    ['deny', '/shop/closed.html', '/shop/closed.html', 'person', false],
    ['deny', '/shop/closed.html', '/shop/home.html', 'coordinator', true],
    ['ask', '/shop/closed.html', '/shop/closed.html', 'coordinator', false],
    ['ask', '/shop/closed.html', '/shop/link.html', 'coordinator', false],
    ['ask', '/shop/closed.html', '/shop/closed.html', 'person', true],
  ] as const) {
    const shop = computer({ files, links })
    Object.assign(shop.$.tool, {
      check: ({ input }: { readonly input: { readonly file_path: string } }) =>
        Promise.resolve({ decision: input.file_path === ruled ? decision : 'allow' }),
    } satisfies Calls['tool'])
    const { exitCode } = await shop.ask({ view, widths: [390] }, caller)
    const row = [decision, ruled, view, caller]
    expect([...row, exitCode, shop.started.length, shop.asked]).toEqual([...row, ...(isDrawn ? [0, 1] : [1, 0]), []])
    expect(faultsIn(shop)).toEqual([])
  }
})

test('a page elsewhere is opened only where Claude Code allows it or the person says yes, once for each site', async () => {
  const { yes, no } = renderTexts
  const [shopPage, tillPage] = ['https://shop.example/a?text=hello', 'https://till.example/']
  const askOnce = (view: string) => [expect.stringContaining(view)]
  for (const [name, decision, answers, caller, views, drawn, asked] of [
    ['allow', 'allow', [], 'coordinator', [shopPage], 1, []],
    ['deny', 'deny', [yes], 'coordinator', [shopPage], 0, []],
    ['deny, typed', 'deny', [yes], 'person', [shopPage], 0, []],
    ['ask, with a yes that holds for the site', 'ask', [yes], 'coordinator', [shopPage, 'https://shop.example/b'], 2, askOnce(shopPage)],
    ['ask, with a yes that holds for no other site', 'ask', [yes, no], 'coordinator', [shopPage, tillPage], 1, [shopPage, tillPage].flatMap(askOnce)],
    ['ask, with a no that holds for the site', 'ask', [no, yes], 'coordinator', [shopPage, shopPage], 0, askOnce(shopPage)],
    ['ask, with words of their own', 'ask', ['What for?'], 'coordinator', [shopPage], 0, askOnce(shopPage)],
    ['ask, closed', 'ask', [], 'coordinator', [shopPage], 0, askOnce(shopPage)],
    ['ask, typed', 'ask', [], 'person', [shopPage], 1, []],
    ['on this computer', 'deny', [], 'coordinator', ['http://localhost:3000/', 'http://127.0.0.1:3000/', 'http://[::1]:3000/'], 3, []],
    ['by a name that only looks so', 'ask', [no], 'coordinator', ['http://localhost.example/'], 0, askOnce('http://localhost.example/')],
  ] as const) {
    const shop = computer({ answers })
    const checked: string[] = []
    Object.assign(shop.$.tool, {
      check: ({ tool }: { readonly tool: string }) => {
        checked.push(tool)
        return Promise.resolve({ decision })
      },
    } satisfies Calls['tool'])
    for (const view of views) {
      const { exitCode } = await shop.ask({ view, widths: [390] }, caller)
      expect([name, view, exitCode]).toEqual([name, view, shop.started.at(-1)?.at(-1) === view ? 0 : 1])
    }
    expect([name, shop.started.length, shop.asked]).toEqual([name, drawn, asked])
    expect([name, new Set(checked)]).toEqual([name, new Set(name === 'on this computer' ? [] : ['WebFetch'])])
    expect(faultsIn(shop)).toEqual([])
  }
})

test('while the person is away no page elsewhere is opened, and nobody is asked', async () => {
  const shop = computer()
  const record = `${data}/shop/work.json`
  shop.files.set(record, JSON.stringify({ ...(JSON.parse(shop.files.get(record) ?? '') as object), away: { since: at } }))
  const scope = await makeScope(shop.$, run)
  const opened: string[] = []
  // As Claude Code has it: a dialog of orchestra's own comes to its handler of the ask tool first.
  Object.assign(shop.$.ui, {
    ask: async (question: string) => {
      const deny = await holdAsk(shop.$, scope, { tool: 'AskUserQuestion' } as ToolCallInput, true)
      if (deny !== null) throw new Error(`$.ui.ask: ${deny}`)
      opened.push(question)
      return renderTexts.yes
    },
  } satisfies Calls['ui'])
  Object.assign(shop.$.tool, { check: () => Promise.resolve({ decision: 'ask' }) } satisfies Calls['tool'])
  const view = 'https://shop.example/'
  expect(await shop.ask({ view, widths: [390] })).toEqual({ exitCode: 1, text: `Orchestra refused "render". ${renderTexts.asksToOpen(view)}` })
  expect([opened, shop.started]).toEqual([[], []])
})

test('a width without a true picture is named, the others stand, and only what was started is ended or deleted', async () => {
  const earlier = { [`${cache}/captures/home-390.png`]: 'earlier', [`${cache}/captures/profile-mine/a.txt`]: 'mine' }
  const shop = computer({ files: earlier }, { 400: 'hangs', 500: 'leaves nothing', 600: 'knows no virtual screen' })
  const { exitCode, text } = await shop.ask({ view: '/shop/home.html', widths: [390, 400, 500, 600] })
  expect(exitCode).toBe(1)
  expect(text.split('\n').map((line) => /home-\d+-2\.png|No picture at width \d+: Chrome (?:had not|ended|gave)/.exec(line)?.[0])).toEqual([
    undefined,
    'home-390-2.png',
    'No picture at width 400: Chrome had not',
    'No picture at width 500: Chrome ended',
    'No picture at width 600: Chrome gave',
    // That the page was cut off from the network.
    undefined,
  ])
  expect(shop.closed).toEqual([shop.started.findIndex((argv) => argv.join(' ').includes('{400x'))])
  expect(shop.pictures()).toEqual([...Object.keys(earlier), `${cache}/captures/home-390-2.png`].sort())
  expect(shop.files.get(`${cache}/captures/home-390.png`)).toBe('earlier')
})

/** Lets the first so many of these calls fail with this error. */
function failing<A extends readonly unknown[], R>(times: number, error: string, call: (...given: A) => Promise<R>) {
  let left = times
  return (...given: A): Promise<R> => ((left -= 1) >= 0 ? Promise.reject(new Error(error)) : call(...given))
}

/** The three calls as they are now, for a test that then puts others in their place. */
function plainFiles({ fs: { read, rename, remove } }: EngineInterface) {
  return {
    read: (path: string, options: { readonly length?: number } = {}) => read(path, options),
    rename: (from: string, to: string) => rename(from, to),
    remove: (path: string) => remove(path),
  }
}

test('a file that is held for a moment is tried again, and a width that breaks costs no other one', async () => {
  const shop = computer({}, { 500: 'does not start' })
  const { read, rename, remove } = plainFiles(shop.$)
  const busy = '$.fs failed: EBUSY'
  const held = { read: failing(2, busy, read), rename: failing(2, busy, rename), remove: failing(2, busy, remove) }
  Object.assign(shop.$.fs, {
    read: (path: string, options?: { readonly length?: number }) =>
      (path.endsWith('/picture.png') ? held.read : read)(path, options),
    rename: (from: string, to: string) => (from.endsWith('/picture.png') ? held.rename : rename)(from, to),
    remove: (path: string) => (path.endsWith('/Preferences') ? held.remove : remove)(path),
  } satisfies Calls['fs'])
  const { exitCode, text } = await shop.ask({ view: '/shop/home.html', widths: [500, 390] })
  expect([exitCode, shop.pictures()]).toEqual([1, [`${cache}/captures/home-390.png`]])
  expect(text).toContain('No picture at width 500: the run of Chrome broke: $.process.open failed to start')
  expect(text).toContain('home-390.png: 390 by 900 pixels')
})

test("where the person breaks the call off, the browser's own folder goes a moment later", async () => {
  const shop = computer()
  const { remove } = plainFiles(shop.$)
  const { sleep } = shop.$.clock
  // A file is held as the call ends, and Claude Code refuses the wait to a call it has given up on.
  const held = failing(1, '$.fs failed: EBUSY', remove)
  shop.$.clock.sleep = () => Promise.reject(new Error('aborted'))
  Object.assign(shop.$.fs, {
    remove: (path: string) => (path.endsWith('/Preferences') ? held : remove)(path),
  } satisfies Calls['fs'])
  await shop.ask({ view: '/shop/home.html', widths: [390] })
  expect(shop.pictures().length).toBe(2)
  shop.$.clock.sleep = sleep
  await sleep(30_000)
  for (let turn = 0; turn < 200; turn += 1) await Promise.resolve()
  expect(shop.pictures()).toEqual([`${cache}/captures/home-390.png`])
})
