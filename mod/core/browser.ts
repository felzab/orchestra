// Which browser draws a page to a picture, and with which flags. The script that tests the page of questions reads both
// here too, so nothing in this file needs Claude Code.
import type { Surroundings } from './paths.ts'

type System = Surroundings['system']

export interface BrowserPlace {
  /** As a person knows the browser. */
  readonly name: string
  readonly path: string
}

/**
 * Where each browser lies below a folder of programs, the first choice first. Windows keeps a copy of Edge under
 * `EdgeCore` where Edge itself was taken away (docs/platform.md, D25).
 */
const programs: Readonly<Record<System, readonly BrowserPlace[]>> = {
  windows: [
    { name: 'Edge', path: 'Microsoft/Edge/Application/msedge.exe' },
    { name: 'Edge', path: 'Microsoft/EdgeCore/*/msedge.exe' },
    { name: 'Chrome', path: 'Google/Chrome/Application/chrome.exe' },
  ],
  macos: [
    { name: 'Chrome', path: 'Google Chrome.app/Contents/MacOS/Google Chrome' },
    { name: 'Chromium', path: 'Chromium.app/Contents/MacOS/Chromium' },
    { name: 'Edge', path: 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge' },
  ],
  linux: [
    { name: 'Chrome', path: 'google-chrome' },
    { name: 'Chrome', path: 'google-chrome-stable' },
    { name: 'Chromium', path: 'chromium' },
    { name: 'Chromium', path: 'chromium-browser' },
    { name: 'Edge', path: 'microsoft-edge' },
    { name: 'Edge', path: 'microsoft-edge-stable' },
  ],
}

/**
 * Each place to look for a browser, in the order in which they are to be taken. `folders` are those that hold programs: the
 * two of Windows and the person's own, the two for apps on macOS, and those of `PATH` on Linux. A `*` stands for the
 * version, of which the newest counts.
 */
export function browserPlaces(system: System, folders: readonly string[]): readonly BrowserPlace[] {
  return programs[system].flatMap(({ name, path }) => folders.map((folder) => ({ name, path: `${folder}/${path}` })))
}

/**
 * The flags of a run without a window, whose page is laid out at exactly this width and height, with `scale` pixels for each
 * of its own. Whoever starts it adds what is to come out, as `--screenshot=<file>`, and the address.
 *
 * The browser's virtual screen has the size, and its window fills it. `--window-size` stays out: with it no page is laid
 * out below about 500 pixels, and the picture is cut off without a word (docs/platform.md, D25;
 * https://developer.chrome.com/docs/automation-and-testing/headless-screen-config).
 */
export function browserFlags(
  system: System,
  profile: string,
  { width, height, scale }: { readonly width: number; readonly height: number; readonly scale: 1 | 2 },
): readonly string[] {
  const size = `${String(width * scale)}x${String(height * scale)}`
  return [
    '--headless',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    // Without the first, Edge signs the new profile in to the person's Windows account. The other two keep the browser from
    // asking for the person's store of passwords.
    ...(system === 'windows'
      ? ['--disable-features=msImplicitSignin']
      : ['--password-store=basic', '--use-mock-keychain']),
    '--hide-scrollbars',
    `--screen-info={${size} devicePixelRatio=${String(scale)}}`,
    '--start-fullscreen',
    `--force-device-scale-factor=${String(scale)}`,
  ]
}
