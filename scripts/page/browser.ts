// The browser of this computer that scripts/page-test.ts opens the page in, and the flags of a run without a window.
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

const isWindows = process.platform === 'win32'
const isMac = process.platform === 'darwin'

/**
 * Where a browser lies below a folder of programs, the first choice first. A `*` stands for the version. Windows keeps a copy
 * of Edge under `EdgeCore` where Edge itself was taken away (docs/platform.md, D25).
 */
const programs = isWindows
  ? ['Microsoft/Edge/Application/msedge.exe', 'Microsoft/EdgeCore/*/msedge.exe', 'Google/Chrome/Application/chrome.exe']
  : isMac
    ? ['Google Chrome', 'Chromium', 'Microsoft Edge'].map((name) => `${name}.app/Contents/MacOS/${name}`)
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable']

export function findBrowser(): string {
  const folders = isWindows
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap((folder) => folder ?? [])
    : isMac
      ? ['/Applications', join(homedir(), 'Applications')]
      : (process.env.PATH ?? '').split(delimiter)
  for (const path of programs.flatMap((program) => folders.map((folder) => `${folder}/${program}`))) {
    const [before = '', after] = path.split('*')
    if (after === undefined && existsSync(path)) return path
    if (after === undefined || !existsSync(before)) continue
    const versions = readdirSync(before).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    const found = versions.map((version) => before + version + after).find((program) => existsSync(program))
    if (found !== undefined) return found
  }
  throw new Error('No Chrome, Chromium or Edge was found on this computer')
}

/**
 * The flags of a run without a window, whose page is laid out at exactly this width and height. The browser's virtual screen
 * has the size, and its window fills it. `--window-size` stays out: with it no page is laid out below about 500 pixels, and
 * the picture is cut off without a word (docs/platform.md, D25;
 * https://developer.chrome.com/docs/automation-and-testing/headless-screen-config).
 */
export const browserFlags = (profile: string, width: number, height: number): readonly string[] => [
  '--headless',
  // The processor draws, since a fault of the card's driver can bring down the whole computer.
  '--disable-gpu',
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  // Without the first two, Edge signs the new profile in to the person's Windows account, and leaves entries without a
  // window in Alt-Tab. The other two keep the browser from asking for the person's store of passwords.
  ...(isWindows ? ['--disable-features=msImplicitSignin,msWindowTabManagerPublic'] : ['--password-store=basic', '--use-mock-keychain']),
  '--hide-scrollbars',
  `--screen-info={${String(width)}x${String(height)} devicePixelRatio=1}`,
  '--start-fullscreen',
  '--force-device-scale-factor=1',
  // The page has to do without any address. The second is for the packets that WebRTC sends past the first
  // (https://chromeenterprise.google/policies/#WebRtcIPHandling), and the third keeps away the bar by which the browser
  // warns of the first, which takes 43 pixels from the page's height.
  '--host-resolver-rules=MAP * ~NOTFOUND',
  '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--test-type',
]
