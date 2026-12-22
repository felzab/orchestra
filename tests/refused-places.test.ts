// The folders in which git is never set up.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { refusedPlaceOf } from '../mod/io/refused-places.ts'
import { type Given, makeEngine } from './engine.ts'

interface Computer extends Pick<Given, 'platform' | 'links'> {
  readonly home: string
  /** What the system holds for each of the three: a value of the registry by its name, or a path by its word for `xdg-user-dir`. */
  readonly moved?: Readonly<Record<string, string>>
}

/** Answers as `reg.exe` does, which prints a letter outside ASCII as a question mark, and as `xdg-user-dir`. */
function on({ platform = 'linux', home, links = {}, moved }: Computer): EngineInterface {
  const { $ } = makeEngine({
    platform,
    links,
    env: platform === 'windows' ? { USERPROFILE: home.replaceAll('/', '\\') } : { HOME: home },
    files: { [`${links[home] ?? home}/a.txt`]: '', '/data/Geladen/a.txt': '', '/disk/papers/a.txt': '' },
  })
  const run = ([program = '', ...args]: readonly string[]) => {
    const isAsked = program === (platform === 'windows' ? 'reg' : 'xdg-user-dir')
    if (!isAsked || moved === undefined || platform === 'macos')
      return Promise.reject(new Error(`$.process.run(${program}) failed to start: ENOENT`))
    if (platform !== 'windows') return Promise.resolve({ exitCode: 0, stdout: `${moved[args[0] ?? ''] ?? home}\n` })
    const lines = Object.entries(moved)
      .filter(([, path]) => path.toLowerCase() === args.at(-1)?.toLowerCase())
      .map(([name, path]) => `    ${name}    REG_EXPAND_SZ    ${path.replace(/[^ -~]/g, '?')}\r\n`)
    const stdout = `\r\nHKEY_CURRENT_USER\\Software\\User Shell Folders\r\n${lines.join('')}`
    return Promise.resolve(lines.length > 0 ? { exitCode: 0, stdout } : { exitCode: 1, stdout: '\r\n' })
  }
  return { ...$, process: { run } } as unknown as EngineInterface
}

const mac = { platform: 'macos', home: '/Users/ada' } as const
const linux = { platform: 'linux', home: '/home/ada' } as const
const windows = { platform: 'windows', home: 'C:/Users/Jürgen' } as const
const downloads = '{374DE290-123F-4565-9164-39C4925E467B}'

test('the home folder, a root and the three folders in it or elsewhere are refused, and none inside them', async () => {
  const moved = {
    Desktop: '%USERPROFILE%\\OneDrive\\Schreibtisch',
    Personal: 'D:\\Bücher und Akten',
    [downloads]: 'C:\\Users\\Jürgen\\Geladen\\',
    'My Pictures': 'D:\\Bilder',
  }
  const cases: readonly (readonly [Computer, string, string | null])[] = [
    [mac, '/Users/ada', 'your home folder'],
    [mac, '/', 'a whole drive'],
    [mac, '/Volumes/Stick', 'a whole drive'],
    [mac, '/Volumes/Stick/a', null],
    [mac, '/Users/ada/Desktop', 'your whole Desktop folder'],
    [mac, '/Users/ada/Documents/a', null],
    [{ ...windows, moved }, 'D:/', 'a whole drive'],
    [{ ...windows, moved }, 'C:/Users/Jürgen', 'your home folder'],
    [{ ...windows, moved }, 'C:/Users/Jürgen/Documents', 'your whole Documents folder'],
    [{ ...windows, moved }, 'D:/Bücher und Akten', 'your whole Documents folder'],
    [{ ...windows, moved }, 'C:/Users/Jürgen/OneDrive/Schreibtisch', 'your whole Desktop folder'],
    [{ ...windows, moved }, 'C:/Users/Jürgen/Geladen', 'your whole Downloads folder'],
    [{ ...windows, moved }, 'D:/Bilder', null],
    [{ ...linux, moved: { DOWNLOAD: '/data/Geladen' } }, '/data/Geladen', 'your whole Downloads folder'],
    [{ ...linux, moved: { DOWNLOAD: '/data/Geladen' } }, '/data', null],
    // Claude Code reads a path that is not whole from the session's folder.
    [{ ...linux, moved: { DOCUMENTS: 'papers' }, links: { papers: '/disk/papers' } }, '/disk/papers', null],
    // Without `xdg-user-dir`, and with a home folder and one of the three behind links.
    [linux, '/home/ada/Downloads', 'your whole Downloads folder'],
    [linux, '/home/ada/shop', null],
    [{ ...linux, links: { '/home/ada': '/disk/ada' } }, '/disk/ada', 'your home folder'],
    [
      { ...linux, links: { '/home/ada/Documents': '/disk/papers', '/home/ada/Desktop': null } },
      '/disk/papers',
      'your whole Documents folder',
    ],
  ]
  for (const [computer, path, name] of cases) {
    expect([computer, path, await refusedPlaceOf(on(computer), path)]).toEqual([computer, path, name])
  }
})
