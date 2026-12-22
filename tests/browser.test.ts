// Which browser is taken, and how it is started.
import { expect, test } from 'claude-code/testing'
import { browserFlags, browserPlaces } from '../mod/core/browser.ts'

test('Windows takes Edge, its copy in EdgeCore, then Chrome, and the others Chrome, Chromium, then Edge', () => {
  for (const [system, folders, places] of [
    [
      'windows',
      ['C:/Program Files', 'D:/x86'],
      [
        'Edge C:/Program Files/Microsoft/Edge/Application/msedge.exe',
        'Edge D:/x86/Microsoft/Edge/Application/msedge.exe',
        'Edge C:/Program Files/Microsoft/EdgeCore/*/msedge.exe',
        'Edge D:/x86/Microsoft/EdgeCore/*/msedge.exe',
        'Chrome C:/Program Files/Google/Chrome/Application/chrome.exe',
        'Chrome D:/x86/Google/Chrome/Application/chrome.exe',
      ],
    ],
    [
      'macos',
      ['/Applications'],
      [
        'Chrome /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        'Chromium /Applications/Chromium.app/Contents/MacOS/Chromium',
        'Edge /Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      ],
    ],
    [
      'linux',
      ['/usr/bin'],
      [
        'Chrome /usr/bin/google-chrome',
        'Chrome /usr/bin/google-chrome-stable',
        'Chromium /usr/bin/chromium',
        'Chromium /usr/bin/chromium-browser',
        'Edge /usr/bin/microsoft-edge',
        'Edge /usr/bin/microsoft-edge-stable',
      ],
    ],
  ] as const) {
    expect(browserPlaces(system, folders).map(({ name, path }) => `${name} ${path}`)).toEqual(places)
  }
})

test('the size is given by the virtual screen and by no window, and Edge signs nobody in', () => {
  const flags = browserFlags('windows', 'C:/cache/profile', { width: 390, height: 900, scale: 2 })
  for (const flag of [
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
