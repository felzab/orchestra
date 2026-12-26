// A folder deleted with all that lies in it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { removeFolder } from '../mod/io/remove-folder.ts'
import { makeEngine } from './engine.ts'

/** The files of a session's folder, with a link at its top and one further down, and a file outside that both lead to. */
function sessionFolder() {
  const files = { '/cache/shop-1/a.txt': 'a', '/cache/shop-1/deep/er/b.txt': 'b', '/mine/c.txt': 'c' }
  const links = { '/cache/shop-1/top': '/mine', '/cache/shop-1/deep/er/low': '/mine' }
  return makeEngine({ files, links })
}

test('a folder goes with all in it, a link as a link, and a second time there is nothing to do', async () => {
  const { $, files, links } = sessionFolder()
  expect(await removeFolder($, '/cache/shop-1')).toEqual([])
  expect([[...files.keys()], links.size, await $.fs.exists('/cache/shop-1')]).toEqual([['/mine/c.txt'], 0, false])
  expect(await removeFolder($, '/cache/shop-1')).toEqual([])
  // One that was put in the folder's own place leads out too.
  links.set('/cache/shop-2', '/mine')
  expect(await removeFolder($, '/cache/shop-2')).toEqual([])
  expect([[...files.keys()], links.size]).toEqual([['/mine/c.txt'], 0])
})

test('a path that cannot go is named with the reason, and the rest goes', async () => {
  const { $, files, links } = sessionFolder()
  const held = '/cache/shop-1/deep/er/b.txt'
  const remove = (path: string) =>
    path === held ? Promise.reject(new Error(`$.fs.remove(${path}) failed: EBUSY`)) : $.fs.remove(path)
  const stayed = await removeFolder({ ...$, fs: { ...$.fs, remove } } as unknown as EngineInterface, '/cache/shop-1')
  expect(stayed.map(({ path }) => path)).toEqual([held])
  expect(stayed[0]?.reason).toContain('EBUSY')
  expect([[...files.keys()].sort(), links.size]).toEqual([[held, '/mine/c.txt'], 0])
})

test('many files go side by side, and never more calls run at once than Claude Code takes', async () => {
  const folders = Array.from({ length: 60 }, (_, at) => `/cache/shop-1/${String(at % 6)}/${String(at)}`)
  const paths = folders.flatMap((folder) => ['a', 'b', 'c', 'd', 'e'].map((name) => `${folder}/${name}.txt`))
  const { $, files } = makeEngine({ files: Object.fromEntries(paths.map((path) => [path, ''])) })
  let milliseconds = 0
  let atOnce = 0
  let most = 0
  let next: Promise<void> | null = null
  // Every call takes 10 milliseconds, and those that were made together end together.
  const slowly =
    <T>(work: (path: string) => Promise<T>) =>
    async (path: string): Promise<T> => {
      atOnce += 1
      most = Math.max(most, atOnce)
      next ??= $.clock.now().then(() => {
        milliseconds += 10
        next = null
      })
      await next
      atOnce -= 1
      return work(path)
    }
  const fs = { ...$.fs, list: slowly((path) => $.fs.list(path)), remove: slowly((path) => $.fs.remove(path)) }
  expect(await removeFolder({ ...$, fs } as unknown as EngineInterface, '/cache/shop-1')).toEqual([])
  expect([files.size, most]).toEqual([0, 50])
  expect(milliseconds).toBeLessThan(300)
})
