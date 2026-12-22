// Pictures of a page: who may have them, where they go, and what stays behind of the browser.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Caller, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { render } from '../mod/ops/render.ts'
import { agentFiles, callOf, data, faultsIn, makeCaller, me, run, worked } from './caller.ts'
import type { Given } from './engine.ts'

const cache = '/home/ada/.cache/orchestra/shop/shop-1'
const agentId = 'a0000000000000001'

/** What a browser does with a page of one width: it draws it, or it does one of these. */
type Way = 'draws' | 'hangs' | 'leaves nothing' | 'knows no virtual screen' | 'does not start'

/** The head of a PNG with this width and height, each sign a byte. */
const picture = (width: number, height: number): string =>
  `${'.'.repeat(16)}${[width, height].map((size) => String.fromCharCode(0, 0, size >> 8, size & 255)).join('')}`

/** A computer with Chrome, on which each width that `ways` does not name is drawn. */
function computer(given: Given = {}, ways: Readonly<Record<number, Way>> = {}) {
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
  const process = {
    ...engine.$.process,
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
      if (way === 'hangs') {
        while (running.size > 1) await Promise.resolve()
        await engine.$.clock.sleep(20_000)
        return new Promise(() => undefined)
      }
      if (way === 'draws') engine.files.set(flag(argv, 'screenshot'), picture(width, height))
      if (way === 'knows no virtual screen') engine.files.set(flag(argv, 'screenshot'), picture(800, 600))
      running.delete(token)
      return { exit: { code: 0, signal: null } }
    },
    close: ({ token }: { readonly token: number }) => {
      closed.push(token)
      return Promise.resolve()
    },
  }
  const read = async (path: string, options?: { readonly length?: number }) => {
    const text = await engine.$.fs.read(path)
    return options === undefined ? text : { base64: btoa(text.slice(0, options.length)) }
  }
  const $ = { ...engine.$, process, fs: { ...engine.$.fs, read } } as unknown as EngineInterface
  const ask = (input: JsonObject, caller: Caller = 'coordinator') =>
    answerCall($, { operations: [render($)], holds: [] }, callOf('render', caller, input), run)
  const pictures = () => [...engine.files.keys()].filter((path) => path.startsWith(`${cache}/`)).sort()
  return { ...engine, $, started, closed, ask, pictures }
}

/** The files of an agent of this type, whose id a call of an agent bears. */
function agentOf(type: string): Given['files'] {
  const files = agentFiles(agentId, 'S1-WORK')
  const index = `${data}/started/${agentId}.json`
  return { ...files, [index]: (files[index] ?? '').replace('orchestra:writer', type) }
}

test('the coordinator, a writer and a runner get a picture in their own folder, and nobody else does', async () => {
  for (const [caller, given, folder] of [
    ['coordinator', {}, 'captures'],
    ['agent', { files: agentOf('orchestra:writer') }, 'scratch/S1-WORK'],
    ['agent', { files: agentOf('orchestra:runner') }, 'scratch/S1-WORK'],
    ['agent', { files: agentOf('orchestra:reviewer') }, null],
    ['agent', {}, null],
    // No session is open.
    ['coordinator', worked(me, { end: '2026-01-02T03:04:05+00:00' }), null],
  ] as const) {
    const shop = computer(given)
    const { exitCode, text } = await shop.ask({ view: '/shop/home.html', widths: [390] }, caller)
    const path = `${cache}/${folder ?? ''}/home-390.png`
    expect([exitCode, shop.started.length, shop.pictures()]).toEqual(folder === null ? [1, 0, []] : [0, 1, [path]])
    expect(faultsIn(shop)).toEqual([])
    if (folder !== null) expect(text).toContain(`${path}: 390 by 900 pixels`)
  }
})

