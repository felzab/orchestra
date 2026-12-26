// Which browser is taken, and how it is started.
import { expect, test } from 'claude-code/testing'
import { browserFlags } from '../mod/core/browser.ts'
import { findBrowser } from '../mod/io/render.ts'
import { makeEngine } from './engine.ts'

test('of the browsers that are there the first of its system is taken, of two versions the newest', async () => {
  const windows = {
    USERPROFILE: 'C:\\Users\\ada',
    ProgramFiles: 'C:\\Program Files',
    'ProgramFiles(x86)': 'C:\\x86',
    LOCALAPPDATA: 'C:\\Users\\ada\\AppData\\Local',
  }
  const unix = { HOME: '/home/ada', PATH: '/usr/local/bin:/usr/bin' }
  for (const [platform, env, places] of [
    [
      'windows',
      windows,
      [
        ['Edge', 'C:/x86/Microsoft/Edge/Application/msedge.exe'],
        ['Edge', 'C:/x86/Microsoft/EdgeCore/159.0.4402.78/msedge.exe'],
        ['Edge', 'C:/x86/Microsoft/EdgeCore/99.0.1150.30/msedge.exe'],
        ['Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'],
        ['Chrome', 'C:/Users/ada/AppData/Local/Google/Chrome/Application/chrome.exe'],
      ],
    ],
    [
      'macos',
      unix,
      [
        ['Chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
        ['Chrome', '/home/ada/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
        ['Chromium', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
        ['Edge', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
      ],
    ],
    [
      'linux',
      unix,
      [
        ['Chrome', '/usr/bin/google-chrome'],
        ['Chrome', '/usr/local/bin/google-chrome-stable'],
        ['Chromium', '/usr/bin/chromium'],
        ['Edge', '/usr/bin/microsoft-edge'],
      ],
    ],
  ] as const) {
    // Case by case with the earlier ones missing, down to none.
    for (let first = 0; first <= places.length; first += 1) {
      const there = places.slice(first)
      const files = Object.fromEntries(there.map(([, path]) => [path, '']))
      const found = await findBrowser(makeEngine({ platform, env, files }).$)
      const taken = found.kind === 'found' ? [found.browser.name, found.browser.path] : found.names
      const names = platform === 'windows' ? ['Edge', 'Chrome'] : ['Chrome', 'Chromium', 'Edge']
      expect(taken).toEqual(there[0] ?? names)
    }
  }
})

test('the size is given by the virtual screen and by no window, the processor draws, and Edge signs nobody in', () => {
  const flags = browserFlags('windows', 'C:/cache/profile', { width: 390, height: 900, scale: 2 })
  for (const flag of [
    '--disable-gpu',
    '--user-data-dir=C:/cache/profile',
    '--screen-info={780x1800 devicePixelRatio=2}',
    '--start-fullscreen',
    '--force-device-scale-factor=2',
    '--disable-features=msImplicitSignin',
  ]) {
    expect(flags).toContain(flag)
  }
  expect(flags.filter((flag) => flag.startsWith('--window-size'))).toEqual([])
})
