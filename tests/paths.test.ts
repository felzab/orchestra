import { expect, test } from 'claude-code/testing'
import { cacheFiles, dataFiles } from '../mod/core/files.ts'
import * as paths from '../mod/core/paths.ts'
import type { Surroundings } from '../mod/core/paths.ts'
import type { Roots } from '../mod/core/types.ts'

const linux: Surroundings = { system: 'linux', home: '/home/ada', dataHome: null, cacheHome: null }
const macos: Surroundings = { ...linux, system: 'macos', home: '/Users/ada' }
const windows: Surroundings = { ...linux, system: 'windows', home: 'C:\\Users\\ada' }

test('without the variables the roots are the usual folders of each system', () => {
  expect(paths.rootsOf(linux)).toEqual({
    data: '/home/ada/.local/share/orchestra',
    cache: '/home/ada/.cache/orchestra',
    passedOver: [],
  })
  expect(paths.rootsOf(macos)).toEqual({
    data: '/Users/ada/Library/Application Support/orchestra',
    cache: '/Users/ada/Library/Caches/orchestra',
    passedOver: [],
  })
  expect(paths.rootsOf(windows)).toEqual({
    data: 'C:/Users/ada/.local/share/orchestra',
    cache: 'C:/Users/ada/.cache/orchestra',
    passedOver: [],
  })
})

test('a variable with an absolute path decides its root on each system', () => {
  const set = { dataHome: '/srv/data/', cacheHome: '/srv/cache' }
  for (const system of [linux, macos]) {
    expect(paths.rootsOf({ ...system, ...set })).toEqual({
      data: '/srv/data/orchestra',
      cache: '/srv/cache/orchestra',
      passedOver: [],
    })
  }
  expect(paths.rootsOf({ ...windows, dataHome: 'D:\\data', cacheHome: 'd:/cache/' })).toEqual({
    data: 'D:/data/orchestra',
    cache: 'd:/cache/orchestra',
    passedOver: [],
  })
})

test('a variable without an absolute path is named and counts as not set, and an empty one only counts so', () => {
  for (const dataHome of ['data', './data', '~/data', 'C:\\data']) {
    const roots = paths.rootsOf({ ...linux, dataHome, cacheHome: '' })
    expect(roots).toEqual({ ...paths.rootsOf(linux), passedOver: ['XDG_DATA_HOME'] })
  }
  // Windows takes the second for a folder of whichever drive it stands on, and Claude Code refuses the third.
  for (const cacheHome of ['C:cache', '/c/cache', '\\\\server\\cache']) {
    const roots = paths.rootsOf({ ...windows, dataHome: '', cacheHome })
    expect(roots).toEqual({ ...paths.rootsOf(windows), passedOver: ['XDG_CACHE_HOME'] })
  }
})

test('a path of any length and any letters becomes a name of 16 characters', async () => {
  const plain = `C:/${'a'.repeat(297)}`
  const others = `C:/${'ü'.repeat(148)}${'書'.repeat(149)}`
  expect([plain.length, others.length]).toEqual([300, 300])
  // From `printf %s <path> | sha256sum`.
  expect(await paths.keyOf(plain)).toBe('7017203cdc973caf')
  expect(await paths.keyOf(others)).toBe('6a4f356316b82216')
})

const roots: Roots = { data: '<data>', cache: '<cache>', passedOver: [] }
const place = { conversation: '', workspace: '', workspaceKey: '<workspace>', roots }
const work = '<data>/<work>'
const session = '<cache>/<work>/<session>'

/** What each function of paths.ts gives. The type asks for every one of them, so a new one cannot be left out. */
const given: Readonly<Record<Exclude<keyof typeof paths, 'rootsOf' | 'keyOf' | 'isInWork'>, string>> = {
  settingsFile: paths.settingsFile(roots),
  goalsFile: paths.goalsFile(roots),
  privateFile: paths.privateFile(roots),
  policiesFolder: paths.policiesFolder(roots),
  accountsFolder: paths.accountsFolder(roots),
  writtenFolder: paths.writtenFolder(roots),
  issuesFolder: paths.issuesFolder(roots),
  doctorDataFolder: paths.doctorDataFolder(roots),
  issueFile: paths.issueFile(roots, '<signature>'),
  waitingFolder: paths.waitingFolder(place),
  heldFolder: paths.heldFolder(roots),
  heldFile: paths.heldFile(place),
  workFolder: paths.workFolder(roots, '<work>'),
  workFile: paths.workFile(work),
  planFile: paths.planFile(work),
  planPage: paths.planPage(work),
  requestFile: paths.requestFile(work),
  nowFile: paths.nowFile(work),
  byHandFile: paths.byHandFile(work),
  rulingsFile: paths.rulingsFile(work),
  amendmentsFile: paths.amendmentsFile(work),
  logFolder: paths.logFolder(work),
  ledgerFolder: paths.ledgerFolder(work),
  agentsFolder: paths.agentsFolder(work),
  noteFile: paths.noteFile(work, '<session>'),
  handbackFile: paths.handbackFile(work, '<session>'),
  resultsFolder: paths.resultsFolder(roots),
  resultFile: paths.resultFile(roots, '<operation>', 0).replace(/19700101T000000Z-[0-9a-f]{8}/, '<time>'),
  doctorFolder: paths.doctorFolder(roots),
  trashFolder: paths.trashFolder(roots),
  workingFolder: paths.workingFolder(roots, '<work>', '<session>'),
  scratchFolder: paths.scratchFolder(session, '<NAME>'),
  setUpFile: paths.setUpFile(session, '<id>'),
  capturesFolder: paths.capturesFolder(session),
  pagesFolder: paths.pagesFolder(session),
  gateFolder: paths.gateFolder(session),
}

test('every path orchestra puts together stands in the list of its files, or is a folder of one', () => {
  const listed = [...dataFiles.map((file) => `<data>/${file}`), ...cacheFiles.map((file) => `<cache>/${file}`)]
  const isListed = (path: string): boolean => listed.some((file) => file === path || file.startsWith(`${path}/`))
  expect(Object.entries(given).filter(([, path]) => !isListed(path))).toEqual([])
})

test('only what lies in the folder of a work lies in a work', () => {
  expect(paths.isInWork(roots, '<data>/booking-page/work.json')).toBe(true)
  expect(paths.isInWork(roots, '<data>/booking-page/log/0001.jsonl')).toBe(true)
  for (const path of ['<data>/private.txt', '<data>/held/a.json', '<data>/issues/a.json', '<cache>/booking-page/a/b']) {
    expect(paths.isInWork(roots, path)).toBe(false)
  }
})