test('a picture bears the name of its view, and an earlier one stays as it is', async () => {
  const shop = computer({ files: { '/shop/a b/Über #1 50%.html': '' } })
  for (const [view, address, name] of [
    ['/shop/home.html', 'file:///shop/home.html', 'home-390.png'],
    ['/shop/home.html', 'file:///shop/home.html', 'home-390-2.png'],
    ['/shop/a b/Über #1 50%.html', 'file:///shop/a%20b/%C3%9Cber%20%231%2050%25.html', 'Über-1-50-390.png'],
    ['http://localhost:3000/', 'http://localhost:3000/', 'localhost-390.png'],
    ['http://localhost:3000/orders?id=7#top', 'http://localhost:3000/orders?id=7#top', 'orders-390.png'],
  ] as const) {
    const { text } = await shop.ask({ view, widths: [390] })
    expect(text).toContain(`${cache}/captures/${name}: `)
    expect(shop.started.at(-1)?.at(-1)).toBe(address)
  }
  expect(shop.pictures().length).toBe(5)
})

test('no browser starts for a view or a size that is not taken, a file that is missing, or one a rule denies', async () => {
  const view = '/shop/home.html'
  for (const [input, exitCode] of [
    [{ view: 'home.html', widths: [390] }, 2],
    [{ view: 'file:///shop/home.html', widths: [390] }, 2],
    [{ view: 'http://', widths: [390] }, 2],
    [{ view, widths: [] }, 2],
    [{ view, widths: [319] }, 2],
    [{ view, widths: [3841] }, 2],
    [{ view, widths: [390], scale: 3 }, 2],
    [{ view: '/shop/gone.html', widths: [390] }, 1],
    [{ view: '/shop', widths: [390] }, 1],
    [{ view: '/shop/closed.html', widths: [390] }, 1],
  ] as const) {
    const shop = computer({ files: { '/shop/closed.html': '' } })
    shop.state.set('rules', { rules: [{ behavior: 'deny', rule: 'Read(./closed.html)' }], directories: [] })
    const isDenied = (call: { readonly input: { readonly file_path?: string } }) =>
      call.input.file_path === '/shop/closed.html'
    Object.assign(shop.$.tool, {
      check: (call: Parameters<typeof isDenied>[0]) =>
        Promise.resolve(isDenied(call) ? { decision: 'deny', rule: 'Read(./closed.html)' } : { decision: 'allow' }),
    })
    expect([input, (await shop.ask(input)).exitCode, shop.started]).toEqual([input, exitCode, []])
    expect(faultsIn(shop)).toEqual([])
  }
})

test('a width without a true picture is named, the others stand, and only what was started is ended or deleted', async () => {
  const earlier = { [`${cache}/captures/home-390.png`]: 'earlier', [`${cache}/captures/profile-mine/a.txt`]: 'mine' }
  const shop = computer({ files: earlier }, { 400: 'hangs', 500: 'leaves nothing', 600: 'knows no virtual screen' })
  const { exitCode, text } = await shop.ask({ view: '/shop/home.html', widths: [390, 400, 500, 600] })
  expect(exitCode).toBe(1)
  expect(text.split('\n').map((line) => /home-\d+-2\.png|Width \d+ was not rendered: Chrome/.exec(line)?.[0])).toEqual([
    undefined,
    'home-390-2.png',
    'Width 400 was not rendered: Chrome',
    'Width 500 was not rendered: Chrome',
    'Width 600 was not rendered: Chrome',
  ])
  expect(shop.closed).toEqual([shop.started.findIndex((argv) => argv.join(' ').includes('{400x'))])
  expect(shop.pictures()).toEqual([...Object.keys(earlier), `${cache}/captures/home-390-2.png`].sort())
  expect(shop.files.get(`${cache}/captures/home-390.png`)).toBe('earlier')
})

test("the browser's own folder goes though it is held for a moment, and also where no browser starts", async () => {
  const held = computer()
  const { remove } = held.$.fs
  let tries = 0
  Object.assign(held.$.fs, {
    remove: (path: string) => {
      if (!path.endsWith('/Preferences') || (tries += 1) > 2) return remove(path)
      return Promise.reject(new Error(`$.fs.remove(${path}) failed: EBUSY`))
    },
  })
  expect((await held.ask({ view: '/shop/home.html', widths: [390] })).exitCode).toBe(0)
  expect([tries, held.pictures()]).toEqual([3, [`${cache}/captures/home-390.png`]])

  const barred = computer({}, { 390: 'does not start' })
  expect((await barred.ask({ view: '/shop/home.html', widths: [390] })).exitCode).toBe(1)
  expect(barred.pictures()).toEqual([])
})
